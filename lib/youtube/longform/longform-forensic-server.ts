/**
 * Server-seitiger Forensic-Analyst-Extractor (vorgelagert vor der Skript-Generierung):
 * Zieht bis zu 3 streng quellenbelegte Insider-Insights aus gescrapten 10-Q/10-K-Berichten
 * und Earnings-Call-Zusammenfassungen. Fehlt ein wörtlicher Quellenbeleg (`sourceEvidence`),
 * wird der betreffende Insight deterministisch verworfen.
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import {
  ladeFundamentalExportAnreicherung,
  type EarningsExportPaket,
  type SecExportPaket,
} from '@/lib/portfolio-analyse/fundamentaldaten-export-anreichern-server'
import { faktenFuerPrompt } from '@/lib/youtube/longform/longform-fakten'
import { erkenneAccountingAnomalien, validiereForensicInsights } from '@/lib/youtube/longform/longform-forensic-logik'
import type { LongformFaktenblatt, LongformForensicInsights } from '@/lib/youtube/longform/longform-types'

const MAX_QUELLEN_ZEICHEN = 45_000

function baueQuellenPaket(opts: {
  vollExport?: Record<string, unknown> | null
  dbEarnings: EarningsExportPaket | null
  dbSec: SecExportPaket | null
}): string {
  const tabs = (opts.vollExport?.tabs ?? {}) as {
    earningsCalls?: EarningsExportPaket | null
    secBerichte?: SecExportPaket | null
  }

  const earningsQuartale = new Map<string, EarningsExportPaket['quartale'][number]>()
  for (const list of [tabs.earningsCalls?.quartale ?? [], opts.dbEarnings?.quartale ?? []]) {
    for (const q of list) {
      if (!q?.label && !q?.id) continue
      const key = `${q.jahr}-${q.quartal}-${q.label}`.toLowerCase()
      const existing = earningsQuartale.get(key)
      if (!existing || (q.zusammenfassung?.length ?? 0) > (existing.zusammenfassung?.length ?? 0)) {
        earningsQuartale.set(key, q)
      }
    }
  }

  const secBerichte = new Map<string, SecExportPaket['berichte'][number]>()
  for (const list of [tabs.secBerichte?.berichte ?? [], opts.dbSec?.berichte ?? []]) {
    for (const b of list) {
      if (!b?.formular && !b?.id) continue
      const key = `${b.formular}-${b.accession || b.filingDatum || b.label}`.toLowerCase()
      const existing = secBerichte.get(key)
      if (!existing || (b.zusammenfassung?.length ?? 0) > (existing.zusammenfassung?.length ?? 0)) {
        secBerichte.set(key, b)
      }
    }
  }

  const bloecke: string[] = []
  let gesamt = 0
  const pushBlock = (text: string) => {
    if (!text.trim() || gesamt >= MAX_QUELLEN_ZEICHEN) return
    const rest = MAX_QUELLEN_ZEICHEN - gesamt
    const chunk = text.length > rest ? text.slice(0, rest) : text
    bloecke.push(chunk)
    gesamt += chunk.length
  }

  // Zuerst aktuelle Earnings-Call-Zusammenfassungen & Exzerpte (inkl. Analysten-Q&A)
  const sortedCalls = [...earningsQuartale.values()].sort((a, b) => (b.callDatum || '').localeCompare(a.callDatum || ''))
  for (const q of sortedCalls.slice(0, 6)) {
    const header = `[EARNINGS CALL: ${q.label || `Q${q.quartal} ${q.jahr}`}${q.callDatum ? ` (${q.callDatum})` : ''}${q.titel ? ` — ${q.titel}` : ''}]`
    const body = [
      q.zusammenfassung ? `Summary:\n${q.zusammenfassung}` : '',
      q.transcriptText ? `Transcript Excerpt:\n${q.transcriptText.slice(0, 5000)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    if (body) pushBlock(`${header}\n${body}\n`)
  }

  // Danach 10-K / 10-Q SEC-Berichte
  const sortedSec = [...secBerichte.values()].sort((a, b) => (b.filingDatum || '').localeCompare(a.filingDatum || ''))
  for (const b of sortedSec.slice(0, 6)) {
    const header = `[SEC FILING: ${b.formular} ${b.label || ''}${b.filingDatum ? ` (filed ${b.filingDatum})` : ''}${b.berichtszeitraum ? ` · Period ${b.berichtszeitraum}` : ''}]`
    const body = [
      b.zusammenfassung ? `Summary:\n${b.zusammenfassung}` : '',
      b.textAuszug ? `Filing Excerpt:\n${b.textAuszug.slice(0, 4500)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    if (body) pushBlock(`${header}\n${body}\n`)
  }

  return bloecke.join('\n---\n')
}

function buildSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      segmentInsight: {
        type: ['object', 'null'],
        properties: {
          segmentName: { type: 'string' },
          direction: { type: 'string', enum: ['gegenwind', 'rueckenwind'] },
          calloutText: { type: 'string' },
          voiceoverFact: { type: 'string' },
          sourceEvidence: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['segmentName', 'direction', 'calloutText', 'voiceoverFact', 'sourceEvidence', 'sourceLabel'],
      },
      accountingInsight: {
        type: ['object', 'null'],
        properties: {
          kapitel: { type: 'string', enum: ['zahlen', 'bewertung'] },
          targetReihe: { type: 'string' },
          triggerKeywords: { type: 'array', items: { type: 'string' } },
          pillText: { type: 'string' },
          voiceoverFact: { type: 'string' },
          sourceEvidence: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['kapitel', 'targetReihe', 'triggerKeywords', 'pillText', 'voiceoverFact', 'sourceEvidence', 'sourceLabel'],
      },
      bullInsight: {
        type: ['object', 'null'],
        properties: {
          headlineMetric: { type: 'string' },
          detailText: { type: 'string' },
          voiceoverFact: { type: 'string' },
          sourceEvidence: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['headlineMetric', 'detailText', 'voiceoverFact', 'sourceEvidence', 'sourceLabel'],
      },
      riskInsight: {
        type: ['object', 'null'],
        properties: {
          headlineMetric: { type: 'string' },
          detailText: { type: 'string' },
          voiceoverFact: { type: 'string' },
          sourceEvidence: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['headlineMetric', 'detailText', 'voiceoverFact', 'sourceEvidence', 'sourceLabel'],
      },
      thesisGuardrails: {
        type: ['object', 'null'],
        properties: {
          holdsIf: { type: 'array', items: { type: 'string' } },
          exitIf: { type: 'array', items: { type: 'string' } },
          holdsVoiceover: { type: 'string' },
          exitVoiceover: { type: 'string' },
          sourceEvidence: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['holdsIf', 'exitIf', 'holdsVoiceover', 'exitVoiceover', 'sourceEvidence', 'sourceLabel'],
      },
    },
    required: ['segmentInsight', 'accountingInsight', 'bullInsight', 'riskInsight', 'thesisGuardrails'],
  }
}

/**
 * Extrahiert verifizierte Forensic-Analyst-Insights für ein Longform-Projekt.
 * Gibt `null` zurück, wenn keine gescrapten Berichte/Calls vorliegen oder kein Insight
 * die strikte wörtliche Belegprüfung besteht.
 */
export async function extrahiereForensicInsights(opts: {
  ticker: string
  faktenblatt: LongformFaktenblatt
  vollExport?: Record<string, unknown> | null
}): Promise<LongformForensicInsights | null> {
  const { ticker, faktenblatt, vollExport } = opts
  try {
    const provider = resolveCoachProviderFromMode('gemini')
    if (!provider || provider.provider !== 'gemini') return null

    const anomalien = erkenneAccountingAnomalien(faktenblatt)
    const dbAnreicherung = await ladeFundamentalExportAnreicherung({ ticker }).catch(() => ({
      earningsCalls: null,
      secBerichte: null,
      moatKi: null,
      aktienanalyse: null,
    }))

    const quellenText = baueQuellenPaket({
      vollExport,
      dbEarnings: dbAnreicherung.earningsCalls,
      dbSec: dbAnreicherung.secBerichte,
    })
    if (quellenText.trim().length < 80) {
      if (!anomalien.deterministicFallback) return null
      return {
        extractedAt: new Date().toISOString(),
        segmentInsight: null,
        accountingInsight: anomalien.deterministicFallback,
        bullInsight: null,
        riskInsight: null,
        thesisGuardrails: null,
      }
    }

    const segListe = (faktenblatt.segmente?.eintraege ?? []).map((e) => `${e.name} (${e.anteilPct}%)`).join(', ')
    const reihenListe = faktenblatt.reihen.map((r) => `${r.id}: ${r.label}`).join(', ')

    const system = `You are a Forensic Financial Analyst extracting strictly grounded insights from SEC 10-K/10-Q summaries and Earnings Call summaries.
CRITICAL ANTI-HALLUCINATION RULES:
1. Use ONLY numbers, percentages, dollar figures, and causal explanations explicitly present in the provided SCRAPED SOURCES or VERIFIED FACT SHEET. Never calculate, extrapolate, or invent numbers.
2. For EVERY non-null insight, copy an exact, verbatim substring (at least 20 characters, unmodified, in the original language of the source text) from SCRAPED SOURCES into "sourceEvidence". If you cannot quote an exact verbatim line from SCRAPED SOURCES, return null for that insight.
3. All viewer-facing fields ("calloutText", "pillText", "headlineMetric", "detailText", "voiceoverFact", "holdsIf", "exitIf", "holdsVoiceover", "exitVoiceover") MUST be written in natural, concise ENGLISH (even if SCRAPED SOURCES is in German — translate accurately without altering numbers).
4. Length caps:
   - segmentInsight.calloutText: max 12 words (compact one-line note, e.g. "3-yr decline · AI summaries reduce clicks to third-party sites").
   - accountingInsight.pillText: max 10 words in UPPERCASE (e.g. "GAAP NET INCOME LIFTED BY NON-OPERATING GAINS").
   - bullInsight.headlineMetric / riskInsight.headlineMetric: max 6 words in UPPERCASE (e.g. "~30% LOWER AI COMPUTE COST", "$205B CAPEX WAVE").
   - bullInsight.detailText / riskInsight.detailText: 1 short two-line factual sentence (max 22 words).
   - thesisGuardrails.holdsIf / exitIf: arrays of exactly 2 crisp, measurable KPI condition strings (max 10 words each, e.g. "Search growth > 5%", "Operating margin < 28%").
   - voiceoverFact / holdsVoiceover / exitVoiceover: 1 crisp English sentence (10-22 words) suitable for TTS narration.`

    const nutzer = [
      `COMPANY: ${faktenblatt.firmenname} (${ticker})`,
      segListe ? `KNOWN PRODUCT SEGMENTS (match segmentName to one of these exact names if applicable): ${segListe}` : 'KNOWN PRODUCT SEGMENTS: none (set segmentInsight to null)',
      reihenListe ? `AVAILABLE CHART SERIES (use one id in accountingInsight.targetReihe, e.g. marge, capex, gewinn, fcf, ev_ebitda, kgv): ${reihenListe}` : '',
      anomalien.beschreibungen.length
        ? `PRE-DETECTED FINANCIAL STATEMENT ANOMALIES (check SCRAPED SOURCES for the root cause):\n${anomalien.beschreibungen.map((b) => `- ${b}`).join('\n')}`
        : '',
      `VERIFIED FACT SHEET SUMMARY:\n${faktenFuerPrompt(faktenblatt).slice(0, 6000)}`,
      `TASK: Extract 4 specific forensic structures as JSON:\n` +
        `1. segmentInsight (Chapter 2): Identify the most notable segment divergence (multi-year headwind/deceleration or standout backlog tailwind) and management's reason, framed to contrast with the headline story. Set to null if segments unavailable or unsupported.\n` +
        `2. accountingInsight (Chapter 4 "zahlen" OR Chapter 6 "bewertung"): Real accounting/margin/CapEx/SBC reality check (especially explaining any pre-detected anomaly such as Net Margin > Operating Margin due to non-operating investment gains, depreciation changes, CapEx surges, or SBC dilution). Choose triggerKeywords (2-5 lowercase English keywords likely spoken when discussing that line/series).\n` +
        `3. bullInsight & riskInsight (Chapter 7): bullInsight = one quantitative competitive/economic moat advantage from call/filing; riskInsight = most concrete operational risk raised in management commentary or analyst Q&A.\n` +
        `4. thesisGuardrails (End of Chapter 7): Derive 2 measurable KPI thresholds under holdsIf (when the thesis remains intact) and 2 measurable warning triggers under exitIf (when to revisit/exit), grounded in filings/analyst Q&A + company KPIs.`,
      `SCRAPED SOURCES (quote verbatim substrings from here in "sourceEvidence"):\n${quellenText}`,
    ]
      .filter(Boolean)
      .join('\n\n')

    const envModels = process.env.LONGFORM_GEMINI_FORENSIC?.split(/[,;\s]+/).filter(Boolean) ?? []
    const models = [...new Set([...envModels, 'gemini-4-argon', 'gemini-3.1-pro-preview', 'gemini-4-hydrogen', 'gemini-3.8-flash'])]

    const r = await runCoachCompletion(provider.provider, provider.apiKey, system, [{ role: 'user', content: nutzer }], {
      geminiModels: models,
      geminiForcePaidApiKey: true,
      jsonResponse: { schema: buildSchema() },
      skipMessageTrim: true,
      thinkingLevel: 'medium',
      timeoutMs: 90_000,
    })

    if (!r.ok || !r.reply) {
      if (!anomalien.deterministicFallback) return null
      return {
        extractedAt: new Date().toISOString(),
        segmentInsight: null,
        accountingInsight: anomalien.deterministicFallback,
        bullInsight: null,
        riskInsight: null,
        thesisGuardrails: null,
      }
    }
    const parsed = JSON.parse(r.reply)
    const validated = validiereForensicInsights(parsed, { quellenText, faktenblatt })
    if (!validated) {
      if (!anomalien.deterministicFallback) return null
      return {
        extractedAt: new Date().toISOString(),
        segmentInsight: null,
        accountingInsight: anomalien.deterministicFallback,
        bullInsight: null,
        riskInsight: null,
        thesisGuardrails: null,
      }
    }
    if (!validated.accountingInsight && anomalien.deterministicFallback) {
      validated.accountingInsight = anomalien.deterministicFallback
    }
    return validated
  } catch (e) {
    console.warn('[longform-forensic] Extraktion fehlgeschlagen (Fallback auf Standard-Skript):', e instanceof Error ? e.message : e)
    return null
  }
}
