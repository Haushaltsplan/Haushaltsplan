/**
 * Universeller Multi-Format-Dateiparser für Quarterly Earnings (Node/Server).
 * Unterstützt Bilder (PNG/JPG/WebP), PDF, Excel (.xlsx), PowerPoint (.pptx inkl. Speaker Notes),
 * CSV/TSV, TXT/MD und HTML — komplett ohne neue npm-Pakete via `fflate` + `pdf-parse`.
 */

import { strFromU8, unzipSync } from 'fflate'
import type { SourceDocumentKind } from '@/lib/youtube/earnings/earnings-types'

export type EarningsUploadedFile = {
  name: string
  mimeType: string
  buffer: Buffer
}

export type ParsedEarningsAttachment = {
  name: string
  column: 'estimates' | 'actuals' | 'prior_quarters'
  sourceKind: SourceDocumentKind
  text: string
  inlineData?: { mimeType: string; data: string; byteLength: number }
  warning?: string
}

const DEFAULT_MAX_CHARS = 95_000
const MAX_INLINE_FILE_BYTES = 13 * 1024 * 1024

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = parseInt(hex, 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = parseInt(dec, 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : ''
    })
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(xml.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

function colLettersToIndex(letters: string): number {
  let idx = 0
  const up = letters.toUpperCase()
  for (let i = 0; i < up.length; i++) {
    const code = up.charCodeAt(i) - 64
    if (code >= 1 && code <= 26) {
      idx = idx * 26 + code
    }
  }
  return Math.max(0, idx - 1)
}

function parseSharedStringsXml(xml: string): string[] {
  const out: string[] = []
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g
  let m: RegExpExecArray | null
  while ((m = siRe.exec(xml)) !== null) {
    const body = m[1]!
    const parts: string[] = []
    const tRe = /<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g
    let tm: RegExpExecArray | null
    while ((tm = tRe.exec(body)) !== null) {
      parts.push(decodeXmlEntities(tm[1]!))
    }
    out.push(parts.join('').replace(/\s+/g, ' ').trim())
  }
  return out
}

function parseWorkbookSheetOrder(
  files: Record<string, Uint8Array>,
): { name: string; path: string }[] {
  const wbBytes = files['xl/workbook.xml']
  const relsBytes = files['xl/_rels/workbook.xml.rels']
  if (wbBytes && relsBytes) {
    const wbXml = strFromU8(wbBytes)
    const relsXml = strFromU8(relsBytes)
    const relMap = new Map<string, string>()
    const relRe = /<Relationship\b([^>]+)\/?>/g
    let rm: RegExpExecArray | null
    while ((rm = relRe.exec(relsXml)) !== null) {
      const attrs = rm[1]!
      const idMatch = attrs.match(/\bId="([^"]+)"/)
      const targetMatch = attrs.match(/\bTarget="([^"]+)"/)
      if (idMatch && targetMatch) {
        let target = targetMatch[1]!.replace(/^\/+/, '')
        if (!target.startsWith('xl/')) target = `xl/${target}`
        relMap.set(idMatch[1]!, target)
      }
    }

    const sheets: { name: string; path: string }[] = []
    const sheetRe = /<sheet\b([^>]+)\/?>/g
    let sm: RegExpExecArray | null
    while ((sm = sheetRe.exec(wbXml)) !== null) {
      const attrs = sm[1]!
      const nameMatch = attrs.match(/\bname="([^"]+)"/)
      const ridMatch = attrs.match(/\br:id="([^"]+)"/)
      const target = ridMatch ? relMap.get(ridMatch[1]!) : undefined
      if (target && files[target]) {
        sheets.push({
          name: nameMatch ? decodeXmlEntities(nameMatch[1]!) : target,
          path: target,
        })
      }
    }
    if (sheets.length) return sheets
  }

  return Object.keys(files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/sheet(\d+)\.xml/i)?.[1] ?? '0', 10)
      const nb = parseInt(b.match(/sheet(\d+)\.xml/i)?.[1] ?? '0', 10)
      return na - nb
    })
    .map((p, idx) => ({ name: `Sheet${idx + 1}`, path: p }))
}

/**
 * Parst ein `.xlsx`-Archiv synchron in lesbare Pipe-Tabellen pro Sheet.
 * Reines JS auf `fflate.unzipSync` (schnell, deterministisch, Unit-testbar).
 */
export function parseXlsxBufferToText(buf: Buffer, maxChars = DEFAULT_MAX_CHARS): string {
  try {
    const files = unzipSync(new Uint8Array(buf))
    const sharedStrings = files['xl/sharedStrings.xml']
      ? parseSharedStringsXml(strFromU8(files['xl/sharedStrings.xml']!))
      : []
    const sheets = parseWorkbookSheetOrder(files)
    const blocks: string[] = []

    for (const sh of sheets) {
      const raw = files[sh.path]
      if (!raw) continue
      const xml = strFromU8(raw)
      const rowsOut: string[] = []
      const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g
      let rowMatch: RegExpExecArray | null

      while ((rowMatch = rowRe.exec(xml)) !== null) {
        const rowBody = rowMatch[1]!
        const cells = new Map<number, string>()
        let maxCol = -1
        const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g
        let cm: RegExpExecArray | null
        let seqCol = 0

        while ((cm = cellRe.exec(rowBody)) !== null) {
          const attrs = cm[1]!
          const inner = cm[2]!
          const refMatch = attrs.match(/\br="([A-Z]+)\d+"/)
          const colIdx = refMatch ? colLettersToIndex(refMatch[1]!) : seqCol
          seqCol = colIdx + 1

          const typeMatch = attrs.match(/\bt="([^"]+)"/)
          const cType = typeMatch ? typeMatch[1]! : 'n'

          let val = ''
          if (cType === 'inlineStr') {
            const tMatch = inner.match(/<is\b[^>]*>([\s\S]*?)<\/is>/)
            val = tMatch ? stripXmlTags(tMatch[1]!) : stripXmlTags(inner)
          } else {
            const vMatch = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)
            const rawV = vMatch ? decodeXmlEntities(vMatch[1]!).trim() : ''
            if (cType === 's') {
              const sIdx = parseInt(rawV, 10)
              val = Number.isFinite(sIdx) ? (sharedStrings[sIdx] ?? '') : rawV
            } else if (cType === 'b') {
              val = rawV === '1' ? 'TRUE' : rawV === '0' ? 'FALSE' : rawV
            } else {
              val = rawV
            }
          }

          val = val.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()
          if (val !== '') {
            cells.set(colIdx, val)
            if (colIdx > maxCol) maxCol = colIdx
          }
        }

        if (maxCol >= 0) {
          const rowArr: string[] = []
          for (let c = 0; c <= Math.min(maxCol, 40); c++) {
            rowArr.push(cells.get(c) ?? '')
          }
          if (rowArr.some(Boolean)) {
            rowsOut.push(rowArr.join(' | '))
          }
        }
      }

      if (rowsOut.length) {
        blocks.push(`### Sheet: ${sh.name}\n${rowsOut.join('\n')}`)
      }
    }

    return blocks.join('\n\n').slice(0, maxChars)
  } catch (e) {
    console.warn('[earnings-file-parser] XLSX-Fehler:', e)
    return ''
  }
}

function extractDrawingTextParagraphs(xml: string): string[] {
  const lines: string[] = []
  const pRe = /<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g
  let pm: RegExpExecArray | null
  while ((pm = pRe.exec(xml)) !== null) {
    const pBody = pm[1]!
    const runs: string[] = []
    const tRe = /<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g
    let tm: RegExpExecArray | null
    while ((tm = tRe.exec(pBody)) !== null) {
      runs.push(decodeXmlEntities(tm[1]!))
    }
    const line = runs.join('').replace(/\s+/g, ' ').trim()
    if (line) lines.push(line)
  }
  return lines
}

function findSlideNotePath(
  files: Record<string, Uint8Array>,
  slidePath: string,
  slideNum: number,
): string | null {
  const slideName = slidePath.split('/').pop()
  if (slideName) {
    const relsPath = `ppt/slides/_rels/${slideName}.rels`
    const relBytes = files[relsPath]
    if (relBytes) {
      const relXml = strFromU8(relBytes)
      const m = relXml.match(/Target="([^"]*notesSlide\d+\.xml)"/i)
      if (m) {
        const normalized = m[1]!.replace(/^\.\.\//, 'ppt/').replace(/^\/+/, '')
        const candidate = normalized.startsWith('ppt/') ? normalized : `ppt/notesSlides/${normalized.split('/').pop()}`
        if (files[candidate]) return candidate
      }
    }
  }
  const fallback = `ppt/notesSlides/notesSlide${slideNum}.xml`
  return files[fallback] ? fallback : null
}

/**
 * Parst ein `.pptx`-Archiv in nummerierte Folien inkl. Speaker Notes (`[Speaker Notes]`).
 */
export function parsePptxBufferToText(buf: Buffer, maxChars = DEFAULT_MAX_CHARS): string {
  try {
    const files = unzipSync(new Uint8Array(buf))
    const slidePaths = Object.keys(files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10)
        const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10)
        return na - nb
      })

    const slidesOut: string[] = []
    for (const sp of slidePaths) {
      const num = parseInt(sp.match(/slide(\d+)\.xml/i)?.[1] ?? '0', 10)
      const slideLines = extractDrawingTextParagraphs(strFromU8(files[sp]!))
      const notePath = findSlideNotePath(files, sp, num)
      const noteLines = notePath ? extractDrawingTextParagraphs(strFromU8(files[notePath]!)) : []

      const parts: string[] = []
      if (slideLines.length) parts.push(slideLines.join('\n'))
      if (noteLines.length) parts.push(`[Speaker Notes] ${noteLines.join(' ')}`)
      if (parts.length) {
        slidesOut.push(`--- Slide ${num} ---\n${parts.join('\n')}`)
      }
    }

    return slidesOut.join('\n\n').slice(0, maxChars)
  } catch (e) {
    console.warn('[earnings-file-parser] PPTX-Fehler:', e)
    return ''
  }
}

async function pdfBufferToText(buf: Buffer): Promise<string> {
  try {
    const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default
    const data = await pdfParse(buf)
    return (data.text || '').replace(/\s+/g, ' ').trim()
  } catch (e) {
    console.warn('[earnings-file-parser] PDF-Parse-Fehler:', e)
    return ''
  }
}

function stripHtmlToText(raw: string): string {
  return decodeXmlEntities(
    raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<\/(?:tr|p|div|li|h[1-6]|br)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function parseEarningsFile(
  file: EarningsUploadedFile,
  column: 'estimates' | 'actuals' | 'prior_quarters',
): Promise<ParsedEarningsAttachment> {
  const name = file.name || 'upload'
  const ext = name.toLowerCase().split('.').pop() ?? ''
  const mime = (file.mimeType || '').toLowerCase()

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
    const safeMime = mime.startsWith('image/')
      ? mime
      : ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/jpeg'
    const fits = file.buffer.byteLength <= MAX_INLINE_FILE_BYTES
    return {
      name,
      column,
      sourceKind: 'screenshot',
      text: '',
      inlineData: fits
        ? { mimeType: safeMime, data: file.buffer.toString('base64'), byteLength: file.buffer.byteLength }
        : undefined,
      warning: fits ? undefined : `Bild "${name}" überschreitet 13 MB und konnte nicht inline übergeben werden.`,
    }
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    const text = (await pdfBufferToText(file.buffer)).slice(0, DEFAULT_MAX_CHARS)
    const fits = file.buffer.byteLength <= MAX_INLINE_FILE_BYTES
    return {
      name,
      column,
      sourceKind: 'pdf',
      text,
      inlineData: fits
        ? { mimeType: 'application/pdf', data: file.buffer.toString('base64'), byteLength: file.buffer.byteLength }
        : undefined,
      warning: !text && !fits ? `PDF "${name}" enthält keinen lesbaren Text und ist zu groß für Direkt-Upload.` : undefined,
    }
  }

  if (ext === 'xlsx' || mime.includes('spreadsheetml')) {
    const text = parseXlsxBufferToText(file.buffer)
    return {
      name,
      column,
      sourceKind: 'excel',
      text,
      warning: text ? undefined : `Excel "${name}" enthielt keine auslesbaren Zellen.`,
    }
  }

  if (ext === 'pptx' || mime.includes('presentationml')) {
    const text = parsePptxBufferToText(file.buffer)
    return {
      name,
      column,
      sourceKind: 'pptx',
      text,
      warning: text ? undefined : `Präsentation "${name}" enthielt keinen auslesbaren Folientext.`,
    }
  }

  if (ext === 'xls' || ext === 'ppt') {
    return {
      name,
      column,
      sourceKind: ext === 'xls' ? 'excel' : 'pptx',
      text: '',
      warning: `Legacy-Format ".${ext}" (${name}) wird nicht direkt unterstützt — bitte als .${ext}x oder .pdf speichern.`,
    }
  }

  if (ext === 'html' || ext === 'htm' || mime.includes('text/html')) {
    const text = stripHtmlToText(file.buffer.toString('utf8')).slice(0, DEFAULT_MAX_CHARS)
    return {
      name,
      column,
      sourceKind: (column === 'actuals' || column === 'prior_quarters') && /transcript|call/i.test(name) ? 'transcript' : 'user_text',
      text,
    }
  }

  const rawText = file.buffer.toString('utf8').replace(/\r\n/g, '\n').trim().slice(0, DEFAULT_MAX_CHARS)
  const isCsv = ext === 'csv' || ext === 'tsv' || mime.includes('csv')
  const isTranscriptName = (column === 'actuals' || column === 'prior_quarters') && /transcript|call|q&a|remarks/i.test(name)
  return {
    name,
    column,
    sourceKind: isCsv ? 'excel' : isTranscriptName ? 'transcript' : 'user_text',
    text: rawText,
  }
}

/**
 * Verhindert teure Doppel-Tokenisierung in Gemini:
 * - Screenshots benötigen immer `inlineData`.
 * - PDFs werden NUR als `inlineData` angehängt, wenn zu wenig Text (< 800 Zeichen) extrahiert wurde (Scan-PDF).
 *   Text-PDFs werden ausschließlich als Text übergeben -> spart ~80-90% Input-Tokens & vermeidet >200k-Tier!
 */
export function brauchtPdfInlineDaten(att: {
  sourceKind: string
  text: string
  inlineData?: { byteLength: number } | null
}): boolean {
  if (!att.inlineData) return false
  if (att.sourceKind === 'screenshot') return true
  if (att.sourceKind === 'pdf') return att.text.trim().length < 800
  return true
}
