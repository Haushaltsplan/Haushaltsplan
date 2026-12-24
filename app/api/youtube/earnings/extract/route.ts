/**
 * POST multipart/form-data:
 *   - Spalte 1 (Schätzungen): estimatesFiles[] (Bilder, Text, Excel .xlsx/.csv, PDF) + estimatesText?
 *   - Spalte 2 (Ergebnisse & Call): actualsFiles[] (PDF, Text, Excel .xlsx/.csv, PPTX, Bilder) + actualsText?
 *   - Spalte 3 (Vorquartale optional): priorQuartersFiles[] (PDF, Text, Excel .xlsx/.csv, PPTX, Bilder) + priorQuartersText?
 *   - Frühe Kursreaktion: stockReactionPct?, stockReactionSession?, stockReactionNote?
 *   - Hinweise & Direktiven: tickerHint?, quarterHint?, accountingBasisHint?, excludeGrossMargin?, customNotes?
 *   - Abwärtskompatibel: consensusImage?, consensusText?, pdfs[]?, transcriptFile?, transcriptText?
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { extractQuarterlyEarnings } from '@/lib/youtube/earnings/earnings-extractor-server'
import type { EarningsUploadedFile } from '@/lib/youtube/earnings/earnings-file-parser'
import type { AccountingBasis } from '@/lib/youtube/earnings/earnings-types'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const MAX_SINGLE_FILE_BYTES = 28 * 1024 * 1024

async function readFormFiles(entries: FormDataEntryValue[]): Promise<{ files: EarningsUploadedFile[]; error?: string }> {
  const files: EarningsUploadedFile[] = []
  for (const entry of entries) {
    if (!(entry instanceof File) || entry.size === 0) continue
    if (entry.size > MAX_SINGLE_FILE_BYTES) {
      return { files, error: `Datei "${entry.name}" ist größer als 28 MB.` }
    }
    files.push({
      name: entry.name || 'upload',
      mimeType: entry.type || '',
      buffer: Buffer.from(await entry.arrayBuffer()),
    })
  }
  return { files }
}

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
    const parsedReaction = reactionRaw ? Number(reactionRaw.replace(',', '.').replace('%', '')) : NaN
    const stockReactionPct = Number.isFinite(parsedReaction) ? parsedReaction : null

    const sessionRaw = String(form.get('stockReactionSession') ?? 'After-Hours').trim()
    const stockReactionSession: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close' =
      sessionRaw === 'Pre-Market' || sessionRaw === 'Intraday' || sessionRaw === 'Close'
        ? sessionRaw
        : 'After-Hours'

    const stockReactionNote = String(form.get('stockReactionNote') ?? '').trim()
    const excludeGrossMargin = String(form.get('excludeGrossMargin') ?? '').toLowerCase() === 'true'
    const customNotes = String(form.get('customNotes') ?? '').trim()

    const estimatesText = String(form.get('estimatesText') ?? form.get('consensusText') ?? '')
    let actualsText = String(form.get('actualsText') ?? form.get('transcriptText') ?? '')
    const priorQuartersText = String(form.get('priorQuartersText') ?? '')

    const transcriptFile = form.get('transcriptFile')
    if (transcriptFile instanceof File && transcriptFile.size > 0) {
      const fileText = await transcriptFile.text()
      actualsText = [actualsText.trim(), fileText.trim()].filter(Boolean).join('\n\n')
    }

    const estRead = await readFormFiles([
      ...form.getAll('estimatesFiles'),
      ...(form.get('consensusImage') ? [form.get('consensusImage')!] : []),
    ])
    if (estRead.error) return { ok: false as const, fehler: estRead.error }

    const actRead = await readFormFiles([
      ...form.getAll('actualsFiles'),
      ...form.getAll('pdfs'),
    ])
    if (actRead.error) return { ok: false as const, fehler: actRead.error }

    const priorRead = await readFormFiles([
      ...form.getAll('priorQuartersFiles'),
    ])
    if (priorRead.error) return { ok: false as const, fehler: priorRead.error }

    try {
      const extraction = await extractQuarterlyEarnings({
        tickerHint,
        quarterHint,
        accountingBasisHint,
        stockReactionPct,
        stockReactionSession,
        stockReactionNote,
        excludeGrossMargin,
        customNotes,
        estimatesFiles: estRead.files,
        estimatesText,
        actualsFiles: actRead.files,
        actualsText,
        priorQuartersFiles: priorRead.files,
        priorQuartersText,
      })
      const logoUrl = await findeMoatShortLogo({
        ticker: extraction.ticker,
        firmenname: extraction.companyName,
        isin: null,
        website: null,
        symbolYahoo: extraction.ticker,
      }).catch(() => null)
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
      const safeTicker = (extraction.ticker || 'QE').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 12) || 'QE'
      const projectId = `${safeTicker}-${stamp}`
      return { ok: true as const, projectId, extraction, logoUrl }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Extraktion fehlgeschlagen.' }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
