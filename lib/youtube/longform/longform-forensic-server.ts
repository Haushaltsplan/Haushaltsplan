/**
 * Server-seitiger Forensic-Analyst-Extractor (vorgelagert vor der Skript-Generierung):
 * Zieht bis zu 3 streng quellenbelegte Insider-Insights aus gescrapten 10-Q/10-K-Berichten
 * und Earnings-Call-Zusammenfassungen. Fehlt ein wörtlicher Quellenbeleg (`sourceEvidence`),
 * wird der betreffende Insight deterministisch verworfen.
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { ladeEarningsCallZusammenfassung } from '@/lib/portfolio-analyse/earnings-call-server'
import {
  ladeFundamentalExportAnreicherung,
  type EarningsExportPaket,
  type SecExportPaket,
} from '@/lib/portfolio-analyse/fundamentaldaten-export-anreichern-server'
import { ladeFundamentalNews, type FundamentalNewsArtikel } from '@/lib/portfolio-analyse/fundamentaldaten-news-server'
import { ladeSecCompanyKpisAusCache } from '@/lib/portfolio-analyse/sec-company-kpis-cloud-server'
import {
  baueSecKpiYoutubeBlock,
  baueVerifizierteSecKpiSummary,
  formatSecKpiPromptBlockEn,
} from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import {
  baueSecBerichtEintrag,
  ladeSecEdgarBerichteHistorie,
  ladeSecEdgarBerichtVolltext,
} from '@/lib/portfolio-analyse/sec-edgar-filings-server'
import { faktenFuerPrompt } from '@/lib/youtube/longform/longform-fakten'
import {
  bereinigeSecTextFuerForensik,
  erkenneAccountingAnomalien,
  extrahiereStrukturAuszug,
  validiereForensicInsights,
} from '@/lib/youtube/longform/longform-forensic-logik'
import type { LongformFaktenblatt, LongformForensicInsights } from '@/lib/youtube/longform/longform-types'

const MAX_QUELLEN_ZEICHEN = 25_000

async function mitTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function holeLiveSecFallbackBerichte(ticker: string): Promise<SecExportPaket['berichte']> {
  const historie = await ladeSecEdgarBerichteHistorie(ticker, { max: 5 })
  if (!historie.berichte.length) return []

  const gewaehlt: typeof historie.berichte = []
  const erster10Q = historie.berichte.find((b) => b.formular === '10-Q')
  const erster10K = historie.berichte.find((b) => b.formular === '10-K')
  const erster8K = historie.berichte.find((b) => b.formular === '8-K-ER')
  for (const cand of [erster10Q, erster10K, erster8K]) {
    if (cand && !gewaehlt.some((g) => g.accession === cand.accession)) gewaehlt.push(cand)
    if (gewaehlt.length >= 2) break
  }
  if (!gewaehlt.length && historie.berichte[0]) gewaehlt.push(historie.berichte[0])

  const out: SecExportPaket['berichte'] = []
  for (const f of gewaehlt) {
    const voll = await ladeSecEdgarBerichtVolltext(ticker, f.accession).catch(() => null)
    if (!voll?.text || voll.text.length < 200) continue
    const eintrag = voll.eintrag ?? baueSecBerichtEintrag(f, historie.cik, voll.text, true)
    out.push({
      id: eintrag.id,
      formular: eintrag.formular,
      label: eintrag.label,
      filingDatum: eintrag.filingDatum,
      berichtszeitraum: eintrag.berichtszeitraum,
      url: eintrag.url,
      accession: eintrag.accession,
      zusammenfassung: null,
      textAuszug: extrahiereStrukturAuszug(voll.text, 10_000),
    })
  }
  return out
}

function baueQuellenPaket(opts: {
  vollExport?: Record<string, unknown> | null
  dbEarnings: EarningsExportPaket | null
  dbSec: SecExportPaket | null
  liveSec?: SecExportPaket['berichte']
  newsArtikel?: FundamentalNewsArtikel[]
  secKpiPromptText?: string | null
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
  for (const list of [tabs.secBerichte?.berichte ?? [], opts.dbSec?.berichte ?? [], opts.liveSec ?? []]) {
    for (const b of list) {
      if (!b?.formular && !b?.id) continue
      const key = `${b.formular}-${b.accession || b.filingDatum || b.label}`.toLowerCase()
      const existing = secBerichte.get(key)
      const len = (b.zusammenfassung?.length ?? 0) + (b.textAuszug?.length ?? 0)
      const exLen = (existing?.zusammenfassung?.length ?? 0) + (existing?.textAuszug?.length ?? 0)
      if (!existing || len > exLen) {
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

  // Earnings Calls und SEC-Berichte gemeinsam chronologisch absteigend (neuestes Datum zuerst!),
  // damit ein neuerer 10-Q/10-K-Status ("completed July 1, 2026") nicht von einem älteren Call ("planned") überlagert wird.
  type QuellenBlock = { datum: string; text: string }
  const sortierteBloecke: QuellenBlock[] = []

  const sortedCalls = [...earningsQuartale.values()].sort((a, b) => (b.callDatum || '').localeCompare(a.callDatum || ''))
  for (const q of sortedCalls.slice(0, 6)) {
    const header = `[EARNINGS CALL: ${q.label || `Q${q.quartal} ${q.jahr}`}${q.callDatum ? ` (${q.callDatum})` : ''}${q.titel ? ` — ${q.titel}` : ''}]`
    const body = [
      q.zusammenfassung ? `Summary:\n${bereinigeSecTextFuerForensik(q.zusammenfassung)}` : '',
      q.transcriptText ? `Transcript Excerpt:\n${extrahiereStrukturAuszug(q.transcriptText, 5500)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    if (body) {
      const quartalMonat = String(Math.min(12, Math.max(1, (q.quartal || 1) * 3))).padStart(2, '0')
      sortierteBloecke.push({ datum: q.callDatum || `${q.jahr}-${quartalMonat}-01`, text: `${header}\n${body}\n` })
    }
  }

  const sortedSec = [...secBerichte.values()].sort((a, b) => (b.filingDatum || '').localeCompare(a.filingDatum || ''))
  for (const b of sortedSec.slice(0, 6)) {
    const header = `[SEC FILING: ${b.formular || 'SEC'} ${b.label || ''}${b.filingDatum ? ` (filed ${b.filingDatum})` : ''}${b.berichtszeitraum ? ` · Period ${b.berichtszeitraum}` : ''}]`
    const body = [
      b.zusammenfassung ? `Summary:\n${bereinigeSecTextFuerForensik(b.zusammenfassung)}` : '',
      b.textAuszug ? `Filing Excerpt:\n${extrahiereStrukturAuszug(b.textAuszug, 10_000)}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    if (body) sortierteBloecke.push({ datum: b.filingDatum || b.berichtszeitraum || '', text: `${header}\n${body}\n` })
  }

  sortierteBloecke.sort((a, b) => b.datum.localeCompare(a.datum))
  for (const blk of sortierteBloecke) {
    pushBlock(blk.text)
  }

  if (opts.newsArtikel?.length) {
    const zeilen = opts.newsArtikel
      .slice(0, 8)
      .map((n) => `- ${n.veroeffentlicht ? n.veroeffentlicht.slice(0, 10) : 'recent'} | ${bereinigeSecTextFuerForensik(n.titel)}`)
    pushBlock(`[RECENT NEWS HEADLINES — subordinate context only]\n${zeilen.join('\n')}\n`)
  }

  if (opts.secKpiPromptText?.trim()) {
    bloecke.push(opts.secKpiPromptText.trim())
  }
  return bloecke.join('\n---\n')
}

function buildSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      segmentInsight: {
        type: 'object',
        nullable: true,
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
        type: 'object',
        nullable: true,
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
        type: 'object',
        nullable: true,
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
        type: 'object',
        nullable: true,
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
        type: 'object',
        nullable: true,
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
      catalystInsight: {
        type: 'object',
        nullable: true,
        properties: {
          headlineMetric: { type: 'string' },
          whatIsHappening: { type: 'string' },
          positiveImpact: { type: 'string' },
          negativeImpact: { type: 'string' },
          voiceoverFact: { type: 'string' },
          sourceEvidence: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['headlineMetric', 'whatIsHappening', 'positiveImpact', 'negativeImpact', 'voiceoverFact', 'sourceEvidence', 'sourceLabel'],
      },
    },
    required: ['segmentInsight', 'accountingInsight', 'bullInsight', 'riskInsight', 'thesisGuardrails', 'catalystInsight'],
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
    let dbAnreicherung = await ladeFundamentalExportAnreicherung({ ticker }).catch(() => ({
      earningsCalls: null,
      secBerichte: null,
      moatKi: null,
      aktienanalyse: null,
    }))

    const tabs = (vollExport?.tabs ?? {}) as {
      earningsCalls?: EarningsExportPaket | null
      secBerichte?: SecExportPaket | null
    }
    const hatSecQuellen =
      (tabs.secBerichte?.berichte?.some((b) => Boolean(b.zusammenfassung || b.textAuszug)) ?? false) ||
      (dbAnreicherung.secBerichte?.berichte?.some((b) => Boolean(b.zusammenfassung || b.textAuszug)) ?? false)
    const hatEarningsQuellen =
      (tabs.earningsCalls?.quartale?.some((q) => Boolean(q.zusammenfassung || q.transcriptText)) ?? false) ||
      (dbAnreicherung.earningsCalls?.quartale?.some((q) => Boolean(q.zusammenfassung || q.transcriptText)) ?? false)
    const hatStrukturSignal = anomalien.beschreibungen.some((b) => b.includes('CRITICAL STRUCTURAL CHECK'))

    const [liveSec, newsArtikel, secCompanyKpisRaw] = await Promise.all([
      !hatSecQuellen || hatStrukturSignal
        ? mitTimeout(holeLiveSecFallbackBerichte(ticker).catch(() => []), 35_000, [])
        : Promise.resolve([]),
      mitTimeout(ladeFundamentalNews(ticker, faktenblatt.firmenname).catch(() => []), 8_000, []),
      ladeSecCompanyKpisAusCache(ticker).catch(() => null),
    ])
    const secKpiPromptText = formatSecKpiPromptBlockEn(
      faktenblatt.secKpiBlock ?? baueSecKpiYoutubeBlock(baueVerifizierteSecKpiSummary(secCompanyKpisRaw)),
    )

    if (!hatEarningsQuellen) {
      await mitTimeout(
        ladeEarningsCallZusammenfassung({ ticker, firmenname: faktenblatt.firmenname }).catch(() => null),
        15_000,
        null,
      )
      const aktualisiert = await ladeFundamentalExportAnreicherung({ ticker }).catch(() => null)
      if (aktualisiert?.earningsCalls) dbAnreicherung = { ...dbAnreicherung, earningsCalls: aktualisiert.earningsCalls }
    }

    const quellenText = baueQuellenPaket({
      vollExport,
      dbEarnings: dbAnreicherung.earningsCalls,
      dbSec: dbAnreicherung.secBerichte,
      liveSec,
      newsArtikel,
      secKpiPromptText,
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
   - catalystInsight: single BIGGEST current operational development/debate happening RIGHT NOW (whatIsHappening, positiveImpact for shareholders if it succeeds, negativeImpact if it stalls — each 1 plain-English sentence max 22 words, zero jargon).
   - voiceoverFact / holdsVoiceover / exitVoiceover: 1 crisp English sentence (10-22 words) suitable for TTS narration. For holdsVoiceover and exitVoiceover, ALWAYS spell out comparison conditions as complete English sentences with real verbs (e.g. "...as long as Search growth remains above 5%..." / "...if growth drops below 5%...") — NEVER output raw ">" or "<" operators, and always keep WACC consistent with Chapter 4.`

    const nutzer = [
      `COMPANY: ${faktenblatt.firmenname} (${ticker})`,
      segListe ? `KNOWN PRODUCT SEGMENTS (match segmentName to one of these exact names if applicable): ${segListe}` : 'KNOWN PRODUCT SEGMENTS: none (set segmentInsight to null)',
      reihenListe ? `AVAILABLE CHART SERIES (use one id in accountingInsight.targetReihe, e.g. marge, capex, gewinn, fcf, ev_ebitda, kgv): ${reihenListe}` : '',
      anomalien.beschreibungen.length
        ? `PRE-DETECTED FINANCIAL STATEMENT ANOMALIES (check SCRAPED SOURCES for the root cause):\n${anomalien.beschreibungen.map((b) => `- ${b}`).join('\n')}`
        : '',
      `VERIFIED FACT SHEET SUMMARY:\n${faktenFuerPrompt(faktenblatt).slice(0, 6000)}`,
      `PRIORITY #1 — CORPORATE ACTIONS & PORTFOLIO RESHAPING CHECK:\n` +
        `First scan SCRAPED SOURCES for any recent or pending spin-off, divestiture, discontinued operation, major M&A separation, or segment realignment.\n` +
        `CHRONOLOGY RULE: Sources are ordered newest-first, and filing/call dates matter! If an older Earnings Call describes a transaction as "planned" or "ahead", but a NEWER SEC 10-Q/10-K states it "became effective" or "was completed" on a specific date, you MUST use the newer completed status, effective date, and discontinued-operations accounting.\n` +
        `If ANY segment in KNOWN PRODUCT SEGMENTS was spun off, divested, or reclassified into discontinued operations, you MUST prioritize that exact corporate action:\n` +
        `- Put it in segmentInsight (matching that exact segmentName, direction: "gegenwind" when removed/spun off, noting the separation effective date / spun-off entity & ticker if present).\n` +
        `- Put its impact on historical vs. forward continuing-operations figures (such as why forward consensus revenue or FCF steps down optically) in accountingInsight (kapitel: "zahlen", targetReihe: "umsatz" or "fcf").`,
      `TASK: Extract 5 specific forensic structures as JSON:\n` +
        `1. segmentInsight (Chapter 2): Highest priority goes to any segment spin-off, divestiture, discontinued-operation reclassification, or realignment; otherwise identify the most notable multi-year headwind/deceleration or standout backlog tailwind and management's reason, contrasted against the headline story. Set to null if segments unavailable or unsupported.\n` +
        `2. accountingInsight (Chapter 4 "zahlen" OR Chapter 6 "bewertung"): Real accounting/structural reality check — prioritize explaining any spin-off / discontinued-operations step-down in forward estimates OR pre-detected anomalies (Net Margin > Operating Margin due to non-operating investment gains, depreciation changes, CapEx surges, M&A vs. SBC share dilution). Choose triggerKeywords (2-5 lowercase English keywords likely spoken when discussing that line/series, including e.g. "discontinued", "spin-off", "separated", or the metric name).\n` +
        `3. bullInsight & riskInsight (Chapter 7): bullInsight = one quantitative competitive/economic moat advantage from call/filing; riskInsight = most concrete operational risk raised in management commentary or analyst Q&A, explicitly stating the negative mechanism & shareholder consequence (not a vague label).\n` +
        `4. thesisGuardrails (End of Chapter 7): Derive 2 measurable KPI thresholds under holdsIf (when the thesis remains intact) and 2 measurable warning triggers under exitIf (when to revisit/exit), grounded in filings/analyst Q&A + company KPIs.\n` +
        `5. catalystInsight (Chapters 1, 2 & 7): Identify the #1 thing happening RIGHT NOW at this company (newest Earnings Call / 10-Q / 10-K / strategic bet / macro or regulatory debate) and explain clearly in plain English: whatIsHappening, positiveImpact (shareholder upside if it succeeds), and negativeImpact (shareholder downside if it stalls or backfires). Copy verbatim proof into sourceEvidence.`,
      `SCRAPED SOURCES (quote verbatim substrings from here in "sourceEvidence"):\n${quellenText}`,
    ]
      .filter(Boolean)
      .join('\n\n')

    const models = pipelineFastModelle('LONGFORM_GEMINI_FORENSIC')

    const r = await runCoachCompletion(provider.provider, provider.apiKey, system, [{ role: 'user', content: nutzer }], {
      geminiModels: models,
      geminiForcePaidApiKey: true,
      geminiServiceTier: 'flex',
      jsonResponse: { schema: buildSchema() },
      skipMessageTrim: true,
      thinkingLevel: 'low',
      timeoutMs: 90_000,
      maxOutputTokens: 8_192,
    })

    if (r.ok && r.usage) {
      erfasseGeminiPipelineUsage({
        schritt: 'SEC/Call Forensik-Extraktion',
        modell: r.model ?? models[0]!,
        rolle: 'fast',
        ...r.usage,
      })
    }

    if (!r.ok || !r.reply) {
      console.warn('[longform-forensic] Gemini-Aufruf fehlgeschlagen:', r.ok ? 'leere Antwort' : r.hint)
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
    const parsed = parseLlmJsonRobust<Record<string, unknown>>(r.reply)
    const validated = validiereForensicInsights(parsed, { quellenText, faktenblatt })
    const abgelehnt = (['segmentInsight', 'accountingInsight', 'bullInsight', 'riskInsight', 'thesisGuardrails'] as const).filter(
      (k) => parsed?.[k] != null && (!validated || validated[k] == null),
    )
    if (abgelehnt.length > 0) {
      console.log(`[longform-forensic] ${ticker}: Abgelehnte Insights wegen strenger Beleg-/Zahlenprüfung:`, abgelehnt.join(', '))
    }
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
