#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für den Quarterly-Earnings-Videomodus (6–8 Minuten, 5 Kapitel, 1,1× Tempo).
 * Aufruf: npm run test:earnings
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { strToU8, zipSync } from 'fflate'
import {
  parseEarningsFile,
  parsePptxBufferToText,
  parseXlsxBufferToText,
} from '@/lib/youtube/earnings/earnings-file-parser'
import {
  baueLeerenEarningsPlan,
  berechneEarningsYoutubeChapters,
  classifyGuidanceVerdict,
  computeBeatMiss,
  computeGuidanceDelta,
  computeMarginBps,
  computeYoY,
  detectExcludeGrossMarginFromNotes,
  getGuidanceBannerPresentation,
  normalizeMoneyPairToMillions,
  recalculateAndGroundExtraction,
  resolveEarningsBrandColor,
  verifyEvidenceQuote,
} from '@/lib/youtube/earnings/earnings-math'
import { computeRemotionYoutubeChapters, formatYoutubeMetaTxt } from '@/lib/youtube/earnings/earnings-packaging'
import { easeOutCubic, formatAnimatedDisplay } from '../remotion/earnings/components/EarningsMotion'
import {
  computeEarningsCh01Sync,
  computeEarningsCh02Sync,
  computeEarningsCh03Sync,
  computeEarningsCh04Sync,
  computeEarningsCh05Sync,
  deriveCh01HookContrast,
  deriveCh01QualityCards,
  deriveCh01ReactionAnalysis,
  extractCh01GuidingQuestion,
  resolveMetricBeatMissStatus,
} from '@/lib/youtube/earnings/earnings-scene-sync'
import {
  baueEarningsTtsUndDisplayText,
  bereinigeEarningsStotterer,
  earningsKapitelStabilityV4,
  formatiereEarningsFuerElevenLabs,
  normalisiereGrosseMillionenImSkript,
  pruefeEarningsTtsSanity,
} from '@/lib/youtube/earnings/earnings-tts'
import { waehleRotierendenHookTyp } from '@/lib/youtube/longform-v2/video-history'
import {
  EARNINGS_KAPITEL_SPECS,
  EARNINGS_STANDARD_TEMPO,
  EARNINGS_WORT_BUDGET,
  resolveEarningsTempo,
} from '@/lib/youtube/earnings/earnings-types'
import {
  pruefeEarningsAntiMonotonie,
  pruefeEarningsKapitel,
  pruefeEarningsVideoPlan,
  zaehleEarningsWoerter,
} from '@/lib/youtube/earnings/earnings-validator'
import {
  pruefeYppAntiSchablonen,
  waehleEinstiegsPerspektive,
  waehleVariiertenDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { auditiereEarningsAlsAnalyst } from '@/lib/youtube/agent/analyst-data-auditor'
import { istMoatShortDateiname } from '@/lib/youtube/moat-short-render-server'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'
import {
  computeEarningsTimeline,
  detectEarningsAudioStutterCutsMs,
  EARNINGS_CHAPTER_BUMPER_FRAMES,
  EARNINGS_DISCLAIMER_OUTRO_FRAMES,
} from '@/remotion/earnings/earnings-timeline'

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

test('YoY % (inkl. Vorzeichenwechsel-Schutz), Margin Expansion (bps) und Guidance-Delta rechnen deterministisch', () => {
  const yoy = computeYoY(7.09, 5.56, 'money_b')
  assert.equal(yoy.yoyPct, 27.5)
  assert.equal(yoy.displayYoY, '+27.5% YoY')

  const turnProf = computeYoY(1.2, -0.45, 'eps')
  assert.equal(turnProf.yoyPct, null)
  assert.equal(turnProf.displayYoY, 'Turned profitable')

  const swungLoss = computeYoY(-0.3, 0.8, 'eps')
  assert.equal(swungLoss.yoyPct, null)
  assert.equal(swungLoss.displayYoY, 'Swung to loss')

  const bps = computeMarginBps(36.2, 33.1)
  assert.equal(bps.diffBps, 310)
  assert.equal(bps.displayBps, '+310 bps YoY')

  const guid = computeGuidanceDelta(7.5, 8.0, 7.45)
  assert.equal(guid.midpoint, 7.75)
  assert.equal(guid.deltaPct, 4.0)
  assert.equal(guid.direction, 'RAISED')
})

test('Excel (.xlsx) & PowerPoint (.pptx) Parser extrahieren Tabellen, Folien & Speaker Notes sauber', () => {
  const xlsxZip = zipSync({
    'xl/workbook.xml': strToU8(
      '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Consensus" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
    'xl/sharedStrings.xml': strToU8('<sst><si><t>Metric</t></si><si><t>Consensus</t></si><si><t>Revenue</t></si></sst>'),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>9.02</v></c></row></sheetData></worksheet>',
    ),
  })
  const xlsxText = parseXlsxBufferToText(Buffer.from(xlsxZip))
  assert.ok(xlsxText.includes('### Sheet: Consensus'), xlsxText)
  assert.ok(xlsxText.includes('Metric | Consensus'), xlsxText)
  assert.ok(xlsxText.includes('Revenue | 9.02'), xlsxText)

  const pptxZip = zipSync({
    'ppt/slides/slide1.xml': strToU8(
      '<p:sld><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Q4 Net Bookings €7.09B</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>',
    ),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(
      '<Relationships><Relationship Id="rId1" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
    ),
    'ppt/notesSlides/notesSlide1.xml': strToU8(
      '<p:notes><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>AI lithography demand accelerated strongly.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>',
    ),
  })
  const pptxText = parsePptxBufferToText(Buffer.from(pptxZip))
  assert.ok(pptxText.includes('--- Slide 1 ---'), pptxText)
  assert.ok(pptxText.includes('Q4 Net Bookings €7.09B'), pptxText)
  assert.ok(pptxText.includes('[Speaker Notes] AI lithography demand accelerated strongly.'), pptxText)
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

test('recalculateAndGroundExtraction berechnet Segmente, Balance Sheet, Bruttomarge-Direktive & Facts', () => {
  const edited = structuredClone(DEFAULT_EARNINGS_PLAN.extraction)
  assert.equal(edited.headlineMetrics[0]!.unit, 'money_m')
  edited.headlineMetrics[0]!.actualValue = 8500
  edited.headlineMetrics[0]!.consensusValue = 9000
  const recalc = recalculateAndGroundExtraction(edited)
  assert.equal(recalc.headlineMetrics[0]!.status, 'MISS')
  assert.equal(recalc.headlineMetrics[0]!.surprisePct, -5.6)
  assert.equal(recalc.headlineMetrics[0]!.actualDisplay, '€8.5B')
  assert.ok(recalc.facts['ch1.revenue_actual'])
  assert.ok(recalc.facts['ch2.seg.net_system_sales_actual'])
  assert.ok(recalc.facts['ch3.net_cash_m'])
  assert.equal(recalc.balanceSheet?.netCashM, 8060)

  // Bank/REIT oder explizite Bruttomarge-Ausblendung
  assert.equal(detectExcludeGrossMarginFromNotes('Bitte ohne Bruttomarge auswerten'), true)
  assert.equal(detectExcludeGrossMarginFromNotes('', 'Financials'), true)
  const noGm = recalculateAndGroundExtraction({
    ...structuredClone(DEFAULT_EARNINGS_PLAN.extraction),
    directives: { excludeGrossMargin: true },
  })
  assert.equal(noGm.excludeGrossMargin, true)
  assert.ok(!noGm.marginCashflow.margins.some((m) => m.id === 'gross_margin'))
  assert.equal(noGm.facts['ch3.gross_margin'], undefined)
})

test('TTS Sanitizer für Earnings formatiert Finanzkürzel (CET1, NII, ROIC, FFO, Q1-Q4, bps, %) sauber', () => {
  const raw = 'In Q4 2025, operating margin expanded +310 bps while cRPO grew 22.5% YoY and 4.1% QoQ, ROIC hit 18.2%, Non-GAAP EPS reached $3.45 and revenue hit $96.5B.'
  const tts = formatiereEarningsFuerElevenLabs(raw)
  assert.ok(tts.includes('fourth quarter 2025'), tts)
  assert.ok(tts.includes('plus 310 basis points'), tts)
  assert.ok(tts.includes('C R P O'), tts)
  assert.ok(tts.includes('R O I C'), tts)
  assert.ok(tts.includes('22 point 5 percent year-over-year'), tts)
  assert.ok(tts.includes('4 point 1 percent quarter-over-quarter'), tts)
  assert.ok(tts.includes('non-gap'), tts)
  assert.ok(tts.includes('3.45 dollars'), tts)
  assert.ok(tts.includes('96.5 billion dollars'), tts)
  assert.equal(pruefeEarningsTtsSanity(tts).length, 0, JSON.stringify(pruefeEarningsTtsSanity(tts)))

  const billionConvTts = formatiereEarningsFuerElevenLabs(
    'GAAP EPS was $1.58 while SBC hit $1,140 million, CapEx reached $1,907 million, add-backs jumped $1,500M and restructuring cost $688 million.',
  )
  assert.ok(!/\bGAAP\b/.test(billionConvTts), billionConvTts)
  assert.ok(billionConvTts.includes('gap earnings per share was 1.58 dollars'), billionConvTts)
  assert.ok(billionConvTts.includes('1.14 billion dollars'), billionConvTts)
  assert.ok(billionConvTts.includes('1.91 billion dollars'), billionConvTts)
  assert.ok(billionConvTts.includes('1.50 billion dollars'), billionConvTts)
  assert.ok(billionConvTts.includes('688 million dollars'), billionConvTts)
  assert.equal(pruefeEarningsTtsSanity(billionConvTts).length, 0, JSON.stringify(pruefeEarningsTtsSanity(billionConvTts)))

  assert.equal(
    normalisiereGrosseMillionenImSkript('CapEx hit $1,907 million while SBC reached $1,140 million and buybacks were $1,500M.'),
    'CapEx hit $1.91 billion while SBC reached $1.14 billion and buybacks were $1.50B.',
  )
  const extraTts = formatiereEarningsFuerElevenLabs(
    'Cash burn reached $1,907.5 million with $1,907-million add-backs, leaving flexibility on the balance, on the sheet.',
  )
  assert.ok(extraTts.includes('1.91 billion dollars'), extraTts)
  assert.ok(extraTts.includes('balance sheet'), extraTts)

  const unstuttered = bereinigeEarningsStotterer(
    'The the company delivered oper-operating income on the balance on the sheet and revenue. revenue with re-rating potential for co-ceo.',
  )
  assert.equal(
    unstuttered,
    'The company delivered operating income on the balance sheet and revenue with re-rating potential for co-ceo.',
  )

  const badTts = 'In Q4 revenue grew 12% YoY, margin margin hit GAAP $1,907 million and +50 bps.'
  const issues = pruefeEarningsTtsSanity(badTts)
  assert.ok(issues.some((x) => x.token === 'Q4'))
  assert.ok(issues.some((x) => x.token === 'YoY'))
  assert.ok(issues.some((x) => x.token === 'bps'))
  assert.ok(issues.some((x) => x.token === 'GAAP'))
  assert.ok(issues.some((x) => /1,907 million/i.test(x.token)))
  assert.ok(issues.some((x) => /margin margin/i.test(x.token)))
})

test('Forensische Checks, 3-Ebenen-Guidance & Markenfarben/Musik-Fallback', () => {
  const fq = DEFAULT_EARNINGS_PLAN.extraction.forensicQuality
  assert.ok(fq)
  assert.equal(fq.earningsQuality.status, 'MIXED')
  assert.equal(fq.cashConversion.fcfConversionPct, 187.4)
  assert.equal(fq.capitalAllocation.dilutedShareCountYoYPct, -1.3)
  assert.equal(fq.capitalAllocation.sbcToBuybacksPct, 16)
  assert.equal(DEFAULT_EARNINGS_PLAN.extraction.guidance.guidanceVerdict, 'BEAT & RAISE')
  assert.equal(DEFAULT_EARNINGS_PLAN.extraction.guidance.guidanceStatus, 'NUMERIC_RANGE')

  assert.equal(
    classifyGuidanceVerdict({
      headlineMetrics: DEFAULT_EARNINGS_PLAN.extraction.headlineMetrics,
      nextQuarterDirection: 'LOWERED',
      nextQuarterDeltaPct: -2.4,
    }),
    'BEAT & LOWER',
  )
  assert.equal(getGuidanceBannerPresentation('BEAT & RAISE', 'RAISED').tone, 'green')
  assert.equal(getGuidanceBannerPresentation('BEAT & LOWER', 'LOWERED').badge, 'GUIDANCE CUT')

  assert.ok(resolveEarningsBrandColor('NVDA').startsWith('#'))
  assert.equal(DEFAULT_EARNINGS_PLAN.musicEnabled, false)
  assert.equal(DEFAULT_EARNINGS_PLAN.musicVolume, 0)
  assert.equal(DEFAULT_EARNINGS_PLAN.backgroundMusicSrc, null)
})

test('5-Kapitel Demo-Earnings-Plan besteht Validator und liegt im 6–8-Minuten-Budget (1,1× Export-Tempo)', () => {
  assert.equal(EARNINGS_KAPITEL_SPECS.length, 5)
  assert.equal(EARNINGS_WORT_BUDGET.gesamtMin, 740)
  assert.equal(EARNINGS_WORT_BUDGET.gesamtMax, 900)
  const specMin = EARNINGS_KAPITEL_SPECS.reduce((s, k) => s + k.zielWoerterMin, 0)
  const specMax = EARNINGS_KAPITEL_SPECS.reduce((s, k) => s + k.zielWoerterMax, 0)
  const specMid = Math.round((specMin + specMax) / 2)
  assert.ok(specMid >= EARNINGS_WORT_BUDGET.gesamtMin && specMid <= EARNINGS_WORT_BUDGET.gesamtMax)
  assert.ok(specMax <= EARNINGS_WORT_BUDGET.gesamtMax)

  assert.equal(EARNINGS_STANDARD_TEMPO, 1.1)
  const rep = pruefeEarningsVideoPlan(DEFAULT_EARNINGS_PLAN)
  assert.equal(rep.ok, true, JSON.stringify(rep.errors))
  assert.equal(
    rep.warnings.filter((w) => /Rhythmus|Fließband|Vorlesungs/i.test(w)).length,
    0,
    JSON.stringify(rep.warnings),
  )
  assert.ok(
    rep.totalWords >= EARNINGS_WORT_BUDGET.gesamtMin && rep.totalWords <= EARNINGS_WORT_BUDGET.gesamtMax,
    `Wortzahl ${rep.totalWords} außerhalb ${EARNINGS_WORT_BUDGET.gesamtMin}–${EARNINGS_WORT_BUDGET.gesamtMax}`,
  )
  assert.ok(rep.estimatedMinutes >= 6.0 && rep.estimatedMinutes <= 8.0, `Laufzeit ${rep.estimatedMinutes} Min.`)
  const repSlow10 = pruefeEarningsVideoPlan({ ...DEFAULT_EARNINGS_PLAN, wiedergabeTempo: 1 })
  assert.ok(repSlow10.estimatedMinutes <= 8.0, `Laufzeit bei 1.0x (${repSlow10.estimatedMinutes} Min.) überschreitet 8.0 Min.!`)
  assert.equal(DEFAULT_EARNINGS_PLAN.chapters.length, 5)

  const totalByChapter = DEFAULT_EARNINGS_PLAN.chapters.reduce((s, c) => s + zaehleEarningsWoerter(c.scriptText), 0)
  assert.equal(totalByChapter, rep.totalWords)

  const leer = baueLeerenEarningsPlan({ projectId: 'test-nvda', extraction: DEFAULT_EARNINGS_PLAN.extraction })
  assert.equal(leer.chapters.length, 5)
  assert.equal(leer.wiedergabeTempo, 1.1)
  assert.equal(leer.musicEnabled, false)
  assert.equal(leer.backgroundMusicSrc, null)
})

test('Earnings-Validator blockt verbotene Phrasen, Deutsch, Gross-Margin-Verstoß & Anti-Monotonie', () => {
  const bad = structuredClone(DEFAULT_EARNINGS_PLAN)
  bad.chapters[1]!.scriptText += ' Please smash that like button und aktie.'
  bad.extraction.excludeGrossMargin = true
  const rep = pruefeEarningsVideoPlan(bad)
  assert.equal(rep.ok, false)
  assert.ok(rep.errors.some((e) => /Verbotene Phrase/i.test(e)))
  assert.ok(rep.errors.some((e) => /deutsche Wörter/i.test(e)))
  assert.ok(rep.errors.some((e) => /Gross Margin/i.test(e)))

  const wrongCh = structuredClone(DEFAULT_EARNINGS_PLAN)
  wrongCh.chapters[4]!.scriptText += ' Tap like and subscribe for more.'
  const wrongRep = pruefeEarningsVideoPlan(wrongCh)
  assert.equal(wrongRep.ok, false)
  assert.ok(wrongRep.errors.some((e) => /ch02_growth_kpis/i.test(e)))

  const tlCh2 = computeEarningsTimeline(DEFAULT_EARNINGS_PLAN)
  const ch2 = tlCh2.chapters[1]!
  assert.equal(tlCh2.silentBanner.spokenBridge, true)
  assert.equal(tlCh2.silentBanner.nextChapterLabel, 'UP NEXT · 03 MARGINS & CASH FLOW')
  assert.ok(tlCh2.silentBanner.from >= ch2.from && tlCh2.silentBanner.from < ch2.from + ch2.durationInFrames)
  assert.ok(tlCh2.silentBanner.durationInFrames >= 150)

  const mono = pruefeEarningsAntiMonotonie(
    [
      { id: 'a', anchorPhrase: 'ASML jumped 6.4 percent', visualType: 'estimate_vs_actual', focusTarget: 'revenue' },
      { id: 'b', anchorPhrase: 'Total net sales', visualType: 'estimate_vs_actual', focusTarget: 'revenue' },
    ],
    DEFAULT_EARNINGS_PLAN.chapters[0]!.scriptText,
  )
  assert.ok(mono.some((m) => m.includes('Anti-Monotonie')))

  const boring = structuredClone(DEFAULT_EARNINGS_PLAN.chapters[3]!)
  boring.scriptText =
    'Stepping into the call. First, demand stayed strong. Second, margins held steady. Third, management talked about growth. Here is one more sentence.'
  const boringCheck = pruefeEarningsKapitel(boring, DEFAULT_EARNINGS_PLAN.extraction.facts)
  assert.ok(boringCheck.warnings.some((w) => w.includes('Fließband-Übergang')))
  assert.ok(boringCheck.warnings.some((w) => w.includes('Vorlesungs-Aufzählung')))
})

test('Timeline (1,5s Bumper + 1,1× Tempo + Stotter-Cut), Scene-Sync & YouTube-Kapitel funktionieren', () => {
  const tl11 = computeEarningsTimeline(DEFAULT_EARNINGS_PLAN)
  const tl10 = computeEarningsTimeline({ ...DEFAULT_EARNINGS_PLAN, wiedergabeTempo: 1 })
  assert.equal(tl11.chapters.length, 5)
  assert.equal(tl11.chapters[0]!.bumperFrom, 0)
  assert.equal(tl11.chapters[0]!.bumperDurationInFrames, 0)
  assert.equal(tl11.chapters[0]!.from, 0)
  assert.equal(tl11.chapters[1]!.bumperDurationInFrames, EARNINGS_CHAPTER_BUMPER_FRAMES)
  assert.ok(tl11.durationInFrames < tl10.durationInFrames, '1,1× Tempo muss kürzer als 1,0× sein')
  assert.equal(tl11.disclaimerOutro.durationInFrames, EARNINGS_DISCLAIMER_OUTRO_FRAMES)

  const cuts = detectEarningsAudioStutterCutsMs({
    scriptText: 'ASML delivered strong bookings.',
    wordTimings: [
      { text: 'ASML', startMs: 0, endMs: 200 },
      { text: 'deliv-', startMs: 210, endMs: 420 },
      { text: 'delivered', startMs: 450, endMs: 700 },
      { text: 'strong', startMs: 710, endMs: 950 },
      { text: 'bookings.', startMs: 960, endMs: 1200 },
    ],
  })
  assert.equal(cuts.length, 1)

  const ch1Sync = computeEarningsCh01Sync({
    plan: DEFAULT_EARNINGS_PLAN,
    beats: tl11.chapters[0]!.beats,
    durationInFrames: tl11.chapters[0]!.durationInFrames,
  })
  assert.ok(ch1Sync.scoreboardStartFrame > 0)
  assert.equal(ch1Sync.activeMetricIdAt(0, 'reaction_hero'), null)
  assert.ok(ch1Sync.metricRevealFrames['revenue'] != null)
  assert.ok((ch1Sync.metricRevealFrames['eps'] ?? 0) > (ch1Sync.metricRevealFrames['revenue'] ?? 0))
  assert.equal(ch1Sync.activeMetricIdAt(ch1Sync.metricRevealFrames['eps']! + 5, 'eps_zoom'), 'eps')
  assert.equal(ch1Sync.activeMetricIdAt(ch1Sync.metricRevealFrames['fcf']! + 5, ''), 'fcf')
  assert.ok(ch1Sync.activeMetricRangeAt(ch1Sync.metricRevealFrames['eps']! + 5, 'eps_zoom') != null)
  assert.equal(formatAnimatedDisplay('€9.26B', 1), '€9.26B')
  assert.equal(formatAnimatedDisplay('€9.26B', 0), '€0.00B')
  assert.equal(formatAnimatedDisplay('+6.4%', 0.5), '+5.6%')
  assert.equal(easeOutCubic(0, 0, 9), 0)
  assert.ok(easeOutCubic(4, 0, 9) > 0 && easeOutCubic(4, 0, 9) < 1)
  assert.equal(easeOutCubic(9, 0, 9), 1)
  assert.equal(easeOutCubic(20, 0, 9), 1)
  const ch2Sync = computeEarningsCh02Sync({
    plan: DEFAULT_EARNINGS_PLAN,
    beats: tl11.chapters[1]!.beats,
    durationInFrames: tl11.chapters[1]!.durationInFrames,
  })
  assert.ok(ch2Sync.segmentsStart > 0)
  assert.ok(ch2Sync.activeKpiRangeAt(5, '') != null)
  const ch3Sync = computeEarningsCh03Sync({
    plan: DEFAULT_EARNINGS_PLAN,
    beats: tl11.chapters[2]!.beats,
    durationInFrames: tl11.chapters[2]!.durationInFrames,
  })
  assert.ok(ch3Sync.cashPhaseStart > 0)
  assert.equal(ch3Sync.activeMarginIdAt(5, 'gross_margin'), 'gross_margin')
  const ch4Sync = computeEarningsCh04Sync({
    plan: DEFAULT_EARNINGS_PLAN,
    beats: tl11.chapters[3]!.beats,
    durationInFrames: tl11.chapters[3]!.durationInFrames,
  })
  assert.ok(ch4Sync.revealFrames['call_1'] === 0)
  assert.ok(ch4Sync.qaSummaryFrame > 0)
  assert.ok(ch4Sync.activeInsightRangeAt(0, '') != null)
  const ch5Sync = computeEarningsCh05Sync({
    plan: DEFAULT_EARNINGS_PLAN,
    beats: tl11.chapters[4]!.beats,
    durationInFrames: tl11.chapters[4]!.durationInFrames,
  })
  assert.ok(ch5Sync.guardrailsStart > 0)
  assert.ok(ch5Sync.valuationFrame > 0 && ch5Sync.valuationFrame <= ch5Sync.guardrailsStart)

  const planWithAudio = structuredClone(DEFAULT_EARNINGS_PLAN)
  planWithAudio.chapters.forEach((c, idx) => {
    c.durationMs = (idx === 0 ? 80 : 95) * 1000
  })
  const ytChaps = berechneEarningsYoutubeChapters(planWithAudio.chapters, 1.1)
  assert.equal(ytChaps.length, 5)
  assert.equal(ytChaps[0]!.timestamp, '00:00')
  const remotionChaps = computeRemotionYoutubeChapters(planWithAudio)
  assert.equal(remotionChaps.length, 5)
  assert.equal(remotionChaps[0]!.timestamp, '00:00')
  assert.equal(istMoatShortDateiname('ASML-QE-20261211201500.mp4'), true)
})

test('Einheiten- & Währungs-Normalisierung (M vs B, 1000x Guard, EUR vs USD Block)', () => {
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

  const negScaleGuard = normalizeMoneyPairToMillions({
    label: 'Free Cash Flow',
    actualValue: -24.42,
    consensusValue: -18000,
    actualUnit: 'money_m',
    consensusUnit: 'money_m',
    fallbackCurrency: 'USD',
  })
  assert.equal(negScaleGuard.unit, 'money_m')
  assert.equal(negScaleGuard.actualValue, -24420)
  assert.equal(negScaleGuard.consensusValue, -18000)
  assert.equal(computeBeatMiss(negScaleGuard.actualValue, negScaleGuard.consensusValue, 'money_m', 'USD').status, 'MISS')

  const edited = structuredClone(DEFAULT_EARNINGS_PLAN.extraction)
  edited.headlineMetrics[0]!.consensusCurrency = 'USD'
  edited.headlineMetrics[0]!.actualCurrency = 'EUR'
  const recalc = recalculateAndGroundExtraction(edited)
  assert.equal(recalc.headlineMetrics[0]!.currencyMismatch, true)
  assert.equal(recalc.headlineMetrics[0]!.deltaDisplay, 'FX MISMATCH')
  assert.ok(recalc.warnings.some((w) => w.includes('Währungskonflikt')))
})

test('youtube_meta.txt & YPP Anti-Schablonen-Regeln bestehen alle Prüfungen', () => {
  const txt = formatYoutubeMetaTxt(DEFAULT_EARNINGS_PLAN)
  assert.ok(txt.includes('=== 3 TITLE OPTIONS ==='))
  assert.ok(txt.includes('=== EXACT REMOTION CHAPTER TIMESTAMPS ==='))
  assert.ok(txt.includes('00:00 The Verdict: Beat, Miss & Market Reaction'))
  assert.ok(txt.includes('=== PINNED COMMENT (15-MIN DEEP DIVE CTA) ==='))

  const tickers = ['ASML', 'MSFT', 'NVDA', 'GOOGL', 'META']
  const perspectives = new Set(tickers.map((t) => waehleEinstiegsPerspektive('earnings', t).id))
  assert.ok(perspectives.size >= 3)

  const discNote = waehleVariiertenDisclaimerHinweis('ASML', false, 'ASML')
  assert.ok(discNote.includes('DO NOT currently hold shares'))
  assert.ok(discNote.includes('NO BOILERPLATE'))

  const cleanCheck = pruefeYppAntiSchablonen(
    'Shares jumped after hours on free cash flow upside. On one hand datacenter demand surged, on the other hand gross margin compression raises a real trade-off. While management sounded upbeat, the catch is rising capital intensity.',
  )
  assert.equal(cleanCheck.boilerplateTreffer.length, 0)
  assert.ok(cleanCheck.abwaegungsTreffer >= 2)
})

test('Bereich 3 Vorquartale: Parser, Anti-Contamination Firewall & prior.* Fakten', async () => {
  const pqAtt = await parseEarningsFile(
    {
      name: 'Q3_2025_Call_Transcript.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('In Q3 2025, management promised High-NA shipments accelerate in 2026.', 'utf8'),
    },
    'prior_quarters',
  )
  assert.equal(pqAtt.column, 'prior_quarters')
  assert.equal(pqAtt.sourceKind, 'transcript')

  const exWithPrior = structuredClone(DEFAULT_EARNINGS_PLAN.extraction)
  // Zitat existiert NUR im Vorquartals-Korpus, nicht im aktuellen Korpus -> muss auf Headline 'unverified' bleiben
  exWithPrior.headlineMetrics[0]!.evidenceQuote = 'Q3 2025 revenue reached €7.52B before Q4 ramp'
  exWithPrior.priorQuarterContext = {
    quartersIncluded: ['Q3 2025', 'Q2 2025'],
    sequentialTrendSummary: 'Net sales accelerated from €7.52B in Q3 2025 to €9.26B in Q4 2025.',
    guidanceTrackRecord: 'Beat midpoint in 3 consecutive quarters.',
    toneShiftNote: 'Management shifted from cautious backlog commentary in Q3 to confident AI demand.',
    promiseVsDelivery: [
      {
        id: 'p1',
        priorQuarterLabel: 'Q3 2025',
        promise: 'High-NA shipments accelerate in 2026',
        deliveryStatus: 'DELIVERED',
        outcomeDetail: 'First High-NA system revenue recognized in Q4 2025.',
        evidenceQuote: 'management promised High-NA shipments accelerate in 2026',
        sourceDoc: 'transcript',
        groundingStatus: 'unverified',
      },
    ],
    priorQuarterTrajectory: [
      {
        quarterLabel: 'Q3 2025',
        revenueDisplay: '€7.52B',
        epsDisplay: '€5.48',
        operatingMarginPct: 32.4,
        keyKpiSummary: 'Net bookings €2.63B',
        evidenceQuote: 'Q3 2025 revenue reached €7.52B before Q4 ramp',
        sourceDoc: 'pdf',
        groundingStatus: 'unverified',
      },
    ],
  }

  const currentCorpus = 'Total net sales of €9.26 billion in Q4 2025.'
  const fullCorpus = `${currentCorpus}\nQ3 2025 revenue reached €7.52B before Q4 ramp.\nIn Q3 2025, management promised High-NA shipments accelerate in 2026.`
  const grounded = recalculateAndGroundExtraction(exWithPrior, currentCorpus, fullCorpus)

  assert.equal(grounded.headlineMetrics[0]!.groundingStatus, 'unverified')
  assert.equal(grounded.priorQuarterContext?.promiseVsDelivery[0]!.groundingStatus, 'verified')
  assert.equal(grounded.priorQuarterContext?.priorQuarterTrajectory[0]!.groundingStatus, 'verified')
  assert.equal(grounded.facts['prior.q1.revenue']?.text, '€7.52B')
  assert.equal(grounded.facts['prior.q1.op_margin']?.value, 32.4)

  const ch3WithPrior = structuredClone(DEFAULT_EARNINGS_PLAN.chapters[2]!)
  ch3WithPrior.scriptText += ' Operating margin climbed from 32.4 percent in Q3 2025.'
  const check = pruefeEarningsKapitel(ch3WithPrior, grounded.facts)
  assert.ok(!check.warnings.some((w) => w.includes('32.4')))
})

test('Ch01 Breaking-News Hook, 1:1 Audio-Sync, 3 Quality-Charts & Leitfrage (4-Metrik-Szenario)', () => {
  const synthPlan = structuredClone(DEFAULT_EARNINGS_PLAN)
  synthPlan.wiedergabeTempo = 1
  synthPlan.verdictHeadline = 'Cloud Backlog Sparks 10% Rally Despite Cash Burn'
  synthPlan.extraction.ticker = 'ORCL'
  synthPlan.extraction.companyName = 'Oracle'
  synthPlan.extraction.quarterLabel = 'Q3 2026'
  synthPlan.extraction.currency = 'USD'
  synthPlan.extraction.stockReactionPct = 10.0
  synthPlan.extraction.stockReactionSession = 'After-Hours'
  synthPlan.extraction.headlineMetrics = [
    {
      id: 'revenue',
      label: 'Total Revenue',
      unit: 'money_b',
      accountingBasis: 'Non-GAAP',
      consensusValue: 16.92,
      actualValue: 17.19,
      priorYearValue: 12.45,
      surprisePct: 1.6,
      surpriseAbs: 0.27,
      surpriseBps: null,
      yoyPct: 38.0,
      status: 'BEAT',
      consensusDisplay: '$16.92B',
      actualDisplay: '$17.19B',
      deltaDisplay: '+1.6%',
      yoyDisplay: '+38.0% YoY',
      sourceDoc: 'pdf',
      evidenceQuote: 'Total revenue $17.19 billion',
      groundingStatus: 'verified',
    },
    {
      id: 'operating_income',
      label: 'Non-GAAP Operating Income',
      unit: 'money_b',
      accountingBasis: 'Non-GAAP',
      consensusValue: 7.35,
      actualValue: 7.58,
      priorYearValue: 5.9,
      surprisePct: 3.1,
      surpriseAbs: 0.23,
      surpriseBps: null,
      yoyPct: 28.5,
      status: 'BEAT',
      consensusDisplay: '$7.35B',
      actualDisplay: '$7.58B',
      deltaDisplay: '+3.1%',
      yoyDisplay: '+28.5% YoY',
      sourceDoc: 'pdf',
      evidenceQuote: 'Non-GAAP operating income $7.58 billion',
      groundingStatus: 'verified',
    },
    {
      id: 'eps',
      label: 'Non-GAAP Diluted EPS',
      unit: 'eps',
      accountingBasis: 'Non-GAAP',
      consensusValue: 1.94,
      actualValue: 2.04,
      priorYearValue: 1.53,
      surprisePct: 5.2,
      surpriseAbs: 0.1,
      surpriseBps: null,
      yoyPct: 33.0,
      status: 'BEAT',
      consensusDisplay: '$1.94',
      actualDisplay: '$2.04',
      deltaDisplay: '+$0.10 (+5.2%)',
      yoyDisplay: '+33.0% YoY',
      sourceDoc: 'pdf',
      evidenceQuote: 'Non-GAAP diluted EPS $2.04',
      groundingStatus: 'verified',
    },
    {
      id: 'fcf',
      label: 'Free Cash Flow',
      unit: 'money_b',
      accountingBasis: 'GAAP',
      consensusValue: -18.0,
      actualValue: -24.42,
      priorYearValue: 2.5,
      surprisePct: -35.7,
      surpriseAbs: -6.42,
      surpriseBps: null,
      yoyPct: 493.0,
      status: 'BEAT', // Absichtlich falscher Rohstatus -> resolveMetricBeatMissStatus muss MISS erzwingen
      consensusDisplay: '-$18.00B',
      actualDisplay: '-$24.42B',
      deltaDisplay: '-$6.42B',
      yoyDisplay: null,
      sourceDoc: 'pdf',
      evidenceQuote: 'Free cash flow was -$24.42 billion',
      groundingStatus: 'verified',
    },
  ]
  assert.equal(resolveMetricBeatMissStatus(synthPlan.extraction.headlineMetrics[3]!), 'MISS')
  synthPlan.extraction.forensicQuality!.cashConversion.fcfConversionPct = 493.0
  synthPlan.extraction.forensicQuality!.earningsQuality = {
    status: 'MIXED',
    flagLabel: 'GAAP BRIDGE & ONE-OFF CHECK',
    summary: 'Headline YoY -9.7% vs +33.0% Core EPS ex-Ampere. FX added zero distortion.',
    constantCurrencyNote: 'Revenue rose +38% reported vs +38% constant currency.',
    gaapVsNonGaapNote: 'GAAP EPS $1.58 vs Non-GAAP $2.04 with $1,140M SBC and $688M restructuring.',
    core_eps_yoy_pct: 33.0,
    headline_eps_yoy_pct: -9.7,
    one_off_label: 'ex-Ampere',
    sourceDoc: 'pdf',
    evidenceQuote: 'GAAP EPS $1.58 vs Non-GAAP $2.04',
    groundingStatus: 'verified',
  }

  const sentences: { text: string; startSec: number; endSec: number }[] = [
    { text: 'Oracle surged 10 percent after hours despite -$24.42B free cash flow.', startSec: 0, endSec: 11 },
    { text: 'Free cash flow hit -$24.42B against -$18.00B consensus as AI capex accelerated.', startSec: 11, endSec: 22 },
    { text: 'Total revenue reached $17.19B, beating the $16.92B estimate cleanly.', startSec: 22, endSec: 33 },
    { text: 'Non-GAAP operating income climbed to $7.58B versus $7.35B expected.', startSec: 33, endSec: 44 },
    { text: 'Non-GAAP diluted EPS landed at $2.04 ahead of $1.94 estimates.', startSec: 44, endSec: 53 },
    { text: 'GAAP EPS of $1.58 vs Non-GAAP $2.04 reflects $1.14B SBC and $688M restructuring.', startSec: 53, endSec: 57.5 },
    { text: 'Foreign exchange showed +38% reported vs +38% constant currency growth.', startSec: 57.5, endSec: 61 },
    { text: 'Headline EPS fell -9.7% while Core EPS ex-Ampere jumped +33.0%.', startSec: 61, endSec: 65 },
    { text: 'Is Oracle buying unstoppable cloud backlog or burning cash too fast?', startSec: 65, endSec: 72 },
  ]
  const wordTimings = sentences.flatMap((s) => {
    const words = s.text.split(/\s+/)
    const stepMs = ((s.endSec - s.startSec) * 1000) / words.length
    return words.map((w, idx) => ({
      text: w,
      startMs: Math.round(s.startSec * 1000 + idx * stepMs),
      endMs: Math.round(s.startSec * 1000 + (idx + 0.9) * stepMs),
    }))
  })
  const ch1 = synthPlan.chapters[0]!
  ch1.scriptText = sentences.map((s) => s.text).join(' ')
  ch1.wordTimings = wordTimings
  ch1.durationMs = 72_000
  ch1.beats = [
    { id: 's1', anchorPhrase: 'Oracle surged 10 percent', visualType: 'estimate_vs_actual', focusTarget: 'reaction_hero' },
    { id: 's2', anchorPhrase: 'Free cash flow hit', visualType: 'estimate_vs_actual', focusTarget: 'fcf' },
    { id: 's3', anchorPhrase: 'Total revenue reached', visualType: 'estimate_vs_actual', focusTarget: 'revenue' },
    { id: 's4', anchorPhrase: 'Non-GAAP operating income', visualType: 'estimate_vs_actual', focusTarget: 'operating_income' },
    { id: 's5', anchorPhrase: 'Non-GAAP diluted EPS', visualType: 'estimate_vs_actual', focusTarget: 'eps' },
    { id: 's6', anchorPhrase: 'GAAP EPS of $1.58', visualType: 'estimate_vs_actual', focusTarget: 'quality_gaap' },
    { id: 's7', anchorPhrase: 'Foreign exchange showed', visualType: 'estimate_vs_actual', focusTarget: 'quality_fx' },
    { id: 's8', anchorPhrase: 'Headline EPS fell', visualType: 'estimate_vs_actual', focusTarget: 'quality_oneoff' },
    { id: 's9', anchorPhrase: 'Is Oracle buying unstoppable', visualType: 'estimate_vs_actual', focusTarget: 'verdict_summary' },
  ]

  const tl = computeEarningsTimeline(synthPlan)
  const sync = computeEarningsCh01Sync({
    plan: synthPlan,
    beats: tl.chapters[0]!.beats,
    durationInFrames: tl.chapters[0]!.durationInFrames,
  })

  assert.deepEqual(sync.orderedMetricIds, ['fcf', 'revenue', 'operating_income', 'eps'])
  assert.equal(sync.activeMetricIdAt(30, 'fcf'), null) // Hook-Phase ohne vorzeitiges Scoreboard
  assert.equal(sync.activeMetricIdAt(12 * 30, ''), 'fcf')
  assert.equal(sync.activeMetricIdAt(25 * 30, ''), 'revenue')
  assert.equal(sync.activeMetricIdAt(36 * 30, ''), 'operating_income')
  assert.equal(sync.activeMetricIdAt(46 * 30, ''), 'eps')
  assert.equal(sync.activeQualityCardAt(Math.round(54 * 30)), 0)
  assert.equal(sync.activeQualityCardAt(Math.round(58.5 * 30)), 1)
  assert.equal(sync.activeQualityCardAt(Math.round(62 * 30)), 2)

  const contrast = deriveCh01HookContrast(synthPlan.extraction)
  assert.equal(contrast.eyebrow, 'THE PARADOX · MARKET VS. PRINT')
  assert.equal(contrast.metricLabel, 'FREE CASH FLOW')
  assert.equal(contrast.metricDisplay, '-$24.42B')
  assert.equal(contrast.reactionDisplay, '+10.0%')

  const qCards = deriveCh01QualityCards(synthPlan)
  assert.equal(qCards.gaapBridge.gaapDisplay, '$1.58')
  assert.equal(qCards.gaapBridge.nonGaapDisplay, '$2.04')
  assert.ok(qCards.gaapBridge.drivers.some((d) => d.label === 'SBC' && d.amountDisplay === '$1.14B'))
  assert.ok(qCards.gaapBridge.drivers.some((d) => d.label === 'Restructuring' && d.amountDisplay === '$688M'))
  assert.equal(qCards.fxComparison.statusBadge, 'ZERO FX DISTORTION')
  assert.equal(qCards.fxComparison.reportedDisplay, '+38%')
  assert.equal(qCards.fxComparison.constantCurrencyDisplay, '+38%')
  assert.equal(qCards.oneOffComparison.headlineDisplay, '-9.7%')
  assert.equal(qCards.oneOffComparison.coreDisplay, '+33.0%')
  assert.equal(qCards.oneOffComparison.coreLabel, 'CORE EPS (EX-ONE-OFF)')
  assert.ok(!qCards.oneOffComparison.coreDisplay.includes('493'))
  assert.ok(!/\b(?:fx|constant currency|foreign exchange)\b/i.test(qCards.oneOffComparison.bullet), qCards.oneOffComparison.bullet)
  for (const b of [qCards.gaapBridge.bullet, qCards.fxComparison.bullet, qCards.oneOffComparison.bullet]) {
    assert.ok(b.length > 0 && b.length <= 75, `Bullet > 75 Zeichen: ${b}`)
    assert.ok(!b.endsWith('…') && !b.endsWith('...'), `Abgeschnittener Bullet: ${b}`)
  }

  const q = extractCh01GuidingQuestion(synthPlan)
  assert.equal(q, 'Is Oracle buying unstoppable cloud backlog or burning cash too fast?')

  // Regression: Älteres gespeichertes Projekt OHNE core_eps_yoy_pct / visuals und mit un-normalisiertem negativen FCF
  const legacyPlan = structuredClone(synthPlan)
  legacyPlan.extraction.headlineMetrics = legacyPlan.extraction.headlineMetrics.map((m) => {
    if (m.id === 'fcf') {
      return { ...m, actualValue: -24.42, consensusValue: -18000, unit: 'money_m' as const, status: 'MISS' as const }
    }
    if (m.id === 'eps') {
      return { ...m, yoyPct: -9.7 }
    }
    return m
  })
  assert.equal(resolveMetricBeatMissStatus(legacyPlan.extraction.headlineMetrics.find((m) => m.id === 'fcf')!), 'MISS')
  assert.equal(
    resolveMetricBeatMissStatus({
      ...legacyPlan.extraction.headlineMetrics.find((m) => m.id === 'fcf')!,
      status: 'BEAT',
    }),
    'MISS',
  )
  legacyPlan.extraction.forensicQuality!.earningsQuality = {
    status: 'MIXED',
    flagLabel: 'ONE-OFF IMPACT',
    summary: 'GAAP EPS fell 9.7 percent year over year, yet excluding the prior-year Ampere gain, diluted EPS jumped 33.0 percent.',
    constantCurrencyNote: '+38% reported vs +38% constant currency',
    gaapVsNonGaapNote: '$1.58 GAAP vs $2.04 Non-GAAP primarily driven by $1,907 million in pre-tax adjustments including SBC and restructuring.',
    sourceDoc: 'pdf',
    evidenceQuote: 'GAAP EPS fell 9.7 percent',
    groundingStatus: 'verified',
  }
  legacyPlan.chapters[0]!.scriptText =
    'GAAP EPS fell 9.7 percent year over year, yet excluding the prior-year Ampere gain, diluted EPS jumped 33.0 percent.'
  const legacyCards = deriveCh01QualityCards(legacyPlan)
  assert.equal(legacyCards.oneOffComparison.headlineDisplay, '-9.7%')
  assert.equal(legacyCards.oneOffComparison.coreDisplay, '+33.0%')
  assert.equal(legacyCards.oneOffComparison.coreValue, 33.0)
  assert.equal(legacyCards.oneOffComparison.coreLabel, 'CORE EPS (EX-ONE-OFF)')
  assert.ok(legacyCards.gaapBridge.bullet.length <= 75, legacyCards.gaapBridge.bullet)
  assert.ok(!legacyCards.gaapBridge.bullet.endsWith('…') && !legacyCards.gaapBridge.bullet.endsWith('...'))
  assert.ok(legacyCards.gaapBridge.bullet.includes('$1.91B') || legacyCards.gaapBridge.bullet.includes('$1.58'))
})

test('Teil A (5 Ch01-Fixes) & Teil B (Ch02-Ch05 Sync + Clean-Motion Guard)', () => {
  // 1. Bug 1: Non-GAAP 33.0% vor GAAP -9.7% darf NIEMALS beide Balken auf +33.0% setzen
  const bug1Plan = structuredClone(DEFAULT_EARNINGS_PLAN)
  bug1Plan.extraction.headlineMetrics = [
    {
      id: 'eps',
      label: 'Non-GAAP Diluted EPS',
      unit: 'eps',
      accountingBasis: 'Non-GAAP',
      consensusValue: 1.71,
      actualValue: 2.04,
      consensusDisplay: '$1.71',
      actualDisplay: '$2.04',
      surpriseAbs: 0.33,
      surprisePct: 19.3,
      deltaDisplay: '+19.3%',
      yoyPct: 33.0,
      yoyDisplay: '+33.0% YoY',
      status: 'BEAT',
      sourceDoc: 'release',
      evidenceQuote: '$2.04',
      groundingStatus: 'verified',
    },
    {
      id: 'fcf',
      label: 'Free Cash Flow',
      unit: 'money_m',
      accountingBasis: 'GAAP',
      consensusValue: -15800,
      actualValue: -24420,
      consensusDisplay: '-$15.80B',
      actualDisplay: '-$24.42B',
      surpriseAbs: -8620,
      surprisePct: -54.6,
      deltaDisplay: '-54.6%',
      yoyPct: null,
      yoyDisplay: null,
      status: 'MISS',
      sourceDoc: 'release',
      evidenceQuote: '-$24.42B',
      groundingStatus: 'verified',
    },
  ]
  bug1Plan.extraction.forensicQuality!.earningsQuality = {
    status: 'MIXED',
    flagLabel: 'ONE-OFF IMPACT',
    summary: 'Non-GAAP diluted EPS jumped 33.0% YoY, while GAAP diluted EPS fell 9.7% YoY excluding the prior-year Ampere gain.',
    constantCurrencyNote: '+38% reported vs +38% constant currency',
    gaapVsNonGaapNote: '$1.58 GAAP vs $2.04 Non-GAAP EPS (+$1,907 million pre-tax adjustments).',
    visuals: {
      gaapBridge: {
        gaapLabel: 'GAAP EPS',
        gaapDisplay: '$1.58',
        gaapValue: 1.58,
        nonGaapLabel: 'Non-GAAP EPS',
        nonGaapDisplay: '$2.04',
        nonGaapValue: 2.04,
        drivers: [{ label: 'Pre-Tax Adj', amountDisplay: '$1.91B' }],
        bullet: '$1.58 GAAP vs. $2.04 Non-GAAP EPS (+$1.91B pre-tax...',
      },
      oneOffComparison: {
        headlineLabel: 'HEADLINE EPS YOY',
        headlineDisplay: '+33.0%',
        headlineValue: 33.0,
        coreLabel: 'CORE EPS (EX-ONE-OFF)',
        coreDisplay: '+33.0%',
        coreValue: 33.0,
        statusBadge: 'ONE-OFF DISTORTION',
        bullet: 'One-off charge masked core EPS momentum.',
      },
    },
    sourceDoc: 'release',
    evidenceQuote: 'Non-GAAP diluted EPS jumped 33.0%',
    groundingStatus: 'verified',
  }
  const bug1Cards = deriveCh01QualityCards(bug1Plan)
  assert.equal(bug1Cards.oneOffComparison.headlineValue, -9.7)
  assert.equal(bug1Cards.oneOffComparison.headlineDisplay, '-9.7%')
  assert.equal(bug1Cards.oneOffComparison.coreValue, 33.0)
  assert.equal(bug1Cards.oneOffComparison.coreDisplay, '+33.0%')
  // Bug 3: Kein "..." in Karte 1
  assert.ok(!bug1Cards.gaapBridge.bullet.includes('...') && !bug1Cards.gaapBridge.bullet.includes('…'), bug1Cards.gaapBridge.bullet)
  assert.ok(bug1Cards.gaapBridge.bullet.length <= 75, bug1Cards.gaapBridge.bullet)
  // Bug 4: FCF Status-Badge MISS auch ohne Konsensus
  assert.equal(
    resolveMetricBeatMissStatus({
      ...bug1Plan.extraction.headlineMetrics[1]!,
      consensusValue: null,
      actualValue: -24420,
      status: 'MISS',
    }),
    'MISS',
  )

  // 2. Bug 2: 3-Card Quality Sync (Card 0 -> Card 1 mit "zero FX distortion" -> Card 2)
  const syncPlan = structuredClone(DEFAULT_EARNINGS_PLAN)
  syncPlan.chapters[0]!.scriptText =
    'Shares jumped 10% after hours despite negative free cash flow. ' +
    'Free cash flow printed minus 24.42 billion. ' +
    'Non-GAAP earnings per share reached 2.04 dollars. ' +
    'Looking at quality, GAAP versus Non-GAAP bridge reflects 1.14 billion dollars in SBC. ' +
    'Constant currency growth matched reported with zero FX distortion. ' +
    'Finally, headline EPS fell 9.7 percent while core EPS rose 33.0 percent excluding one-off items. ' +
    'Can growth justify the spend?'
  syncPlan.chapters[0]!.wordTimings = []
  syncPlan.chapters[0]!.durationMs = 70_000
  const tlSync = computeEarningsTimeline(syncPlan)
  const ch1Strict = computeEarningsCh01Sync({
    plan: syncPlan,
    beats: tlSync.chapters[0]!.beats,
    durationInFrames: tlSync.chapters[0]!.durationInFrames,
  })
  assert.ok(
    ch1Strict.qualityCardFrames[0] < ch1Strict.qualityCardFrames[1] &&
      ch1Strict.qualityCardFrames[1] < ch1Strict.qualityCardFrames[2],
    `Quality Card Frames nicht strikt 1->2->3: ${ch1Strict.qualityCardFrames.join(', ')}`,
  )
  assert.equal(ch1Strict.activeQualityCardAt(ch1Strict.qualityCardFrames[0]), 0)
  assert.equal(ch1Strict.activeQualityCardAt(ch1Strict.qualityCardFrames[1] + 2), 1)
  assert.equal(ch1Strict.activeQualityCardAt(ch1Strict.qualityCardFrames[2] + 2), 2)

  // 3. Bug 5: TTS-Normalisierung ("balance on a sheet" + >= 1,000 million)
  const ttsCleaned = formatiereEarningsFuerElevenLabs(
    'Pre-tax adjustments of $1,907 million and $1,140 million SBC sit on a balance on a sheet.',
  )
  assert.ok(ttsCleaned.includes('1.91 billion dollars'), ttsCleaned)
  assert.ok(ttsCleaned.includes('1.14 billion dollars'), ttsCleaned)
  assert.ok(ttsCleaned.includes('balance sheet'), ttsCleaned)
  assert.ok(!/balance\s+on\s+a\s+sheet/i.test(ttsCleaned), ttsCleaned)
  assert.ok(!/1,907\s+million/i.test(ttsCleaned), ttsCleaned)

  // 4. Teil B: Ch02-Ch05 Sync + Statischer Clean-Motion Guard (kein spring, kein computeLivingCameraStyle, kein LivePulseDot, kein Math.sin)
  const ch2 = computeEarningsCh02Sync({
    plan: syncPlan,
    beats: tlSync.chapters[1]!.beats,
    durationInFrames: tlSync.chapters[1]!.durationInFrames,
  })
  assert.ok(ch2.orderedKpiIds.length >= 1)
  assert.ok(ch2.activeSegmentIndexAt(ch2.segmentsStart) >= 0)

  const ch3 = computeEarningsCh03Sync({
    plan: syncPlan,
    beats: tlSync.chapters[2]!.beats,
    durationInFrames: tlSync.chapters[2]!.durationInFrames,
  })
  assert.ok(ch3.orderedMarginIds.length >= 1)
  assert.ok(ch3.accountingNoteFrame >= 0 && ch3.accountingNoteFrame < ch3.cashPhaseStart)

  const ch4 = computeEarningsCh04Sync({
    plan: syncPlan,
    beats: tlSync.chapters[3]!.beats,
    durationInFrames: tlSync.chapters[3]!.durationInFrames,
  })
  assert.ok(ch4.orderedInsightIds.length >= 1)

  const ch5 = computeEarningsCh05Sync({
    plan: syncPlan,
    beats: tlSync.chapters[4]!.beats,
    durationInFrames: tlSync.chapters[4]!.durationInFrames,
  })
  assert.ok(ch5.guidanceNqFrame === 0 && ch5.guidanceFyFrame >= 0 && ch5.disclosureFrame >= ch5.guardrailsStart)

  const uiFiles = [
    'remotion/earnings/scenes/Ch01VerdictBeatMiss.tsx',
    'remotion/earnings/scenes/Ch02GrowthDrivers.tsx',
    'remotion/earnings/scenes/Ch03MarginsCashForensic.tsx',
    'remotion/earnings/scenes/Ch04CallDecoder.tsx',
    'remotion/earnings/scenes/Ch05GuidanceThesis.tsx',
    'remotion/earnings/components/CallDecoderCard.tsx',
  ]
  for (const rel of uiFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
    assert.equal(/\bspring\s*\(/.test(src), false, `${rel} enthält noch spring()`)
    assert.equal(src.includes('computeLivingCameraStyle'), false, `${rel} enthält noch computeLivingCameraStyle`)
    assert.equal(src.includes('LivePulseDot'), false, `${rel} enthält noch LivePulseDot`)
    assert.equal(/Math\.sin\s*\([^)]*frame/i.test(src), false, `${rel} enthält noch frame-basiertes Math.sin()-Pulsieren`)
  }
})

test('ElevenLabs v4 Parität Earnings: displayText vs ttsText, Dictionary (E-bit-dah/gap/—), Stability, tempoApplied & UI-SFX', () => {
  const raw = '[serious] [calm, measured] [curious] $ASML posted EV/EBITDA of 24.5x — <break time="1s"/> GAAP EPS hit $6.85 with $1,907 million CapEx.'
  const { displayText, ttsText } = baueEarningsTtsUndDisplayText(raw, { tickerMap: { ASML: 'ASML' } })
  assert.ok(!displayText.includes('['), displayText)
  assert.ok(!displayText.includes('<break'), displayText)
  assert.ok(ttsText.includes('[serious]'), ttsText)
  assert.ok(ttsText.includes('[calm, measured]'), ttsText)
  assert.ok(!ttsText.includes('[curious]'), `Max 2 Audio-Tags pro Absatz: ${ttsText}`)
  assert.ok(ttsText.includes('—'), `Em-Dash als Atempause erhalten: ${ttsText}`)
  assert.ok(ttsText.includes('E-bit-dah'), ttsText)
  assert.ok(ttsText.includes('gap'), ttsText)
  assert.ok(ttsText.includes('1.91 billion'), ttsText)
  assert.ok(ttsText.includes('ASML'), ttsText)
  assert.equal(pruefeEarningsTtsSanity(ttsText).length, 0, JSON.stringify(pruefeEarningsTtsSanity(ttsText)))

  const badTts = 'Raw EBITDA and <break time="1s"/> remain.'
  const issues = pruefeEarningsTtsSanity(badTts)
  assert.ok(issues.some((i) => /EBITDA/i.test(i.token)))
  assert.ok(issues.some((i) => /SSML/i.test(i.reason)))

  assert.equal(earningsKapitelStabilityV4('ch01_verdict'), 0.32)
  assert.equal(earningsKapitelStabilityV4('ch04_call_decoder'), 0.32)
  assert.equal(earningsKapitelStabilityV4('ch05_guidance_thesis'), 0.32)
  assert.equal(earningsKapitelStabilityV4('ch02_growth_kpis'), 0.4)
  assert.equal(earningsKapitelStabilityV4('ch03_margins_cash'), 0.4)
  assert.equal(earningsKapitelStabilityV4('ch02_growth_kpis', 0.99), 0.42)
  assert.equal(earningsKapitelStabilityV4('ch02_growth_kpis', 0.1), 0.3)

  // tempoApplied verhindert doppelte 1.1x-Beschleunigung in der Timeline
  const preAppliedPlan = structuredClone(DEFAULT_EARNINGS_PLAN)
  preAppliedPlan.chapters[0]!.durationMs = 30_000
  preAppliedPlan.chapters[0]!.tempoApplied = 1.1
  const normalPlan = structuredClone(DEFAULT_EARNINGS_PLAN)
  normalPlan.chapters[0]!.durationMs = 30_000
  normalPlan.chapters[0]!.tempoApplied = undefined
  const tlPre = computeEarningsTimeline(preAppliedPlan)
  const tlNorm = computeEarningsTimeline(normalPlan)
  assert.ok(tlPre.chapters[0]!.durationInFrames > tlNorm.chapters[0]!.durationInFrames)
  assert.equal(tlPre.chapters[0]!.tempoApplied, 1.1)
  assert.equal(tlPre.chapters[0]!.beats[0]!.sfxType, null)
  assert.ok(tlPre.chapters[0]!.beats.slice(1).some((b) => b.sfxType != null))

  // Hook-Rotation vermeidet denselben Einstieg zweimal hintereinander
  const nextHook = waehleRotierendenHookTyp(
    {
      schemaVersion: 1,
      entries: [{ ticker: 'ASML', companyName: 'ASML', hookType: 'A', accentColor: '#38BDF8', generatedAt: '2026-12-22T00:00:00Z' }],
    },
    'ASML-Q4',
  )
  assert.notEqual(nextHook, 'A')

  // Einheits-Check: Tempo 1.0 / 1.1 / 1.12, Studio-Defaults 0.35 / 0.72, Hook-Test, clone_strength-Fallback & Agent-Parität
  assert.equal(resolveEarningsTempo(1), 1)
  assert.equal(resolveEarningsTempo(1.1), 1.1)
  assert.equal(resolveEarningsTempo(1.12), 1.12)
  assert.equal(resolveEarningsTempo(undefined), 1.1)

  for (const studioRel of [
    ['components', 'youtube', 'earnings', 'earnings-studio.client.tsx'],
    ['components', 'youtube', 'duel', 'duel-studio.client.tsx'],
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), ...studioRel), 'utf8')
    assert.ok(src.includes('ELEVENLABS_V4_STABILITY_DEFAULT'), `${studioRel.join('/')} muss ELEVENLABS_V4_STABILITY_DEFAULT nutzen`)
    assert.ok(src.includes('ELEVENLABS_V4_SIMILARITY_DEFAULT'), `${studioRel.join('/')} muss ELEVENLABS_V4_SIMILARITY_DEFAULT nutzen`)
    assert.ok(src.includes('Hook testen (~30s)'), `${studioRel.join('/')} muss Hook testen (~30s) bieten`)
    assert.ok(src.includes('1.12'), `${studioRel.join('/')} muss 1.12× Export-Tempo unterstützen`)
    assert.ok(src.includes('atempo:'), `${studioRel.join('/')} muss atempo an Voice-API senden`)
  }
  for (const voiceRel of [
    ['lib', 'youtube', 'earnings', 'earnings-voice-server.ts'],
    ['lib', 'youtube', 'duel', 'duel-voice-server.ts'],
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), ...voiceRel), 'utf8')
    assert.ok(src.includes("'clone_strength' in voiceSettings"), `${voiceRel.join('/')} muss clone_strength-Fallback haben`)
    assert.ok(src.includes('ELEVENLABS_V4_SIMILARITY_DEFAULT'), `${voiceRel.join('/')} muss ELEVENLABS_V4_SIMILARITY_DEFAULT nutzen`)
  }
  for (const agentRel of [
    ['lib', 'youtube', 'agent', 'cloud-runner-server.ts'],
    ['scripts', 'youtube-agent-worker.ts'],
  ]) {
    const src = fs.readFileSync(path.join(process.cwd(), ...agentRel), 'utf8')
    assert.ok(src.includes('resolveEarningsTempo'), `${agentRel.join('/')} muss resolveEarningsTempo nutzen`)
    assert.ok(src.includes('resolveDuelTempo'), `${agentRel.join('/')} muss resolveDuelTempo nutzen`)
    assert.ok(src.includes('tickerMap:'), `${agentRel.join('/')} muss tickerMap an Voice-Generator übergeben`)
  }
})

test('After-Hours Reaction Analysis, reactionDriversFrame, Logo-Pipeline & 8-Min-Warnung', () => {
  // 1. Explizite reactionAnalysis im Demo-Plan
  const rxExplicit = deriveCh01ReactionAnalysis(DEFAULT_EARNINGS_PLAN.extraction)
  assert.equal(rxExplicit.marketSignalBadge, 'BACKLOG SHOCK')
  assert.ok(rxExplicit.hypotheses.length >= 2 && rxExplicit.hypotheses.length <= 3)
  for (const h of rxExplicit.hypotheses) {
    assert.ok(h.explanation.length > 0 && h.explanation.length <= 85, `Hypothese zu lang: ${h.explanation}`)
    assert.ok(!h.explanation.endsWith('...') && !h.explanation.endsWith('…'), h.explanation)
  }

  // 2. Deterministischer Fallback ohne reactionAnalysis (ältere Projekte)
  const legacyEx = structuredClone(DEFAULT_EARNINGS_PLAN.extraction)
  legacyEx.reactionAnalysis = null
  const rxFallback = deriveCh01ReactionAnalysis(legacyEx)
  assert.ok(rxFallback.marketSignalBadge.length > 0)
  assert.ok(rxFallback.hypotheses.length >= 2)
  assert.ok(rxFallback.overreactionCheck.length > 10)

  // 3. reactionDriversFrame liegt sauber vor scoreboardStartFrame
  const tl = computeEarningsTimeline(DEFAULT_EARNINGS_PLAN)
  const ch1Sync = computeEarningsCh01Sync({
    plan: DEFAULT_EARNINGS_PLAN,
    beats: tl.chapters[0]!.beats,
    durationInFrames: tl.chapters[0]!.durationInFrames,
  })
  assert.ok(
    ch1Sync.reactionDriversFrame != null &&
      ch1Sync.reactionDriversFrame > 0 &&
      ch1Sync.reactionDriversFrame < ch1Sync.scoreboardStartFrame,
    `reactionDriversFrame=${ch1Sync.reactionDriversFrame}, scoreboardStartFrame=${ch1Sync.scoreboardStartFrame}`,
  )

  // 4. Validator warnt, wenn ch02 Like & Subscribe fehlt oder Laufzeit > 8.0 Min.
  const noAboCh2 = structuredClone(DEFAULT_EARNINGS_PLAN.chapters[1]!)
  noAboCh2.scriptText = noAboCh2.scriptText.replace(/like and subscribe/gi, 'review the numbers')
  noAboCh2.displayText = noAboCh2.scriptText
  const noAboCheck = pruefeEarningsKapitel(noAboCh2, DEFAULT_EARNINGS_PLAN.extraction.facts)
  assert.ok(noAboCheck.warnings.some((w) => /Like-&-Subscribe-Übergang fehlt/i.test(w)), JSON.stringify(noAboCheck.warnings))

  const tooLongPlan = structuredClone(DEFAULT_EARNINGS_PLAN)
  tooLongPlan.wiedergabeTempo = 1
  tooLongPlan.chapters.forEach((c) => {
    c.durationMs = 110_000
  })
  const longRep = pruefeEarningsVideoPlan(tooLongPlan)
  assert.ok(longRep.warnings.some((w) => /8-Minuten-Limit/i.test(w)), JSON.stringify(longRep.warnings))

  // 5. Logo-Pipeline-Guard (kein Frame-0-404 auf assets/logos/*.svg, End-to-End logoUrl)
  const logoCompSrc = fs.readFileSync(path.join(process.cwd(), 'remotion/earnings/components/EarningsCompanyLogo.tsx'), 'utf8')
  assert.equal(logoCompSrc.includes('assets/logos/${'), false, 'EarningsCompanyLogo lädt noch assets/logos/*.svg!')
  const bumperSrc = fs.readFileSync(path.join(process.cwd(), 'remotion/earnings/components/EarningsChapterBumper.tsx'), 'utf8')
  assert.ok(bumperSrc.includes('logoUrl'), 'EarningsChapterBumper akzeptiert kein logoUrl!')
  const outroSrc = fs.readFileSync(path.join(process.cwd(), 'remotion/earnings/components/EarningsDisclaimerOutro.tsx'), 'utf8')
  assert.ok(outroSrc.includes('logoUrl'), 'EarningsDisclaimerOutro akzeptiert kein logoUrl!')
  const previewSrc = fs.readFileSync(path.join(process.cwd(), 'components/youtube/earnings/earnings-preview.client.tsx'), 'utf8')
  assert.ok(previewSrc.includes('logoUrl: normalizeBrowserMediaSrc(plan.logoUrl)'), 'earnings-preview normalisiert logoUrl nicht!')
  const webRenderSrc = fs.readFileSync(path.join(process.cwd(), 'lib/youtube/earnings/earnings-render-web.ts'), 'utf8')
  assert.ok(webRenderSrc.includes('logoUrl: absolut(plan.logoUrl)'), 'earnings-render-web normalisiert logoUrl nicht!')
})

test('Autonomer Agent Drift-Guard: Budget, 5 Kapitel, reactionAnalysis & excludeGrossMargin synchron', () => {
  const criticSrc = fs.readFileSync(path.join(process.cwd(), 'lib/youtube/agent/analyst-script-critic-server.ts'), 'utf8')
  assert.ok(criticSrc.includes('EARNINGS_WORT_BUDGET'), 'Critic nutzt EARNINGS_WORT_BUDGET nicht dynamisch!')
  assert.equal(/820[–-]1,?020/.test(criticSrc), false, 'Critic enthält noch veraltetes 820–1,020 Budget!')
  assert.ok(criticSrc.includes('excludeGm'), 'Critic leitet excludeGrossMargin nicht an pruefeEarningsKapitel weiter!')

  const runnerSrc = fs.readFileSync(path.join(process.cwd(), 'lib/youtube/agent/cloud-runner-server.ts'), 'utf8')
  assert.equal(runnerSrc.includes('4-Kapitel-Earnings'), false, 'cloud-runner enthält noch 4-Kapitel-Earnings!')

  const workerSrc = fs.readFileSync(path.join(process.cwd(), 'scripts/youtube-agent-worker.ts'), 'utf8')
  assert.equal(workerSrc.includes('4-Kapitel-Earnings'), false, 'agent-worker enthält noch 4-Kapitel-Earnings!')
  assert.equal(workerSrc.includes('alle 4 Earnings-Kapitel'), false, 'agent-worker enthält noch alle 4 Earnings-Kapitel!')

  const audit = auditiereEarningsAlsAnalyst(DEFAULT_EARNINGS_PLAN.extraction)
  const rxPunkt = audit.punkte.find((p) => p.id === 'earnings_reaction_analysis')
  assert.ok(rxPunkt, 'Audit-Punkt earnings_reaction_analysis fehlt!')
  assert.equal(rxPunkt.severity, 'ok', rxPunkt.detail)
})

process.stdout.write(`\nAlle ${passed} Quarterly-Earnings-Tests erfolgreich bestanden!\n`)
