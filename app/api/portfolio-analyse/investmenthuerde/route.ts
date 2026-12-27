/**
 * GET  ?ticker=…&fingerprint=… — Cache laden
 * POST { ticker, fingerprint, basis, beschreibung?, erzwingen? } — Free-Tier-KI-Kommentare erzeugen
 */
import { NextResponse } from 'next/server'
import type { InvestmentHuerdeModell } from '@/lib/portfolio-analyse/investmenthuerde'
import {
  generiereInvestmenthuerdeKi,
  ladeInvestmenthuerdeKiCache,
} from '@/lib/portfolio-analyse/investmenthuerde-ki-server'
import { jsonMitOwner } from '@/lib/request-owner'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 90

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    const sp = new URL(req.url).searchParams
    const ticker = (sp.get('ticker') || '').trim().toUpperCase()
    const fingerprint = (sp.get('fingerprint') || '').trim()
    if (!ticker || !fingerprint) return { ok: false as const, fehler: 'ticker oder fingerprint fehlt' }
    const bewertung = await ladeInvestmenthuerdeKiCache(ticker, fingerprint)
    return { ok: true as const, bewertung }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out)
}

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    const ticker = String(body.ticker ?? '').trim().toUpperCase()
    const fingerprint = String(body.fingerprint ?? '').trim()
    if (!ticker || !fingerprint) return { ok: false as const, fehler: 'ticker oder fingerprint fehlt' }

    const erzwingen = body.erzwingen === true
    if (!erzwingen) {
      const cached = await ladeInvestmenthuerdeKiCache(ticker, fingerprint)
      if (cached) return { ok: true as const, bewertung: cached, ausCache: true }
    }

    const basis = body.basis as InvestmentHuerdeModell | undefined
    if (!basis || typeof basis !== 'object' || !Array.isArray(basis.punkte) || basis.punkte.length !== 7) {
      return { ok: false as const, fehler: 'Checklisten-Basis fehlt oder unvollständig.' }
    }

    const beschreibung = typeof body.beschreibung === 'string' ? body.beschreibung.slice(0, 1200) : null

    try {
      const bewertung = await generiereInvestmenthuerdeKi({
        basis: {
          ...basis,
          ticker,
          datenFingerprint: fingerprint,
        },
        beschreibung,
      })
      return { ok: true as const, bewertung, ausCache: false }
    } catch (e) {
      return {
        ok: false as const,
        fehler: e instanceof Error ? e.message : 'Investmenthürde-KI fehlgeschlagen',
      }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out)
}
