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
  LongformCatalystInsight,
  LongformFaktenblatt,
  LongformForensicInsights,
  LongformRenditeSpanne5J,
  LongformSegmentInsight,
  LongformSegmente,
  LongformThesisGuardrails,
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

/**
 * Bereinigt SEC-HTML-Entitäten (z. B. `&#8220;`, `&#8217;`, `&#160;`) und whitespace,
 * damit sowohl Prompts als auch `verifiziereSourceEvidence` saubere Klartext-Zitate verarbeiten.
 */
export function bereinigeSecTextFuerForensik(raw: string): string {
  return String(raw || '')
    .replace(/&#(?:8220|8221|34);|&(?:ldquo|rdquo|quot);/gi, '"')
    .replace(/&#(?:8216|8217|39);|&(?:lsquo|rsquo|apos);/gi, "'")
    .replace(/&#(?:8211|8212|45);|&(?:ndash|mdash);/gi, '-')
    .replace(/&#(?:160|8201|8202|8203);|&nbsp;/gi, ' ')
    .replace(/&amp;|&#38;/gi, '&')
    .replace(/&lt;|&#60;/gi, '<')
    .replace(/&gt;|&#62;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Extrahiert gezielt strukturelle & forensische Kernabschnitte aus langen 10-Q/10-K-Volltexten
 * (Spin-offs, Discontinued Operations, Segment-Umgliederungen, Akquisitionen, Abschreibungen, Backlog).
 * Gewichtet erzählerische Notes/MD&A deutlich höher als wiederholte Tabellen-Zeilenköpfe.
 */
export function extrahiereStrukturAuszug(volltext: string, maxZeichen = 10_000): string {
  const clean = bereinigeSecTextFuerForensik(volltext)
  if (!clean) return ''
  if (clean.length <= maxZeichen) return clean

  const tier1Re =
    /\b(spin[- ]?offs?|spinoffs?|discontinued operations?|separation|separated|divestitures?|divested|distribution of \d+%|reportable segments?|segment realignment|publicly-traded)\b/gi
  const tier2Re =
    /\b(acquisitions?|mergers?|goodwill|impairments?|restructuring|depreciation|non-operating|stock-based compensation|backlog|remaining performance obligations?)\b/gi
  const prosaVerbenRe =
    /\b(became effective|was achieved|completed|distributed|announced|reclassified|excluded from|consist of|effective as of|driven by|primarily due to|reflects|entered into|following the)\b/gi
  const tabellenKopfRe =
    /\b(See accompanying notes|Condensed Consolidated|Weighted-average number of|Current assets of discontinued|Non-current assets of discontinued|Current liabilities of discontinued|Cash flows from)\b/gi

  const roheFenster: { start: number; end: number }[] = []
  for (const re of [tier1Re, tier2Re]) {
    let count = 0
    for (const m of clean.matchAll(re)) {
      const idx = m.index ?? 0
      roheFenster.push({
        start: Math.max(0, idx - 160),
        end: Math.min(clean.length, idx + 640),
      })
      count += 1
      if (roheFenster.length >= 1600 || count >= 900) break
    }
  }

  if (roheFenster.length === 0) return clean.slice(0, maxZeichen)

  // Überlappende oder eng benachbarte Fenster (<= 100 Zeichen Abstand) bis max. 1.400 Zeichen je Passage verschmelzen,
  // damit endlose Tabellen-Abschnitte nicht eine einzelne Riesen-Passage mit den folgenden Notes bilden.
  const MAX_PASSAGE_LEN = 1400
  roheFenster.sort((a, b) => a.start - b.start)
  const passagen: { start: number; end: number }[] = []
  for (const f of roheFenster) {
    const prev = passagen[passagen.length - 1]
    if (prev && f.start <= prev.end + 100 && Math.max(prev.end, f.end) - prev.start <= MAX_PASSAGE_LEN) {
      prev.end = Math.max(prev.end, f.end)
    } else {
      passagen.push({ start: f.start, end: Math.min(f.end, f.start + MAX_PASSAGE_LEN) })
    }
  }

  // Jede Passage nach erzählerischer/analytischer Dichte bewerten
  const bewertet = passagen.map((p) => {
    const text = clean.slice(p.start, p.end)
    const t1 = new Set([...text.matchAll(tier1Re)].map((m) => m[0]!.toLowerCase())).size
    const t2 = new Set([...text.matchAll(tier2Re)].map((m) => m[0]!.toLowerCase())).size
    const satzgrenzen = [...text.matchAll(/\.\s+[A-Z]/g)].length
    const hatProsa = prosaVerbenRe.test(text)
    const istTabellenZeile = tabellenKopfRe.test(text)

    let score = t1 * 30 + t2 * 12
    if (hatProsa && satzgrenzen >= 2) score += 45
    if (satzgrenzen < 2 || istTabellenZeile) score -= 40
    return { ...p, score }
  })

  bewertet.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.start - b.start))

  const gewaehlt: { start: number; end: number }[] = []
  let gesamt = 0
  for (const p of bewertet) {
    if (gesamt >= maxZeichen) break
    const laenge = p.end - p.start
    if (gesamt + laenge > maxZeichen) {
      const rest = maxZeichen - gesamt
      if (rest >= 260) {
        gewaehlt.push({ start: p.start, end: p.start + rest })
        gesamt += rest
      }
      continue
    }
    gewaehlt.push({ start: p.start, end: p.end })
    gesamt += laenge
  }

  const auszug = gewaehlt
    .sort((a, b) => a.start - b.start)
    .map((g) => clean.slice(g.start, g.end).trim())
    .filter(Boolean)
    .join(' … ')

  if (auszug.length < 400) return clean.slice(0, maxZeichen)
  return auszug.slice(0, maxZeichen)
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

function validiereGuardrails(
  raw: unknown,
  quellenText: string,
  faktenText: string,
): LongformThesisGuardrails | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const holdsRaw = Array.isArray(r.holdsIf) ? r.holdsIf : []
  const exitRaw = Array.isArray(r.exitIf) ? r.exitIf : []
  const holds = holdsRaw.map((x) => asNonEmptyString(x, 110)).filter((x): x is string => Boolean(x))
  const exits = exitRaw.map((x) => asNonEmptyString(x, 110)).filter((x): x is string => Boolean(x))
  const holdsVoiceover = asNonEmptyString(r.holdsVoiceover, 280)
  const exitVoiceover = asNonEmptyString(r.exitVoiceover, 280)
  const sourceEvidence = asNonEmptyString(r.sourceEvidence, 800)
  const sourceLabel = asNonEmptyString(r.sourceLabel, 80) ?? 'SEC / Earnings Call'

  if (holds.length < 2 || exits.length < 2 || !holdsVoiceover || !exitVoiceover || !sourceEvidence) return null
  if (holds.slice(0, 2).some((s) => wortAnzahl(s) > 12) || exits.slice(0, 2).some((s) => wortAnzahl(s) > 12)) {
    return null
  }
  if (!verifiziereSourceEvidence(sourceEvidence, quellenText)) return null
  const belegBasis = `${sourceEvidence}\n${faktenText}`
  if (
    !zahlenImTextBelegt(holds[0]!, belegBasis) ||
    !zahlenImTextBelegt(holds[1]!, belegBasis) ||
    !zahlenImTextBelegt(exits[0]!, belegBasis) ||
    !zahlenImTextBelegt(exits[1]!, belegBasis) ||
    !zahlenImTextBelegt(holdsVoiceover, belegBasis) ||
    !zahlenImTextBelegt(exitVoiceover, belegBasis)
  ) {
    return null
  }

  return {
    holdsIf: [holds[0]!, holds[1]!],
    exitIf: [exits[0]!, exits[1]!],
    holdsVoiceover,
    exitVoiceover,
    sourceEvidence,
    sourceLabel,
  }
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
  const thesisGuardrails = validiereGuardrails(o.thesisGuardrails, quellenText, faktenText)

  let catalystInsight: LongformCatalystInsight | null = null
  if (o.catalystInsight && typeof o.catalystInsight === 'object') {
    const c = o.catalystInsight as Record<string, unknown>
    const headlineMetric = asNonEmptyString(c.headlineMetric, 64)
    const whatIsHappening = asNonEmptyString(c.whatIsHappening, 220)
    const positiveImpact = asNonEmptyString(c.positiveImpact, 220)
    const negativeImpact = asNonEmptyString(c.negativeImpact, 220)
    const voiceoverFact = asNonEmptyString(c.voiceoverFact, 320)
    const sourceEvidence = asNonEmptyString(c.sourceEvidence, 800)
    const sourceLabel = asNonEmptyString(c.sourceLabel, 80) ?? 'SEC / Earnings Call'
    const belegBasis = `${sourceEvidence ?? ''}\n${faktenText}`
    if (
      headlineMetric &&
      wortAnzahl(headlineMetric) <= 8 &&
      whatIsHappening &&
      positiveImpact &&
      negativeImpact &&
      voiceoverFact &&
      sourceEvidence &&
      verifiziereSourceEvidence(sourceEvidence, quellenText) &&
      zahlenImTextBelegt(headlineMetric, belegBasis) &&
      zahlenImTextBelegt(whatIsHappening, belegBasis) &&
      zahlenImTextBelegt(positiveImpact, belegBasis) &&
      zahlenImTextBelegt(negativeImpact, belegBasis) &&
      zahlenImTextBelegt(voiceoverFact, belegBasis)
    ) {
      catalystInsight = {
        headlineMetric: headlineMetric.toUpperCase(),
        whatIsHappening,
        positiveImpact,
        negativeImpact,
        voiceoverFact,
        sourceEvidence,
        sourceLabel,
      }
    }
  }

  if (!segmentInsight && !accountingInsight && !bullInsight && !riskInsight && !thesisGuardrails && !catalystInsight) return null

  return {
    extractedAt: opts.extractedAt ?? new Date().toISOString(),
    segmentInsight,
    accountingInsight,
    bullInsight,
    riskInsight,
    thesisGuardrails,
    ...(catalystInsight ? { catalystInsight } : {}),
  }
}

function runde1(n: number): number {
  return Math.round(n * 10) / 10
}

function formatMultipleKurz(n: number): string {
  const r = runde1(n)
  return Number.isInteger(r) ? `${r}x` : `${r.toFixed(1)}x`
}

/**
 * Baustein 2 (Code-Ebene): Erkennt Buchhaltungs- & Margen-Anomalien deterministisch
 * aus `fb.reihen` (Net Margin > Operating Margin, CapEx-Sprung >= 35 %, SBC-Verwässerung >= 1.5 %/yr).
 */
export function erkenneAccountingAnomalien(fb: LongformFaktenblatt): {
  beschreibungen: string[]
  deterministicFallback: LongformAccountingInsight | null
} {
  const beschreibungen: string[] = []
  let deterministicFallback: LongformAccountingInsight | null = null

  // 1) Net Margin > Operating Margin (nicht-operative Gewinne / Steuer-Einmaleffekte)
  const margeReihe = fb.reihen.find((r) => r.id === 'marge')
  if (margeReihe && margeReihe.linien.length >= 2) {
    const netLinie = margeReihe.linien.find((l) => /net/i.test(l.id) || /net/i.test(l.label))
    const opLinie = margeReihe.linien.find((l) => /op/i.test(l.id) || /operating/i.test(l.label))
    const netIst = netLinie?.punkte.filter((p) => !p.schaetzung).sort((a, b) => a.jahr - b.jahr) ?? []
    const opIst = opLinie?.punkte.filter((p) => !p.schaetzung).sort((a, b) => a.jahr - b.jahr) ?? []
    const netLast = netIst[netIst.length - 1]
    const opSameYear = netLast ? opIst.find((p) => p.jahr === netLast.jahr) : opIst[opIst.length - 1]
    if (netLast && opSameYear && netLast.wert > opSameYear.wert + 1.5) {
      const diff = runde1(netLast.wert - opSameYear.wert)
      beschreibungen.push(
        `Net margin (${runde1(netLast.wert)}%) exceeds operating margin (${runde1(opSameYear.wert)}%) by ${diff} percentage points in ${netLast.jahr}, signaling non-operating gains or tax effects.`,
      )
      if (diff >= 2.0) {
        deterministicFallback = {
          kapitel: 'zahlen',
          targetReihe: 'marge',
          triggerKeywords: ['net margin', 'operating margin', 'non-operating', 'gaap'],
          pillText: 'NET MARGIN EXCEEDS OPERATING MARGIN · CHECK NON-OPERATING GAINS',
          voiceoverFact: `Notice that GAAP net margin sits ${diff} percentage points above operating margin at ${runde1(netLast.wert)} percent, boosted by non-operating items below the operating line.`,
          sourceEvidence: 'Deterministic financial statement check',
          sourceLabel: 'Financial Statements',
        }
      }
    }
  }

  // 2) CapEx-Sprung >= 35 % YoY
  const capexReihe = fb.reihen.find((r) => r.id === 'capex')
  const capexPunkte = capexReihe?.linien[0]?.punkte.slice().sort((a, b) => a.jahr - b.jahr) ?? []
  if (capexPunkte.length >= 2) {
    const last = capexPunkte[capexPunkte.length - 1]!
    const prev = capexPunkte[capexPunkte.length - 2]!
    if (prev.wert > 0 && last.wert > 0) {
      const yoy = ((last.wert - prev.wert) / prev.wert) * 100
      if (yoy >= 35) {
        beschreibungen.push(
          `Capital expenditures jumped ${Math.round(yoy)}% in ${last.jahr}${last.schaetzung ? 'e' : ''} vs ${prev.jahr}, which can compress free cash flow and lift future depreciation.`,
        )
      }
    }
  }

  // 3) Verwässerung / Share-Count-Ausweitung >= +1.5 %/yr vs. einmaliger M&A-Sprung mit Rückkäufen
  const aktienReihe = fb.reihen.find((r) => r.id === 'aktien')
  const aktienIst = aktienReihe?.linien[0]?.punkte.filter((p) => !p.schaetzung).sort((a, b) => a.jahr - b.jahr) ?? []
  if (aktienIst.length >= 3) {
    const first = aktienIst[0]!
    const last = aktienIst[aktienIst.length - 1]!
    const span = last.jahr - first.jahr
    if (span >= 2 && first.wert > 0 && last.wert > 0) {
      const cagr = (Math.pow(last.wert / first.wert, 1 / span) - 1) * 100
      if (cagr >= 1.5) {
        beschreibungen.push(
          `Share count expanded at ${runde1(cagr)}% per year from ${first.jahr} to ${last.jahr}, reflecting meaningful equity or acquisition dilution.`,
        )
      }
    }

    let maPeak: { jahr: number; wert: number; jumpPct: number } | null = null
    for (let i = 1; i < aktienIst.length; i++) {
      const prev = aktienIst[i - 1]!
      const cur = aktienIst[i]!
      if (prev.wert > 0 && cur.wert > 0) {
        const yoy = ((cur.wert - prev.wert) / prev.wert) * 100
        if (yoy >= 15 && (!maPeak || yoy > maPeak.jumpPct)) {
          maPeak = { jahr: cur.jahr, wert: cur.wert, jumpPct: yoy }
        }
      }
    }
    if (maPeak && last.wert < maPeak.wert * 0.98) {
      beschreibungen.push(
        `One-time historical share-count step-up (+${Math.round(maPeak.jumpPct)}% in ${maPeak.jahr}) was followed by net buybacks (${runde1(maPeak.wert)}M -> ${runde1(last.wert)}M by ${last.jahr}), suggesting an acquisition/merger issuance rather than ongoing SBC dilution.`,
      )
    }
  }

  // 4) Optischer Konsens-Rückgang (erstes Schätzjahr <= -2 % unter letztem abgeschlossenen Jahr -> Spin-Off / Divestiture / Discontinued Operations)
  for (const check of [
    { id: 'umsatz' as const, label: 'revenue' },
    { id: 'fcf' as const, label: 'free cash flow' },
  ]) {
    const reihe = fb.reihen.find((r) => r.id === check.id)
    const punkte = reihe?.linien[0]?.punkte.slice().sort((a, b) => a.jahr - b.jahr) ?? []
    const ists = punkte.filter((p) => !p.schaetzung && p.wert > 0)
    const ests = punkte.filter((p) => p.schaetzung && p.wert > 0)
    const lastIst = ists[ists.length - 1]
    const firstEst = ests[0]
    if (lastIst && firstEst && firstEst.jahr > lastIst.jahr) {
      const pct = ((firstEst.wert - lastIst.wert) / lastIst.wert) * 100
      if (pct <= -2.0) {
        beschreibungen.push(
          `CRITICAL STRUCTURAL CHECK: Forward consensus ${check.label} for ${firstEst.jahr}e drops ${runde1(pct)}% vs. completed ${lastIst.jahr} (${runde1(lastIst.wert)} -> ${runde1(firstEst.wert)}). Check SCRAPED SOURCES immediately for a recent spin-off, divestiture, discontinued operation, or segment realignment explaining this optical step-down!`,
        )
      }
    }
  }

  return { beschreibungen, deterministicFallback }
}

function berechneLinienWachstum(fb: LongformFaktenblatt): { cagrPct: number; quelle: string } | null {
  const kandidaten: { id: 'gewinn' | 'fcf' | 'umsatz'; konsensLabel: string; histLabel: string }[] = [
    { id: 'gewinn', konsensLabel: 'Consensus Earnings CAGR', histLabel: 'Historical Earnings CAGR' },
    { id: 'fcf', konsensLabel: 'Consensus FCF CAGR', histLabel: 'Historical FCF CAGR' },
    { id: 'umsatz', konsensLabel: 'Consensus Revenue CAGR', histLabel: 'Historical Revenue CAGR' },
  ]

  const ergebnisse: Partial<Record<'gewinn' | 'fcf' | 'umsatz', { cagrPct: number; quelle: string }>> = {}

  for (const k of kandidaten) {
    const reihe = fb.reihen.find((r) => r.id === k.id)
    const punkte = reihe?.linien[0]?.punkte.slice().sort((a, b) => a.jahr - b.jahr) ?? []
    if (punkte.length < 2) continue

    const ists = punkte.filter((p) => !p.schaetzung && p.wert > 0)
    const ests = punkte.filter((p) => p.schaetzung && p.wert > 0)
    const anchor = ists[ists.length - 1]
    const furthEst = ests[ests.length - 1]
    if (anchor && furthEst && furthEst.jahr > anchor.jahr) {
      const jahre = furthEst.jahr - anchor.jahr
      const raw = (Math.pow(furthEst.wert / anchor.wert, 1 / jahre) - 1) * 100
      if (Number.isFinite(raw)) {
        ergebnisse[k.id] = { cagrPct: runde1(Math.max(-5, Math.min(25, raw))), quelle: k.konsensLabel }
        continue
      }
    }

    if (ists.length >= 3) {
      const start = ists[Math.max(0, ists.length - 6)]!
      const end = ists[ists.length - 1]!
      const jahre = end.jahr - start.jahr
      if (jahre >= 2 && start.wert > 0 && end.wert > 0) {
        const raw = (Math.pow(end.wert / start.wert, 1 / jahre) - 1) * 100
        if (Number.isFinite(raw)) {
          ergebnisse[k.id] = { cagrPct: runde1(Math.max(-5, Math.min(20, raw))), quelle: k.histLabel }
        }
      }
    }
  }

  // Bei Einmaleffekten im GAAP-Gewinn (< 2 % CAGR) auf FCF- bzw. Umsatz-Compounding wechseln,
  // sofern diese mit >= 6 % p.a. wachsen.
  if (ergebnisse.gewinn && ergebnisse.gewinn.cagrPct >= 2) return ergebnisse.gewinn
  if (ergebnisse.fcf && ergebnisse.fcf.cagrPct >= 6) return ergebnisse.fcf
  if (ergebnisse.umsatz && ergebnisse.umsatz.cagrPct >= 6) return ergebnisse.umsatz
  return ergebnisse.gewinn ?? ergebnisse.fcf ?? ergebnisse.umsatz ?? null
}

/**
 * Baustein 3 (Deterministische Mathematik, kein LLM-Kopfrechnen):
 * Berechnet aus Konsens-Wachstum + konservativer bis historischer Exit-Multiple-Spanne
 * die rechnerische 5-Jahres-Rendite p.a. (Base Case & Bull Case).
 */
export function berechneRenditeSpanne5J(fb: LongformFaktenblatt): LongformRenditeSpanne5J | null {
  const kgv = fb.reihen.find((r) => r.id === 'kgv')
  const ev = fb.reihen.find((r) => r.id === 'ev_ebitda')

  const pickMultiple = (reihe: typeof kgv, minM: number, maxM: number, labelBase: string) => {
    const pts = reihe?.linien[0]?.punkte.slice().sort((a, b) => a.jahr - b.jahr) ?? []
    const est = pts.find((p) => p.schaetzung && Number.isFinite(p.wert) && p.wert > minM && p.wert < maxM)
    if (est) {
      return {
        current: runde1(est.wert),
        basisLabel: `Forward ${labelBase}`,
        histAvg: reihe?.schnitt?.wert && reihe.schnitt.wert > minM ? reihe.schnitt.wert : runde1(est.wert),
        floor: minM === 3 ? 8 : 6,
      }
    }
    const ists = pts.filter((p) => !p.schaetzung && Number.isFinite(p.wert) && p.wert > minM && p.wert < maxM)
    const last = ists[ists.length - 1]
    if (!last) return null
    return {
      current: runde1(last.wert),
      basisLabel: labelBase,
      histAvg: reihe?.schnitt?.wert && reihe.schnitt.wert > minM ? reihe.schnitt.wert : runde1(last.wert),
      floor: minM === 3 ? 8 : 6,
    }
  }

  const mult = pickMultiple(kgv, 3, 120, 'P/E') ?? pickMultiple(ev, 2, 80, 'EV/EBITDA')
  if (!mult) return null

  const growth = berechneLinienWachstum(fb)
  if (!growth) return null

  const divFakt =
    fb.fakten.find((f) => f.id === 'km.dividendenrendite') ??
    fb.fakten.find((f) => f.id === 'sc.dividendenertrag')
  const divYieldPct =
    divFakt?.wert != null && Number.isFinite(divFakt.wert) && divFakt.wert > 0 && divFakt.wert < 12
      ? runde1(divFakt.wert)
      : 0

  const baseExitMultiple = runde1(Math.max(mult.floor, Math.min(mult.current, mult.histAvg * 0.95)))
  const bullExitMultiple = runde1(
    Math.max(baseExitMultiple + 2, Math.min(Math.max(mult.current * 1.05, mult.histAvg * 1.05), baseExitMultiple * 1.28)),
  )

  const baseGrowth = Math.max(-5, growth.cagrPct * 0.85)
  const bullGrowth = growth.cagrPct

  const baseCagrPct = runde1(((1 + baseGrowth / 100) * Math.pow(baseExitMultiple / mult.current, 1 / 5) - 1) * 100 + divYieldPct)
  const bullCagrPct = runde1(((1 + bullGrowth / 100) * Math.pow(bullExitMultiple / mult.current, 1 / 5) - 1) * 100 + divYieldPct)

  return {
    baseCagrPct,
    bullCagrPct,
    baseExitMultiple,
    bullExitMultiple,
    currentMultiple: mult.current,
    multipleBasisLabel: mult.basisLabel,
    multipleRangeText: `at ${formatMultipleKurz(baseExitMultiple)}–${formatMultipleKurz(bullExitMultiple)} ${mult.basisLabel}`,
    growthCagrPct: growth.cagrPct,
    growthQuelle: growth.quelle,
    divYieldPct,
  }
}

/**
 * Baustein 4 Fallback: Leitet 2 messbare `THESIS HOLDS IF`- und 2 `EXIT TRIGGER IF`-Schwellenwerte
 * deterministisch aus den realen KPIs des Unternehmens ab.
 */
export function baueDeterministischeGuardrails(fb: LongformFaktenblatt): LongformThesisGuardrails {
  const topSeg = fb.segmente?.eintraege[0] ?? null
  const roicReihe = fb.reihen.find((r) => r.id === 'roic')
  const roicPts = roicReihe?.linien[0]?.punkte.filter((p) => !p.schaetzung) ?? []
  const lastRoic = roicPts[roicPts.length - 1]?.wert ?? fb.fakten.find((f) => f.id === 'km.roic')?.wert ?? null
  const wacc = roicReihe?.wacc ?? null

  const margeReihe = fb.reihen.find((r) => r.id === 'marge')
  const opLinie = margeReihe?.linien.find((l) => /op/i.test(l.id) || /operating/i.test(l.label))
  const opPts = opLinie?.punkte.filter((p) => !p.schaetzung) ?? []
  const lastOpMargin = opPts[opPts.length - 1]?.wert ?? fb.fakten.find((f) => f.id === 'km.marge_operativ')?.wert ?? null

  const revReihe = fb.reihen.find((r) => r.id === 'umsatz')
  const revIst = revReihe?.linien[0]?.punkte.filter((p) => !p.schaetzung && p.wert > 0).sort((a, b) => a.jahr - b.jahr) ?? []
  let revSchwelle = 5
  if (revIst.length >= 2) {
    const a = revIst[revIst.length - 2]!.wert
    const b = revIst[revIst.length - 1]!.wert
    const yoy = ((b - a) / a) * 100
    if (yoy >= 12) revSchwelle = 8
    else if (yoy < 5) revSchwelle = 3
  }

  const hold1 = topSeg ? `${topSeg.name} growth > ${revSchwelle}%` : `Revenue growth > ${revSchwelle}%`
  const exit1 = topSeg
    ? `${topSeg.name} growth < ${revSchwelle}% for 2 quarters`
    : `Revenue growth < ${revSchwelle}% for 2 quarters`
  const hold1Spoken = topSeg
    ? `${topSeg.name} growth remains above ${revSchwelle}%`
    : `revenue growth remains above ${revSchwelle}%`
  const exit1Spoken = topSeg
    ? `${topSeg.name} growth drops below ${revSchwelle}% for two consecutive quarters`
    : `revenue growth drops below ${revSchwelle}% for two consecutive quarters`

  let hold2 = 'Operating margin stays stable'
  let exit2 = 'Operating margin compresses meaningfully'
  let hold2Spoken = 'operating margin stays stable'
  let exit2Spoken = 'operating margin compresses meaningfully'
  if (lastRoic != null && wacc != null && lastRoic > wacc) {
    const waccLabel = runde1(wacc)
    const roicFloor = Math.max(Math.round(wacc + 2), Math.min(20, Math.round(lastRoic * 0.75)))
    hold2 = `ROIC > ${roicFloor}% (vs ${waccLabel}% WACC)`
    exit2 = `ROIC falls below ${waccLabel}% WACC`
    hold2Spoken = `ROIC stays above ${roicFloor}% against a ${waccLabel}% WACC`
    exit2Spoken = `ROIC falls below its ${waccLabel}% cost of capital`
  } else if (lastOpMargin != null && lastOpMargin > 8) {
    const floor = Math.max(5, Math.floor(lastOpMargin - 4))
    hold2 = `Operating margin holds >= ${floor}%`
    exit2 = `Operating margin drops below ${floor}%`
    hold2Spoken = `operating margin stays at or above ${floor}%`
    exit2Spoken = `operating margin drops below ${floor}%`
  } else {
    const nd = fb.fakten.find((f) => f.id === 'km.net_debt_ebitda')?.wert ?? null
    if (nd != null && Number.isFinite(nd)) {
      const cap = Math.max(2, Math.ceil(nd + 1))
      hold2 = `Net debt / EBITDA < ${cap}x`
      exit2 = `Net debt / EBITDA rises > ${cap}x`
      hold2Spoken = `net debt to EBITDA stays below ${cap}x`
      exit2Spoken = `net debt to EBITDA rises above ${cap}x`
    }
  }

  return {
    holdsIf: [hold1, hold2],
    exitIf: [exit1, exit2],
    holdsVoiceover: `The investment thesis stays intact as long as ${hold1Spoken} and ${hold2Spoken}.`,
    exitVoiceover: `The exit trigger fires if ${exit1Spoken} or ${exit2Spoken}.`,
    sourceEvidence: 'Deterministic company KPI thresholds',
    sourceLabel: 'Financial KPIs',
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
  if (insights.thesisGuardrails) {
    const g = insights.thesisGuardrails
    out.push(...g.holdsIf, ...g.exitIf, g.holdsVoiceover, g.exitVoiceover, g.sourceEvidence)
  }
  if (insights.catalystInsight) {
    const c = insights.catalystInsight
    out.push(c.headlineMetric, c.whatIsHappening, c.positiveImpact, c.negativeImpact, c.voiceoverFact, c.sourceEvidence)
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
  opts?: {
    renditeSpanne5J?: LongformRenditeSpanne5J | null
    fallbackGuardrails?: LongformThesisGuardrails | null
  },
): string {
  if (abschnitt === 'chart10k' && insights?.catalystInsight) {
    const c = insights.catalystInsight
    return [
      `VERIFIED CURRENT CATALYST & MARKET DEBATE (Chapter 1 Hook — source: ${c.sourceLabel}):`,
      `- Headline tension: ${c.headlineMetric}`,
      `- What is happening RIGHT NOW: "${c.whatIsHappening}"`,
      `- Positive upside if it works: "${c.positiveImpact}" | Negative downside if it stalls: "${c.negativeImpact}"`,
      `- Use this real-world tension in Beat A (0–12s) in plain everyday English — never invent numbers outside the fact sheet or this insight.`,
    ].join('\n')
  }

  if (abschnitt === 'geschaeft' && (insights?.segmentInsight || insights?.catalystInsight)) {
    const lines: string[] = []
    if (insights.segmentInsight) {
      const s = insights.segmentInsight
      const istSeparation = /spin[- ]?off|spinoff|separat|discontinued|divest|carve[- ]?out|independent/i.test(
        `${s.calloutText} ${s.voiceoverFact} ${s.sourceEvidence}`,
      )
      lines.push(
        `VERIFIED FILING / EARNINGS CALL INSIGHT (Chapter 2 — Segments, source: ${s.sourceLabel}):`,
        `- Affected segment: "${s.segmentName}" (${s.direction === 'gegenwind' ? 'headwind' : 'tailwind'}).`,
        `- Contrast "${s.segmentName}" directly against the core headline story (e.g., "While [core segment] keeps compounding, ${s.segmentName}...").`,
        ...(istSeparation
          ? [
              `- CRITICAL SEPARATION CONTEXT: Make unmistakably clear that the FY segment pie shows historical pre-separation revenue and that "${s.segmentName}" has since been separated/spun off — do NOT describe it merely as an ongoing growth engine without noting the spin-off.`,
            ]
          : []),
        `- Replace ONE generic segment filler sentence (or the generic growth follow-up on "${s.segmentName}") with this exact factual insight: "${s.voiceoverFact}"`,
        `- Mention the exact segment name "${s.segmentName}" cleanly so the on-screen callout syncs.`,
      )
    }
    if (insights.catalystInsight) {
      const c = insights.catalystInsight
      lines.push(
        `WHAT IS HAPPENING RIGHT NOW (${c.sourceLabel} · ${c.headlineMetric}):`,
        `- Current operational driver: "${c.whatIsHappening}"`,
        `- Plain-English impact: Positive upside if it works -> "${c.positiveImpact}" | Negative downside if it stalls -> "${c.negativeImpact}"`,
        `- Weave this cause-and-effect in plain English (replace generic filler; 1-for-1 Displacement Rule — keep total Chapter 2 strictly within 195 to 225 words).`,
      )
    }
    if (!insights.catalystInsight && insights.segmentInsight) {
      lines.push(`- Keep spoken length strictly within 195 to 225 words total (1-for-1 Displacement Rule: cut one generic filler sentence for every filing/call insight integrated).`)
    }
    return lines.join('\n')
  }

  if ((abschnitt === 'zahlen' || abschnitt === 'bewertung') && insights?.accountingInsight?.kapitel === abschnitt) {
    const a = insights.accountingInsight
    const istStepDown = /spin[- ]?off|spinoff|separat|discontinued|divest|realign/i.test(
      `${a.pillText} ${a.voiceoverFact} ${a.sourceEvidence}`,
    )
    return [
      `VERIFIED ACCOUNTING / FILING REALITY CHECK (source: ${a.sourceLabel}):`,
      `- Relevant metric / series: ${a.targetReihe}.`,
      `- Replace ONE generic commentary filler sentence while discussing that metric with this verified fact in ONE crisp sentence: "${a.voiceoverFact}"`,
      ...(istStepDown
        ? [
            `- Do NOT skip over the earliest estimate year if estimates step down optically — address that first estimate year directly so viewers understand the spin-off / discontinued-operations effect.`,
          ]
        : []),
      `- Use at least one of these exact keywords in that sentence so the on-screen GAAP note pill activates cleanly: ${a.triggerKeywords.slice(0, 4).join(', ')}.`,
      `- 1-for-1 Displacement Rule: delete one generic filler sentence to make room — do NOT add extra length outside this metric block.`,
    ].join('\n')
  }

  if (abschnitt === 'risiken' && (insights?.bullInsight || insights?.riskInsight)) {
    const lines = ['VERIFIED FILING & ANALYST Q&A INSIGHTS (Bull Case vs. Key Risks):']
    if (insights.bullInsight) {
      lines.push(`- BULL CASE lever (${insights.bullInsight.sourceLabel}): "${insights.bullInsight.voiceoverFact}"`)
    }
    if (insights.riskInsight) {
      lines.push(`- KEY RISK (${insights.riskInsight.sourceLabel}): "${insights.riskInsight.voiceoverFact}"`)
    }
    return lines.join('\n')
  }

  if (abschnitt === 'fazit') {
    const bloecke: string[] = []
    if (insights?.bullInsight || insights?.riskInsight) {
      bloecke.push('VERIFIED FILING & ANALYST Q&A INSIGHTS (Chapter 7 — Bull Case vs. Key Risks):')
      if (insights.bullInsight) {
        bloecke.push(
          `- BULL CASE lever (${insights.bullInsight.sourceLabel} · ${insights.bullInsight.headlineMetric}): Replace one generic moat/quality praise sentence with: "${insights.bullInsight.voiceoverFact}"`,
        )
      }
      if (insights.riskInsight) {
        bloecke.push(
          `- KEY RISK (${insights.riskInsight.sourceLabel} · ${insights.riskInsight.headlineMetric}): Replace one generic risk sentence with: "${insights.riskInsight.voiceoverFact}"`,
        )
      }
    }
    if (insights?.catalystInsight) {
      const c = insights.catalystInsight
      bloecke.push(
        `CURRENT CATALYST CAUSE -> POSITIVE vs. NEGATIVE IMPACT (${c.sourceLabel} · ${c.headlineMetric}):`,
        `- What is happening: "${c.whatIsHappening}"`,
        `- Positive upside if it works: "${c.positiveImpact}"`,
        `- Negative downside if it stalls: "${c.negativeImpact}"`,
        `- Translate this plainly so viewers leave knowing exactly what can go right AND what can go wrong for shareholders.`,
      )
    }
    if (opts?.renditeSpanne5J) {
      const r = opts.renditeSpanne5J
      bloecke.push(
        `DETERMINISTIC 5-YEAR RETURN RANGE (NEVER do mental math — use these exact pre-computed figures via val.cagr5y_range):`,
        `- Base Case: ~${Math.round(r.baseCagrPct)}% per year | Bull Case: ~${Math.round(r.bullCagrPct)}% per year (${r.multipleRangeText}, based on ${r.growthQuelle} of ${r.growthCagrPct}%).`,
        `- Cite val.cagr5y_range once in scene fazit_antwort instead of generic valuation filler.`,
      )
    }
    const guardrails = insights?.thesisGuardrails ?? opts?.fallbackGuardrails ?? null
    if (guardrails) {
      bloecke.push(
        `THESIS GUARDRAILS CLOSING (end Chapter 7 right before the disclaimer — replace generic wrap-up sentences):`,
        `- Always turn compact operators (>, <, >=) into complete, grammatical spoken English clauses with verbs (e.g., "remains above 8%", "drops below 8% for two consecutive quarters") and keep the WACC figure identical to Chapter 4 across both triggers.`,
        `- Sentence A (scene: "fazit_antwort", fokus: "guardrails_hold"): "${guardrails.holdsVoiceover}" (On-screen THESIS HOLDS IF: ${guardrails.holdsIf.join(' & ')})`,
        `- Sentence B (scene: "fazit_antwort", fokus: "guardrails_exit"): "${guardrails.exitVoiceover}" (On-screen EXIT TRIGGER IF: ${guardrails.exitIf.join(' or ')})`,
      )
    }
    if (bloecke.length > 0) {
      bloecke.push('- Keep total Chapter 7 word count strictly 250 to 290 words (1-for-1 Displacement Rule: cut generic filler for every filing/call insight integrated).')
      return bloecke.join('\n')
    }
  }

  return ''
}
