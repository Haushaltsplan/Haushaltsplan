/**
 * POST multipart/form-data:
 *   - consensusImage?: File (Screenshot aus TIKR/Yahoo Finance)
 *   - consensusText?: string
 *   - pdfs?: File[] (1+ PDFs: Press Release + Investor Deck)
 *   - transcriptFile?: File (.txt)
 *   - transcriptText?: string
 *   - tickerHint?, quarterHint?, accountingBasisHint?, stockReactionPct?, stockReactionSession?
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { extractQuarterlyEarnings } from '@/lib/youtube/earnings/earnings-extractor-server'
import type { AccountingBasis } from '@/lib/youtube/earnings/earnings-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let form: FormData
    try {
      form = await req.formData()
    } catch {
      return { ok: false as const, fehler: 'Ungültige Multipart-Eingabe.' }
    }

    const tickerHint = String(form.get('tickerHint') ?? '').trim()
    const quarterHint = String(form.get('quarterHint') ?? '').trim()
    const accountingRaw = String(form.get('accountingBasisHint') ?? 'Auto').trim()
    const accountingBasisHint: AccountingBasis | 'Auto' =
      accountingRaw === 'GAAP' || accountingRaw === 'Non-GAAP' || accountingRaw === 'Mixed' ? accountingRaw : 'Auto'

    const reactionRaw = String(form.get('stockReactionPct') ?? '').trim()
    const parsedReaction = reactionRaw ? Number(reactionRaw.replace(',', '.')) : NaN
    const stockReactionPct = Number.isFinite(parsedReaction) ? parsedReaction : null

    const sessionRaw = String(form.get('stockReactionSession') ?? 'After-Hours').trim()
    const stockReactionSession: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close' =
      sessionRaw === 'Pre-Market' || sessionRaw === 'Intraday' || sessionRaw === 'Close'
        ? sessionRaw
        : 'After-Hours'

    const consensusText = String(form.get('consensusText') ?? '')
    let transcriptText = String(form.get('transcriptText') ?? '')

    const transcriptFile = form.get('transcriptFile')
    if (transcriptFile instanceof File && transcriptFile.size > 0) {
      const fileText = await transcriptFile.text()
      transcriptText = [transcriptText.trim(), fileText.trim()].filter(Boolean).join('\n\n')
    }

    let consensusImage: { mimeType: string; base64: string; name: string } | null = null
    const imgEntry = form.get('consensusImage')
    if (imgEntry instanceof File && imgEntry.size > 0) {
      if (imgEntry.size > 12 * 1024 * 1024) {
        return { ok: false as const, fehler: 'Der Konsens-Screenshot ist größer als 12 MB.' }
      }
      const buf = Buffer.from(await imgEntry.arrayBuffer())
      consensusImage = {
        mimeType: imgEntry.type || 'image/png',
        base64: buf.toString('base64'),
        name: imgEntry.name || 'consensus-screenshot.png',
      }
    }

    const pdfs: { name: string; buffer: Buffer }[] = []
    for (const entry of form.getAll('pdfs')) {
      if (!(entry instanceof File) || entry.size === 0) continue
      if (entry.size > 25 * 1024 * 1024) {
        return { ok: false as const, fehler: `PDF "${entry.name}" ist größer als 25 MB.` }
      }
      pdfs.push({
        name: entry.name || 'earnings.pdf',
        buffer: Buffer.from(await entry.arrayBuffer()),
      })
    }

    try {
      const extraction = await extractQuarterlyEarnings({
        tickerHint,
        quarterHint,
        accountingBasisHint,
        stockReactionPct,
        stockReactionSession,
        consensusText,
        consensusImage,
        pdfs,
        transcriptText,
      })
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
      const safeTicker = (extraction.ticker || 'QE').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 12) || 'QE'
      const projectId = `${safeTicker}-${stamp}`
      return { ok: true as const, projectId, extraction }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Extraktion fehlgeschlagen.' }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
