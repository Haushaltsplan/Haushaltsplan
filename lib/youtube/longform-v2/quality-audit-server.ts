/**
 * Automatisiertes Pre-Upload-Audit (`quality_audit.md`) als Fakten- & Monetarisierungs-Gate.
 *
 * - Nutzt `MODEL_FAST` (`gemini-helium`) über `pipelineFastModelle()` (kein `server-only`, CLI-kompatibel).
 * - Prüft deterministisch UND per `gemini-helium`:
 *   1. Fact-Check-Gate: Jede Zahl, jedes Zitat & jeder Unternehmensfakt im `display_text` belegt?
 *   2. Originalitäts-Check: Blacklist-Floskeln vermieden? Hook-Typ != letztes Video in `video_history.json`?
 *      Klare These + messbare Thesis-Breaker vorhanden?
 *   3. Pacing- & Wortbudget-Check: Gesamt im Zielbereich 1.550–1.750 Wörter (~11–13 Min.)?
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  baueGeminiThinkingConfig,
  erfasseGeminiPipelineUsage,
  leseGeminiFlexConfig,
  modellUnterstuetztFlex,
  pipelineFastModelle,
  type GeminiUsageMetadataLike,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { zahlenImText } from '@/lib/youtube/longform/longform-format'
import { LONGFORM_WORT_BUDGET, pruefeYppAntiSchablonen } from '@/lib/youtube/longform/longform-storytelling-regeln'
import { istZitatInQuellenBelegt, sammleQuellKorpus } from '@/lib/youtube/longform-v2/deep-research'
import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/tts-sanitizer'
import type { FactEntry, HookVariant, VideoPlan } from '@/lib/youtube/longform-v2/types'
import { zaehleWoerter } from '@/lib/youtube/longform-v2/validator'
import { DEFAULT_VIDEO_HISTORY_PATH, leseVideoHistory } from '@/lib/youtube/longform-v2/video-history'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

const EIGENNAMEN_ZAHLEN = [
  /S&P\s*500/gi,
  /Nasdaq[-\s]*100/gi,
  /Fortune\s*500/gi,
  /\b(?:19|20)\d{2}\b/g,
  /\b10[- ]year\b/gi,
  /\b2[- ]year\b/gi,
  /\b4[- ]pillar\b/gi,
  /\bRule\s+10b5-1\b/gi,
]
const NARRATIVE_KLEINZAHLEN = new Set([1, 2, 3, 4, 5, 10, 40, 100])
const NON_CHART_SCENE_TYPES = new Set([
  'quote_card',
  'bear_vs_bull_split',
  'metric_spotlight',
  'thesis_breaker_card',
  'value_flow_diagram',
  'bull_bear_split',
  'scorecard_action_zone',
])

export type AuditFinding = {
  severity: 'FAIL' | 'WARN'
  chapter: string
  line: string
  reason: string
}

export type DeterministicAuditResult = {
  totalWords: number
  estimatedMinutes: number
  wordBudgetOk: boolean
  wordBudgetSevereFail: boolean
  hookVariant: HookVariant | null
  previousHookType: HookVariant | null
  hookRotationOk: boolean
  boilerplateHits: string[]
  abwaegungsTreffer: number
  hasClearVerdict: boolean
  hasThesisBreakers: boolean
  distinctVisualTypes: string[]
  patternInterruptTypes: string[]
  factFindings: AuditFinding[]
  originalityFindings: AuditFinding[]
}

export type QualityAuditReport = {
  status: 'PASS' | 'WARN' | 'FAIL'
  ticker: string
  companyName: string
  auditedAt: string
  usedLlm: boolean
  llmSummary: string | null
  deterministic: DeterministicAuditResult
  llmFindings: AuditFinding[]
  markdownPath: string
}

function istNahe(a: number, b: number): boolean {
  const x = Math.abs(a)
  const y = Math.abs(b)
  if (x === y) return true
  if (y === 0) return x < 0.05
  return Math.abs(x - y) / y <= 0.03 || Math.abs(x - y) <= 0.6
}

function erlaubteWerte(f: FactEntry): number[] {
  const out: number[] = []
  if (f.value != null && Number.isFinite(f.value)) out.push(f.value)
  for (const z of zahlenImText(f.text)) out.push(z.wert)
  return out
}

export function pruefeQualitaetsAuditDeterministisch(opts: {
  plan: VideoPlan
  previousHookType?: HookVariant | null
}): DeterministicAuditResult {
  const { plan, previousHookType = null } = opts
  const factFindings: AuditFinding[] = []
  const originalityFindings: AuditFinding[] = []
  const allFacts = Object.values(plan.data.facts ?? {})
  const { text: corpusText } = sammleQuellKorpus(plan.data)

  const distinctVisuals = new Set<string>()
  const patternInterrupts = new Set<string>()

  let totalWords = 0
  const allDisplayTexts: string[] = []

  // 1. Zitat-Grounding hart prüfen
  if (plan.verifiedQuote?.quote?.trim()) {
    if (!plan.verifiedQuote.source?.trim() || !istZitatInQuellenBelegt(plan.verifiedQuote.quote, corpusText)) {
      factFindings.push({
        severity: 'FAIL',
        chapter: 'Ch03 / Research',
        line: plan.verifiedQuote.quote.slice(0, 140),
        reason: 'verifiedQuote ist nicht wörtlich im übergebenen Quellkorpus belegt (Zero-Fabrication-Gate).',
      })
    }
  }

  for (const ch of plan.chapters) {
    const clean = bereinigeDisplayText(ch.displayText ?? ch.scriptText)
    totalWords += zaehleWoerter(clean)
    allDisplayTexts.push(clean)

    for (const b of ch.beats ?? []) {
      distinctVisuals.add(b.visualType)
      if (NON_CHART_SCENE_TYPES.has(b.visualType)) patternInterrupts.add(b.visualType)
    }

    // Satzweise Zahlen-Grounding-Prüfung
    const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean)
    for (const sentence of sentences) {
      let stripped = sentence
      for (const re of EIGENNAMEN_ZAHLEN) stripped = stripped.replace(re, ' ')
      for (const z of zahlenImText(stripped)) {
        if (z.einheit === 'zahl' && NARRATIVE_KLEINZAHLEN.has(z.wert)) continue
        const matched = allFacts.some((f) => erlaubteWerte(f).some((v) => istNahe(z.wert, v)))
        if (!matched) {
          factFindings.push({
            severity: 'WARN',
            chapter: `Ch0${ch.nummer} (${ch.id})`,
            line: sentence.slice(0, 160),
            reason: `Zahl "${z.roh}" nicht direkt in fundamentals.json verifiziert.`,
          })
        }
      }
    }
  }

  // 2. Originalitäts- & Anti-Template-Check
  const fullText = allDisplayTexts.join(' ')
  const ypp = pruefeYppAntiSchablonen(fullText)
  for (const hit of ypp.boilerplateTreffer) {
    originalityFindings.push({
      severity: 'FAIL',
      chapter: 'Script (Global)',
      line: hit,
      reason: `Verbotene Boilerplate-Floskel erkannt: "${hit}"`,
    })
  }
  if (ypp.abwaegungsTreffer < 2) {
    originalityFindings.push({
      severity: 'WARN',
      chapter: 'Script (Global)',
      line: `Analytische Abwägungen: ${ypp.abwaegungsTreffer}`,
      reason: 'Weniger als 2 explizite analytische Abwägungen (Bull/Bear Trade-offs) erkannt.',
    })
  }

  const hookVariant = plan.hookVariant ?? null
  const hookRotationOk = !previousHookType || !hookVariant || hookVariant !== previousHookType
  if (!hookRotationOk) {
    originalityFindings.push({
      severity: 'FAIL',
      chapter: 'Ch01 (Hook)',
      line: `hookVariant=${hookVariant} vs. previousHookType=${previousHookType}`,
      reason: `Zwei aufeinanderfolgende Videos nutzen denselben Hook-Typ (${hookVariant}) laut video_history.json.`,
    })
  }

  const hasClearVerdict = ['BUY', 'HOLD – WAIT FOR PULLBACK', 'PASS'].includes(plan.data.chapter7.actionZone.verdict)
  if (!hasClearVerdict) {
    originalityFindings.push({
      severity: 'WARN',
      chapter: 'Ch07 (Fazit)',
      line: String(plan.data.chapter7.actionZone.verdict),
      reason: 'Kein eindeutiges Fazit (BUY / HOLD – WAIT FOR PULLBACK / PASS) gesetzt.',
    })
  }

  const hasThesisBreakers = (plan.thesisBreakers?.length ?? 0) >= 1 || (plan.deepResearch?.thesisBreakers?.length ?? 0) >= 1
  if (!hasThesisBreakers) {
    originalityFindings.push({
      severity: 'WARN',
      chapter: 'Ch07 (Fazit)',
      line: 'thesisBreakers leer',
      reason: 'Keine messbaren "Thesis Breaker"-Kriterien im Fazit hinterlegt.',
    })
  }

  if (patternInterrupts.size < 3) {
    originalityFindings.push({
      severity: 'WARN',
      chapter: 'Remotion Visuals',
      line: `Musterunterbrechungen: ${[...patternInterrupts].join(', ') || 'keine'}`,
      reason: `Nur ${patternInterrupts.size} unterschiedliche Nicht-Chart-Szenentypen (empfohlen >= 3–4).`,
    })
  }

  // 3. Wortbudget & Pacing
  const wordBudgetOk = totalWords >= LONGFORM_WORT_BUDGET.gesamtMin && totalWords <= LONGFORM_WORT_BUDGET.gesamtMax
  const wordBudgetSevereFail = totalWords < 1350 || totalWords > 1950
  const estimatedMinutes = Math.round((totalWords / 132) * 10) / 10

  return {
    totalWords,
    estimatedMinutes,
    wordBudgetOk,
    wordBudgetSevereFail,
    hookVariant,
    previousHookType,
    hookRotationOk,
    boilerplateHits: ypp.boilerplateTreffer,
    abwaegungsTreffer: ypp.abwaegungsTreffer,
    hasClearVerdict,
    hasThesisBreakers,
    distinctVisualTypes: [...distinctVisuals],
    patternInterruptTypes: [...patternInterrupts],
    factFindings,
    originalityFindings,
  }
}

const AUDIT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['FAIL', 'WARN'] },
          chapter: { type: 'string' },
          line: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['severity', 'chapter', 'line', 'reason'],
      },
    },
  },
  required: ['summary', 'findings'],
}

async function rufeHeliumAudit(plan: VideoPlan): Promise<{ summary: string; findings: AuditFinding[] } | null> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
  if (!apiKey) return null

  const scriptPayload = plan.chapters.map((ch) => ({
    chapter: `Ch0${ch.nummer} (${ch.id})`,
    display_text: bereinigeDisplayText(ch.displayText ?? ch.scriptText),
  }))

  const researchContext = {
    ticker: plan.ticker,
    companyName: plan.companyName,
    facts: Object.fromEntries(
      Object.values(plan.data.facts ?? {}).map((f) => [f.id, f.text]),
    ),
    deepResearch: plan.deepResearch ?? null,
    verifiedQuote: plan.verifiedQuote ?? null,
    thesisBreakers: plan.thesisBreakers ?? [],
    verdict: plan.data.chapter7.actionZone.verdict,
    owned: plan.owned,
  }

  const system = `You are a strict institutional Fact-Check & YouTube Monetization Auditor.
Audit ONLY the provided display_text against the provided researchContext JSON.
Flag ANY of these:
- FAIL: Any fabricated CEO/management quote, invented lawsuit/product/acquisition/event, direct self-contradiction between numbers and verdict, wrong ownership disclosure, or hard hallucinated financial figure NOT supported by researchContext.
- WARN: Any minor imprecise phrasing, borderline ungrounded qualitative claim, or repetitive boilerplate transition.
Be concise, exact, and quote the offending line verbatim. Return an empty findings array if clean.`

  const modelle = pipelineFastModelle('MODEL_FAST')
  const flexCfg = leseGeminiFlexConfig()
  const standardTimeoutMs = 60_000
  for (const modell of modelle) {
    try {
      const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
      const send = (useFlex: boolean, timeoutMs: number) =>
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `RESEARCH CONTEXT JSON:\n${JSON.stringify(researchContext)}\n\nSCRIPT (DISPLAY_TEXT):\n${JSON.stringify(scriptPayload)}`,
                  },
                ],
              },
            ],
            generationConfig: {
              maxOutputTokens: 2048,
              thinkingConfig: baueGeminiThinkingConfig(modell, 'low'),
              responseMimeType: 'application/json',
              responseSchema: AUDIT_SCHEMA,
            },
            ...(useFlex ? { service_tier: 'flex' } : {}),
          }),
          signal: AbortSignal.timeout(timeoutMs),
        })
      let useFlex = !flexCfg.flexDeaktiviert && modellUnterstuetztFlex(modell)
      let res: Response
      try {
        res = await send(useFlex, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
      } catch (e) {
        if (!useFlex) throw e
        useFlex = false
        res = await send(false, standardTimeoutMs)
      }
      if (!res.ok && useFlex && (res.status === 400 || res.status === 429 || res.status === 503 || res.status === 504)) {
        useFlex = false
        res = await send(false, standardTimeoutMs)
      }
      if (!res.ok) continue
      const body = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
        usageMetadata?: GeminiUsageMetadataLike
      }
      const raw = body.candidates?.[0]?.content?.parts
        ?.filter((p) => !p.thought)
        .map((p) => p.text ?? '')
        .join('')
        .trim()
      if (!raw) continue
      erfasseGeminiPipelineUsage({
        schritt: 'Pre-Upload Quality Audit',
        modell,
        rolle: 'fast',
        usageMetadata: body.usageMetadata,
        serviceTier: useFlex ? 'flex' : 'standard',
      })
      return parseLlmJsonRobust<{ summary: string; findings: AuditFinding[] }>(raw)
    } catch {
      /* nächstes Modell */
    }
  }
  return null
}

export function formatiereQualityAuditMarkdown(report: QualityAuditReport, plan: VideoPlan): string {
  const d = report.deterministic
  const icon = report.status === 'PASS' ? 'PASS' : report.status === 'WARN' ? 'WARN' : 'FAIL'
  const lines: string[] = [
    `# Pre-Upload Quality Audit: ${plan.companyName} (${plan.ticker})`,
    '',
    `- **Status:** \`${icon}\``,
    `- **Audited At:** ${report.auditedAt}`,
    `- **Auditor Mode:** ${report.usedLlm ? 'Deterministic + `gemini-helium` Fact-Check Gate' : 'Deterministic Gate (offline / no LLM)'}`,
    `- **Hook Type:** \`${d.hookVariant ?? 'N/A'}\` (previous video: \`${d.previousHookType ?? 'none'}\`) — ${d.hookRotationOk ? 'OK (rotated)' : 'FAIL (repeated)'}`,
    `- **Brand Accent Color:** \`${plan.accentColor}\``,
    `- **Total Spoken Words:** **${d.totalWords}** words (~${d.estimatedMinutes} min) — target \`${LONGFORM_WORT_BUDGET.gesamtMin}–${LONGFORM_WORT_BUDGET.gesamtMax}\``,
    `- **Visual Variety:** ${d.distinctVisualTypes.length} scene types (${d.patternInterruptTypes.length} non-chart pattern interrupts: ${d.patternInterruptTypes.join(', ') || 'none'})`,
    `- **Verified Quote:** ${plan.verifiedQuote ? `Yes (${plan.verifiedQuote.source})` : 'None (strict fallback — zero fabrication)'}`,
    '',
  ]

  if (report.llmSummary) {
    lines.push('## Auditor Summary (`gemini-helium`)', '', report.llmSummary, '')
  }

  lines.push('## 1. Fact-Check Gate (Zero Fabrication)', '')
  const allFact = [...d.factFindings, ...report.llmFindings]
  if (!allFact.length) {
    lines.push('- **PASS:** No ungrounded numbers, fabricated quotes, or factual contradictions detected.', '')
  } else {
    for (const f of allFact) {
      lines.push(`- **[${f.severity}] ${f.chapter}:** ${f.reason}\n  > \`${f.line.replace(/`/g, "'")}\``)
    }
    lines.push('')
  }

  lines.push('## 2. Originality & Anti-Template Check', '')
  lines.push(`- Boilerplate Blacklist Hits: **${d.boilerplateHits.length}**`)
  lines.push(`- Explicit Analytical Trade-Offs: **${d.abwaegungsTreffer}** (recommended >= 2)`)
  lines.push(`- Hook Rotation vs. \`video_history.json\`: **${d.hookRotationOk ? 'PASS' : 'FAIL'}**`)
  lines.push(`- Clear Independent Verdict (\`${plan.data.chapter7.actionZone.verdict}\`): **${d.hasClearVerdict ? 'PASS' : 'WARN'}**`)
  lines.push(`- Measurable Thesis Breakers: **${d.hasThesisBreakers ? `PASS (${(plan.thesisBreakers ?? plan.deepResearch?.thesisBreakers ?? []).length})` : 'WARN'}**`)
  for (const f of d.originalityFindings) {
    lines.push(`- **[${f.severity}] ${f.chapter}:** ${f.reason} (\`${f.line.replace(/`/g, "'")}\`)`)
  }
  lines.push('')

  lines.push('## 3. Pacing & Word-Budget Check', '')
  lines.push(`- Total: **${d.totalWords}** words (${d.wordBudgetOk ? 'PASS — inside 1,550–1,750' : d.wordBudgetSevereFail ? 'FAIL — severely outside budget' : 'WARN — slightly outside 1,550–1,750'})`)
  lines.push('')
  lines.push('| Chapter | Words | Target | Status |')
  lines.push('| :--- | ---: | :---: | :---: |')
  for (const ch of plan.chapters) {
    const wc = zaehleWoerter(bereinigeDisplayText(ch.displayText ?? ch.scriptText))
    const ok = wc >= ch.targetWords[0] * 0.85 && wc <= ch.targetWords[1] * 1.15
    lines.push(`| 0${ch.nummer}. ${ch.titel} | ${wc} | ${ch.targetWords[0]}–${ch.targetWords[1]} | ${ok ? 'OK' : 'WARN'} |`)
  }
  lines.push('')

  return lines.join('\n')
}

export async function fuehrePreUploadAuditAus(opts: {
  plan: VideoPlan
  projectDir: string
  historyPath?: string
  skipLlm?: boolean
}): Promise<QualityAuditReport> {
  const history = await leseVideoHistory(opts.historyPath ?? DEFAULT_VIDEO_HISTORY_PATH)
  const prevEntries = history.entries.filter(
    (e) => e.ticker.trim().toUpperCase() !== opts.plan.ticker.trim().toUpperCase(),
  )
  const previousHookType =
    prevEntries.length > 0 ? prevEntries[prevEntries.length - 1]!.hookType : null

  const deterministic = pruefeQualitaetsAuditDeterministisch({
    plan: opts.plan,
    previousHookType,
  })

  const llmRes = opts.skipLlm ? null : await rufeHeliumAudit(opts.plan)
  const llmFindings = llmRes?.findings ?? []

  const hasFail =
    deterministic.wordBudgetSevereFail ||
    deterministic.factFindings.some((f) => f.severity === 'FAIL') ||
    deterministic.originalityFindings.some((f) => f.severity === 'FAIL') ||
    llmFindings.some((f) => f.severity === 'FAIL')

  const hasWarn =
    !deterministic.wordBudgetOk ||
    deterministic.factFindings.some((f) => f.severity === 'WARN') ||
    deterministic.originalityFindings.some((f) => f.severity === 'WARN') ||
    llmFindings.some((f) => f.severity === 'WARN')

  const status: 'PASS' | 'WARN' | 'FAIL' = hasFail ? 'FAIL' : hasWarn ? 'WARN' : 'PASS'
  const markdownPath = path.join(opts.projectDir, 'quality_audit.md')

  const report: QualityAuditReport = {
    status,
    ticker: opts.plan.ticker,
    companyName: opts.plan.companyName,
    auditedAt: new Date().toISOString(),
    usedLlm: Boolean(llmRes),
    llmSummary: llmRes?.summary ?? null,
    deterministic,
    llmFindings,
    markdownPath,
  }

  await fs.mkdir(opts.projectDir, { recursive: true })
  await fs.writeFile(markdownPath, formatiereQualityAuditMarkdown(report, opts.plan), 'utf8')
  return report
}
