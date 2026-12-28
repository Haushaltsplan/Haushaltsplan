/**
 * Longform-Produktions-Queue API für den autonomen YouTube-KI-Agenten.
 * GET = Aufträge + Worker-Heartbeat laden
 * POST = neues Longform-Video (Aktienanalyse / Aktienduell / Quarterly Earnings) oder Batch-Liste einplanen
 * PATCH = Retry, Sofortstart (`start_now`), oder geplante Felder bearbeiten
 * DELETE = Auftrag löschen
 */
import { after, NextResponse } from 'next/server'
import { inngest, inngestConfigured } from '@/lib/inngest/client'
import { jsonMitOwner, runWithPrimaeremOwner } from '@/lib/request-owner'
import { fuehreCloudAgentZyklusAus } from '@/lib/youtube/agent/cloud-runner-server'
import { istManuellGestoppt, istTransienterAgentFehler } from '@/lib/youtube/agent/qa-logik'
import {
  aktualisiereAgentAuftrag,
  legeAgentAuftraegeAn,
  leseWorkerHeartbeat,
  listeAgentAuftraege,
  loescheAgentAuftrag,
  loeseZeitplanFuerEingabe,
  stoppeAgentAuftrag,
  type NeuerAgentAuftragEingabe,
} from '@/lib/youtube/agent/queue-server'
import type { AgentAuftrag, AgentLongformModell } from '@/lib/youtube/agent/types'
import {
  entferneWindowsAutostart,
  installiereWindowsAutostart,
  istCloudUmgebung,
  leseAutomatikStatus,
  stelleLokalenAgentWorkerSicher,
} from '@/lib/youtube/agent/worker-supervisor-server'
import {
  AGENT_STANDARD_ZEITZONE,
  istAuftragFaellig,
  normalisiereUhrzeit,
  normalisiereWochentag,
} from '@/lib/youtube/agent/zeitplan'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { normalisierePublishSettings } from '@/lib/youtube/youtube-publish-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const PRIVACY_ERLAUBT: YoutubePrivacy[] = ['private', 'unlisted', 'public']
const MODELLE_ERLAUBT: AgentLongformModell[] = ['aktienanalyse', 'aktienduell', 'quarterly_earnings']

function parsePrivacy(v: unknown): YoutubePrivacy {
  return PRIVACY_ERLAUBT.includes(v as YoutubePrivacy) ? (v as YoutubePrivacy) : 'private'
}

function parseModell(v: unknown): AgentLongformModell | null {
  const s = String(v ?? '').trim().toLowerCase()
  if (MODELLE_ERLAUBT.includes(s as AgentLongformModell)) return s as AgentLongformModell
  if (s === 'longform' || s === 'analyse') return 'aktienanalyse'
  if (s === 'duel' || s === 'duell') return 'aktienduell'
  if (s === 'earnings' || s === 'qe') return 'quarterly_earnings'
  return null
}

function cleanTicker(v: unknown): string {
  return String(v ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.\-]/g, '')
    .slice(0, 20)
}

const STALE_LAEUFT_MS = 5 * 60_000

function ermittleOrigin(req: Request): string | null {
  try {
    const u = new URL(req.url)
    if (u.origin && !/^https?:\/\/localhost\b/i.test(u.origin)) return u.origin
  } catch {
    /* ignore */
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (appUrl) return appUrl.replace(/\/+$/, '')
  const vercelUrl = process.env.VERCEL_URL?.trim()
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//i, '')}`
  return null
}

function weckeAgentAutomatisch(
  req: Request,
  opts: {
    quelle: string
    sofortAuftragId?: string | null
    geplanteAuftraege?: AgentAuftrag[]
    alleAuftraege?: AgentAuftrag[]
  },
) {
  if (!istCloudUmgebung()) {
    void stelleLokalenAgentWorkerSicher({ quelle: opts.quelle }).catch(() => undefined)
    return
  }

  const kandidaten = opts.geplanteAuftraege ?? []
  const jetzt = new Date()
  const jetztMs = jetzt.getTime()
  const faellige = (opts.alleAuftraege ?? kandidaten).filter(
    (a) => a.status === 'wartend' && istAuftragFaellig(a, jetzt),
  )
  const laufend = (opts.alleAuftraege ?? []).some((a) => a.status === 'laeuft')
  const haengenderLaufender = (opts.alleAuftraege ?? []).find((a) => {
    if (a.status !== 'laeuft') return false
    const ts = Date.parse(a.aktualisiertAm)
    return Number.isFinite(ts) && jetztMs - ts > STALE_LAEUFT_MS
  })
  const recoverbarerFehler = (opts.alleAuftraege ?? []).find((a) => {
    const ts = Date.parse(a.aktualisiertAm)
    if (!Number.isFinite(ts) || jetztMs - ts <= 2 * 60_000) return false
    if (a.status === 'qa_fehler') {
      return (a.reparaturVersuche ?? 0) < 2 && Boolean(a.fehler && /QA gestoppt — (?:Duel |Earnings )?Script-Critic/i.test(a.fehler))
    }
    if (a.status !== 'fehler' || (a.reparaturVersuche ?? 0) >= 4) return false
    if (istManuellGestoppt(a)) return false
    return Boolean(a.fehler && istTransienterAgentFehler(a.fehler))
  })

  if (inngestConfigured()) {
    const zuSenden = kandidaten.length ? kandidaten : faellige
    if (zuSenden.length > 0) {
      after(async () => {
        try {
          await inngest.send(
            zuSenden.map((a) => ({
              id: `yt-agent-${a.id}-r${a.reparaturVersuche ?? 0}`,
              name: 'youtube-agent/auftrag.ausfuehren' as const,
              data: { auftragId: a.id },
            })),
          )
        } catch (e) {
          console.warn('[youtube/agent] Inngest-Trigger fehlgeschlagen:', e)
        }
      })
    }
    return
  }

  const hatSofortBedarf =
    Boolean(opts.sofortAuftragId) ||
    Boolean(haengenderLaufender) ||
    ((faellige.length > 0 || Boolean(recoverbarerFehler)) && !laufend)
  if (!hatSofortBedarf) return

  const zielId = opts.sofortAuftragId ?? haengenderLaufender?.id ?? faellige[0]?.id ?? recoverbarerFehler?.id ?? null
  const origin = ermittleOrigin(req)
  const secret = process.env.CRON_SECRET?.trim()

  after(async () => {
    try {
      const res = await runWithPrimaeremOwner(() =>
        fuehreCloudAgentZyklusAus({
          zeitBudgetMs: 180_000,
          zielAuftragId: zielId,
          heartbeatMode: 'cloud-cron',
        }),
      )
      if (res.weiterLaufen && res.auftragId && origin) {
        const nextUrl = new URL('/api/youtube/agent/cron', origin)
        nextUrl.searchParams.set('inline', '1')
        nextUrl.searchParams.set('async', '1')
        nextUrl.searchParams.set('chain', '1')
        nextUrl.searchParams.set('auftragId', res.auftragId)
        if (res.leaseOwner) nextUrl.searchParams.set('lease', res.leaseOwner)
        await fetch(nextUrl.toString(), {
          method: 'GET',
          headers: secret ? { Authorization: `Bearer ${secret}` } : {},
          signal: AbortSignal.timeout(12_000),
        }).catch(() => undefined)
      }
    } catch (e) {
      console.warn('[youtube/agent] Cloud after()-Start fehlgeschlagen (5-Min-Cron übernimmt):', e)
    }
  })
}

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    try {
      if (!istCloudUmgebung()) {
        await stelleLokalenAgentWorkerSicher({ quelle: 'api-get' }).catch(() => undefined)
      }
      const [auftraege, heartbeat] = await Promise.all([
        listeAgentAuftraege(),
        leseWorkerHeartbeat(),
      ])
      const automatik = await leseAutomatikStatus(heartbeat)
      if (istCloudUmgebung()) {
        weckeAgentAutomatisch(req, { quelle: 'api-get', alleAuftraege: auftraege })
      }
      return { ok: true as const, auftraege, heartbeat, automatik }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Laden fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    const rohListe = Array.isArray(body.eintraege) ? body.eintraege : [body]
    const woche = typeof body.woche === 'string' ? body.woche.trim() || null : null
    const eintraege: NeuerAgentAuftragEingabe[] = []

    for (const item of rohListe) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      const typ = parseModell(r.typ) ?? 'aktienanalyse'
      const ticker = cleanTicker(r.ticker)
      if (!ticker) continue
      const tickerB = cleanTicker(r.tickerB) || null

      if (typ === 'aktienduell') {
        if (!tickerB) {
          return { ok: false as const, fehler: 'Für ein Aktienduell wird Aktie B (Gegner) benötigt.' }
        }
        if (ticker === tickerB) {
          return { ok: false as const, fehler: 'Aktie A und Aktie B im Aktienduell müssen unterschiedlich sein.' }
        }
      }

      eintraege.push({
        woche: typeof r.woche === 'string' ? r.woche.trim() || woche : woche,
        geplantFuer: typeof r.geplantFuer === 'string' ? r.geplantFuer.trim() : undefined,
        typ,
        ticker,
        isin: typeof r.isin === 'string' ? r.isin.trim().toUpperCase() || null : null,
        firmenname: typeof r.firmenname === 'string' ? r.firmenname.trim().slice(0, 140) || null : null,
        tickerB: typ === 'aktienduell' ? tickerB : null,
        isinB: typ === 'aktienduell' && typeof r.isinB === 'string' ? r.isinB.trim().toUpperCase() || null : null,
        firmennameB:
          typ === 'aktienduell' && typeof r.firmennameB === 'string'
            ? r.firmennameB.trim().slice(0, 140) || null
            : null,
        thema: String(r.thema ?? '').trim().slice(0, 1000),
        hinweise: String(r.hinweise ?? '').trim().slice(0, 2000),
        quartal: typeof r.quartal === 'string' ? r.quartal.trim().slice(0, 40) || null : null,
        startAm: typeof r.startAm === 'string' ? r.startAm.trim() || null : null,
        wochentag: typeof r.wochentag === 'string' ? normalisiereWochentag(r.wochentag) : null,
        uhrzeit: typeof r.uhrzeit === 'string' ? normalisiereUhrzeit(r.uhrzeit) : null,
        zeitzone: typeof r.zeitzone === 'string' ? r.zeitzone.trim() || AGENT_STANDARD_ZEITZONE : AGENT_STANDARD_ZEITZONE,
        privacy: parsePrivacy(r.privacy),
        publishConfig:
          r.publishConfig && typeof r.publishConfig === 'object'
            ? normalisierePublishSettings(r.publishConfig)
            : null,
      })
    }

    if (!eintraege.length) {
      return { ok: false as const, fehler: 'Mindestens ein gültiger Ticker ist erforderlich.' }
    }

    try {
      const auftraege = await legeAgentAuftraegeAn(eintraege)
      const sofortJob = auftraege.find((a) => istAuftragFaellig(a))
      weckeAgentAutomatisch(req, {
        quelle: 'api-post',
        sofortAuftragId: sofortJob?.id ?? null,
        geplanteAuftraege: auftraege,
      })
      return { ok: true as const, auftraege }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Einplanen fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function PATCH(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const id = typeof body.id === 'string' ? body.id.trim() : ''

    try {
      if (body.aktion === 'install_autostart') {
        const res = await installiereWindowsAutostart()
        const heartbeat = await leseWorkerHeartbeat()
        const automatik = await leseAutomatikStatus(heartbeat)
        return { ok: res.ok, meldung: res.meldung, automatik, ...(res.ok ? {} : { fehler: res.meldung }) }
      }

      if (body.aktion === 'remove_autostart') {
        const res = await entferneWindowsAutostart()
        const heartbeat = await leseWorkerHeartbeat()
        const automatik = await leseAutomatikStatus(heartbeat)
        return { ok: res.ok, meldung: res.meldung, automatik, ...(res.ok ? {} : { fehler: res.meldung }) }
      }

      if (!id) return { ok: false as const, fehler: 'id fehlt.' }

      if (body.aktion === 'stop') {
        const auftrag = await stoppeAgentAuftrag(id)
        if (inngestConfigured()) {
          after(async () => {
            try {
              await inngest.send({
                name: 'youtube-agent/auftrag.abbrechen',
                data: { auftragId: id },
              })
            } catch (e) {
              console.warn('[youtube/agent] Inngest-Cancel fehlgeschlagen:', e)
            }
          })
        }
        return { ok: true as const, auftrag }
      }

      if (body.aktion === 'retry') {
        const sofort = body.sofort === true
        const auftrag = await aktualisiereAgentAuftrag(id, {
          status: 'wartend',
          schritt: sofort ? 'Sofortstart angefordert — startet vollautomatisch' : 'Erneut eingereiht — startet vollautomatisch',
          fortschritt: 0,
          reparatur_versuche: 0,
          fehler: null,
          qa_bericht: null,
          analyst_bericht: null,
          gestartet_am: null,
          beendet_am: null,
          ...(sofort ? { start_am: new Date().toISOString() } : {}),
        })
        weckeAgentAutomatisch(req, {
          quelle: 'api-retry',
          sofortAuftragId: istAuftragFaellig(auftrag) ? auftrag.id : null,
          geplanteAuftraege: [auftrag],
        })
        return { ok: true as const, auftrag }
      }

      if (body.aktion === 'start_now') {
        const auftrag = await aktualisiereAgentAuftrag(id, {
          status: 'wartend',
          start_am: new Date().toISOString(),
          geplant_fuer: 'Sofortstart',
          schritt: 'Sofortstart angefordert — startet vollautomatisch',
          fortschritt: 0,
          fehler: null,
          gestartet_am: null,
          beendet_am: null,
        })
        weckeAgentAutomatisch(req, {
          quelle: 'api-start-now',
          sofortAuftragId: auftrag.id,
          geplanteAuftraege: [auftrag],
        })
        return { ok: true as const, auftrag }
      }

      const felder: Parameters<typeof aktualisiereAgentAuftrag>[1] = {}
      if (typeof body.thema === 'string') felder.thema = body.thema.trim().slice(0, 1000)
      if (typeof body.hinweise === 'string') felder.hinweise = body.hinweise.trim().slice(0, 2000)
      if (body.quartal !== undefined) {
        felder.quartal = typeof body.quartal === 'string' ? body.quartal.trim().slice(0, 40) || null : null
      }
      if (body.privacy !== undefined) felder.privacy = parsePrivacy(body.privacy)
      if (body.publishConfig !== undefined) {
        felder.publish_config =
          body.publishConfig && typeof body.publishConfig === 'object'
            ? normalisierePublishSettings(body.publishConfig)
            : null
      }

      if (body.wochentag !== undefined || body.uhrzeit !== undefined || body.startAm !== undefined) {
        const plan = loeseZeitplanFuerEingabe({
          geplantFuer: typeof body.geplantFuer === 'string' ? body.geplantFuer : undefined,
          wochentag: typeof body.wochentag === 'string' ? body.wochentag : undefined,
          uhrzeit: typeof body.uhrzeit === 'string' ? body.uhrzeit : undefined,
          startAm: typeof body.startAm === 'string' ? body.startAm : null,
          zeitzone: typeof body.zeitzone === 'string' ? body.zeitzone : AGENT_STANDARD_ZEITZONE,
        })
        felder.start_am = plan.startAm
        felder.wochentag = plan.wochentag
        felder.uhrzeit = plan.uhrzeit
        felder.zeitzone = plan.zeitzone
        felder.geplant_fuer = plan.geplantFuer
        felder.schritt = plan.schritt
      } else if (typeof body.geplantFuer === 'string') {
        felder.geplant_fuer = body.geplantFuer.trim() || 'Sofort'
      }

      const auftrag = await aktualisiereAgentAuftrag(id, felder)
      return { ok: true as const, auftrag }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Aktualisierung fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function DELETE(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    const id = new URL(req.url).searchParams.get('id')?.trim() || ''
    if (!id) return { ok: false as const, fehler: 'id fehlt.' }
    try {
      await loescheAgentAuftrag(id)
      return { ok: true as const }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Löschen fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
