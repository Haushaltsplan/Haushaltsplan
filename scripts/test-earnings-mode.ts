#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für den Quarterly-Earnings-Videomodus (6–8 Minuten).
 * Aufruf: npm run test:earnings
 */
import assert from 'node:assert/strict'
import {
  berechneEarningsYoutubeChapters,
  classifyGuidanceVerdict,
  computeBeatMiss,
  computeGuidanceDelta,
  computeMarginBps,
  computeYoY,
  getGuidanceBannerPresentation,
  normalizeMoneyPairToMillions,
  recalculateAndGroundExtraction,
  verifyEvidenceQuote,
} from '@/lib/youtube/earnings/earnings-math'
import { computeRemotionYoutubeChapters, formatYoutubeMetaTxt } from '@/lib/youtube/earnings/earnings-packaging'
import { formatiereEarningsFuerElevenLabs, pruefeEarningsTtsSanity } from '@/lib/youtube/earnings/earnings-tts'
import { EARNINGS_WORT_BUDGET } from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsAntiMonotonie, pruefeEarningsVideoPlan, zaehleEarningsWoerter } from '@/lib/youtube/earnings/earnings-validator'
import {
  pruefeYppAntiSchablonen,
  waehleEinstiegsPerspektive,
  waehleVariiertenDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { istMoatShortDateiname } from '@/lib/youtube/moat-short-render-server'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'

let passed = 0
function test(name: string, fn: () => void) {
  fn()
  passed += 1
  process.stdout.write(`  [PASS] ${name}\n`)
}

process.stdout.write('Starte Quarterly-Earnings Unit-Tests...\n')

test('Deterministische Beat/Miss-Berechnung für Revenue, EPS, Margins (%) und IN-LINE', () => {
  const revBeat = computeBeatMiss(9.26, 9.02, 'money_b', 'EUR')
  assert.equal(revBeat.status, 'BEAT')
  assert.equal(revBeat.surprisePct, 2.7)
  assert.equal(revBeat.displayDelta, '+2.7%')

  const epsMiss = computeBeatMiss(2.14, 2.30, 'eps', 'USD')
  assert.equal(epsMiss.status, 'MISS')
  assert.equal(epsMiss.surpriseAbs, -0.16)
  assert.ok(epsMiss.displayDelta.startsWith('-$0.16'))

  const inline = computeBeatMiss(10.02, 10.0, 'money_b', 'USD')
  assert.equal(inline.status, 'IN-LINE')

  const pctBeat = computeBeatMiss(52.4, 51.0, 'pct', 'USD')
  assert.equal(pctBeat.status, 'BEAT')
  assert.equal(pctBeat.surpriseBps, 140)
  assert.equal(pctBeat.displayDelta, '+140 bps')
})

test('YoY %, Margin Expansion (bps) und Guidance-Delta rechnen deterministisch', () => {
  const yoy = computeYoY(7.09, 5.56, 'money_b')
  assert.equal(yoy.yoyPct, 27.5)
  assert.equal(yoy.displayYoY, '+27.5% YoY')

  const bps = computeMarginBps(36.2, 33.1)
  assert.equal(bps.diffBps, 310)
  assert.equal(bps.displayBps, '+310 bps YoY')

  const guid = computeGuidanceDelta(7.5, 8.0, 7.45)
  assert.equal(guid.midpoint, 7.75)
  assert.equal(guid.deltaPct, 4.0)
  assert.equal(guid.direction, 'RAISED')
})

test('Strict Grounding verifiziert wörtliche Zitate, Screenshot-Belege und erkennt Halluzinationen', () => {
  const corpus = 'Total net sales of €9.26 billion in Q4 2025. "AI continues to be the primary growth driver across our customer base."'
  assert.equal(verifyEvidenceQuote('Total net sales of €9.26 billion in Q4 2025', 'pdf', corpus), 'verified')
  assert.equal(
    verifyEvidenceQuote('AI continues to be the primary growth driver across our customer base', 'transcript', corpus),
    'verified',
  )
  assert.equal(verifyEvidenceQuote('Consensus EPS $6.68', 'screenshot', corpus), 'screenshot_visual')
  assert.equal(verifyEvidenceQuote('Invented metric that does not exist anywhere', 'pdf', corpus), 'unverified')
})

test('recalculateAndGroundExtraction aktualisiert abgeleitete Felder nach manuellem Edit', () => {
  const edited = structuredClone(DEFAULT_EARNINGS_PLAN.extraction)
  // DEFAULT_EARNINGS_PLAN ist bereits auf Millionen (money_m) normiert
  assert.equal(edited.headlineMetrics[0]!.unit, 'money_m')
  edited.headlineMetrics[0]!.actualValue = 8500
  edited.headlineMetrics[0]!.consensusValue = 9000
  const recalc = recalculateAndGroundExtraction(edited)
  assert.equal(recalc.headlineMetrics[0]!.status, 'MISS')
  assert.equal(recalc.headlineMetrics[0]!.surprisePct, -5.6)
  assert.equal(recalc.headlineMetrics[0]!.actualDisplay, '€8.5B')
  assert.ok(recalc.facts['ch1.revenue_actual'])
})

test('TTS Sanitizer für Earnings formatiert Q1-Q4, YoY, QoQ, bps, cRPO, Non-GAAP, Währungen und % sauber', () => {
  const raw = 'In Q4 2025, operating margin expanded +310 bps while cRPO grew 22.5% YoY and 4.1% QoQ, Non-GAAP EPS reached $3.45 and revenue hit $96.5B.'
  const tts = formatiereEarningsFuerElevenLabs(raw)
  assert.ok(tts.includes('fourth quarter 2025'), tts)
  assert.ok(tts.includes('plus 310 basis points'), tts)
  assert.ok(tts.includes('C R P O'), tts)
  assert.ok(tts.includes('22 point 5 percent year-over-year'), tts)
  assert.ok(tts.includes('4 point 1 percent quarter-over-quarter'), tts)
  assert.ok(tts.includes('non GAAP'), tts)
  assert.ok(tts.includes('3.45 dollars'), tts)
  assert.ok(tts.includes('96.5 billion dollars'), tts)
  assert.equal(pruefeEarningsTtsSanity(tts).length, 0, JSON.stringify(pruefeEarningsTtsSanity(tts)))

  const badTts = 'In Q4 revenue grew 12% YoY and 3% QoQ with +50 bps.'
  const issues = pruefeEarningsTtsSanity(badTts)
  assert.ok(issues.some((x) => x.token === 'Q4'))
  assert.ok(issues.some((x) => x.token === 'YoY'))
  assert.ok(issues.some((x) => x.token === 'QoQ'))
  assert.ok(issues.some((x) => x.token === 'bps'))
})

test('Forensische Checks (Cash Conversion, Capital Allocation) und 3-Ebenen-Guidance-Klassifizierung', () => {
  const fq = DEFAULT_EARNINGS_PLAN.extraction.forensicQuality
  assert.ok(fq)
  assert.equal(fq.earningsQuality.status, 'MIXED')
  assert.equal(fq.cashConversion.fcfConversionPct, 187.4)
  assert.equal(fq.capitalAllocation.dilutedShareCountYoYPct, -1.3)
  assert.equal(fq.capitalAllocation.sbcToBuybacksPct, 16)
  assert.equal(DEFAULT_EARNINGS_PLAN.extraction.guidance.guidanceVerdict, 'BEAT & RAISE')

  const beatMetrics = DEFAULT_EARNINGS_PLAN.extraction.headlineMetrics
  assert.equal(
    classifyGuidanceVerdict({
      headlineMetrics: beatMetrics,
      nextQuarterDirection: 'RAISED',
      nextQuarterDeltaPct: 3.2,
    }),
    'BEAT & RAISE',
  )
  assert.equal(
    classifyGuidanceVerdict({
      headlineMetrics: beatMetrics,
      nextQuarterDirection: 'REAFFIRMED',
      nextQuarterDeltaPct: 0.1,
    }),
    'BEAT & MAINTAIN',
  )
  assert.equal(
    classifyGuidanceVerdict({
      headlineMetrics: beatMetrics,
      nextQuarterDirection: 'LOWERED',
      nextQuarterDeltaPct: -2.4,
    }),
    'BEAT & LOWER',
  )
  const missMetrics = beatMetrics.map((m) => ({ ...m, status: 'MISS' as const }))
  assert.equal(
    classifyGuidanceVerdict({
      headlineMetrics: missMetrics,
      nextQuarterDirection: 'RAISED',
      nextQuarterDeltaPct: 1.5,
    }),
    'MISS',
  )

  assert.equal(getGuidanceBannerPresentation('BEAT & RAISE', 'RAISED').tone, 'green')
  assert.equal(getGuidanceBannerPresentation('BEAT & MAINTAIN', 'MIXED').badge, 'MIXED GUIDANCE')
  assert.equal(getGuidanceBannerPresentation('BEAT & LOWER', 'LOWERED').tone, 'red')
  assert.equal(getGuidanceBannerPresentation('BEAT & LOWER', 'LOWERED').badge, 'GUIDANCE CUT')
})

test('Demo-Earnings-Plan besteht Validator und liegt im 900–1.150-Wörter-Budget (6–8 Min.)', () => {
  const rep = pruefeEarningsVideoPlan(DEFAULT_EARNINGS_PLAN)
  assert.equal(rep.ok, true, JSON.stringify(rep.errors))
  assert.ok(
    rep.totalWords >= EARNINGS_WORT_BUDGET.gesamtMin && rep.totalWords <= EARNINGS_WORT_BUDGET.gesamtMax,
    `Wortzahl ${rep.totalWords} außerhalb ${EARNINGS_WORT_BUDGET.gesamtMin}–${EARNINGS_WORT_BUDGET.gesamtMax}`,
  )
  assert.equal(DEFAULT_EARNINGS_PLAN.chapters.length, 4)

  const totalByChapter = DEFAULT_EARNINGS_PLAN.chapters.reduce((s, c) => s + zaehleEarningsWoerter(c.scriptText), 0)
  assert.equal(totalByChapter, rep.totalWords)
})

test('Earnings-Validator blockt verbotene Like/Subscribe-Phrasen, Deutsch und Anti-Monotonie', () => {
  const bad = structuredClone(DEFAULT_EARNINGS_PLAN)
  bad.chapters[1]!.scriptText += ' Please smash that like button und aktie.'
  const rep = pruefeEarningsVideoPlan(bad)
  assert.equal(rep.ok, false)
  assert.ok(rep.errors.some((e) => /Verbotene Phrase/i.test(e)))
  assert.ok(rep.errors.some((e) => /deutsche Wörter/i.test(e)))

  const mono = pruefeEarningsAntiMonotonie(
    [
      { id: 'a', anchorPhrase: 'ASML shares surged', visualType: 'estimate_vs_actual', focusTarget: 'revenue' },
      { id: 'b', anchorPhrase: 'Total net sales', visualType: 'estimate_vs_actual', focusTarget: 'revenue' },
    ],
    DEFAULT_EARNINGS_PLAN.chapters[0]!.scriptText,
  )
  assert.ok(mono.some((m) => m.includes('Anti-Monotonie')))
})

test('Timeline & YouTube-Kapitel-Timestamps starten bei 00:00, 3s-Disclaimer-Outro folgt auf Kap. 4', () => {
  const tl = computeEarningsTimeline(DEFAULT_EARNINGS_PLAN)
  assert.equal(tl.chapters.length, 4)
  assert.equal(tl.chapters[0]!.from, 0)
  assert.ok(tl.silentBanner.from > 0 && tl.silentBanner.durationInFrames === 150)
  assert.equal(tl.disclaimerOutro.durationInFrames, 90)
  const ch4 = tl.chapters[3]!
  assert.ok(tl.disclaimerOutro.from >= ch4.from + ch4.durationInFrames)
  assert.equal(tl.durationInFrames, tl.disclaimerOutro.from + 90)

  const planWithAudio = structuredClone(DEFAULT_EARNINGS_PLAN)
  planWithAudio.chapters.forEach((c, idx) => {
    c.durationMs = (idx === 0 ? 90 : 120) * 1000
  })
  const ytChaps = berechneEarningsYoutubeChapters(planWithAudio.chapters)
  assert.equal(ytChaps[0]!.timestamp, '00:00')
  assert.equal(ytChaps[1]!.timestamp, '01:30')

  const remotionChaps = computeRemotionYoutubeChapters(planWithAudio)
  assert.equal(remotionChaps.length, 4)
  assert.equal(remotionChaps[0]!.timestamp, '00:00')

  assert.equal(istMoatShortDateiname('ASML-QE-20261211201500.mp4'), true)
  assert.equal(istMoatShortDateiname('ASML-LF-20261211201500.mp4'), true)
})

test('Einheiten- & Währungs-Normalisierung (M vs B, 1000x Guard, EUR vs USD Block)', () => {
  // 1. Consensus in Billions (9.02) vs Actual in Millions (9260) -> normiert auf Millionen -> +2.7% BEAT
  const norm = normalizeMoneyPairToMillions({
    label: 'Revenue',
    actualValue: 9260,
    consensusValue: 9.02,
    actualUnit: 'money_m',
    consensusUnit: 'money_b',
    fallbackCurrency: 'USD',
  })
  assert.equal(norm.currencyMismatch, false)
  assert.equal(norm.unit, 'money_m')
  assert.equal(norm.actualValue, 9260)
  assert.equal(norm.consensusValue, 9020)

  // 2. 1000x-Fehltagging bei identischem unit-Tag ("money_b" auf 9.02 und 9260)
  const scaleGuard = normalizeMoneyPairToMillions({
    label: 'Revenue',
    actualValue: 9260,
    consensusValue: 9.02,
    actualUnit: 'money_b',
    consensusUnit: 'money_b',
    fallbackCurrency: 'USD',
  })
  assert.equal(scaleGuard.unit, 'money_m')
  assert.equal(scaleGuard.actualValue, 9260)
  assert.equal(scaleGuard.consensusValue, 9020)

  // 3. Währungskonflikt (USD vs EUR) blockiert Beat/Miss
  const edited = structuredClone(DEFAULT_EARNINGS_PLAN.extraction)
  edited.headlineMetrics[0]!.consensusCurrency = 'USD'
  edited.headlineMetrics[0]!.actualCurrency = 'EUR'
  const recalc = recalculateAndGroundExtraction(edited)
  assert.equal(recalc.headlineMetrics[0]!.currencyMismatch, true)
  assert.equal(recalc.headlineMetrics[0]!.deltaDisplay, 'FX MISMATCH')
  assert.ok(recalc.warnings.some((w) => w.includes('Währungskonflikt')))
})

test('youtube_meta.txt Export enthält 3 Titel-Vorschläge, Remotion-Timestamps und Pinned Comment', () => {
  const txt = formatYoutubeMetaTxt(DEFAULT_EARNINGS_PLAN)
  assert.ok(txt.includes('=== 3 TITLE OPTIONS ==='))
  assert.ok(txt.includes('1. '))
  assert.ok(txt.includes('2. '))
  assert.ok(txt.includes('3. '))
  assert.ok(txt.includes('=== EXACT REMOTION CHAPTER TIMESTAMPS ==='))
  assert.ok(txt.includes('00:00 The Verdict: Beat or Miss?'))
  assert.ok(txt.includes('=== PINNED COMMENT (15-MIN DEEP DIVE CTA) ==='))
  assert.ok(txt.includes('15-minute'))
})

test('YPP Anti-Schablonen-Regeln im Quarterly-Earnings-Modus: Einstiegsvariation, Disclaimer & Trade-off-Prüfung', () => {
  const tickers = ['ASML', 'MSFT', 'NVDA', 'GOOGL', 'META']
  const perspectives = new Set(tickers.map((t) => waehleEinstiegsPerspektive('earnings', t).id))
  assert.ok(perspectives.size >= 3, `Erwartet >= 3 Earnings-Einstiegs-Perspektiven, erhalten: ${perspectives.size}`)

  const discNote = waehleVariiertenDisclaimerHinweis('ASML', false, 'ASML')
  assert.ok(discNote.includes('DO NOT currently hold shares'))
  assert.ok(discNote.includes('NO BOILERPLATE'))

  const badPlan = structuredClone(DEFAULT_EARNINGS_PLAN)
  badPlan.chapters[0]!.scriptText = 'Welcome back to the channel. Now let\'s look at revenue.'
  badPlan.chapters[1]!.scriptText = 'Margins were up slightly.'
  badPlan.chapters[2]!.scriptText = 'Management talked about demand.'
  badPlan.chapters[3]!.scriptText = 'Guidance stayed flat. This breakdown is for educational purposes only and is not financial advice.'

  const rep = pruefeEarningsVideoPlan(badPlan)
  assert.ok(rep.warnings.some((w) => w.includes('Anti-Schablone')))
  assert.ok(rep.warnings.some((w) => w.includes('Abwägung')))

  const cleanCheck = pruefeYppAntiSchablonen(
    'Shares jumped after hours on free cash flow upside. On one hand datacenter demand surged, on the other hand gross margin compression raises a real trade-off. While management sounded upbeat, the catch is rising capital intensity.',
  )
  assert.equal(cleanCheck.boilerplateTreffer.length, 0)
  assert.ok(cleanCheck.abwaegungsTreffer >= 2)
  assert.equal(cleanCheck.warnings.length, 0)
})

process.stdout.write(`\nAlle ${passed} Quarterly-Earnings-Tests erfolgreich bestanden!\n`)
