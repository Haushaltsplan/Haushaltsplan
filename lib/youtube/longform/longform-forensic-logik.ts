/**
 * Deterministische Verifizierung, Word-Sync & Prompt-Formatierung für Forensic-Analyst-Insights.
 *
 * Kein `server-only` — wird im Next.js-Server, in Remotion-Komponenten und in Unit-Tests genutzt.
 */
import { zahlenImText } from './longform-format'
import { normToken, type WortZeit } from './longform-sync'
import type {
  LongformAbschnittId,
  LongformAccountingInsight,
  LongformFaktenblatt,
  LongformForensicInsights,
  LongformSegmentInsight,
  LongformSegmente,
  LongformThesisInsight,
} from './longform-types'

function normVergleich(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

function normAlnum(raw: string): string {
  return normVergleich(raw)
    .replace(/[^a-z0-9äöüß%$€£.,+\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function wortAnzahl(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length
}

/**
 * Striktes Grounding: Prüft, ob das `sourceEvidence`-Zitat wörtlich im gescrapten
 * Quartals-/Earnings-Call-Quelltext vorkommt (nach Whitespace-/Anführungszeichen-Normalisierung).
 */
export function verifiziereSourceEvidence(evidence: string, quellenText: string): boolean {
  const normEv = normVergleich(evidence)
  const normSrc = normVergleich(quellenText)
  if (!normSrc || normEv.length < 16) return false
  if (normEv.split(/\s+/).filter(Boolean).length < 3) return false
  if (normSrc.includes(normEv)) return true

  const alnumEv = normAlnum(evidence)
  const alnumSrc = normAlnum(quellenText)
  if (alnumEv.length >= 18 && alnumSrc.includes(alnumEv)) return true
  return false
}

const DE_MULTIPLIER: { re: RegExp; factor: number }[] = [
  { re: /(\d+(?:[.,]\d+)?)\s*(?:bio\.?|billionen)\b/gi, factor: 1e12 },
  { re: /(\d+(?:[.,]\d+)?)\s*(?:mrd\.?|milliarden?)\b/gi, factor: 1e9 },
  { re: /(\d+(?:[.,]\d+)?)\s*(?:mio\.?|millionen?)\b/gi, factor: 1e6 },
  { re: /(\d+(?:[.,]\d+)?)\s*(?:tsd\.?|tausend)\b/gi, factor: 1e3 },
]

const ZAHLENWOERTER: Record<string, number> = {
  zero: 0,
  null: 0,
  one: 1,
  ein: 1,
  eine: 1,
  einen: 1,
  two: 2,
  zwei: 2,
  three: 3,
  drei: 3,
  four: 4,
  vier: 4,
  five: 5,
  fünf: 5,
  fuenf: 5,
  six: 6,
  sechs: 6,
  seven: 7,
  sieben: 7,
  eight: 8,
  acht: 8,
  nine: 9,
  neun: 9,
  ten: 10,
  zehn: 10,
  eleven: 11,
  elf: 11,
  twelve: 12,
  zwölf: 12,
  zwoelf: 12,
}

function sammleAlleZahlenWerte(text: string): number[] {
  const out: number[] = []
  if (!text) return out

  // Englische Zahlen (inkl. Komma-Tausendertrennzeichen und K/M/B/T/million/billion)
  for (const z of zahlenImText(text)) {
    out.push(z.wert)
  }

  // Deutsche Dezimalzahlen ("2,1 %", "17,9") -> in Punktnotation umwandeln
  const punktText = text.replace(/(\d+),(\d{1,3})(?!\d)/g, '$1.$2')
  for (const z of zahlenImText(punktText)) {
    out.push(z.wert)
  }

  // Deutsche Einheiten-Abkürzungen ("205 Mrd.", "12,4 Mio.")
  for (const { re, factor } of DE_MULTIPLIER) {
    for (const m of text.matchAll(re)) {
      const base = Number(m[1]!.replace(',', '.'))
      if (Number.isFinite(base)) {
        out.push(base * factor)
        out.push(base)
      }
    }
  }

  // Ausgeschriebene kleine Zahlenwörter (z. B. "three-year" -> 3)
  for (const m of text.toLowerCase().matchAll(/\b([a-zäöü]+)\b/g)) {
    const val = ZAHLENWOERTER[m[1]!]
    if (val !== undefined) out.push(val)
  }

  return out
}

function istNaheWert(a: number, b: number): boolean {
  const x = Math.abs(a)
  const y = Math.abs(b)
  if (x === y) return true
  if (y === 0) return x < 0.05
  const rel = Math.abs(x - y) / y
  return rel <= 0.025 || Math.abs(x - y) <= 0.6
}

/**
 * Prüft, ob jede im Insight-Text genannte Zahl (ausgenommen Kalenderjahre)
 * durch das `sourceEvidence`-Zitat oder die verifizierten Faktenblatt-Daten gedeckt ist.
 */
export function zahlenImTextBelegt(text: string, quellenUndFaktenText: string): boolean {
  const zahlen = zahlenImText(text)
  if (zahlen.length === 0) return true
  const erlaubte = sammleAlleZahlenWerte(quellenUndFaktenText)

  for (const z of zahlen) {
    // Reine Kalenderjahre (1990–2099) gelten als Zeitangabe, nicht als berechnete Kennzahl
    if (z.einheit === 'zahl' && Number.isInteger(z.wert) && z.wert >= 1990 && z.wert <= 2099) continue
    if (erlaubte.some((v) => istNaheWert(z.wert, v))) continue
    return false
  }
  return true
}

/**
 * Ordnet den vom LLM gelieferten Segmentnamen exakt einem bekannten Segment
 * aus `faktenblatt.segmente` zu. Liefert den kanonischen Segmentnamen oder `null`.
 */
export function passtSegmentName(insightSegment: string, segmente: LongformSegmente | null | undefined): string | null {
  const eintraege = segmente?.eintraege ?? []
  if (!eintraege.length || !insightSegment?.trim()) return null

  const zielNorm = normVergleich(insightSegment)
  const exakte = eintraege.find((e) => normVergleich(e.name) === zielNorm)
  if (exakte) return exakte.name

  const zielTokens = insightSegment
    .split(/[^a-zA-Z0-9]+/)
    .map(normToken)
    .filter((t) => t.length >= 2)
  if (!zielTokens.length) return null

  let bester: { name: string; score: number } | null = null
  for (const e of eintraege) {
    const segNorm = normVergleich(e.name)
    if (segNorm.includes(zielNorm) || zielNorm.includes(segNorm)) {
      return e.name
    }
    const segTokens = e.name
      .split(/[^a-zA-Z0-9]+/)
      .map(normToken)
      .filter((t) => t.length >= 2)
    const overlap = zielTokens.filter((t) => segTokens.includes(t)).length
    if (overlap > 0 && (!bester || overlap > bester.score)) {
      bester = { name: e.name, score: overlap }
    }
  }
  return bester ? bester.name : null
}

function asNonEmptyString(v: unknown, maxLen: number): string | null {
  if (typeof v !== 'string') return null
  const clean = v.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1).trim()}…` : clean
}

function baueFaktenVergleichsText(fb: LongformFaktenblatt): string {
  const teile: string[] = []
  for (const f of fb.fakten) teile.push(`${f.label}: ${f.text} (${f.wert ?? ''})`)
  for (const s of fb.segmente?.eintraege ?? []) teile.push(`${s.name} ${s.anteilPct}%`)
  for (const r of fb.reihen) {
    for (const l of r.linien) {
      for (const w of l.punkte) teile.push(`${r.label} ${l.label} ${w.jahr}: ${w.wert}`)
    }
  }
  return teile.join('\n')
}

function validiereThesis(
  raw: unknown,
  quellenText: string,
  faktenText: string,
): LongformThesisInsight | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const headlineMetric = asNonEmptyString(r.headlineMetric, 64)
  const detailText = asNonEmptyString(r.detailText, 220)
  const voiceoverFact = asNonEmptyString(r.voiceoverFact, 320)
  const sourceEvidence = asNonEmptyString(r.sourceEvidence, 800)
  const sourceLabel = asNonEmptyString(r.sourceLabel, 80) ?? 'SEC / Earnings Call'
  if (!headlineMetric || !detailText || !voiceoverFact || !sourceEvidence) return null
  if (wortAnzahl(headlineMetric) > 8) return null
  if (!verifiziereSourceEvidence(sourceEvidence, quellenText)) return null
  const belegBasis = `${sourceEvidence}\n${faktenText}`
  if (
    !zahlenImTextBelegt(headlineMetric, belegBasis) ||
    !zahlenImTextBelegt(detailText, belegBasis) ||
    !zahlenImTextBelegt(voiceoverFact, belegBasis)
  ) {
    return null
  }
  return { headlineMetric, detailText, voiceoverFact, sourceEvidence, sourceLabel }
}

/**
 * Validiert das komplette Forensic-JSON unabhängig pro Insight:
 * Fehlt für einen Insight ein wörtlicher Quellenbeleg oder enthält er unbelegte Zahlen,
 * wird nur dieser Insight verworfen (`null`), sodass für ihn der Standard-Text genutzt wird.
 */
export function validiereForensicInsights(
  raw: unknown,
  opts: { quellenText: string; faktenblatt: LongformFaktenblatt; extractedAt?: string },
): LongformForensicInsights | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const { quellenText, faktenblatt } = opts
  const faktenText = baueFaktenVergleichsText(faktenblatt)

  let segmentInsight: LongformSegmentInsight | null = null
  if (o.segmentInsight && typeof o.segmentInsight === 'object') {
    const s = o.segmentInsight as Record<string, unknown>
    const segRaw = asNonEmptyString(s.segmentName, 120)
    const dir = s.direction === 'gegenwind' || s.direction === 'rueckenwind' ? s.direction : null
    const calloutText = asNonEmptyString(s.calloutText, 120)
    const voiceoverFact = asNonEmptyString(s.voiceoverFact, 320)
    const sourceEvidence = asNonEmptyString(s.sourceEvidence, 800)
    const sourceLabel = asNonEmptyString(s.sourceLabel, 80) ?? 'SEC / Earnings Call'
    const kanonSegment = segRaw ? passtSegmentName(segRaw, faktenblatt.segmente) : null
    const belegBasis = `${sourceEvidence ?? ''}\n${faktenText}`

    if (
      kanonSegment &&
      dir &&
      calloutText &&
      wortAnzahl(calloutText) <= 15 &&
      voiceoverFact &&
      sourceEvidence &&
      verifiziereSourceEvidence(sourceEvidence, quellenText) &&
      zahlenImTextBelegt(calloutText, belegBasis) &&
      zahlenImTextBelegt(voiceoverFact, belegBasis)
    ) {
      segmentInsight = {
        segmentName: kanonSegment,
        direction: dir,
        calloutText,
        voiceoverFact,
        sourceEvidence,
        sourceLabel,
      }
    }
  }

  let accountingInsight: LongformAccountingInsight | null = null
  if (o.accountingInsight && typeof o.accountingInsight === 'object') {
    const a = o.accountingInsight as Record<string, unknown>
    const kapitel = a.kapitel === 'zahlen' || a.kapitel === 'bewertung' ? a.kapitel : null
    const targetReihe = asNonEmptyString(a.targetReihe, 60)?.toLowerCase() ?? null
    const pillText = asNonEmptyString(a.pillText, 100)
    const voiceoverFact = asNonEmptyString(a.voiceoverFact, 320)
    const sourceEvidence = asNonEmptyString(a.sourceEvidence, 800)
    const sourceLabel = asNonEmptyString(a.sourceLabel, 80) ?? 'SEC / Earnings Call'
    const triggerKeywords = Array.isArray(a.triggerKeywords)
      ? a.triggerKeywords
          .filter((k): k is string => typeof k === 'string')
          .map((k) => k.trim().toLowerCase())
          .filter((k) => k.length >= 3)
          .slice(0, 8)
      : []
    const belegBasis = `${sourceEvidence ?? ''}\n${faktenText}`

    if (
      kapitel &&
      targetReihe &&
      pillText &&
      wortAnzahl(pillText) <= 12 &&
      voiceoverFact &&
      sourceEvidence &&
      triggerKeywords.length > 0 &&
      verifiziereSourceEvidence(sourceEvidence, quellenText) &&
      zahlenImTextBelegt(pillText, belegBasis) &&
      zahlenImTextBelegt(voiceoverFact, belegBasis)
    ) {
      accountingInsight = {
        kapitel,
        targetReihe,
        triggerKeywords,
        pillText: pillText.toUpperCase(),
        voiceoverFact,
        sourceEvidence,
        sourceLabel,
      }
    }
  }

  const bullInsight = validiereThesis(o.bullInsight, quellenText, faktenText)
  const riskInsight = validiereThesis(o.riskInsight, quellenText, faktenText)

  if (!segmentInsight && !accountingInsight && !bullInsight && !riskInsight) return null

  return {
    extractedAt: opts.extractedAt ?? new Date().toISOString(),
    segmentInsight,
    accountingInsight,
    bullInsight,
    riskInsight,
  }
}

/**
 * Findet den exakten absoluten Trigger-Frame für ein Badge/Callout über Wort-Timestamps.
 * Fällt bei Bedarf auf den Satzstart oder einen definierten Fallback-Frame zurück.
 */
export function ermittleForensicTriggerFrame(opts: {
  saetze: { from: number; text: string; woerter?: WortZeit[] }[]
  keywords: string[]
  fallbackFrame?: number | null
}): number | null {
  const { saetze, keywords, fallbackFrame = null } = opts
  const normKeywords = keywords
    .map((k) => normVergleich(k))
    .filter((k) => k.length >= 3)

  if (normKeywords.length > 0) {
    // 1. Wort-genauer Timestamp-Match
    for (const s of saetze) {
      if (s.woerter && s.woerter.length > 0) {
        const wTokens = s.woerter.flatMap((w) =>
          w.text
            .split(/[-–—/]+/)
            .map((part) => ({ from: w.from, norm: normToken(part) }))
            .filter((t) => Boolean(t.norm)),
        )
        for (const kw of normKeywords) {
          const kwTokens = kw
            .split(/[^a-z0-9]+/)
            .map(normToken)
            .filter(Boolean)
          if (kwTokens.length === 0) continue

          if (kwTokens.length === 1) {
            const target = kwTokens[0]!
            const hit = wTokens.find((wt) => wt.norm === target || (target.length >= 5 && wt.norm.startsWith(target)))
            if (hit) return hit.from
          } else {
            for (let i = 0; i <= wTokens.length - kwTokens.length; i++) {
              const match = kwTokens.every((kt, j) => wTokens[i + j]!.norm === kt)
              if (match) return wTokens[i]!.from
            }
          }
        }
      }

      // 2. Satz-Text-Match als Fallback (z. B. ohne Word-Timings)
      const satzNorm = normVergleich(s.text)
      if (normKeywords.some((kw) => satzNorm.includes(kw))) {
        return s.from
      }
    }
  }

  return fallbackFrame
}

/**
 * Liefert alle verifizierten Text-Strings aus `forensicInsights`, damit `longform-pruefung.ts`
 * Zahlen aus belegten Filing-/Call-Insights im Skript nicht als „unbelegt“ beanstandet.
 */
export function forensicZahlenTexte(insights: LongformForensicInsights | null | undefined): string[] {
  if (!insights) return []
  const out: string[] = []
  for (const entry of [insights.segmentInsight, insights.accountingInsight, insights.bullInsight, insights.riskInsight]) {
    if (!entry) continue
    out.push(entry.voiceoverFact, entry.sourceEvidence)
    if ('calloutText' in entry) out.push(entry.calloutText)
    if ('pillText' in entry) out.push(entry.pillText)
    if ('headlineMetric' in entry) out.push(entry.headlineMetric, entry.detailText)
  }
  return out
}

/**
 * Formatiert den kapitelbezogenen Forensic-Insight für den Gemini-Skript-Prompt.
 * Erzwingt konstante Videolänge: generische Füllsätze ersetzen statt neue Sätze anzuhängen.
 */
export function formatiereForensicFuerPrompt(
  insights: LongformForensicInsights | null | undefined,
  abschnitt: LongformAbschnittId,
): string {
  if (!insights) return ''

  if (abschnitt === 'geschaeft' && insights.segmentInsight) {
    const s = insights.segmentInsight
    return [
      `VERIFIED FILING / EARNINGS CALL INSIGHT (Chapter 2 — Segments, source: ${s.sourceLabel}):`,
      `- Affected segment: "${s.segmentName}" (${s.direction === 'gegenwind' ? 'headwind' : 'tailwind'}).`,
      `- Replace ONE generic segment filler sentence with this exact factual insight: "${s.voiceoverFact}"`,
      `- Keep spoken length identical (~260 words total); mention the exact segment name "${s.segmentName}" cleanly in that sentence so the on-screen callout syncs.`,
    ].join('\n')
  }

  if ((abschnitt === 'zahlen' || abschnitt === 'bewertung') && insights.accountingInsight?.kapitel === abschnitt) {
    const a = insights.accountingInsight
    return [
      `VERIFIED ACCOUNTING / FILING REALITY CHECK (source: ${a.sourceLabel}):`,
      `- Relevant metric / series: ${a.targetReihe}.`,
      `- Replace ONE generic commentary filler sentence while discussing that metric with this verified fact: "${a.voiceoverFact}"`,
      `- Use at least one of these exact keywords in that sentence so the on-screen GAAP note pill activates cleanly: ${a.triggerKeywords.slice(0, 4).join(', ')}.`,
      `- Do NOT add extra sentences or length.`,
    ].join('\n')
  }

  if ((abschnitt === 'fazit' || abschnitt === 'risiken') && (insights.bullInsight || insights.riskInsight)) {
    const lines = ['VERIFIED FILING & ANALYST Q&A INSIGHTS (Chapter 7 — Bull Case vs. Key Risks):']
    if (insights.bullInsight) {
      lines.push(
        `- BULL CASE lever (${insights.bullInsight.sourceLabel} · ${insights.bullInsight.headlineMetric}): Replace one generic moat/quality praise sentence with: "${insights.bullInsight.voiceoverFact}"`,
      )
    }
    if (insights.riskInsight) {
      lines.push(
        `- KEY RISK (${insights.riskInsight.sourceLabel} · ${insights.riskInsight.headlineMetric}): Replace one generic risk sentence with: "${insights.riskInsight.voiceoverFact}"`,
      )
    }
    lines.push('- Keep total Chapter 7 word count unchanged (~330 words); integrate cleanly without adding scenes or padding.')
    return lines.join('\n')
  }

  return ''
}
