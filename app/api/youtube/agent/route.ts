/**
 * Wochenplan-Queue für den autonomen YouTube-Produktions-Agenten.
 * GET = Aufträge laden, POST = einplanen (einzeln oder Wochenplan-Batch), PATCH = Retry/Update, DELETE = löschen.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  aktualisiereAgentAuftrag,
  legeAgentAuftraegeAn,
  listeAgentAuftraege,
  loescheAgentAuftrag,
} from '@/lib/youtube/agent/queue-server'
import type { AgentVideoTyp } from '@/lib/youtube/agent/types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const PRIVACY_ERLAUBT: YoutubePrivacy[] = ['private', 'unlisted', 'public']

function parsePrivacy(v: unknown): YoutubePrivacy {
  return PRIVACY_ERLAUBT.includes(v as YoutubePrivacy) ? (v as YoutubePrivacy) : 'private'
}

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    try {
      return { ok: true as const, auftraege: await listeAgentAuftraege() }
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
    const eintraege: {
      woche?: string | null
      geplantFuer: string
      typ: AgentVideoTyp
      ticker: string
      isin?: string | null
      firmenname?: string | null
      thema?: string
      privacy?: YoutubePrivacy
    }[] = []

    for (const item of rohListe) {
      if (!item || typeof item !== 'object') continue
      const r = item as Record<string, unknown>
      const ticker = String(r.ticker ?? '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9.\-]/g, '')
        .slice(0, 20)
      if (!ticker) continue
      const typ: AgentVideoTyp = r.typ === 'short' ? 'short' : 'longform'
      eintraege.push({
        woche: typeof r.woche === 'string' ? r.woche.trim() || woche : woche,
        geplantFuer: String(r.geplantFuer ?? 'Diese Woche').trim() || 'Diese Woche',
        typ,
        ticker,
        isin: typeof r.isin === 'string' ? r.isin.trim().toUpperCase() || null : null,
        firmenname: typeof r.firmenname === 'string' ? r.firmenname.trim().slice(0, 140) || null : null,
        thema: String(r.thema ?? '').trim().slice(0, 1000),
        privacy: parsePrivacy(r.privacy),
      })
    }

    if (!eintraege.length) {
      return { ok: false as const, fehler: 'Mindestens ein gültiger Ticker ist erforderlich.' }
    }

    try {
      const auftraege = await legeAgentAuftraegeAn(eintraege)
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
    if (!id) return { ok: false as const, fehler: 'id fehlt.' }

    try {
      if (body.aktion === 'retry') {
        const auftrag = await aktualisiereAgentAuftrag(id, {
          status: 'wartend',
          schritt: 'Bereit — warte auf Start am PC (npm run youtube:agent)',
          fortschritt: 0,
          fehler: null,
          qa_bericht: null,
          gestartet_am: null,
          beendet_am: null,
        })
        return { ok: true as const, auftrag }
      }
      const felder: Parameters<typeof aktualisiereAgentAuftrag>[1] = {}
      if (typeof body.thema === 'string') felder.thema = body.thema.trim().slice(0, 1000)
      if (typeof body.geplantFuer === 'string') felder.geplant_fuer = body.geplantFuer.trim() || 'Diese Woche'
      if (body.privacy !== undefined) felder.privacy = parsePrivacy(body.privacy)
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
