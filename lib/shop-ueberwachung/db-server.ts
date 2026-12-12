/** Datenbank-Persistenz & Downtime-Zustandsmaschine für die Shopüberwachung (Service Role + owner_user_id). */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { pruefeShopUrl } from '@/lib/shop-ueberwachung/probe-server'
import { STANDARD_SHOPS } from '@/lib/shop-ueberwachung/standard-shops'
import {
  berechneDowntimeSekunden,
  berechneZeitVerfuegbarkeit,
  erzeugeShopSlug,
  validiereShopUrl,
  type ShopCheckPunkt,
  type ShopDowntimeEintrag,
  type ShopEintrag,
  type ShopProbeErgebnis,
  type ShopStatus,
  type ShopUeberwachungAnsicht,
} from '@/lib/shop-ueberwachung/types'
import { createSupabaseAdmin } from '@/lib/supabase-admin'

const TAB_SHOP = 'shop_ueberwachung_shop'
const TAB_DOWNTIME = 'shop_ueberwachung_downtime'
const TAB_CHECK = 'shop_ueberwachung_check'

const MAX_CHECK_HISTORIE_PRO_SHOP = 30
const CHECK_RETENTION_TAGE = 14
const HINTERGRUND_AKTIV_SCHWELLE_MS = 20 * 60_000

type ShopZeile = {
  id: string
  slug: string
  name: string
  url: string
  aktiv: boolean
  sortierung: number
  aktueller_status: string
  letzter_http_status: number | null
  letzte_antwortzeit_ms: number | null
  bot_schutz: boolean
  letzter_hinweis: string | null
  letzter_check_am: string | null
  online_seit: string | null
  offline_seit: string | null
  erstellt_am?: string
}

type DowntimeZeile = {
  id: string
  shop_id: string
  shop_name: string
  shop_url: string
  gestartet_am: string
  beendet_am: string | null
  dauer_sekunden: number | null
  ursache: string | null
  http_status: number | null
  notiz: string | null
  checks_waehrend_downtime: number
}

type CheckZeile = {
  id: string
  shop_id: string
  status: string
  http_status: number | null
  antwortzeit_ms: number | null
  bot_schutz: boolean
  fehler: string | null
  geprueft_am: string
}

export class ShopMigrationFehltError extends Error {
  constructor() {
    super('Tabellen für die Shopüberwachung fehlen. Migration ausführen: npm run db:shop-ueberwachung')
    this.name = 'ShopMigrationFehltError'
  }
}

function dbFehler(aktion: string, message: string): never {
  if (/shop_ueberwachung_|does not exist|schema cache|could not find the table/i.test(message)) {
    throw new ShopMigrationFehltError()
  }
  throw new Error(`${aktion}: ${message}`)
}

function normalisiereStatus(wert: string): ShopStatus {
  if (wert === 'online' || wert === 'offline') return wert
  return 'unbekannt'
}

export async function stelleStandardShopsSicher(optionen?: {
  erzwingeFehlende?: boolean
}): Promise<ShopZeile[]> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()
  const { data, error } = await admin
    .from(TAB_SHOP)
    .select('*')
    .eq('owner_user_id', owner)
    .order('sortierung', { ascending: true })
    .order('name', { ascending: true })
  if (error) dbFehler('Shops laden', error.message)

  const vorhanden = (data ?? []) as ShopZeile[]
  const sollErgaenzen = vorhanden.length === 0 || optionen?.erzwingeFehlende === true

  if (sollErgaenzen) {
    const bekannteSlugs = new Set(vorhanden.map((s) => s.slug))
    const fehlend = STANDARD_SHOPS.filter((s) => !bekannteSlugs.has(s.slug))
    if (fehlend.length > 0) {
      const { error: insertErr } = await admin.from(TAB_SHOP).insert(
        fehlend.map((s) => ({
          owner_user_id: owner,
          slug: s.slug,
          name: s.name,
          url: s.url,
          sortierung: s.sortierung,
          aktiv: true,
        })),
      )
      if (insertErr && !/duplicate/i.test(insertErr.message)) {
        dbFehler('Standard-Shops anlegen', insertErr.message)
      }
      const neu = await admin
        .from(TAB_SHOP)
        .select('*')
        .eq('owner_user_id', owner)
        .order('sortierung', { ascending: true })
        .order('name', { ascending: true })
      if (neu.error) dbFehler('Shops laden', neu.error.message)
      return (neu.data ?? []) as ShopZeile[]
    }
  }

  return vorhanden
}

export async function ladeShopUeberwachungAnsicht(): Promise<ShopUeberwachungAnsicht> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()
  const shopZeilen = await stelleStandardShopsSicher()

  const jetztMs = Date.now()
  const seit30TagenMs = jetztMs - 30 * 24 * 3600_000
  const seit30Tagen = new Date(seit30TagenMs).toISOString()
  const seit24hMs = jetztMs - 24 * 3600_000

  const [downtimesRes, checksRes] = await Promise.all([
    admin
      .from(TAB_DOWNTIME)
      .select(
        'id, shop_id, shop_name, shop_url, gestartet_am, beendet_am, dauer_sekunden, ursache, http_status, notiz, checks_waehrend_downtime',
      )
      .eq('owner_user_id', owner)
      .order('beendet_am', { ascending: true, nullsFirst: true })
      .order('gestartet_am', { ascending: false })
      .limit(250),
    admin
      .from(TAB_CHECK)
      .select('id, shop_id, status, http_status, antwortzeit_ms, bot_schutz, fehler, geprueft_am')
      .eq('owner_user_id', owner)
      .order('geprueft_am', { ascending: false })
      .limit(600),
  ])

  if (downtimesRes.error) dbFehler('Downtimes laden', downtimesRes.error.message)
  if (checksRes.error) dbFehler('Checks laden', checksRes.error.message)

  const downtimeZeilen = (downtimesRes.data ?? []) as DowntimeZeile[]
  const checkZeilen = (checksRes.data ?? []) as CheckZeile[]

  const checksNachShop = new Map<string, CheckZeile[]>()
  for (const c of checkZeilen) {
    const liste = checksNachShop.get(c.shop_id)
    if (liste) liste.push(c)
    else checksNachShop.set(c.shop_id, [c])
  }

  const downtimesNachShop = new Map<
    string,
    {
      anzahl: number
      sekunden: number
      liste: Array<{ gestartetAm: string; beendetAm: string | null; dauerSekunden: number | null }>
    }
  >()
  for (const d of downtimeZeilen) {
    const sek = berechneDowntimeSekunden(d.gestartet_am, d.beendet_am, d.dauer_sekunden, jetztMs)
    const eintrag = { gestartetAm: d.gestartet_am, beendetAm: d.beendet_am, dauerSekunden: d.dauer_sekunden }
    const bisher = downtimesNachShop.get(d.shop_id)
    if (bisher) {
      bisher.anzahl += 1
      bisher.sekunden += sek
      bisher.liste.push(eintrag)
    } else {
      downtimesNachShop.set(d.shop_id, { anzahl: 1, sekunden: sek, liste: [eintrag] })
    }
  }

  let neusterCheck: string | null = null
  const verfuegbarkeiten30T: number[] = []

  const shops: ShopEintrag[] = shopZeilen.map((s) => {
    const shopChecksDesc = checksNachShop.get(s.id) ?? []

    if (s.letzter_check_am && (!neusterCheck || s.letzter_check_am > neusterCheck)) {
      neusterCheck = s.letzter_check_am
    }

    const letzteChecks: ShopCheckPunkt[] = shopChecksDesc
      .slice(0, MAX_CHECK_HISTORIE_PRO_SHOP)
      .reverse()
      .map((c) => ({
        id: c.id,
        status: c.status === 'offline' ? 'offline' : 'online',
        httpStatus: c.http_status,
        antwortzeitMs: c.antwortzeit_ms,
        botSchutz: Boolean(c.bot_schutz),
        fehler: c.fehler,
        geprueftAm: c.geprueft_am,
      }))

    const dtStat = downtimesNachShop.get(s.id)
    const dtListe = dtStat?.liste ?? []
    const hatCheck = Boolean(s.letzter_check_am)
    const erstelltMs = s.erstellt_am ? Date.parse(s.erstellt_am) : NaN
    const ersterCheckMs =
      letzteChecks.length > 0 ? Date.parse(letzteChecks[0].geprueftAm) : Date.parse(s.letzter_check_am || '')
    const beobachtungStartMs = Number.isFinite(erstelltMs)
      ? erstelltMs
      : Number.isFinite(ersterCheckMs)
        ? ersterCheckMs
        : jetztMs - 60_000

    const verfuegbarkeit24hProzent = hatCheck
      ? berechneZeitVerfuegbarkeit(beobachtungStartMs, seit24hMs, jetztMs, dtListe)
      : null
    const verfuegbarkeit30TageProzent = hatCheck
      ? berechneZeitVerfuegbarkeit(beobachtungStartMs, seit30TagenMs, jetztMs, dtListe)
      : null

    if (s.aktiv && verfuegbarkeit30TageProzent !== null) {
      verfuegbarkeiten30T.push(verfuegbarkeit30TageProzent)
    }

    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      url: s.url,
      aktiv: Boolean(s.aktiv),
      sortierung: s.sortierung,
      aktuellerStatus: normalisiereStatus(s.aktueller_status),
      letzterHttpStatus: s.letzter_http_status,
      letzteAntwortzeitMs: s.letzte_antwortzeit_ms,
      botSchutz: Boolean(s.bot_schutz),
      letzterHinweis: s.letzter_hinweis,
      letzterCheckAm: s.letzter_check_am,
      onlineSeit: s.online_seit,
      offlineSeit: s.offline_seit,
      verfuegbarkeit24hProzent,
      verfuegbarkeit30TageProzent,
      downtimeAnzahl: dtStat?.anzahl ?? 0,
      gesamteDowntimeSekunden: dtStat?.sekunden ?? 0,
      letzteChecks,
    }
  })

  const downtimes: ShopDowntimeEintrag[] = downtimeZeilen.map((d) => ({
    id: d.id,
    shopId: d.shop_id,
    shopName: d.shop_name,
    shopUrl: d.shop_url,
    gestartetAm: d.gestartet_am,
    beendetAm: d.beendet_am,
    dauerSekunden: d.dauer_sekunden,
    ursache: d.ursache,
    httpStatus: d.http_status,
    notiz: d.notiz,
    checksWaehrendDowntime: d.checks_waehrend_downtime ?? 1,
  }))

  const seit30TMs = Date.parse(seit30Tagen)
  const gesamteDowntimeSekunden = downtimes.reduce(
    (sum, d) => sum + berechneDowntimeSekunden(d.gestartetAm, d.beendetAm, d.dauerSekunden, jetztMs),
    0,
  )

  const neusterCheckMs = neusterCheck ? Date.parse(neusterCheck) : NaN
  const hintergrundCheckAktiv =
    Number.isFinite(neusterCheckMs) && jetztMs - neusterCheckMs <= HINTERGRUND_AKTIV_SCHWELLE_MS

  const gesamtVerfuegbarkeit30T =
    verfuegbarkeiten30T.length > 0
      ? Math.round(
          (verfuegbarkeiten30T.reduce((sum, v) => sum + v, 0) / verfuegbarkeiten30T.length) * 10,
        ) / 10
      : null

  return {
    shops,
    downtimes,
    zusammenfassung: {
      gesamtShops: shops.length,
      aktiveShops: shops.filter((s) => s.aktiv).length,
      onlineShops: shops.filter((s) => s.aktiv && s.aktuellerStatus === 'online').length,
      offlineShops: shops.filter((s) => s.aktiv && s.aktuellerStatus === 'offline').length,
      unbekannteShops: shops.filter((s) => s.aktiv && s.aktuellerStatus === 'unbekannt').length,
      laufendeDowntimes: downtimes.filter((d) => !d.beendetAm).length,
      downtimesGesamt: downtimes.length,
      downtimes30Tage: downtimes.filter((d) => Date.parse(d.gestartetAm) >= seit30TMs).length,
      gesamteDowntimeSekunden,
      verfuegbarkeit30TageProzent: gesamtVerfuegbarkeit30T,
      letzterCheckAm: neusterCheck,
      hintergrundCheckAktiv,
    },
  }
}

export async function letzterCheckZeitpunktMs(): Promise<number | null> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TAB_CHECK)
    .select('geprueft_am')
    .eq('owner_user_id', owner)
    .order('geprueft_am', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) dbFehler('Letzten Check lesen', error.message)
  if (!data?.geprueft_am) return null
  const ms = Date.parse(String(data.geprueft_am))
  return Number.isFinite(ms) ? ms : null
}

async function speichereCheckUndDowntime(
  shop: ShopZeile,
  probe: ShopProbeErgebnis,
  jetztIso: string,
): Promise<{ neueDowntime: boolean; beendeteDowntime: boolean }> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()

  const { error: checkErr } = await admin.from(TAB_CHECK).insert({
    owner_user_id: owner,
    shop_id: shop.id,
    status: probe.status,
    http_status: probe.httpStatus,
    antwortzeit_ms: probe.antwortzeitMs,
    bot_schutz: probe.botSchutz,
    fehler: probe.fehler ? probe.fehler.slice(0, 300) : null,
    geprueft_am: jetztIso,
  })
  if (checkErr) dbFehler('Check speichern', checkErr.message)

  const { data: offeneListe, error: offenErr } = await admin
    .from(TAB_DOWNTIME)
    .select('id, gestartet_am, checks_waehrend_downtime, ursache, http_status')
    .eq('owner_user_id', owner)
    .eq('shop_id', shop.id)
    .is('beendet_am', null)
    .order('gestartet_am', { ascending: false })
  if (offenErr) dbFehler('Offene Downtime prüfen', offenErr.message)

  const offene = (offeneListe ?? []) as Array<{
    id: string
    gestartet_am: string
    checks_waehrend_downtime: number
    ursache: string | null
    http_status: number | null
  }>

  let neueDowntime = false
  let beendeteDowntime = false

  if (probe.status === 'offline') {
    if (offene.length === 0) {
      const { error: dtInsertErr } = await admin.from(TAB_DOWNTIME).insert({
        owner_user_id: owner,
        shop_id: shop.id,
        shop_name: shop.name,
        shop_url: shop.url,
        gestartet_am: jetztIso,
        ursache: probe.fehler ? probe.fehler.slice(0, 300) : 'Shop nicht erreichbar',
        http_status: probe.httpStatus,
        checks_waehrend_downtime: 1,
        aktualisiert_am: jetztIso,
      })
      if (dtInsertErr) dbFehler('Downtime anlegen', dtInsertErr.message)
      neueDowntime = true
    } else {
      const aktuell = offene[0]
      const { error: dtUpdateErr } = await admin
        .from(TAB_DOWNTIME)
        .update({
          checks_waehrend_downtime: (aktuell.checks_waehrend_downtime ?? 1) + 1,
          ursache: aktuell.ursache || (probe.fehler ? probe.fehler.slice(0, 300) : null),
          http_status: aktuell.http_status ?? probe.httpStatus,
          aktualisiert_am: jetztIso,
        })
        .eq('owner_user_id', owner)
        .eq('id', aktuell.id)
      if (dtUpdateErr) dbFehler('Downtime fortschreiben', dtUpdateErr.message)
    }

    const { error: shopErr } = await admin
      .from(TAB_SHOP)
      .update({
        aktueller_status: 'offline',
        letzter_http_status: probe.httpStatus,
        letzte_antwortzeit_ms: probe.antwortzeitMs,
        bot_schutz: false,
        letzter_hinweis: probe.fehler ? probe.fehler.slice(0, 300) : null,
        letzter_check_am: jetztIso,
        offline_seit: shop.offline_seit ?? jetztIso,
        online_seit: null,
        aktualisiert_am: jetztIso,
      })
      .eq('owner_user_id', owner)
      .eq('id', shop.id)
    if (shopErr) dbFehler('Shop-Status aktualisieren', shopErr.message)
  } else {
    if (offene.length > 0) {
      const jetztMs = Date.parse(jetztIso)
      for (const d of offene) {
        const startMs = Date.parse(d.gestartet_am)
        const dauerSek = Number.isFinite(startMs) ? Math.max(1, Math.round((jetztMs - startMs) / 1000)) : 1
        const { error: closeErr } = await admin
          .from(TAB_DOWNTIME)
          .update({
            beendet_am: jetztIso,
            dauer_sekunden: dauerSek,
            aktualisiert_am: jetztIso,
          })
          .eq('owner_user_id', owner)
          .eq('id', d.id)
        if (closeErr) dbFehler('Downtime beenden', closeErr.message)
      }
      beendeteDowntime = true
    }

    const { error: shopErr } = await admin
      .from(TAB_SHOP)
      .update({
        aktueller_status: 'online',
        letzter_http_status: probe.httpStatus,
        letzte_antwortzeit_ms: probe.antwortzeitMs,
        bot_schutz: probe.botSchutz,
        letzter_hinweis: probe.hinweis ? probe.hinweis.slice(0, 300) : null,
        letzter_check_am: jetztIso,
        online_seit: shop.online_seit ?? jetztIso,
        offline_seit: null,
        aktualisiert_am: jetztIso,
      })
      .eq('owner_user_id', owner)
      .eq('id', shop.id)
    if (shopErr) dbFehler('Shop-Status aktualisieren', shopErr.message)
  }

  return { neueDowntime, beendeteDowntime }
}

async function bereinigeAlteChecks(owner: string): Promise<void> {
  try {
    const grenze = new Date(Date.now() - CHECK_RETENTION_TAGE * 24 * 3600_000).toISOString()
    await createSupabaseAdmin()
      .from(TAB_CHECK)
      .delete()
      .eq('owner_user_id', owner)
      .lt('geprueft_am', grenze)
  } catch {
    /* Aufräumen ist unkritisch */
  }
}

export async function pruefeAlleShops(optionen?: { shopId?: string }): Promise<{
  geprueft: number
  online: number
  offline: number
  neueDowntimes: number
  beendeteDowntimes: number
  ansicht: ShopUeberwachungAnsicht
}> {
  const owner = requireOwnerUserId()
  const alle = await stelleStandardShopsSicher()
  const ziele = optionen?.shopId
    ? alle.filter((s) => s.id === optionen.shopId)
    : alle.filter((s) => s.aktiv)

  if (optionen?.shopId && ziele.length === 0) {
    throw new Error('Shop nicht gefunden.')
  }

  const ergebnisse = await Promise.all(
    ziele.map(async (shop) => ({
      shop,
      probe: await pruefeShopUrl(shop.url),
    })),
  )

  const jetztIso = new Date().toISOString()
  let online = 0
  let offline = 0
  let neueDowntimes = 0
  let beendeteDowntimes = 0

  for (const { shop, probe } of ergebnisse) {
    if (probe.status === 'online') online += 1
    else offline += 1
    const res = await speichereCheckUndDowntime(shop, probe, jetztIso)
    if (res.neueDowntime) neueDowntimes += 1
    if (res.beendeteDowntime) beendeteDowntimes += 1
  }

  await bereinigeAlteChecks(owner)
  const ansicht = await ladeShopUeberwachungAnsicht()

  return {
    geprueft: ergebnisse.length,
    online,
    offline,
    neueDowntimes,
    beendeteDowntimes,
    ansicht,
  }
}

export async function legeShopAn(eingabe: { name: string; url: string }): Promise<ShopUeberwachungAnsicht> {
  const owner = requireOwnerUserId()
  const name = eingabe.name.trim().slice(0, 80)
  if (!name) throw new Error('Bitte einen Shop-Namen angeben.')

  const urlCheck = validiereShopUrl(eingabe.url)
  if (!urlCheck.ok) throw new Error(urlCheck.fehler)

  const vorhandene = await stelleStandardShopsSicher()
  const bekannteSlugs = new Set(vorhandene.map((s) => s.slug))
  const basisSlug = erzeugeShopSlug(name)
  let slug = basisSlug
  let zaehler = 2
  while (bekannteSlugs.has(slug)) {
    slug = `${basisSlug}-${zaehler}`
    zaehler += 1
  }
  const maxSort = vorhandene.reduce((max, s) => Math.max(max, s.sortierung ?? 0), 0)

  const { error } = await createSupabaseAdmin().from(TAB_SHOP).insert({
    owner_user_id: owner,
    slug,
    name,
    url: urlCheck.url,
    aktiv: true,
    sortierung: maxSort + 1,
  })
  if (error) dbFehler('Shop anlegen', error.message)
  return ladeShopUeberwachungAnsicht()
}

export async function aktualisiereShop(
  id: string,
  werte: { name?: string; url?: string; aktiv?: boolean },
): Promise<ShopUeberwachungAnsicht> {
  const owner = requireOwnerUserId()
  const patch: Record<string, unknown> = { aktualisiert_am: new Date().toISOString() }

  if (typeof werte.name === 'string') {
    const name = werte.name.trim().slice(0, 80)
    if (!name) throw new Error('Shop-Name darf nicht leer sein.')
    patch.name = name
  }
  if (typeof werte.url === 'string') {
    const urlCheck = validiereShopUrl(werte.url)
    if (!urlCheck.ok) throw new Error(urlCheck.fehler)
    patch.url = urlCheck.url
  }
  if (typeof werte.aktiv === 'boolean') {
    patch.aktiv = werte.aktiv
  }

  const { data, error } = await createSupabaseAdmin()
    .from(TAB_SHOP)
    .update(patch)
    .eq('owner_user_id', owner)
    .eq('id', id)
    .select('id')
  if (error) dbFehler('Shop aktualisieren', error.message)
  if (!data?.length) throw new Error('Shop nicht gefunden.')
  return ladeShopUeberwachungAnsicht()
}

export async function loescheShop(id: string): Promise<ShopUeberwachungAnsicht> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TAB_SHOP)
    .delete()
    .eq('owner_user_id', owner)
    .eq('id', id)
    .select('id')
  if (error) dbFehler('Shop löschen', error.message)
  if (!data?.length) throw new Error('Shop nicht gefunden.')
  return ladeShopUeberwachungAnsicht()
}

export async function legeManuelleDowntimeAn(eingabe: {
  shopId: string
  gestartetAm: string
  beendetAm?: string | null
  ursache?: string | null
  notiz?: string | null
}): Promise<ShopUeberwachungAnsicht> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()

  const { data: shopData, error: shopErr } = await admin
    .from(TAB_SHOP)
    .select('id, name, url')
    .eq('owner_user_id', owner)
    .eq('id', eingabe.shopId)
    .maybeSingle()
  if (shopErr) dbFehler('Shop laden', shopErr.message)
  if (!shopData) throw new Error('Shop nicht gefunden.')
  const shop = shopData as { id: string; name: string; url: string }

  const startMs = Date.parse(eingabe.gestartetAm)
  if (!Number.isFinite(startMs)) throw new Error('Ungültiges Startdatum.')
  const gestartetIso = new Date(startMs).toISOString()

  let beendetIso: string | null = null
  let dauerSekunden: number | null = null
  if (eingabe.beendetAm && eingabe.beendetAm.trim()) {
    const endeMs = Date.parse(eingabe.beendetAm)
    if (!Number.isFinite(endeMs)) throw new Error('Ungültiges Enddatum.')
    if (endeMs < startMs) throw new Error('Das Enddatum darf nicht vor dem Beginn liegen.')
    beendetIso = new Date(endeMs).toISOString()
    dauerSekunden = Math.max(1, Math.round((endeMs - startMs) / 1000))
  }

  const ursache = eingabe.ursache?.trim().slice(0, 300) || 'Manuell erfasste Downtime'
  const notiz = eingabe.notiz?.trim().slice(0, 1000) || null

  const { error } = await admin.from(TAB_DOWNTIME).insert({
    owner_user_id: owner,
    shop_id: shop.id,
    shop_name: shop.name,
    shop_url: shop.url,
    gestartet_am: gestartetIso,
    beendet_am: beendetIso,
    dauer_sekunden: dauerSekunden,
    ursache,
    notiz,
    checks_waehrend_downtime: 1,
    aktualisiert_am: new Date().toISOString(),
  })
  if (error) dbFehler('Downtime speichern', error.message)
  return ladeShopUeberwachungAnsicht()
}

export async function aktualisiereDowntime(
  id: string,
  werte: { notiz?: string | null; beendetAm?: string | null },
): Promise<ShopUeberwachungAnsicht> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()

  const { data: bestehend, error: ladeErr } = await admin
    .from(TAB_DOWNTIME)
    .select('id, gestartet_am')
    .eq('owner_user_id', owner)
    .eq('id', id)
    .maybeSingle()
  if (ladeErr) dbFehler('Downtime laden', ladeErr.message)
  if (!bestehend) throw new Error('Downtime-Eintrag nicht gefunden.')

  const patch: Record<string, unknown> = { aktualisiert_am: new Date().toISOString() }
  if (werte.notiz !== undefined) {
    patch.notiz = werte.notiz ? werte.notiz.trim().slice(0, 1000) : null
  }
  if (typeof werte.beendetAm === 'string' && werte.beendetAm.trim()) {
    const startMs = Date.parse(String((bestehend as { gestartet_am: string }).gestartet_am))
    const endeMs = Date.parse(werte.beendetAm)
    if (!Number.isFinite(endeMs)) throw new Error('Ungültiges Enddatum.')
    if (Number.isFinite(startMs) && endeMs < startMs) {
      throw new Error('Das Enddatum darf nicht vor dem Beginn liegen.')
    }
    patch.beendet_am = new Date(endeMs).toISOString()
    patch.dauer_sekunden = Number.isFinite(startMs) ? Math.max(1, Math.round((endeMs - startMs) / 1000)) : null
  }

  const { error } = await admin
    .from(TAB_DOWNTIME)
    .update(patch)
    .eq('owner_user_id', owner)
    .eq('id', id)
  if (error) dbFehler('Downtime aktualisieren', error.message)
  return ladeShopUeberwachungAnsicht()
}

export async function loescheDowntime(id: string): Promise<ShopUeberwachungAnsicht> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TAB_DOWNTIME)
    .delete()
    .eq('owner_user_id', owner)
    .eq('id', id)
    .select('id')
  if (error) dbFehler('Downtime löschen', error.message)
  if (!data?.length) throw new Error('Downtime-Eintrag nicht gefunden.')
  return ladeShopUeberwachungAnsicht()
}
