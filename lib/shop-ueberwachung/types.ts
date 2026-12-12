/** Typen und reine Hilfsfunktionen für die Shopüberwachung (Client + Server). */

export type ShopStatus = 'unbekannt' | 'online' | 'offline'

export type ShopCheckPunkt = {
  id: string
  status: 'online' | 'offline'
  httpStatus: number | null
  antwortzeitMs: number | null
  botSchutz: boolean
  fehler: string | null
  geprueftAm: string
}

export type ShopEintrag = {
  id: string
  slug: string
  name: string
  url: string
  aktiv: boolean
  sortierung: number
  aktuellerStatus: ShopStatus
  letzterHttpStatus: number | null
  letzteAntwortzeitMs: number | null
  botSchutz: boolean
  letzterHinweis: string | null
  letzterCheckAm: string | null
  onlineSeit: string | null
  offlineSeit: string | null
  verfuegbarkeit24hProzent: number | null
  verfuegbarkeit30TageProzent: number | null
  downtimeAnzahl: number
  gesamteDowntimeSekunden: number
  letzteChecks: ShopCheckPunkt[]
}

export type ShopDowntimeEintrag = {
  id: string
  shopId: string
  shopName: string
  shopUrl: string
  gestartetAm: string
  beendetAm: string | null
  dauerSekunden: number | null
  ursache: string | null
  httpStatus: number | null
  notiz: string | null
  checksWaehrendDowntime: number
}

export type ShopUeberwachungZusammenfassung = {
  gesamtShops: number
  aktiveShops: number
  onlineShops: number
  offlineShops: number
  unbekannteShops: number
  laufendeDowntimes: number
  downtimesGesamt: number
  downtimes30Tage: number
  gesamteDowntimeSekunden: number
  verfuegbarkeit30TageProzent: number | null
  letzterCheckAm: string | null
  hintergrundCheckAktiv: boolean
}

export type ShopUeberwachungAnsicht = {
  shops: ShopEintrag[]
  downtimes: ShopDowntimeEintrag[]
  zusammenfassung: ShopUeberwachungZusammenfassung
}

export type ShopProbeErgebnis = {
  status: 'online' | 'offline'
  httpStatus: number | null
  antwortzeitMs: number
  botSchutz: boolean
  hinweis: string | null
  fehler: string | null
}

/** Formatiert eine Dauer in Sekunden lesbar auf Deutsch. */
export function formatiereDauer(sekundenInput: number): string {
  const sekunden = Math.max(0, Math.round(sekundenInput))
  if (sekunden < 60) return `${sekunden} Sek.`
  const minuten = Math.floor(sekunden / 60)
  const restSek = sekunden % 60
  if (minuten < 60) {
    return restSek > 0 ? `${minuten} Min. ${restSek} Sek.` : `${minuten} Min.`
  }
  const stunden = Math.floor(minuten / 60)
  const restMin = minuten % 60
  if (stunden < 24) {
    return restMin > 0 ? `${stunden} Std. ${restMin} Min.` : `${stunden} Std.`
  }
  const tage = Math.floor(stunden / 24)
  const restStd = stunden % 24
  return restStd > 0 ? `${tage} Tg. ${restStd} Std.` : `${tage} Tg.`
}

/** Berechnet die Dauer einer Downtime in Sekunden (live bei laufender Störung). */
export function berechneDowntimeSekunden(
  gestartetAm: string,
  beendetAm: string | null,
  dauerSekunden: number | null,
  jetztMs = Date.now(),
): number {
  if (beendetAm) {
    if (typeof dauerSekunden === 'number' && Number.isFinite(dauerSekunden) && dauerSekunden >= 0) {
      return dauerSekunden
    }
    const diff = Date.parse(beendetAm) - Date.parse(gestartetAm)
    return Number.isFinite(diff) ? Math.max(0, Math.round(diff / 1000)) : 0
  }
  const startMs = Date.parse(gestartetAm)
  if (!Number.isFinite(startMs)) return 0
  return Math.max(0, Math.round((jetztMs - startMs) / 1000))
}

/**
 * Berechnet die zeitbasierte Verfügbarkeit (%) im Fenster [max(beobachtungStartMs, fensterStartMs), jetztMs].
 * Vermeidet Verzerrung oder Abbrucheffekte bei >1000 Check-Zeilen (24/7-5-Minuten-Polling).
 */
export function berechneZeitVerfuegbarkeit(
  beobachtungStartMs: number,
  fensterStartMs: number,
  jetztMs: number,
  downtimes: ReadonlyArray<{ gestartetAm: string; beendetAm: string | null; dauerSekunden: number | null }>,
): number | null {
  const effStart = Math.max(beobachtungStartMs, fensterStartMs)
  const gesamtMs = jetztMs - effStart
  if (!Number.isFinite(gesamtMs) || gesamtMs <= 0) return null

  let ausfallMs = 0
  for (const d of downtimes) {
    const dtStart = Date.parse(d.gestartetAm)
    if (!Number.isFinite(dtStart)) continue
    let dtEnde = d.beendetAm ? Date.parse(d.beendetAm) : jetztMs
    if (!Number.isFinite(dtEnde) || dtEnde < dtStart) {
      dtEnde =
        typeof d.dauerSekunden === 'number' && Number.isFinite(d.dauerSekunden)
          ? dtStart + Math.max(0, d.dauerSekunden) * 1000
          : jetztMs
    }
    const overlapStart = Math.max(effStart, dtStart)
    const overlapEnde = Math.min(jetztMs, dtEnde)
    if (overlapEnde > overlapStart) {
      ausfallMs += overlapEnde - overlapStart
    }
  }

  const begrenzteAusfallMs = Math.min(gesamtMs, Math.max(0, ausfallMs))
  if (begrenzteAusfallMs <= 0) return 100
  const verfuegbarProzent = ((gesamtMs - begrenzteAusfallMs) / gesamtMs) * 100
  const gerundet = Math.round(verfuegbarProzent * 10) / 10
  return Math.min(99.9, Math.max(0, gerundet))
}

function istPrivateOderLokaleIp(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === '::1' ||
    h === '0:0:0:0:0:0:0:1' ||
    h === '0.0.0.0'
  ) {
    return true
  }
  if (/^fe80:/i.test(h) || /^f[cd][0-9a-f]{2}:/i.test(h)) return true

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
  if (!ipv4) return false
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
  if (a === 10 || a === 127 || a === 0) return true
  if (a === 169 && b === 254) return true
  if (a === 192 && b === 168) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  return false
}

/** Validiert eine Shop-URL und schützt vor lokalen/privaten Zielen (SSRF). */
export function validiereShopUrl(raw: string): { ok: true; url: string } | { ok: false; fehler: string } {
  const getrimmt = raw.trim()
  if (!getrimmt) return { ok: false, fehler: 'Bitte eine URL eingeben.' }
  const mitProtokoll = /^https?:\/\//i.test(getrimmt) ? getrimmt : `https://${getrimmt}`

  let parsed: URL
  try {
    parsed = new URL(mitProtokoll)
  } catch {
    return { ok: false, fehler: 'Die URL ist ungültig.' }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, fehler: 'Nur http:// oder https:// URLs sind erlaubt.' }
  }
  if (!parsed.hostname || !parsed.hostname.includes('.') || istPrivateOderLokaleIp(parsed.hostname)) {
    return { ok: false, fehler: 'Lokale oder private Adressen sind nicht erlaubt.' }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, fehler: 'URLs mit Zugangsdaten sind nicht erlaubt.' }
  }
  return { ok: true, url: parsed.toString() }
}

/** Erzeugt einen URL-sicheren Slug aus dem Shop-Namen. */
export function erzeugeShopSlug(name: string): string {
  const basis = name
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return basis || `shop-${Date.now()}`
}

function csvZelle(wert: string | number | null | undefined): string {
  const text = wert == null ? '' : String(wert)
  const escaped = text.replace(/"/g, '""')
  return `"${escaped}"`
}

/** Exportiert das Downtime-Protokoll als Excel-kompatible CSV-Datei (UTF-8 BOM, Semikolon). */
export function erzeugeDowntimeCsv(downtimes: ShopDowntimeEintrag[], jetztMs = Date.now()): string {
  const kopf = [
    'Shop',
    'URL',
    'Status',
    'Beginn',
    'Ende',
    'Dauer (Sekunden)',
    'Dauer (lesbar)',
    'HTTP-Status',
    'Ursache',
    'Checks waehrend Downtime',
    'Notiz',
  ]
  const zeilen = downtimes.map((d) => {
    const sek = berechneDowntimeSekunden(d.gestartetAm, d.beendetAm, d.dauerSekunden, jetztMs)
    return [
      d.shopName,
      d.shopUrl,
      d.beendetAm ? 'Beendet' : 'Laufend',
      d.gestartetAm,
      d.beendetAm ?? '',
      sek,
      formatiereDauer(sek),
      d.httpStatus ?? '',
      d.ursache ?? '',
      d.checksWaehrendDowntime,
      d.notiz ?? '',
    ]
      .map(csvZelle)
      .join(';')
  })
  return `\uFEFF${[kopf.map(csvZelle).join(';'), ...zeilen].join('\r\n')}`
}
