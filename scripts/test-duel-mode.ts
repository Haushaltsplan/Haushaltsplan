#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für den „Head-to-Head Stock Duels“-Videomodus (12–13 Min. / 1.550–1.750 Wörter).
 * Aufruf: npm run test:duel
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {
  buildSharedBusinessFlow,
  computeCh02PhasePlan,
  extractCh02TransitionQuestion,
  extractFilingCalloutBanner,
  extractStrategicTradeoff,
  isCompanyLeadInSentence,
  resolveSegmentDisplayMetrics,
  resolveStrategicTradeoff,
} from '@/lib/youtube/duel/duel-ch02-sync'
import {
  buildCh07CompanyKpiBadges,
  buildCompactMoatPillarBullets,
  buildForensicCheckBullets,
  buildGuardrailBullets,
  computeCh01SyncPlan,
  computeCh03RunningScore,
  computeCh03SyncPlan,
  computeCh04SyncPlan,
  computeCh05SyncPlan,
  computeCh06SyncPlan,
  computeCh07SyncPlan,
  resolvePortfolioDisclosureLine,
  sharesEvidenceFact,
} from '@/lib/youtube/duel/duel-scene-sync'
import {
  berechneTagZeichen,
  sanitiereYoutubeTags,
  youtubeTagKosten,
} from '@/lib/youtube/youtube-tags'
import {
  badgeTextColor,
  buildColorPalette,
  colorsTooClose,
  ensureDarkBgContrast,
  resolveDuelBrandColors,
} from '@/lib/youtube/duel/duel-colors'
import {
  alignDualBacktestSeries,
  baueLeerenDuelPlan,
  berechneDuelYoutubeChapters,
  calibrateDuelMoatPillars,
  computeDuel100Scorecard,
  computeDuelImplied5yCagr,
  computeMedian,
  computeReturnAttribution,
  computeValuationVsMedian,
  detectExcludeGrossMarginFromNotes,
  normalizeDuelDirectives,
  recalculateAndGroundDuel,
  verifyDuelEvidenceQuote,
} from '@/lib/youtube/duel/duel-math'
import {
  buildDuelBrowseTitleCandidates,
  buildDuelTitleOptions,
  computeDuelRemotionYoutubeChapters,
  formatDuelYoutubeMetaTxt,
} from '@/lib/youtube/duel/duel-packaging'
import {
  baueDuelTtsUndDisplayText,
  duelKapitelStabilityV4,
  formatiereDuelFuerElevenLabs,
  pruefeDuelTtsSanity,
} from '@/lib/youtube/duel/duel-tts'
import { waehleRotierendenHookTyp } from '@/lib/youtube/longform-v2/video-history'
import { absolutWebMediaUrl, istBrowserAudioUrl } from '@/lib/youtube/moat-short-media-src'
import {
  DUEL_KAPITEL_STIMMUNG,
  duelMusicSeed,
  planeBibliothekFuerDuel,
  resolveDuelChapterMusicSrc,
  waehleDuelFallbackMusik,
} from '@/lib/youtube/duel/duel-music'
import { DUEL_KAPITEL_IDS, DUEL_KAPITEL_SPECS, DUEL_STANDARD_TEMPO, DUEL_WORT_BUDGET } from '@/lib/youtube/duel/duel-types'
import { pruefeDuelAntiMonotonie, pruefeDuelVideoPlan, zaehleDuelWoerter } from '@/lib/youtube/duel/duel-validator'
import {
  pruefeYppAntiSchablonen,
  waehleEinstiegsPerspektive,
  waehleVariiertenDuelDisclaimerHinweis,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'
import { istMoatShortDateiname } from '@/lib/youtube/moat-short-render-server'
import { DEFAULT_DUEL_PLAN, DEMO_CORPUS_A, DEMO_CORPUS_B } from '@/remotion/duel/demo-duel-plan'
import { computeCleanDollarScale, createTimeXScale, extractCleanYearTicks, fmtUsdAxis } from '@/remotion/duel/duel-look'
import {
  adjustWordTimingsForCuts,
  buildChapterAudioSegments,
  computeDuelTimeline,
  computeCleanChapterAudioEndMs,
  detectAudioStutterCutsMs,
  findPhraseMatchInWordTimings,
  resolveDuelChapterBeats,
  splitSentencesWithFrames,
} from '@/remotion/duel/duel-timeline'

let passed = 0
function test(name: string, fn: () => void) {
  fn()
  passed += 1
  process.stdout.write(`  [PASS] ${name}\n`)
}

process.stdout.write('Starte Stock-Duel Unit-Tests...\n')

test('Synchronisierter 10Y-Dual-Backtest & Return Attribution (Earnings Growth vs Multiple Expansion)', () => {
  const aligned = alignDualBacktestSeries({
    pointsA: [
      { d: '2016-01-01', aktie: 100, kursOhneDiv: 100, spy: 200 },
      { d: '2021-01-01', aktie: 400, kursOhneDiv: 370, spy: 320 },
      { d: '2022-06-01', aktie: 260, kursOhneDiv: 240, spy: 260 },
      { d: '2026-01-01', aktie: 900, kursOhneDiv: 800, spy: 600 },
    ],
    pointsB: [
      { d: '2016-01-01', aktie: 50, kursOhneDiv: 50, spy: 200 },
      { d: '2021-01-01', aktie: 180, kursOhneDiv: 180, spy: 320 },
      { d: '2022-06-01', aktie: 110, kursOhneDiv: 110, spy: 260 },
      { d: '2026-01-01', aktie: 350, kursOhneDiv: 350, spy: 600 },
    ],
  })
  assert.equal(aligned.points[0]!.stockAUsd, 10_000)
  assert.equal(aligned.points[0]!.stockBUsd, 10_000)
  assert.equal(aligned.summaryA.endUsd, 90_000)
  assert.equal(aligned.summaryB.endUsd, 70_000)
  assert.equal(aligned.spyEndUsd, 30_000)
  assert.ok(aligned.summaryA.maxDrawdown && aligned.summaryA.maxDrawdown.pct < -30)

  const attr = computeReturnAttribution({
    totalCagrPct: 25.8,
    priceOnlyCagrPct: 24.4,
    earningsCagr10yPct: 18.2,
  })
  assert.equal(attr.dividendContributionPp, 1.4)
  assert.equal(attr.earningsCagr10yPct, 18.2)
  assert.equal(attr.multipleExpansionPp, 6.2)
})

test('10Y-Median, Valuation-Abweichung & deterministische Implied 5Y CAGR-Spanne', () => {
  assert.equal(computeMedian([10, 20, 30, 40]), 25)
  const band = computeValuationVsMedian({
    id: 'forward_pe',
    label: 'Forward P/E',
    current: 20.0,
    series: [
      { year: 2018, value: 22 },
      { year: 2019, value: 24 },
      { year: 2020, value: 26 },
      { year: 2021, value: 28 },
      { year: 2022, value: 25 },
    ],
  })
  assert.equal(band.tenYearMedian, 25)
  assert.equal(band.deltaVsMedianPct, -20)
  assert.equal(band.isDiscounted, true)

  const imp = computeDuelImplied5yCagr({
    currentMultiple: 20.8,
    tenYearMedian: 23.6,
    multipleBasisLabel: 'Forward P/E',
    consensusGrowthCagrPct: 14.2,
    growthSource: '2Y Consensus CAGR',
    divYieldPct: 0.4,
  })
  assert.ok(imp)
  assert.ok(imp.bullCagrPct > imp.baseCagrPct)
  assert.ok(imp.baseCagrPct > 8)
})

test('100-Punkte-Scorecard (5 Kategorien à 20 Pkt.), Sieger-Delta & Renormierung', () => {
  const scA = computeDuel100Scorecard(DEFAULT_DUEL_PLAN.comparison.companyA)
  const scB = computeDuel100Scorecard(DEFAULT_DUEL_PLAN.comparison.companyB)
  assert.equal(scA.categories.length, 5)
  assert.equal(scB.categories.length, 5)
  assert.ok(scA.total >= 10 && scA.total <= 100)
  assert.ok(scB.total >= 10 && scB.total <= 100)
  assert.equal(scA.total, scA.categories.reduce((s, c) => s + c.score, 0))
  assert.equal(scB.total, scB.categories.reduce((s, c) => s + c.score, 0))

  // Renormierung bei fehlenden Feldern
  const sparse = structuredClone(DEFAULT_DUEL_PLAN.comparison.companyA)
  sparse.growthProfitability.sbcPctOfRev = null
  sparse.capitalBalance.netDebtToEbitda = null
  const scSparse = computeDuel100Scorecard(sparse)
  assert.ok(scSparse.total >= 10 && scSparse.total <= 100)
})

test('Strict Grounding verifiziert wörtliche Zitate und erkennt Halluzinationen', () => {
  assert.equal(
    verifyDuelEvidenceQuote(
      'Commercial remaining performance obligations increased to $298 billion with multi-year enterprise commitments.',
      DEMO_CORPUS_A,
    ),
    'verified',
  )
  assert.equal(
    verifyDuelEvidenceQuote(
      'Google Cloud expanded 31% year-over-year and reached 17.1% operating margin.',
      DEMO_CORPUS_B,
    ),
    'verified',
  )
  assert.equal(
    verifyDuelEvidenceQuote('Completely fabricated quote not present in filing', DEMO_CORPUS_A),
    'unverified',
  )

  const recalc = recalculateAndGroundDuel(DEFAULT_DUEL_PLAN.comparison, DEMO_CORPUS_A, DEMO_CORPUS_B)
  assert.equal(recalc.companyA.businessModel.filingInsight.groundingStatus, 'verified')
  assert.equal(recalc.companyB.businessModel.filingInsight.groundingStatus, 'verified')
  assert.equal(recalc.companyA.moat.groundingStatus, 'verified')
  assert.equal(recalc.companyB.moat.groundingStatus, 'verified')
  assert.ok(recalc.facts['a.scorecard.total'])
  assert.ok(recalc.facts['b.implied_5y_base'])
})

test('TTS Sanitizer für Stock Duels formatiert Q1-Q4, YoY, bps, ROIC, 84/100, % und Multiples sauber', () => {
  const raw = 'In Q4 2025, MSFT held 44.6% operating margin and +18.6 pp spread while GOOGL scored 81/100 at 20.8x with +310 bps YoY Cloud growth and $88.2B CapEx.'
  const tts = formatiereDuelFuerElevenLabs(raw)
  assert.ok(tts.includes('fourth quarter 2025'), tts)
  assert.ok(tts.includes('44 point 6 percent'), tts)
  assert.ok(tts.includes('81 out of 100'), tts)
  assert.ok(tts.includes('20.8 times'), tts)
  assert.ok(tts.includes('plus 310 basis points year-over-year'), tts)
  assert.ok(tts.includes('88.2 billion dollars capital expenditures'), tts)
  assert.equal(pruefeDuelTtsSanity(tts).length, 0, JSON.stringify(pruefeDuelTtsSanity(tts)))

  const badTts = 'In Q4 margin grew 12% YoY +50 bps and scored 81/100.'
  const issues = pruefeDuelTtsSanity(badTts)
  assert.ok(issues.some((x) => x.token === 'Q4'))
  assert.ok(issues.some((x) => x.token === 'YoY'))
  assert.ok(issues.some((x) => x.token === 'bps'))
  assert.ok(issues.some((x) => x.token === '81/100'))
})

test('DEFAULT_DUEL_PLAN besteht Validator strikt im 1.350–1.560 Wörter-Budget (10–12 Min.)', () => {
  assert.equal(DUEL_WORT_BUDGET.gesamtMin, 1350)
  assert.equal(DUEL_WORT_BUDGET.gesamtMax, 1560)
  assert.equal(DUEL_WORT_BUDGET.zielMinutenMin, 10)
  assert.equal(DUEL_WORT_BUDGET.zielMinutenMax, 12)
  assert.ok(DUEL_KAPITEL_SPECS[0]!.zielWoerterMax <= 95)
  const specMin = DUEL_KAPITEL_SPECS.reduce((s, k) => s + k.zielWoerterMin, 0)
  const specMax = DUEL_KAPITEL_SPECS.reduce((s, k) => s + k.zielWoerterMax, 0)
  const specMid = Math.round((specMin + specMax) / 2)
  assert.ok(specMid >= DUEL_WORT_BUDGET.gesamtMin && specMid <= DUEL_WORT_BUDGET.gesamtMax)
  assert.ok(specMax <= DUEL_WORT_BUDGET.gesamtMax)

  const rep = pruefeDuelVideoPlan(DEFAULT_DUEL_PLAN)
  assert.equal(rep.ok, true, JSON.stringify(rep.errors))
  assert.equal(rep.warnings.length, 0, JSON.stringify(rep.warnings))
  assert.equal(DEFAULT_DUEL_PLAN.chapters.length, 7)
  assert.ok(
    rep.totalWords >= DUEL_WORT_BUDGET.gesamtMin && rep.totalWords <= DUEL_WORT_BUDGET.gesamtMax,
    `Wortzahl ${rep.totalWords} außerhalb ${DUEL_WORT_BUDGET.gesamtMin}–${DUEL_WORT_BUDGET.gesamtMax}`,
  )
  const sumChapters = DEFAULT_DUEL_PLAN.chapters.reduce((s, c) => s + zaehleDuelWoerter(c.scriptText), 0)
  assert.equal(sumChapters, rep.totalWords)
})

test('Duel-Validator erlaubt Mid-Roll-Übergang in Ch03, blockt Klischees, falsche Kapitel, Deutsch & Anti-Monotonie', () => {
  const bad = structuredClone(DEFAULT_DUEL_PLAN)
  bad.chapters[2]!.scriptText += ' Please like and subscribe und aktie.'
  const rep = pruefeDuelVideoPlan(bad)
  assert.equal(rep.ok, false)
  assert.ok(rep.errors.some((e) => /Verbotene Phrase/i.test(e)))
  assert.ok(rep.errors.some((e) => /deutsche Wörter/i.test(e)))

  const wrongCh = structuredClone(DEFAULT_DUEL_PLAN)
  wrongCh.chapters[0]!.scriptText += ' Tap like and subscribe for more.'
  const wrongRep = pruefeDuelVideoPlan(wrongCh)
  assert.equal(wrongRep.ok, false)
  assert.ok(wrongRep.errors.some((e) => /ch03_moat_edge/i.test(e)))

  const mono = pruefeDuelAntiMonotonie(
    [
      { id: 'a', anchorPhrase: 'Over the past decade', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
      { id: 'b', anchorPhrase: 'Microsoft compounded', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
    ],
    DEFAULT_DUEL_PLAN.chapters[0]!.scriptText,
  )
  assert.ok(mono.some((m) => m.includes('Anti-Monotonie')))
})

test('Timeline, YouTube-Timestamps, Frame-0-Start, 33f-Kapitel-Bumper, Ch06-CTA, 3s-Disclaimer-Outro, Packaging & YPP Anti-Schablonen', () => {
  const tl = computeDuelTimeline(DEFAULT_DUEL_PLAN)
  assert.equal(tl.chapters.length, 7)
  // Kapitel 1 startet direkt bei Frame 0 ohne toten Bumper (Browse-Autoplay-Optimierung)
  assert.equal(tl.chapters[0]!.bumperFrom, 0)
  assert.equal(tl.chapters[0]!.bumperDurationInFrames, 0)
  assert.equal(tl.chapters[0]!.from, 0)
  for (let i = 1; i < tl.chapters.length; i++) {
    const ch = tl.chapters[i]!
    assert.equal(ch.bumperDurationInFrames, 33)
    assert.equal(ch.from, ch.bumperFrom + 33)
    const prev = tl.chapters[i - 1]!
    assert.equal(ch.bumperFrom, prev.from + prev.durationInFrames)
  }
  const ch3 = tl.chapters[2]!
  assert.equal(tl.silentBanner.spokenBridge, true)
  assert.equal(tl.silentBanner.nextChapterLabel, 'UP NEXT · 04 GROWTH & CASH MACHINE')
  assert.ok(tl.silentBanner.from >= ch3.from && tl.silentBanner.from < ch3.from + ch3.durationInFrames)
  assert.ok(tl.silentBanner.durationInFrames >= 150)
  const ch6 = tl.chapters[5]!
  assert.ok(tl.ch06Banner != null, 'ch06Banner muss 3s nach Ch06-Start erscheinen')
  assert.equal(tl.ch06Banner!.from, ch6.from + 90)
  assert.equal(tl.ch06Banner!.spokenBridge, false)
  assert.equal(tl.disclaimerOutro.durationInFrames, 90)
  const ch7 = tl.chapters[6]!
  assert.ok(tl.disclaimerOutro.from >= ch7.from + ch7.durationInFrames)
  assert.equal(tl.durationInFrames, tl.disclaimerOutro.from + 90)

  const ytChaps = berechneDuelYoutubeChapters(DEFAULT_DUEL_PLAN.chapters)
  assert.equal(ytChaps.length, 7)
  assert.equal(ytChaps[0]!.timestamp, '00:00')
  assert.equal(computeDuelRemotionYoutubeChapters(DEFAULT_DUEL_PLAN).length, 7)

  const browseTitles = buildDuelBrowseTitleCandidates(DEFAULT_DUEL_PLAN)
  const [t1, t2, t3] = buildDuelTitleOptions(DEFAULT_DUEL_PLAN)
  for (const title of [...browseTitles, t1, t2, t3]) {
    assert.ok(!/\bstock\s+analysis\b/i.test(title), `Titel darf kein "Stock Analysis" enthalten: ${title}`)
    assert.ok(!/\bstock\s+duel\b/i.test(title), `Titel darf kein "Stock Duel" enthalten: ${title}`)
    assert.ok(!/\(\$?[A-Z0-9.]{1,8}\)/.test(title), `Titel darf keine Ticker-Klammern enthalten: ${title}`)
    assert.ok(title.length <= 66, `Browse-Titel zu lang: ${title}`)
  }

  const metaTxt = formatDuelYoutubeMetaTxt(DEFAULT_DUEL_PLAN)
  assert.ok(metaTxt.includes('=== 3 TITLE OPTIONS ==='))
  assert.ok(metaTxt.includes('00:00 The 10-Year Reality Check'))
  assert.equal(istMoatShortDateiname('MSFTVSGOOGL-DL-20261211215500.mp4'), true)

  const pSet = new Set(['MSFT-GOOGL', 'NVDA-AMD', 'V-MA', 'KO-PEP', 'AAPL-AMZN'].map((k) => waehleEinstiegsPerspektive('duel', k).id))
  assert.ok(pSet.size >= 3)
  const disc = waehleVariiertenDuelDisclaimerHinweis('Microsoft', 'MSFT', true, 'Alphabet', 'GOOGL', false)
  assert.ok(disc.includes('DO currently hold shares of Microsoft'))
  assert.ok(disc.includes('DO NOT currently hold shares of Alphabet'))

  const ypp = pruefeYppAntiSchablonen(DEFAULT_DUEL_PLAN.chapters.map((c) => c.scriptText).join(' '))
  assert.equal(ypp.warnings.length, 0, JSON.stringify(ypp.warnings))
})

test('baueLeerenDuelPlan & singleChapterPreview-Timeline für den 5-Schritte-Workflow', () => {
  const empty = baueLeerenDuelPlan({
    projectId: 'step-by-step-test',
    comparison: DEFAULT_DUEL_PLAN.comparison,
    customAngle: 'Focus on AI CapEx',
  })
  assert.equal(empty.chapters.length, 7)
  assert.equal(empty.activeChapterId, 'ch01_reality_check')
  assert.deepEqual(empty.approvedChapters, [])
  assert.equal(empty.chapters[0]!.scriptText, '')
  assert.equal(empty.musicEnabled, false)
  assert.equal(empty.backgroundMusicSrc, null)
  assert.equal(DEFAULT_DUEL_PLAN.musicEnabled, false)
  assert.equal(DEFAULT_DUEL_PLAN.backgroundMusicSrc, null)

  const singleTl = computeDuelTimeline({
    ...empty,
    singleChapterPreview: true,
    chapters: [empty.chapters[0]!],
  })
  assert.equal(singleTl.chapters.length, 1)
  assert.equal(singleTl.chapters[0]!.bumperFrom, 0)
  assert.equal(singleTl.chapters[0]!.bumperDurationInFrames, 0)
  assert.equal(singleTl.chapters[0]!.from, 0)
  assert.equal(singleTl.chapters[0]!.durationInFrames, 300) // 10s Fallback für leeres Test-Kapitel
  assert.equal(singleTl.durationInFrames, 300)
  assert.equal(singleTl.silentBanner.durationInFrames, 0)
  assert.equal(singleTl.disclaimerOutro.durationInFrames, 0)
})

test('Brand-Farben: passende Unternehmensfarben, Kontrast auf Dark-UI & Kollisionsschutz', () => {
  const nvdaAmd = resolveDuelBrandColors({ tickerA: 'NVDA', tickerB: 'AMD' })
  assert.equal(colorsTooClose(nvdaAmd.colorA, nvdaAmd.colorB), false)
  assert.ok(nvdaAmd.colorA !== '#38BDF8', `NVDA sollte gruene Markenfarbe erhalten, bekam ${nvdaAmd.colorA}`)
  assert.ok(nvdaAmd.colorB !== '#F59E0B', `AMD sollte rote Markenfarbe erhalten, bekam ${nvdaAmd.colorB}`)

  const koPep = resolveDuelBrandColors({ tickerA: 'KO', tickerB: 'PEP' })
  assert.equal(colorsTooClose(koPep.colorA, koPep.colorB), false)

  // Zwei rote Marken (KO vs. NFLX) duerfen nicht kollidieren
  const koNflx = resolveDuelBrandColors({ tickerA: 'KO', tickerB: 'NFLX' })
  assert.equal(colorsTooClose(koNflx.colorA, koNflx.colorB), false)

  // Silber/Platin (AAPL) vs. Blau (MSFT) soll erlaubt bleiben
  const aaplMsft = resolveDuelBrandColors({ tickerA: 'AAPL', tickerB: 'MSFT' })
  assert.equal(colorsTooClose(aaplMsft.colorA, aaplMsft.colorB), false)

  // Dunkle Markenfarbe (#1A1F71) wird fuer #0A0A0C aufgehellt
  const lightened = ensureDarkBgContrast('#1A1F71')
  assert.notEqual(lightened, '#1A1F71')

  // WCAG Badge-Textkontrast & 5-stufige Palette
  assert.equal(badgeTextColor('#FFE600'), '#0A0A0C')
  assert.equal(badgeTextColor('#2563EB'), '#F8FAFC')
  const palette = buildColorPalette(nvdaAmd.colorA, 5)
  assert.equal(palette.length, 5)
  assert.ok(palette.every((c) => /^#[0-9A-F]{6}$/.test(c)))

  // DEFAULT_DUEL_PLAN traegt MSFT/GOOGL-Markenfarben
  assert.notEqual(DEFAULT_DUEL_PLAN.colorA, DEFAULT_DUEL_PLAN.colorB)
  assert.equal(colorsTooClose(DEFAULT_DUEL_PLAN.colorA, DEFAULT_DUEL_PLAN.colorB), false)
})

test('Directives & Bruttomarge-Ausschluss: Auto-Erkennung, Moat-Scorecard, Fakten & Validator', () => {
  assert.equal(
    detectExcludeGrossMarginFromNotes(
      'Bei diesen beiden Unternehmen nicht auf die Bruttomarge achten und diese dann auch beim Moatscore weglassen.',
    ),
    true,
  )
  assert.equal(detectExcludeGrossMarginFromNotes('Please omit gross margin in this duel.'), true)
  assert.equal(detectExcludeGrossMarginFromNotes('Fokus auf Cloud-Wachstum und ROIC.'), false)

  const dir = normalizeDuelDirectives('Nicht auf die Bruttomarge achten')
  assert.equal(dir.excludeGrossMargin, true)
  assert.equal(dir.userNotes, 'Nicht auf die Bruttomarge achten')

  const overrideOff = normalizeDuelDirectives({
    userNotes: 'Nicht auf die Bruttomarge achten',
    excludeGrossMargin: false,
  })
  assert.equal(overrideOff.excludeGrossMargin, false)

  // Niedrige Bruttomarge darf bei excludeGrossMargin=true den Moat-Scorecard-Anteil nicht druecken
  const lowGmHighMoat = structuredClone(DEFAULT_DUEL_PLAN.comparison.companyA)
  lowGmHighMoat.growthProfitability.grossMarginPct = 22
  lowGmHighMoat.moat.averageScore = 9.0
  const withGm = computeDuel100Scorecard(lowGmHighMoat, { excludeGrossMargin: false })
  const withoutGm = computeDuel100Scorecard(lowGmHighMoat, { excludeGrossMargin: true })
  const moatWithGm = withGm.categories.find((c) => c.id === 'moat')!
  const moatWithoutGm = withoutGm.categories.find((c) => c.id === 'moat')!
  assert.ok(moatWithoutGm.score > moatWithGm.score)
  assert.equal(moatWithoutGm.metricSummary.includes('GM'), false)

  // recalculateAndGroundDuel entfernt a.gross_margin / b.gross_margin aus facts bei excludeGrossMargin=true
  const cmpNoGm = recalculateAndGroundDuel({
    ...DEFAULT_DUEL_PLAN.comparison,
    directives: { userNotes: 'Nicht auf die Bruttomarge achten', excludeGrossMargin: true },
  })
  assert.equal(cmpNoGm.facts['a.gross_margin'], undefined)
  assert.equal(cmpNoGm.facts['b.gross_margin'], undefined)

  // Validator warnt, falls Skript trotz Ausschluss "gross margin" erwaehnt
  const badPlan = structuredClone(DEFAULT_DUEL_PLAN)
  badPlan.comparison = cmpNoGm
  badPlan.chapters[3]!.scriptText += ' Gross margin remains high.'
  const rep = pruefeDuelVideoPlan(badPlan)
  assert.ok(rep.warnings.some((w) => /Bruttomarge weglassen/i.test(w)))
})

test('Comparative Moat Calibration: Anti-10/10-Inflation & Duopol-Konsistenz (z. B. MA vs. V)', () => {
  const mkPillars = (scores: [number, number, number, number]) => [
    { id: 'pricing_power' as const, label: 'Pricing Power', score: scores[0], note: 'n1' },
    { id: 'barriers_to_replication' as const, label: 'Barriers to Replication', score: scores[1], note: 'n2' },
    { id: 'switching_costs' as const, label: 'Switching Costs', score: scores[2], note: 'n3' },
    { id: 'market_control' as const, label: 'Market Control / Network', score: scores[3], note: 'n4' },
  ]
  const avg = (arr: { score: number }[]) => arr.reduce((s, p) => s + p.score, 0) / arr.length

  // 1. Anti-10/10-Inflation + Duopol-Konsistenz (MA 10/10/10/10 vs V 7/8/6/7)
  const duo = calibrateDuelMoatPillars({
    pillarsA: mkPillars([10, 10, 10, 10]),
    pillarsB: mkPillars([7, 8, 6, 7]),
    peerSimilarity: 'near_identical_duopoly',
  })
  assert.ok(duo.pillarsA.filter((p) => p.score === 10).length <= 1, 'Maximal ein Pfeiler darf 10/10 sein')
  assert.ok(avg(duo.pillarsA) <= 9.3, `Kein 10.0-Schnitt erlaubt, war ${avg(duo.pillarsA)}`)
  assert.ok(Math.abs(avg(duo.pillarsA) - avg(duo.pillarsB)) <= 1.25, 'Duopol-Schnitt darf max. 1.25 auseinanderliegen')
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(duo.pillarsA[i]!.score - duo.pillarsB[i]!.score) <= 2, 'Einzelpfeiler im Duopol max. 2 Punkte Differenz')
  }

  // 2. Unterschiedliche Geschaeftsmodelle behalten echten Abstand
  const diff = calibrateDuelMoatPillars({
    pillarsA: mkPillars([9, 9, 9, 8]),
    pillarsB: mkPillars([5, 5, 4, 5]),
    peerSimilarity: 'different_models',
  })
  assert.ok(avg(diff.pillarsA) - avg(diff.pillarsB) >= 3.5)
})

test('Export-Tempo: Standard 1,1x wie bei Aktienanalyse, verkürzte Timeline & skalierte Word-Timings', () => {
  assert.equal(DUEL_STANDARD_TEMPO, 1.1)
  assert.equal(DEFAULT_DUEL_PLAN.wiedergabeTempo, 1.1)

  const empty = baueLeerenDuelPlan({
    projectId: 'tempo-test',
    comparison: DEFAULT_DUEL_PLAN.comparison,
  })
  assert.equal(empty.wiedergabeTempo, 1.1)

  const singleEmptyTl = computeDuelTimeline({
    ...empty,
    singleChapterPreview: true,
    chapters: [empty.chapters[0]!],
  })
  assert.equal(singleEmptyTl.chapters[0]!.durationInFrames, 300)

  const plan10 = structuredClone(DEFAULT_DUEL_PLAN)
  plan10.wiedergabeTempo = 1
  plan10.chapters[0]!.durationMs = 66_000
  plan10.chapters[0]!.wordTimings = [
    { text: 'Ten', startMs: 0, endMs: 400 },
    { text: 'years', startMs: 400, endMs: 900 },
    { text: 'Microsoft', startMs: 11_000, endMs: 11_600 },
  ]
  plan10.chapters[0]!.beats = [
    { id: 'b1', anchorPhrase: 'Ten years', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a' },
    { id: 'b2', anchorPhrase: 'Microsoft', visualType: 'return_attribution', focusTarget: 'ticker_b' },
  ]
  const plan11 = structuredClone(plan10)
  plan11.wiedergabeTempo = 1.1

  const tl10 = computeDuelTimeline(plan10)
  const tl11 = computeDuelTimeline(plan11)
  assert.ok(tl11.durationInFrames < tl10.durationInFrames)
  assert.equal(tl11.chapters[0]!.durationInFrames, Math.ceil((60_000 / 1000) * 30))
  assert.equal(tl10.chapters[0]!.beats[1]!.localFrom, 330)
  assert.equal(tl11.chapters[0]!.beats[1]!.localFrom, 300)
})

test('TTS .0-Normalisierung & glatte Chart-Achsen ($10k–$70k, Jahresleiste 2016–2026)', () => {
  assert.equal(DEFAULT_DUEL_PLAN.comparison.facts['a.years']?.text, '10 years')

  const ttsClean = formatiereDuelFuerElevenLabs(
    'Over 10.0 years, margin stayed at 20.0% while CapEx hit $75.0B and MSFT earned 25.8% ($88.2B, 9.0/10).',
  )
  assert.ok(ttsClean.includes('10 years'), ttsClean)
  assert.ok(ttsClean.includes('20 percent'), ttsClean)
  assert.ok(ttsClean.includes('75 billion dollars'), ttsClean)
  assert.ok(ttsClean.includes('9 out of 10'), ttsClean)
  assert.ok(ttsClean.includes('25 point 8 percent'), ttsClean)
  assert.ok(ttsClean.includes('88.2 billion dollars'), ttsClean)
  assert.equal(ttsClean.includes('point 0'), false, ttsClean)
  assert.equal(pruefeDuelTtsSanity(ttsClean).length, 0, JSON.stringify(pruefeDuelTtsSanity(ttsClean)))

  const scale = computeCleanDollarScale(10_000, 69_700)
  assert.deepEqual(scale.ticks.map(fmtUsdAxis), ['$10k', '$30k', '$50k', '$70k'])

  const dates = Array.from({ length: 11 }, (_, i) => `${2016 + i}-01-15`)
  const xFn = createTimeXScale(dates, 152, 1796)
  const years = extractCleanYearTicks(dates, xFn, 95)
  assert.deepEqual(
    years.map((y) => y.year),
    ['2016', '2018', '2020', '2022', '2024', '2026'],
  )
  const expectedGap = (1796 - 152) / 5
  for (let i = 1; i < years.length; i++) {
    assert.ok(Math.abs(years[i]!.x - years[i - 1]!.x - expectedGap) < 0.01)
  }

  // Zeitproportionale X-Skala selbst bei ungleichmäßigen Datenpunkten exakt in der Mitte für 2021-01-15
  const unevenDates = ['2016-01-15', '2017-01-15', '2021-01-15', '2026-01-15']
  const xUneven = createTimeXScale(unevenDates, 100, 1100)
  assert.ok(Math.abs(xUneven(2) - 600) < 2, `Erwartet Mitte ~600, erhalten: ${xUneven(2)}`)
})

test('Stock-Duel Clean-Voice Standard (keine Hintergrundmusik in Default-Plänen & Composition)', () => {
  const seed = duelMusicSeed('MSFT', 'GOOGL')
  assert.ok(seed > 0)

  const libPlan = planeBibliothekFuerDuel(seed)
  assert.equal(Object.keys(libPlan).length, 7)
  for (let i = 0; i < DUEL_KAPITEL_IDS.length; i++) {
    const id = DUEL_KAPITEL_IDS[i]!
    const tr = libPlan[id]
    assert.ok(tr, `Track für ${id} fehlt`)
    const erlaubte = DUEL_KAPITEL_STIMMUNG[id]
    assert.ok(erlaubte.includes(tr.stimmung), `Stimmung ${tr.stimmung} passt nicht zu ${id}`)
  }

  const fbPlan = waehleDuelFallbackMusik(seed)
  assert.equal(Object.keys(fbPlan).length, 7)

  assert.equal(DEFAULT_DUEL_PLAN.musicEnabled, false)
  assert.equal(DEFAULT_DUEL_PLAN.musicVolume, 0)
  assert.equal(DEFAULT_DUEL_PLAN.backgroundMusicSrc, null)
  assert.equal(resolveDuelChapterMusicSrc({ tickerA: 'MSFT', tickerB: 'GOOGL', backgroundMusicSrc: null }, 'ch01_reality_check').startsWith('youtube-music/'), true)
})

test('Kapitel 2: Q1/2026 & "of. the" TTS-Fix, Audio-Überhang-Trim, verifizierte YoY, Trade-Offs & 4-Phasen-Sync', () => {
  // 1. TTS-Fix für Q1/2026, "13.9% of. the pie" & Wortwiederholung über Satzpunkt
  const ttsQ = formatiereDuelFuerElevenLabs(
    'Per the Q1/2026 earnings call, Visa captures 13.9% of. the pie while crossing national. national borders stays asset-light in 2026-Q1.',
  )
  assert.ok(ttsQ.includes('first quarter 2026 earnings call'), ttsQ)
  assert.equal(/per\s+2026/i.test(ttsQ), false, ttsQ)
  assert.equal(bereinigeDoppelteArtikel('Visa captures 13.9% of. the pie.'), 'Visa captures 13.9% of the pie.')
  assert.ok(ttsQ.includes('13 point 9 percent of the pie'), ttsQ)
  assert.ok(ttsQ.includes('crossing national borders'), ttsQ)
  assert.equal(/national\.\s+national/i.test(ttsQ), false, ttsQ)
  assert.equal(pruefeDuelTtsSanity(ttsQ).length, 0, JSON.stringify(pruefeDuelTtsSanity(ttsQ)))

  // 2. Dynamic Shared Business Flow (Payment Rail vs Cloud Platform)
  const cloudFlow = buildSharedBusinessFlow(DEFAULT_DUEL_PLAN)
  assert.equal(cloudFlow.archetype, 'cloud_platform')

  const payPlan = structuredClone(DEFAULT_DUEL_PLAN)
  payPlan.tickerA = 'MA'
  payPlan.tickerB = 'V'
  payPlan.comparison.companyA.companyName = 'Mastercard'
  payPlan.comparison.companyB.companyName = 'Visa'
  payPlan.comparison.companyA.industry = 'Transaction & Payment Processing Services'
  payPlan.comparison.companyB.industry = 'Transaction & Payment Processing Services'
  payPlan.comparison.companyA.businessModel.segments = [
    { name: 'Payment network', sharePct: 59.4, revenueUsdM: 17000, growthPct: 12.1, operatingMarginPct: null },
    { name: 'Value-Added Services', sharePct: 40.6, revenueUsdM: 11600, growthPct: 18.0, operatingMarginPct: null },
  ]
  payPlan.comparison.companyA.businessModel.filingInsight = {
    headline: 'Value-Added Services Drive 18% Organic Growth',
    detail: 'Value-Added Services now account for roughly 40% of total revenue and grew 18% currency-neutral in Q1 2026.',
    evidenceQuote: 'Value-Added Services grew 18% currency-neutral in Q1 2026.',
    sourceLabel: 'EARNINGS CALL 2026-Q1',
    groundingStatus: 'verified',
  }
  payPlan.comparison.companyB.businessModel.segments = [
    { name: 'Service', sharePct: 38.2, revenueUsdM: 15000, growthPct: null, operatingMarginPct: null },
    { name: 'International transaction', sharePct: 31.5, revenueUsdM: 12300, growthPct: null, operatingMarginPct: null },
    { name: 'Other', sharePct: 30.3, revenueUsdM: 11900, growthPct: null, operatingMarginPct: null },
  ]
  payPlan.comparison.companyB.businessModel.filingInsight = {
    headline: 'VAS Surges 28%, Driving Half of Growth',
    detail: 'Value-Added Services expanded 28% in Q1 2026, contributing roughly 50% of overall quarterly revenue growth.',
    evidenceQuote: 'Value-Added Services grew 28% in Q1 2026.',
    sourceLabel: 'EARNINGS CALL 2026-Q1',
    groundingStatus: 'verified',
  }
  const ch02Idx = payPlan.chapters.findIndex((c) => c.id === 'ch02_business_model')
  payPlan.chapters[ch02Idx]!.scriptText =
    'Both networks collect a toll between cardholder, merchant, and issuing bank with zero consumer credit risk. ' +
    'On the Mastercard side, Payment network contributes 59.4% and Value-Added Services makes up 40.6%. ' +
    'On one hand, pricing scales cleanly with global payment volume, on the other hand, cross-border regulation and merchant fee caps remain a constant watch item. ' +
    'Contrast that with Visa, where Service, International transaction, and Other revenues reflect deep cross-border scale alongside Q1 2026 VAS momentum. ' +
    'So whose competitive moat actually protects these tollbooths best?'

  const payFlow = buildSharedBusinessFlow(payPlan)
  assert.equal(payFlow.archetype, 'payment_rail')
  assert.equal(payFlow.primaryBadge, 'ZERO CONSUMER CREDIT RISK')

  // 3. Streng verifizierte Segment-YoY: keine unbestätigten Schätzwerte aus Fließtext
  const resolvedB = resolveSegmentDisplayMetrics(
    payPlan.comparison.companyB.businessModel.segments,
    payPlan.chapters[ch02Idx]!.scriptText,
    payPlan.comparison.companyB.businessModel.filingInsight,
  )
  assert.equal(resolvedB[0]!.resolvedGrowthPct, null)
  assert.equal(resolvedB[1]!.resolvedGrowthPct, null)
  assert.equal(resolvedB[2]!.resolvedGrowthPct, null)

  // 4. Hero Callout Banners (MA & V), vollständige Trade-Offs ohne "..." & Transition Question
  assert.equal(
    extractFilingCalloutBanner(payPlan.comparison.companyA.businessModel.filingInsight),
    '+18% ORGANIC VAS GROWTH · ~40% OF REVENUE',
  )
  assert.equal(
    extractFilingCalloutBanner(payPlan.comparison.companyB.businessModel.filingInsight),
    '+28% VAS GROWTH · ~50% OF TOTAL GROWTH',
  )

  const tradeoffA = extractStrategicTradeoff(payPlan.chapters[ch02Idx]!.scriptText)
  assert.ok(tradeoffA)
  assert.equal(tradeoffA.pro.includes('…'), false)
  assert.equal(tradeoffA.con.includes('…'), false)

  const tradeoffB = resolveStrategicTradeoff(
    'Contrast that with Visa cross-border strength.',
    payPlan.comparison.companyB,
    payPlan.comparison.companyA,
  )
  assert.ok(tradeoffB.pro.length > 10 && tradeoffB.con.length > 10)
  assert.equal(tradeoffB.pro.includes('…'), false)
  assert.equal(tradeoffB.con.includes('…'), false)

  assert.equal(
    extractCh02TransitionQuestion(payPlan.chapters[ch02Idx]!.scriptText),
    'Whose competitive moat actually protects these tollbooths best?',
  )

  // 5. Audio-Überhang am Kapitelende (z. B. "Yet, generating toll...") wird sauber abgeschnitten
  const bleedCh = structuredClone(payPlan.chapters[ch02Idx]!)
  bleedCh.durationMs = 153_200
  bleedCh.wordTimings = [
    { text: 'Both', startMs: 0, endMs: 250 },
    { text: 'networks', startMs: 260, endMs: 600 },
    { text: 'collect', startMs: 610, endMs: 900 },
    { text: 'a', startMs: 910, endMs: 1000 },
    { text: 'toll', startMs: 1010, endMs: 1300 },
    { text: 'these', startMs: 150_000, endMs: 150_300 },
    { text: 'tollbooths', startMs: 150_310, endMs: 150_900 },
    { text: 'best?', startMs: 150_910, endMs: 151_350 },
    { text: 'Yet,', startMs: 151_800, endMs: 152_100 },
    { text: 'generating', startMs: 152_120, endMs: 152_600 },
    { text: 'toll', startMs: 152_620, endMs: 153_000 },
  ]
  const cleanEnd = computeCleanChapterAudioEndMs(bleedCh)
  assert.ok(cleanEnd != null && cleanEnd > 151_350 && cleanEnd < 151_700, `Erwartet Trim nach "best?", erhalten: ${cleanEnd}`)

  // 6. Chronologische 4-Phasen-Timeline & Phase-1-FlowSteps
  const dur = 4200
  const timedBeats = resolveDuelChapterBeats(payPlan.chapters[ch02Idx]!, dur, 1.1)
  const phasePlan = computeCh02PhasePlan({ plan: payPlan, beats: timedBeats, durationInFrames: dur })
  assert.ok(phasePlan.phase1End > 0 && phasePlan.phase1End < phasePlan.phase2End)
  assert.ok(phasePlan.phase2End < phasePlan.phase3End && phasePlan.phase3End < dur)
  assert.equal(phasePlan.flowStepAt(0), 0)
  assert.equal(phasePlan.flowStepAt(phasePlan.phase1End - 2), 3)
  assert.equal(phasePlan.activePhaseAt(0), 1)
  assert.equal(phasePlan.activePhaseAt(phasePlan.phase2Start), 2)
  assert.equal(phasePlan.activePhaseAt(phasePlan.phase3Start), 3)
  assert.equal(phasePlan.activePhaseAt(phasePlan.phase4Start), 4)
  assert.equal(phasePlan.segTimelineB.length, 3)
  assert.ok(phasePlan.segTimelineB[0]!.startFrame < phasePlan.segTimelineB[1]!.startFrame)
  assert.ok(phasePlan.segTimelineB[1]!.startFrame < phasePlan.segTimelineB[2]!.startFrame)
})

test('Audio URL Guard verhindert 404 auf /youtube-music/ch0X-*.mp3 & erlaubt Cloud/Blob-Audio', () => {
  // Relativer lokaler Cache-Pfad darf NIEMALS über /youtube-music/ umgebogen werden und wird als nicht direkt abrufbar erkannt
  assert.equal(istBrowserAudioUrl('audio/ch02-abc123.mp3'), false)
  assert.equal(absolutWebMediaUrl('audio/ch02-abc123.mp3', 'https://app.example'), 'https://app.example/audio/ch02-abc123.mp3')

  // Echte Musik-Assets werden weiterhin nach /youtube-music/ aufgelöst
  assert.equal(absolutWebMediaUrl('youtube-music/brain-trust.mp3', 'https://app.example'), '/youtube-music/brain-trust.mp3')

  // Signierte Supabase-URLs und Blob-URLs sind gültige Browser-Audio-Quellen
  assert.equal(istBrowserAudioUrl('https://xyz.supabase.co/storage/v1/object/sign/ch01.mp3'), true)
  assert.equal(istBrowserAudioUrl('blob:https://app.example/1234-5678'), true)
  assert.equal(
    absolutWebMediaUrl('https://xyz.supabase.co/storage/v1/object/sign/ch01.mp3', 'https://app.example'),
    'https://xyz.supabase.co/storage/v1/object/sign/ch01.mp3',
  )
})

function buildSentenceTimingsAt(
  sentences: { text: string; videoSec: number }[],
  tempo = 1.1,
) {
  const out: { text: string; startMs: number; endMs: number }[] = []
  for (const s of sentences) {
    const words = formWordsForTiming(s.text)
    let curMs = Math.round(s.videoSec * 1000 * tempo)
    for (const w of words) {
      out.push({ text: w, startMs: curMs, endMs: curMs + 220 })
      curMs += 260
    }
  }
  return out
}

function formWordsForTiming(text: string): string[] {
  return formatiereDuelFuerElevenLabs(text).split(/\s+/).filter(Boolean)
}

test('Kapitel 2 MAVSV-Timing-Fix: 00:24 "Yet, when we open the revenue mix..." & 01:31 "Visa reports..." (1,1x Tempo)', () => {
  const maVPlan = structuredClone(DEFAULT_DUEL_PLAN)
  maVPlan.wiedergabeTempo = 1.1
  maVPlan.tickerA = 'MA'
  maVPlan.tickerB = 'V'
  maVPlan.comparison.companyA.companyName = 'Mastercard'
  maVPlan.comparison.companyB.companyName = 'Visa'
  maVPlan.comparison.companyA.businessModel.segments = [
    { name: 'Payment network', sharePct: 59.4, revenueUsdM: 17000, growthPct: 12.1, operatingMarginPct: null },
    { name: 'Value-Added Services', sharePct: 40.6, revenueUsdM: 11600, growthPct: 18.0, operatingMarginPct: null },
  ]
  maVPlan.comparison.companyB.businessModel.segments = [
    { name: 'Service', sharePct: 38.2, revenueUsdM: 15000, growthPct: null, operatingMarginPct: null },
    { name: 'International transaction', sharePct: 31.5, revenueUsdM: 12300, growthPct: null, operatingMarginPct: null },
    { name: 'Other', sharePct: 30.3, revenueUsdM: 11900, growthPct: null, operatingMarginPct: null },
  ]

  const timedSents = [
    {
      text: 'Both networks sit in the middle between cardholder, merchant, and issuing bank with zero consumer credit risk.',
      videoSec: 0,
    },
    {
      text: 'Yet, when we open the revenue mix, subtle structural differences emerge fast.',
      videoSec: 24,
    },
    {
      text: 'On the Mastercard side, Payment network contributes 59.4% of total volume and Value-Added Services delivers 40.6%.',
      videoSec: 32,
    },
    {
      text: 'Mastercard generates more VAS than Visa while pricing scales globally.',
      videoSec: 65,
    },
    {
      text: 'Visa reports its transactional empire across Service, International transaction, and Other fee lines.',
      videoSec: 91,
    },
    {
      text: 'International transaction volume remains Visa’s key cross-border margin engine at Q1 2026.',
      videoSec: 95,
    },
    {
      text: 'So whose competitive moat protects these tollbooths best?',
      videoSec: 138,
    },
  ]

  const ch02Idx = maVPlan.chapters.findIndex((c) => c.id === 'ch02_business_model')
  maVPlan.chapters[ch02Idx]!.scriptText = timedSents.map((s) => s.text).join(' ')
  maVPlan.chapters[ch02Idx]!.wordTimings = buildSentenceTimingsAt(timedSents, 1.1)
  maVPlan.chapters[ch02Idx]!.durationMs = Math.round(150 * 1000 * 1.1)
  maVPlan.chapters[ch02Idx]!.beats = [
    { id: 'b1', anchorPhrase: 'Both networks sit in', visualType: 'segment_donuts_split', focusTarget: 'shared_flow' },
    { id: 'b2', anchorPhrase: 'Payment network contributes 59.4%', visualType: 'segment_donuts_split', focusTarget: 'ticker_a_seg_0' },
    { id: 'b3', anchorPhrase: 'International transaction volume remains', visualType: 'segment_donuts_split', focusTarget: 'ticker_b_seg_1' },
    { id: 'b4', anchorPhrase: 'protects these tollbooths best', visualType: 'segment_donuts_split', focusTarget: 'bridge_question' },
  ]

  const dur = Math.ceil(150 * 30) // 4500 Frames
  const beats = resolveDuelChapterBeats(maVPlan.chapters[ch02Idx]!, dur, 1.1)
  const phasePlan = computeCh02PhasePlan({ plan: maVPlan, beats, durationInFrames: dur })

  // 1) "Yet, when we open the revenue mix..." bei 24s (Frame 720) gewinnt gegen späten ticker_a-Beat bei 32s (Frame 960)
  assert.ok(
    Math.abs(phasePlan.phase2Start - 720) <= 10,
    `Erwartet phase2Start ~720 Frames (24s), erhalten ${phasePlan.phase2Start}`,
  )

  // 2) "Visa reports its transactional empire..." bei 91s (Frame 2730) gewinnt gegen Beat bei 95s (Frame 2850) & wird NICHT bei 65s getriggert
  assert.ok(
    Math.abs(phasePlan.phase3Start - 2730) <= 10,
    `Erwartet phase3Start ~2730 Frames (91s), erhalten ${phasePlan.phase3Start}`,
  )

  // 3) Phase 1 flowSteps bleiben sauber vor phase2Start (Frame 720)
  assert.equal(phasePlan.flowStepAt(0), 0)
  assert.equal(phasePlan.flowStepAt(phasePlan.phase1End - 2), 3)

  // 4) Kurzer Ticker "V" matcht niemals auf "value" / "volume" und Vergleichssatz triggert keinen Wechsel
  assert.equal(
    findPhraseMatchInWordTimings({
      wordTimings: [
        { text: 'volume', startMs: 1000, endMs: 1300 },
        { text: 'value', startMs: 1400, endMs: 1700 },
      ],
      phrase: 'V',
      tempo: 1.1,
    }),
    null,
  )
  assert.equal(
    isCompanyLeadInSentence('Mastercard generates more VAS than Visa.', ['Visa'], ['Mastercard']),
    false,
  )
  assert.equal(
    isCompanyLeadInSentence('Visa reports its transactional empire.', ['Visa'], ['Mastercard']),
    true,
  )
})

test('TTS-bewusstes Beat-Matching (EV/EBITDA, 59.4%, Q1 2026) & Satzstart-Snapping in timeline', () => {
  const ch = structuredClone(DEFAULT_DUEL_PLAN.chapters[5]!)
  const sents = [
    { text: 'Forward P/E remains below the historical median.', videoSec: 0 },
    { text: 'Switching to EV/EBITDA exposes a much wider valuation gap.', videoSec: 40 },
    { text: 'Notice how both exit assumptions shape implied five year returns.', videoSec: 70 },
  ]
  ch.scriptText = sents.map((s) => s.text).join(' ')
  ch.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  ch.durationMs = Math.round(95 * 1000 * 1.1)
  ch.beats = [
    { id: 'b1', anchorPhrase: 'Forward P/E remains', visualType: 'valuation_corridor_stacked', focusTarget: 'forward_pe' },
    // Anchor liegt mitten im Satz ("much wider valuation gap"), Transition soll exakt auf Satzstart (40s = Frame 1200) snappen!
    { id: 'b2', anchorPhrase: 'much wider valuation gap', visualType: 'valuation_corridor_stacked', focusTarget: 'ev_ebitda' },
    { id: 'b3', anchorPhrase: 'implied five year returns', visualType: 'implied_cagr_5y', focusTarget: 'implied' },
  ]

  const dur = Math.ceil(95 * 30)
  const sentences = splitSentencesWithFrames(ch, dur, 1.1)
  assert.equal(sentences.length, 3)
  assert.ok(Math.abs(sentences[1]!.startFrame - 1200) <= 2, `Satz 2 erwartet 1200, war ${sentences[1]!.startFrame}`)

  const resolved = resolveDuelChapterBeats(ch, dur, 1.1)
  assert.ok(Math.abs(resolved[1]!.localFrom - 1200) <= 2, `Snap erwartet 1200, war ${resolved[1]!.localFrom}`)
  assert.ok(Math.abs(resolved[2]!.localFrom - 2100) <= 2, `Snap erwartet 2100, war ${resolved[2]!.localFrom}`)

  // TTS-Match für EV/EBITDA direkt in ElevenLabs-Tokens ("E", "V", "to", "EBITDA")
  const evMatch = findPhraseMatchInWordTimings({
    wordTimings: ch.wordTimings,
    phrase: 'EV/EBITDA',
    tempo: 1.1,
  })
  assert.ok(evMatch != null && evMatch.frame >= 1200)
})

test('Satzstart-Synchronisation in allen Kapiteln (Ch01, Ch03, Ch04, Ch05, Ch06, Ch07)', () => {
  const plan = structuredClone(DEFAULT_DUEL_PLAN)
  plan.wiedergabeTempo = 1.1
  const dur = 3600 // 120s bei 30fps

  // Ch01: Earnings-Growth-Satz bei 38s gewinnt vor spätem attribution-Beat bei 46s
  const ch1 = plan.chapters[0]!
  const ch1Sents = [
    { text: 'Two compounders took very different valuation paths.', videoSec: 0 },
    { text: 'Breaking down earnings growth versus multiple expansion explains that gap.', videoSec: 38 },
    { text: 'During the 2022 drawdown, investors faced a sharp drop.', videoSec: 72 },
    { text: 'Does Microsoft justify its richer valuation today?', videoSec: 108 },
  ]
  ch1.scriptText = ch1Sents.map((s) => s.text).join(' ')
  ch1.wordTimings = buildSentenceTimingsAt(ch1Sents, 1.1)
  ch1.beats = [
    { id: 'c1', anchorPhrase: 'Two compounders took', visualType: 'backtest_10y_overlay', focusTarget: 'overview' },
    { id: 'c2', anchorPhrase: 'explains that gap', visualType: 'return_attribution', focusTarget: 'attribution' },
  ]
  const c1Resolved = resolveDuelChapterBeats(ch1, dur, 1.1)
  const c1Sync = computeCh01SyncPlan({ plan, beats: c1Resolved, durationInFrames: dur })
  assert.ok(Math.abs(c1Sync.attrStart - 38 * 30) <= 5)
  assert.ok(Math.abs(c1Sync.ddStart - 72 * 30) <= 5)
  assert.ok(Math.abs(c1Sync.openLoopStart - 108 * 30) <= 5)

  // Ch03: Sofortige Pillar-Aktivierung auf Satzstart (Pricing Power ab 25s, Switching Costs ab 60s)
  const ch3 = plan.chapters[2]!
  const ch3Sents = [
    { text: 'Both networks command wide moats side by side.', videoSec: 0 },
    { text: 'In Pricing Power, both firms defend fees cleanly.', videoSec: 25 },
    { text: 'Where they diverge sharpest is Switching Costs.', videoSec: 60 },
  ]
  ch3.scriptText = ch3Sents.map((s) => s.text).join(' ')
  ch3.wordTimings = buildSentenceTimingsAt(ch3Sents, 1.1)
  ch3.beats = [{ id: 'c3', anchorPhrase: 'Both networks', visualType: 'moat_comparison_cards', focusTarget: 'overview' }]
  const c3Sync = computeCh03SyncPlan({ plan, beats: resolveDuelChapterBeats(ch3, dur, 1.1), durationInFrames: dur })
  assert.equal(c3Sync.activePillarAt(25 * 30, 'overview'), 'pricing_power')
  assert.equal(c3Sync.activePillarAt(60 * 30, 'pricing_power'), 'switching_costs')

  // Ch04: Margins ab 35s & Forensic ab 78s direkt auf Satzstart
  const ch4 = plan.chapters[3]!
  const ch4Sents = [
    { text: 'Ten-year revenue and EPS compounding look remarkably tight.', videoSec: 0 },
    { text: 'Turning to operating margin and free cash flow conversion exposes clear separation.', videoSec: 35 },
    { text: 'An earnings quality audit of CapEx and SBC dilution reveals zero red flags.', videoSec: 78 },
  ]
  ch4.scriptText = ch4Sents.map((s) => s.text).join(' ')
  ch4.wordTimings = buildSentenceTimingsAt(ch4Sents, 1.1)
  ch4.beats = [{ id: 'c4', anchorPhrase: 'Ten-year revenue', visualType: 'growth_cagr_parallel', focusTarget: 'rev_eps_cagr' }]
  const c4Sync = computeCh04SyncPlan({ plan, beats: resolveDuelChapterBeats(ch4, dur, 1.1), durationInFrames: dur })
  assert.ok(Math.abs(c4Sync.marginsStart - 35 * 30) <= 5)
  assert.ok(Math.abs(c4Sync.forensicStart - 78 * 30) <= 5)
  assert.equal(c4Sync.modeAt(35 * 30), 'margins')
  assert.equal(c4Sync.modeAt(78 * 30), 'forensic')

  // Ch05: Balance Sheet & Capital Allocation ab 58s auf Satzstart
  const ch5 = plan.chapters[4]!
  const ch5Sents = [
    { text: 'Returns on invested capital crush WACC at both firms.', videoSec: 0 },
    { text: 'On the balance sheet, low net debt funds massive buybacks.', videoSec: 58 },
  ]
  ch5.scriptText = ch5Sents.map((s) => s.text).join(' ')
  ch5.wordTimings = buildSentenceTimingsAt(ch5Sents, 1.1)
  ch5.beats = [{ id: 'c5', anchorPhrase: 'Returns on invested', visualType: 'roic_wacc_panels', focusTarget: 'value_spread' }]
  const c5Sync = computeCh05SyncPlan({ plan, beats: resolveDuelChapterBeats(ch5, dur, 1.1), durationInFrames: dur })
  assert.ok(Math.abs(c5Sync.balanceStart - 58 * 30) <= 5)
  assert.equal(c5Sync.showBalanceAt(58 * 30), true)

  // Ch06: EV/EBITDA ab 42s & Implied 5Y ab 75s direkt auf Satzstart
  const ch6 = plan.chapters[5]!
  const ch6Sents = [
    { text: 'Forward P/E trades slightly below median.', videoSec: 0 },
    { text: 'EV/EBITDA tells an almost identical story.', videoSec: 42 },
    { text: 'Putting both into implied 5-year total return shows mid-teens upside.', videoSec: 75 },
  ]
  ch6.scriptText = ch6Sents.map((s) => s.text).join(' ')
  ch6.wordTimings = buildSentenceTimingsAt(ch6Sents, 1.1)
  ch6.beats = [{ id: 'c6', anchorPhrase: 'Forward P/E', visualType: 'valuation_corridor_stacked', focusTarget: 'forward_pe' }]
  const c6Sync = computeCh06SyncPlan({ plan, beats: resolveDuelChapterBeats(ch6, dur, 1.1), durationInFrames: dur })
  assert.ok(Math.abs((c6Sync.evStart ?? 0) - 42 * 30) <= 5)
  assert.equal(c6Sync.useEvAt(42 * 30, 'forward_pe'), true)
  assert.ok(Math.abs(c6Sync.impliedStart - 75 * 30) <= 5)

  // Ch07: Guardrails & Choose-Highlighting exakt auf Choose-Satz, Neutralität bei Disclosure
  const ch7 = plan.chapters[6]!
  const ch7Sents = [
    { text: 'On our 100-point scorecard the gap is razor thin.', videoSec: 0 },
    { text: 'That brings us to investor fit and thesis guardrails.', videoSec: 52 },
    { text: 'Choose Microsoft if you want recurring enterprise software visibility.', videoSec: 65 },
    { text: 'Choose Alphabet if you prefer cheaper search and cloud optionality.', videoSec: 85 },
    { text: 'For full disclosure, we hold shares for research purposes only.', videoSec: 105 },
  ]
  ch7.scriptText = ch7Sents.map((s) => s.text).join(' ')
  ch7.wordTimings = buildSentenceTimingsAt(ch7Sents, 1.1)
  ch7.beats = [{ id: 'c7', anchorPhrase: 'On our 100-point', visualType: 'dual_scorecard_table', focusTarget: 'total_score' }]
  const c7Sync = computeCh07SyncPlan({ plan, beats: resolveDuelChapterBeats(ch7, dur, 1.1), durationInFrames: dur })
  assert.ok(Math.abs(c7Sync.guardrailsStart - 52 * 30) <= 5)
  assert.equal(c7Sync.activeCompanyAt(65 * 30, 'guardrails'), 'a')
  assert.equal(c7Sync.activeCompanyAt(85 * 30, 'guardrails'), 'b')
  assert.equal(c7Sync.activeCompanyAt(105 * 30, 'choose_b'), 'both')
})

test('Kapitel 3 Spannungsbogen (kein Spoiler vor Schluss), max. 2 kurze Bullets & Evidence-Deduplizierung', () => {
  const maV = structuredClone(DEFAULT_DUEL_PLAN)
  maV.tickerA = 'MA'
  maV.tickerB = 'V'
  maV.comparison.companyA.companyName = 'Mastercard'
  maV.comparison.companyB.companyName = 'Visa'
  maV.comparison.companyA.growthProfitability.operatingMarginPct = 57.6
  maV.comparison.companyA.growthProfitability.grossMarginPct = 76.2
  maV.comparison.companyA.businessModel.segments = [
    { name: 'Payment network', sharePct: 59.4, revenueUsdM: 17000, growthPct: 12.1, operatingMarginPct: null },
    { name: 'Value-Added Services', sharePct: 40.6, revenueUsdM: 11600, growthPct: 18.0, operatingMarginPct: null },
  ]
  maV.comparison.companyA.moat.averageScore = 8.5
  maV.comparison.companyA.moat.evidenceQuote =
    'Mastercard expanded acceptance locations by over 70% over five years, pulling in new network participants.'
  maV.comparison.companyA.moat.pillars = [
    {
      id: 'pricing_power',
      label: 'Pricing Power',
      score: 8,
      note: 'Strong fee expansion despite European interchange caps and DOJ regulatory monitoring over debit routing.',
    },
    {
      id: 'barriers_to_replication',
      label: 'Barriers to Replication',
      score: 9,
      note: 'Global four-party payment network built across decades with BVNK and Pismo expansion rails.',
    },
    {
      id: 'switching_costs',
      label: 'Switching Costs',
      score: 9,
      note: 'Issuing banks face high re-carding friction and Capital One contract migrations take years.',
    },
    {
      id: 'market_control',
      label: 'Market Control / Network',
      score: 8,
      note: 'acceptance locations +70% across global merchants alongside rising real-time account rails.',
    },
  ]

  // 1. Bullet-Distiller: max 2 Bullets, <= 40 Zeichen, kein "...", keine Dopplung zu Evidence & kein Gross Margin wenn excluded
  for (const pil of maV.comparison.companyA.moat.pillars) {
    const bullets = buildCompactMoatPillarBullets({
      company: maV.comparison.companyA,
      pillar: pil,
      evidenceQuote: maV.comparison.companyA.moat.evidenceQuote,
      excludeGrossMargin: true,
    })
    assert.ok(bullets.length >= 1 && bullets.length <= 2, `Erwartet 1-2 Bullets für ${pil.id}, erhalten ${bullets.length}`)
    for (const b of bullets) {
      assert.ok(b.length <= 64, `Bullet zu lang (${b.length}): ${b}`)
      assert.equal(b.includes('…'), false)
      assert.equal(/^%/.test(b), false, `Führende Zahl darf nicht abgeschnitten sein: ${b}`)
      assert.equal(/\bgross\s+margin\b/i.test(b), false, `Gross Margin darf nicht erscheinen: ${b}`)
      assert.equal(
        sharesEvidenceFact(b, maV.comparison.companyA.moat.evidenceQuote),
        false,
        `Bullet dupliziert Evidence: ${b}`,
      )
    }
  }
  const pricingBullets = buildCompactMoatPillarBullets({
    company: maV.comparison.companyA,
    pillar: maV.comparison.companyA.moat.pillars[0]!,
    evidenceQuote: maV.comparison.companyA.moat.evidenceQuote,
    excludeGrossMargin: true,
  })
  assert.ok(
    pricingBullets.includes('57.6% Operating Margin'),
    `Erwartet exakte Zahl "57.6% Operating Margin", erhalten: ${JSON.stringify(pricingBullets)}`,
  )

  // Keine abgeschnittenen Phrasen wie "Decades-built global two-sided" & klare 8B+ Token-Angabe
  const visaClone = structuredClone(maV.comparison.companyB)
  visaClone.moat.evidenceQuote = 'Global card acceptance scale.'
  const barrierBullets = buildCompactMoatPillarBullets({
    company: maV.comparison.companyA,
    pillar: {
      id: 'barriers_to_replication',
      label: 'Barriers to Replication',
      score: 9,
      note: '28.5% ROIC | Decades-built global two-sided network across 200+ countries',
    },
    evidenceQuote: maV.comparison.companyA.moat.evidenceQuote,
    excludeGrossMargin: true,
  })
  assert.ok(
    barrierBullets.some((b) => b.includes('Decades-built global two-sided network')),
    `Satzende "network" darf nicht fehlen: ${JSON.stringify(barrierBullets)}`,
  )
  const tokenBullets = buildCompactMoatPillarBullets({
    company: visaClone,
    pillar: {
      id: 'switching_costs',
      label: 'Switching Costs',
      score: 9,
      note: '84% FCF Conversion | 8 embedded tokens, Pismo core processing',
    },
    evidenceQuote: visaClone.moat.evidenceQuote,
    excludeGrossMargin: true,
  })
  assert.ok(
    tokenBullets.some((b) => b.includes('8B+ network tokens, Pismo core processing')),
    `8B+ Tokens erwartet: ${JSON.stringify(tokenBullets)}`,
  )
  const mcBullets = buildCompactMoatPillarBullets({
    company: maV.comparison.companyA,
    pillar: maV.comparison.companyA.moat.pillars[3]!,
    evidenceQuote: maV.comparison.companyA.moat.evidenceQuote,
    excludeGrossMargin: true,
  })
  assert.equal(
    mcBullets.some((b) => /70\s*%|acceptance\s+locations/i.test(b)),
    false,
    `Dopplung zu Evidence erwartet entfernt: ${JSON.stringify(mcBullets)}`,
  )

  // 2. No-Spoiler Ablauf + Live-Punktezähler: Start 0/0 ("? / 10"), Runden 1->2->3->4 (8->17->26->34 vs 35), Gesamtscore erst bei finalRevealFrame
  maV.comparison.companyB.moat.pillars = [
    { id: 'pricing_power', label: 'Pricing Power', score: 8, note: '66.3% Operating Margin | +28% Services Growth' },
    { id: 'barriers_to_replication', label: 'Barriers to Replication', score: 9, note: '4-Party Global Network | Multi-Decade Scale' },
    { id: 'switching_costs', label: 'Switching Costs', score: 9, note: '8B+ network tokens, Pismo core processing' },
    { id: 'market_control', label: 'Market Control / Network', score: 9, note: '38.2% Service Revenue Mix | Global Market Leader' },
  ]
  maV.comparison.companyB.moat.averageScore = 8.8
  const ch3Idx = maV.chapters.findIndex((c) => c.id === 'ch03_moat_edge')
  const sents = [
    { text: 'Before declaring a winner, we grade both networks across four structural pillars and reveal the final score at the end.', videoSec: 0 },
    { text: 'Round 1 is Pricing Power, where both Mastercard and Visa score 8 out of 10.', videoSec: 25 },
    { text: 'Round 2 moves to Barriers to Replication with both networks scoring 9 out of 10.', videoSec: 50 },
    { text: 'Round 3 tests Switching Costs at 9 out of 10 apiece.', videoSec: 75 },
    { text: 'Round 4 examines Market Control and Network Effects at 8 versus 9 out of 10.', videoSec: 100 },
    { text: 'Add those four pillars together and Visa edges out Mastercard 8.8 to 8.5 out of 10.', videoSec: 122 },
  ]
  maV.chapters[ch3Idx]!.scriptText = sents.map((s) => s.text).join(' ')
  maV.chapters[ch3Idx]!.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  maV.chapters[ch3Idx]!.durationMs = Math.round(135 * 1000 * 1.1)
  maV.chapters[ch3Idx]!.beats = [
    { id: 'm1', anchorPhrase: 'Before declaring a winner', visualType: 'moat_comparison_cards', focusTarget: 'intro' },
    { id: 'm2', anchorPhrase: 'Round 1 is Pricing', visualType: 'moat_comparison_cards', focusTarget: 'pricing_power' },
    { id: 'm3', anchorPhrase: 'Round 2 moves to', visualType: 'moat_comparison_cards', focusTarget: 'barriers_to_replication' },
    { id: 'm4', anchorPhrase: 'Round 3 tests Switching', visualType: 'moat_comparison_cards', focusTarget: 'switching_costs' },
    { id: 'm5', anchorPhrase: 'Round 4 examines Market', visualType: 'moat_comparison_cards', focusTarget: 'market_control' },
    { id: 'm6', anchorPhrase: 'Add those four pillars', visualType: 'moat_comparison_cards', focusTarget: 'final_score' },
  ]

  const dur = 135 * 30
  const sync3 = computeCh03SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(maV.chapters[ch3Idx]!, dur, 1.1),
    durationInFrames: dur,
  })
  assert.equal(sync3.isPillarRevealedAt('pricing_power', 0), false)
  assert.equal(sync3.isFinalRevealedAt(0), false)
  assert.equal(sync3.activeRoundLabelAt(0), 'INTRO · 4 PILLARS')
  assert.ok(sync3.pillarRevealFrames.pricing_power < sync3.pillarRevealFrames.barriers_to_replication)
  assert.ok(sync3.pillarRevealFrames.barriers_to_replication < sync3.pillarRevealFrames.switching_costs)
  assert.ok(sync3.pillarRevealFrames.switching_costs < sync3.pillarRevealFrames.market_control)
  assert.ok(sync3.pillarRevealFrames.market_control < sync3.finalRevealFrame)
  assert.ok(
    sync3.evidenceRevealFrame >= sync3.pillarRevealFrames.market_control,
    `EVIDENCE darf erst ab Runde 4 / Finale erscheinen, war Frame ${sync3.evidenceRevealFrame} vs Runde 4 ${sync3.pillarRevealFrames.market_control}`,
  )
  assert.equal(sync3.isFinalRevealedAt(sync3.pillarRevealFrames.market_control), false)
  assert.equal(sync3.isFinalRevealedAt(sync3.finalRevealFrame), true)
  assert.equal(sync3.activeRoundLabelAt(sync3.finalRevealFrame), 'FINAL MOAT VERDICT')

  // Live Running Score & Tug-of-War-Fortschritt (0 -> 8 -> 17 -> 26 -> 34 vs 35)
  const runIntro = computeCh03RunningScore(maV, sync3, 0)
  assert.deepEqual(runIntro, { scoreA: 0, scoreB: 0, completedRounds: 0, barPctA: 50, leader: 'tie' })
  const run1 = computeCh03RunningScore(maV, sync3, sync3.pillarRevealFrames.pricing_power)
  assert.deepEqual(run1, { scoreA: 8, scoreB: 8, completedRounds: 1, barPctA: 50, leader: 'tie' })
  const run2 = computeCh03RunningScore(maV, sync3, sync3.pillarRevealFrames.barriers_to_replication)
  assert.deepEqual(run2, { scoreA: 17, scoreB: 17, completedRounds: 2, barPctA: 50, leader: 'tie' })
  const run3 = computeCh03RunningScore(maV, sync3, sync3.pillarRevealFrames.switching_costs)
  assert.deepEqual(run3, { scoreA: 26, scoreB: 26, completedRounds: 3, barPctA: 50, leader: 'tie' })
  const run4 = computeCh03RunningScore(maV, sync3, sync3.pillarRevealFrames.market_control)
  assert.equal(run4.scoreA, 34)
  assert.equal(run4.scoreB, 35)
  assert.equal(run4.completedRounds, 4)
  assert.equal(run4.leader, 'b')
  assert.ok(run4.barPctA < 48, `Tug-of-War muss zugunsten von Visa kippen (<48), war ${run4.barPctA}`)

  // 3. DEFAULT_DUEL_PLAN Ch03 spoilert die Gesamt-Scores nicht in den ersten beiden Sätzen
  const demoOpening = DEFAULT_DUEL_PLAN.chapters[2]!.scriptText.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')
  assert.equal(/9\s+out\s+of\s+10|8\.5\s+out\s+of\s+10/i.test(demoOpening), false, demoOpening)
})

test('Kapitel 4 progressive Voiceover-Synchronisation (Screen 1-3) & Forensic-Bullet-Aufbereitung', () => {
  const maV = structuredClone(DEFAULT_DUEL_PLAN)
  maV.tickerA = 'MA'
  maV.tickerB = 'V'
  maV.comparison.companyA.ticker = 'MA'
  maV.comparison.companyA.companyName = 'Mastercard Incorporated'
  maV.comparison.companyB.ticker = 'V'
  maV.comparison.companyB.companyName = 'Visa Inc.'

  const ch4Idx = maV.chapters.findIndex((c) => c.id === 'ch04_growth_profitability')
  const ch4 = maV.chapters[ch4Idx]!
  const sents = [
    { text: 'Growth durability separates great businesses from merely good ones.', videoSec: 0 },
    { text: 'Over the past 5 years, Mastercard compounded revenue at 16.5% versus 13.7% for Visa.', videoSec: 8 },
    { text: 'That top line edge flowed directly into 5 year earnings per share compounding at 18.5% against 13.8%.', videoSec: 28 },
    { text: 'On the other hand, two year consensus growth puts Visa ahead at 22.0% versus 15.7%.', videoSec: 46 },
    { text: 'When we shift from expansion speed to profitability, operating margin reaches 57.6% vs 66.3%.', videoSec: 60 },
    { text: 'However, free cash flow tells a slightly more nuanced story on cash conversion.', videoSec: 82 },
    { text: 'That conversion gap stems partly from capital intensity, with CapEx at 1.5% versus 3.6% of revenue.', videoSec: 100 },
    { text: 'Furthermore, neither operator allows stock-based compensation to dilute shareholders.', videoSec: 120 },
    { text: 'Forensic scrutiny of recent filings shows no structural accounting distortion.', videoSec: 135 },
    { text: 'Mastercard recorded minor litigation adjustments without affecting underlying FCF generation.', videoSec: 138 },
    { text: 'Visa absorbed routine settlement charges in U.S. courts while maintaining pristine conversion.', videoSec: 160 },
    { text: 'Yet generating pristine cash margins is only half the equation — how efficiently do they reinvest it on the balance sheet?', videoSec: 175 },
  ]
  ch4.scriptText = sents.map((s) => s.text).join(' ')
  ch4.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  ch4.durationMs = Math.round(186 * 1000 * 1.1)
  ch4.beats = [
    { id: 'c4-1', anchorPhrase: 'Growth durability separates', visualType: 'growth_cagr_parallel', focusTarget: 'rev_eps_cagr' },
    { id: 'c4-2', anchorPhrase: 'When we shift', visualType: 'margins_fcf_parallel', focusTarget: 'margins_fcf' },
    { id: 'c4-3', anchorPhrase: 'That conversion gap', visualType: 'forensic_quality_check', focusTarget: 'capex_sbc' },
  ]

  const dur = 186 * 30
  const sync4 = computeCh04SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(ch4, dur, 1.1),
    durationInFrames: dur,
  })

  // Alle 10 zeitgesteuerten Übergänge exakt auf dem jeweiligen Voiceover-Einsatz (<= 6 Frames Abweichung)
  assert.ok(Math.abs(sync4.revCagrStart - 8 * 30) <= 6, `revCagrStart=${sync4.revCagrStart}`)
  assert.ok(Math.abs(sync4.epsCagrStart - 28 * 30) <= 6, `epsCagrStart=${sync4.epsCagrStart}`)
  assert.ok(Math.abs(sync4.consensusStart - 46 * 30) <= 6, `consensusStart=${sync4.consensusStart}`)
  assert.ok(Math.abs(sync4.marginsStart - 60 * 30) <= 6, `marginsStart=${sync4.marginsStart}`)
  assert.ok(Math.abs(sync4.fcfMarginsStart - 82 * 30) <= 6, `fcfMarginsStart=${sync4.fcfMarginsStart}`)
  assert.ok(Math.abs(sync4.forensicStart - 100 * 30) <= 6, `forensicStart=${sync4.forensicStart}`)
  assert.ok(Math.abs(sync4.sbcStart - 120 * 30) <= 6, `sbcStart=${sync4.sbcStart}`)
  assert.ok(Math.abs(sync4.forensicCheckStartA - 138 * 30) <= 6, `forensicCheckStartA=${sync4.forensicCheckStartA}`)
  assert.ok(Math.abs(sync4.forensicCheckStartB - 160 * 30) <= 6, `forensicCheckStartB=${sync4.forensicCheckStartB}`)
  assert.ok(Math.abs(sync4.outroTeaserStart - 175 * 30) <= 6, `outroTeaserStart=${sync4.outroTeaserStart}`)

  // Strikte Monotonie
  assert.ok(sync4.revCagrStart < sync4.epsCagrStart)
  assert.ok(sync4.epsCagrStart < sync4.consensusStart)
  assert.ok(sync4.consensusStart < sync4.marginsStart)
  assert.ok(sync4.opNetMarginsStart < sync4.fcfMarginsStart)
  assert.ok(sync4.fcfMarginsStart < sync4.forensicStart)
  assert.ok(sync4.capexStart < sync4.sbcStart)
  assert.ok(sync4.sbcStart < sync4.forensicCheckStartA)
  assert.ok(sync4.forensicCheckStartA < sync4.forensicCheckStartB)
  assert.ok(sync4.forensicCheckStartB < sync4.outroTeaserStart)

  // Outro-Teaser-Text aus Abschlusssatz extrahiert
  assert.ok(sync4.outroTeaserText && /balance sheet/i.test(sync4.outroTeaserText))

  // buildForensicCheckBullets: Abkürzungen/Beträge erhalten, saubere Aufspaltung & Fallback
  const bullets = buildForensicCheckBullets(
    'U.S. interchange litigation charges totaled $1.7B in FY25. Core processing margins remained unaffected; management guided clean FY26 comparability.',
  )
  assert.equal(bullets.length, 3)
  assert.ok(bullets[0]!.includes('U.S.'))
  assert.ok(bullets[0]!.includes('$1.7B'))
  assert.equal(bullets.every((b) => b.trim().length > 10), true)

  const fallbackBullets = buildForensicCheckBullets(null)
  assert.equal(fallbackBullets.length, 2)
})

test('Kapitel 4 getrennte Firmen-Reveals exakt auf Firmennennung (MA vs. V Reihenfolgen)', () => {
  const maV = structuredClone(DEFAULT_DUEL_PLAN)
  maV.tickerA = 'MA'
  maV.tickerB = 'V'
  maV.comparison.companyA.ticker = 'MA'
  maV.comparison.companyA.companyName = 'Mastercard Incorporated'
  maV.comparison.companyB.ticker = 'V'
  maV.comparison.companyB.companyName = 'Visa Inc.'

  const ch4Idx = maV.chapters.findIndex((c) => c.id === 'ch04_growth_profitability')
  const ch4 = maV.chapters[ch4Idx]!

  // Realistische MA-vs-V-Satz- & Klauselabfolge (1,1x Tempo) inkl. gedrehter Reihenfolgen
  const sents = [
    { text: 'Growth durability separates great compounders from merely good businesses.', videoSec: 0 },
    {
      text: 'Over the past five years, MasterCard compounded revenue at 16.5% annually and 10 year sales at 13%, outpacing Visa 13.7% 5 year and 11.8% 10 year revenue trajectory.',
      videoSec: 10,
    },
    {
      text: 'That top line edge flowed directly into 5 year earnings per share growth of 18.5% for MasterCard versus 13.8% for Visa.',
      videoSec: 28,
    },
    {
      text: 'Although their 10 year earnings compounding sits nearly deadlocked at 14.7% and 14.6%.',
      videoSec: 39,
    },
    {
      text: 'On the other hand, 2 year consensus growth projections flip that dynamic, forecasting 22% expansion for Visa against 15.7% for MasterCard.',
      videoSec: 46,
    },
    {
      text: 'When we shift from expansion speed to profitability, structural margins come into view.',
      videoSec: 60,
    },
    {
      text: 'Visa generates a 66.3% operating margin and a 51.2% net margin, outclassing Mastercard 57.6% operating margin and 45.6% net margin.',
      videoSec: 63,
    },
    {
      text: 'However, free cash flow reveals an unexpected twist.',
      videoSec: 82,
    },
    {
      text: 'While Visa achieves a 94% free cash flow conversion rate compared to Mastercard 91%.',
      videoSec: 85,
    },
    {
      text: 'Mastercard actually posts a higher free cash flow margin of 52.3% against Visa 48.1%.',
      videoSec: 91,
    },
    {
      text: 'That conversion gap stems partly from capital intensity, where Mastercard spends just 1.5% of revenue or $489 million on capital expenditures, whereas Visa allocates 3.6% of sales or $1.7 billion.',
      videoSec: 100,
    },
    {
      text: 'Furthermore, neither operator allows stock-based compensation to dilute shareholders.',
      videoSec: 120,
    },
    {
      text: 'Visa retired shares at a 5.7% annual clip compared to MasterCard 2.1% yearly share count reduction.',
      videoSec: 124,
    },
    {
      text: 'Forensic scrutiny of recent filings shows clean underlying cash flow.',
      videoSec: 135,
    },
    {
      text: 'MasterCard recorded a $200 million restructuring charge while government grants added $135 million.',
      videoSec: 140,
    },
    {
      text: 'Meanwhile, Visa faces an elevated cost base from FIFA World Cup and Olympic sponsorships.',
      videoSec: 161,
    },
    {
      text: 'Yet generating pristine cash margins is only half the compounding equation.',
      videoSec: 175,
    },
  ]

  ch4.scriptText = sents.map((s) => s.text).join(' ')
  ch4.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  ch4.durationMs = Math.round(186 * 1000 * 1.1)
  ch4.beats = [
    { id: 'c4-1', anchorPhrase: 'Growth durability separates', visualType: 'growth_cagr_parallel', focusTarget: 'rev_eps_cagr' },
    { id: 'c4-2', anchorPhrase: 'When we shift', visualType: 'margins_fcf_parallel', focusTarget: 'margins_fcf' },
    { id: 'c4-3', anchorPhrase: 'That conversion gap', visualType: 'forensic_quality_check', focusTarget: 'capex_sbc' },
  ]

  const dur = 186 * 30
  const sync = computeCh04SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(ch4, dur, 1.1),
    durationInFrames: dur,
  })

  // Screen 1: Rev A dann B; 5Y EPS A dann B dann 10Y EPS; Consensus V zuerst, MA danach!
  assert.ok(Math.abs(sync.rev5yA - 10 * 30) <= 6, `rev5yA=${sync.rev5yA}`)
  assert.ok(sync.rev5yA < sync.rev5yB, `rev5yA(${sync.rev5yA}) < rev5yB(${sync.rev5yB})`)
  assert.ok(sync.rev10yA < sync.rev10yB, `rev10yA(${sync.rev10yA}) < rev10yB(${sync.rev10yB})`)
  assert.ok(sync.eps5yA > sync.rev5yB && sync.eps5yA < sync.eps5yB, `eps5yA(${sync.eps5yA}) < eps5yB(${sync.eps5yB})`)
  assert.ok(sync.eps5yB < sync.eps10yA && sync.eps10yA < sync.eps10yB, `10Y EPS nach 5Y EPS`)
  assert.ok(Math.abs(sync.consensusB - 46 * 30) <= 6, `Visa Consensus zuerst (~46s), war ${sync.consensusB}`)
  assert.ok(sync.consensusB < sync.consensusA, `consensusB(${sync.consensusB}) < consensusA(${sync.consensusA})`)

  // Screen 2: leerer Start bei 60s -> erst Visa Op/Net Margin (~63s), dann MA (~72s)
  assert.ok(sync.marginsStart < sync.opNetMarginB, `Start leer vor erstem Firmen-Reveal: marginsStart=${sync.marginsStart}, opNetMarginB=${sync.opNetMarginB}`)
  assert.ok(Math.abs(sync.opNetMarginB - 63 * 30) <= 6, `opNetMarginB=${sync.opNetMarginB}`)
  assert.ok(sync.opNetMarginB < sync.opNetMarginA, `Visa zuerst (${sync.opNetMarginB}) vor MA (${sync.opNetMarginA})`)

  // Screen 2 FCF: Visa Conv -> MA Conv -> MA Margin -> Visa Margin
  assert.ok(sync.fcfMarginsStart < sync.fcfConvB)
  assert.ok(sync.fcfConvB < sync.fcfConvA, `fcfConvB(${sync.fcfConvB}) < fcfConvA(${sync.fcfConvA})`)
  assert.ok(sync.fcfConvA < sync.fcfMarginA, `fcfConvA(${sync.fcfConvA}) < fcfMarginA(${sync.fcfMarginA})`)
  assert.ok(sync.fcfMarginA < sync.fcfMarginB, `fcfMarginA(${sync.fcfMarginA}) < fcfMarginB(${sync.fcfMarginB})`)
  assert.equal(sync.fcfRightPanelStart, sync.fcfConvB)

  // Screen 3: leerer Start bei 100s -> MA CapEx zuerst -> Visa CapEx; dann Visa SBC zuerst -> MA SBC; dann Checks A -> B -> Outro
  assert.ok(sync.forensicStart < sync.capexStartA, `Screen 3 leer vor MA CapEx: forensicStart=${sync.forensicStart}, capexStartA=${sync.capexStartA}`)
  assert.ok(sync.capexStartA < sync.capexStartB, `capexStartA(${sync.capexStartA}) < capexStartB(${sync.capexStartB})`)
  assert.ok(sync.capexStartB < sync.sbcStartB)
  assert.ok(sync.sbcStartB < sync.sbcStartA, `Visa SBC (${sync.sbcStartB}) vor MA SBC (${sync.sbcStartA})`)
  assert.ok(sync.sbcStartA < sync.forensicCheckStartA)
  assert.ok(Math.abs(sync.forensicCheckStartA - 140 * 30) <= 6, `forensicCheckStartA=${sync.forensicCheckStartA}`)
  assert.ok(Math.abs(sync.forensicCheckStartB - 161 * 30) <= 6, `forensicCheckStartB=${sync.forensicCheckStartB}`)
  assert.ok(sync.forensicCheckStartB < sync.outroTeaserStart)
})

test('Audio-Stotter-Erkennung & nahtloser Splice (ohne Neuvertonung)', () => {
  // Stotterer: "Whether MasterCard's super- Whether superior return on capital..."
  const scriptText = 'Both firms generate cash. Whether superior return on capital justifies the price tag.'
  const stutterTimings = [
    { text: 'Both', startMs: 0, endMs: 250 },
    { text: 'firms', startMs: 280, endMs: 550 },
    { text: 'generate', startMs: 580, endMs: 950 },
    { text: 'cash.', startMs: 980, endMs: 1300 },
    { text: 'Whether', startMs: 118800, endMs: 119100 },
    { text: "MasterCard's", startMs: 119150, endMs: 119600 },
    { text: 'super-', startMs: 119650, endMs: 119950 },
    { text: 'Whether', startMs: 120000, endMs: 120300 },
    { text: 'superior', startMs: 120350, endMs: 120850 },
    { text: 'return', startMs: 120900, endMs: 121250 },
    { text: 'on', startMs: 121300, endMs: 121450 },
    { text: 'capital', startMs: 121500, endMs: 122000 },
    { text: 'justifies', startMs: 122050, endMs: 122550 },
    { text: 'the', startMs: 122600, endMs: 122750 },
    { text: 'price', startMs: 122800, endMs: 123100 },
    { text: 'tag.', startMs: 123150, endMs: 123500 },
  ]
  const cuts = detectAudioStutterCutsMs({ scriptText, wordTimings: stutterTimings })
  assert.equal(cuts.length, 1)
  assert.ok(cuts[0]!.startMs >= 118700 && cuts[0]!.startMs <= 118800)
  assert.ok(cuts[0]!.endMs >= 119900 && cuts[0]!.endMs <= 120000)

  const segs = buildChapterAudioSegments({
    rawEndMs: 135000,
    cutsMs: cuts,
    tempo: 1.1,
  })
  assert.equal(segs.segments.length, 2)
  assert.equal(segs.segments[0]!.trimBefore, undefined)
  assert.ok((segs.segments[1]!.trimBefore ?? 0) > (segs.segments[0]!.trimAfter ?? 0))
  assert.ok(segs.totalDurationFrames < Math.ceil((135000 / 1.1 / 1000) * 30))

  const adjusted = adjustWordTimingsForCuts(stutterTimings, cuts)
  assert.equal(adjusted.some((w) => w.text === 'super-'), false)
  assert.equal(adjusted.filter((w) => w.text === 'Whether').length, 1)

  // Sauberer Text erzeugt 0 Schnitte
  const cleanCuts = detectAudioStutterCutsMs({
    scriptText: 'Mastercard outperforms on ROIC while Visa outperforms on buyback speed.',
    wordTimings: buildSentenceTimingsAt(
      [{ text: 'Mastercard outperforms on ROIC while Visa outperforms on buyback speed.', videoSec: 0 }],
      1.1,
    ),
  })
  assert.equal(cleanCuts.length, 0)
})

test('Kapitel 5 3-Phasen-Sync (ROIC -> Balance -> Allocation, Goodwill & Fazit)', () => {
  const maV = structuredClone(DEFAULT_DUEL_PLAN)
  maV.tickerA = 'MA'
  maV.tickerB = 'V'
  maV.comparison.companyA.ticker = 'MA'
  maV.comparison.companyA.companyName = 'Mastercard Incorporated'
  maV.comparison.companyB.ticker = 'V'
  maV.comparison.companyB.companyName = 'Visa Inc.'

  const ch5Idx = maV.chapters.findIndex((c) => c.id === 'ch05_capital_balance')
  const ch5 = maV.chapters[ch5Idx]!
  const sents = [
    { text: 'Now we examine how efficiently both compound capital and manage their balance sheets.', videoSec: 0 },
    { text: 'Mastercard achieves a remarkable 66.9% ROIC against an 8.4% WACC hurdle, creating a 58.5 percentage point spread.', videoSec: 10 },
    { text: 'Visa earns a strong 40.3% ROIC above its 8.6% WACC cost for a 31.7 point spread.', videoSec: 26 },
    { text: 'Note that Visa larger balance sheet goodwill dilutes its reported denominator.', videoSec: 38 },
    { text: 'On the debt side, both operators defend fortress liquidity.', videoSec: 46 },
    { text: 'Mastercard carries $19.0B in total debt versus $10.9B in cash for 0.4x EBITDA leverage and 26.8x interest coverage.', videoSec: 49 },
    { text: 'Visa holds $23.0B in debt and $12.9B in cash, yielding 0.3x EBITDA leverage and 39.4x interest coverage.', videoSec: 63 },
    { text: 'Where the strategic trade-off truly emerges is capital allocation.', videoSec: 79 },
    { text: 'Mastercard deploys $489M into CapEx, pays a 0.60% dividend yield, and shrinks share count by 2.1% slowed by high valuation.', videoSec: 85 },
    { text: 'Visa invests $1.7B in CapEx, yields 0.70% in dividends, and retires shares at a 5.7% yearly buyback clip.', videoSec: 102 },
    { text: 'Whether superior return on capital or faster buybacks wins depends on valuation in the next chapter.', videoSec: 118 },
  ]
  ch5.scriptText = sents.map((s) => s.text).join(' ')
  ch5.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  ch5.durationMs = Math.round(129 * 1000 * 1.1)
  ch5.beats = [
    { id: 'c5-1', anchorPhrase: 'Now we examine', visualType: 'roic_wacc_panels', focusTarget: 'roic' },
    { id: 'c5-2', anchorPhrase: 'On the debt side', visualType: 'balance_capital_split', focusTarget: 'balance' },
    { id: 'c5-3', anchorPhrase: 'Where the strategic trade-off', visualType: 'balance_capital_split', focusTarget: 'allocation' },
  ]

  const dur = 129 * 30
  const sync5 = computeCh05SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(ch5, dur, 1.1),
    durationInFrames: dur,
  })

  // Phase Transitions exakt auf 0s / 46s / 79s
  assert.equal(sync5.phaseAt(0), 'roic')
  assert.ok(Math.abs(sync5.balanceStart - 46 * 30) <= 6, `balanceStart=${sync5.balanceStart}`)
  assert.equal(sync5.phaseAt(sync5.balanceStart), 'balance')
  assert.ok(Math.abs(sync5.allocationStart - 79 * 30) <= 6, `allocationStart=${sync5.allocationStart}`)
  assert.equal(sync5.phaseAt(sync5.allocationStart), 'allocation')

  // Phase 1: MA ROIC -> WACC -> Spread -> Visa ROIC -> WACC -> Spread + Goodwill Chip auf Visa
  assert.ok(sync5.roicStartA > 0 && sync5.roicStartA < sync5.waccStartA)
  assert.ok(sync5.waccStartA < sync5.spreadStartA)
  assert.ok(sync5.spreadStartA < sync5.roicStartB)
  assert.ok(sync5.roicStartB < sync5.waccStartB)
  assert.ok(sync5.waccStartB < sync5.spreadStartB)
  assert.equal(sync5.goodwillTarget, 'b')
  assert.ok(sync5.goodwillCalloutFrame != null && Math.abs(sync5.goodwillCalloutFrame - 38 * 30) <= 6)

  // Phase 2: leer bei 46s -> MA Debt -> Leverage -> Coverage -> Visa Debt -> Leverage -> Coverage
  assert.ok(sync5.balanceStart < sync5.debtStartA)
  assert.ok(sync5.debtStartA < sync5.leverageStartA && sync5.leverageStartA < sync5.coverageStartA)
  assert.ok(sync5.coverageStartA < sync5.debtStartB)
  assert.ok(sync5.debtStartB < sync5.leverageStartB && sync5.leverageStartB < sync5.coverageStartB)

  // Phase 3: leer bei 79s -> MA CapEx/Div/Buyback -> Visa CapEx/Div/Buyback -> Final Summary
  assert.ok(sync5.allocationStart < sync5.allocCapexStartA)
  assert.ok(sync5.allocCapexStartA < sync5.allocDivStartA && sync5.allocDivStartA < sync5.allocBuybackStartA)
  assert.ok(sync5.allocBuybackStartA < sync5.allocCapexStartB)
  assert.ok(sync5.allocCapexStartB < sync5.allocDivStartB && sync5.allocDivStartB < sync5.allocBuybackStartB)
  assert.equal(sync5.slowedValuationNoteTarget, 'a')
  assert.ok(Math.abs(sync5.finalSummaryStart - 118 * 30) <= 6, `finalSummaryStart=${sync5.finalSummaryStart}`)
})

test('Kapitel 6 schrittweiser Aufbau: Forward P/E -> EV/EBITDA -> Trade-Off -> Implied 5Y Base/Bull -> Ch07 Outro', () => {
  const maV = structuredClone(DEFAULT_DUEL_PLAN)
  maV.tickerA = 'MA'
  maV.tickerB = 'V'
  maV.comparison.companyA.ticker = 'MA'
  maV.comparison.companyA.companyName = 'Mastercard Incorporated'
  maV.comparison.companyB.ticker = 'V'
  maV.comparison.companyB.companyName = 'Visa Inc.'

  const ch6Idx = maV.chapters.findIndex((c) => c.id === 'ch06_valuation_corridor')
  const ch6 = maV.chapters[ch6Idx]!
  const sents = [
    { text: 'Great businesses can still disappoint investors if starting multiples are too stretched.', videoSec: 0 },
    { text: 'On a forward earnings basis, Mastercard trades at 33 times against its 10-year median of 38.7 times, representing a 14.7% discount.', videoSec: 8 },
    { text: 'Visa, meanwhile, commands a lower absolute forward P/E of 28.5 times compared to its 10-year norm of 31.6 times, sitting 9.8% below median.', videoSec: 23 },
    { text: 'When we shift to enterprise value over EBITDA, both operators remain disciplined.', videoSec: 40 },
    { text: 'Mastercard 26.4 times multiple stands 6.4% beneath its 10-year median of 28.2 times.', videoSec: 44 },
    { text: 'Visa trades at 23 times EV to EBITDA, virtually aligned with its 10-year median of 23.3 times at a modest 1.3% discount.', videoSec: 58 },
    { text: 'On one hand, Mastercard offers a deeper percentage discount against its own history, yet the catch is paying a richer absolute multiple.', videoSec: 73 },
    { text: 'Translating these starting multiples into a five-year return corridor highlights the power of a lower entry price.', videoSec: 87 },
    { text: 'If Mastercard simply holds its current 33 times base exit multiple, the implied 5-year compound annual return reaches 13.9%, expanding to 21.2% in a bull scenario.', videoSec: 93 },
    { text: 'Conversely, if Visa merely maintains its 28.5 times base exit multiple, its implied 5-year CAGR hits 19.4%, and stretches to 26.5% upside.', videoSec: 109 },
    { text: 'With the valuation math favoring Visa entry point, we now bring all five categories together on the final scorecard.', videoSec: 125 },
  ]
  ch6.scriptText = sents.map((s) => s.text).join(' ')
  ch6.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  ch6.durationMs = Math.round(138 * 1000 * 1.1)
  ch6.beats = [
    { id: 'c6-1', anchorPhrase: 'Great businesses can still', visualType: 'valuation_corridor_stacked', focusTarget: 'forward_pe' },
    { id: 'c6-2', anchorPhrase: 'When we shift to enterprise', visualType: 'valuation_corridor_stacked', focusTarget: 'ev_ebitda' },
    { id: 'c6-3', anchorPhrase: 'Translating these starting multiples', visualType: 'implied_cagr_5y', focusTarget: 'implied' },
  ]

  const dur = 138 * 30
  const sync6 = computeCh06SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(ch6, dur, 1.1),
    durationInFrames: dur,
  })

  // Phase A: leer 0..8s -> MA P/E (Median -> Current -> Badge) -> Visa P/E
  assert.ok(Math.abs(sync6.peStartA - 8 * 30) <= 6, `peStartA=${sync6.peStartA}`)
  assert.ok(sync6.peStartA < sync6.peCurA && sync6.peCurA < sync6.peBadgeA)
  assert.ok(sync6.peBadgeA < sync6.peStartB)
  assert.ok(Math.abs(sync6.peStartB - 23 * 30) <= 6, `peStartB=${sync6.peStartB}`)
  assert.ok(sync6.peStartB < sync6.peCurB && sync6.peCurB < sync6.peBadgeB)

  // Phase B: EV/EBITDA Tab-Switch bei 40s -> MA EV (44s) -> V EV (58s)
  assert.ok(Math.abs((sync6.evStart ?? 0) - 40 * 30) <= 6, `evStart=${sync6.evStart}`)
  assert.equal(sync6.useEvAt(40 * 30, 'forward_pe'), true)
  assert.ok(sync6.evStart! < sync6.evStartA && sync6.evStartA < sync6.evCurA && sync6.evCurA < sync6.evBadgeA)
  assert.ok(sync6.evBadgeA < sync6.evStartB && sync6.evStartB < sync6.evCurB && sync6.evCurB < sync6.evBadgeB)

  // Phase C: Trade-Off (73s) -> Implied Container leer (87s) -> MA Base/Bull (93s+) -> V Base/Bull (109s+) -> Ch07 Outro (125s)
  assert.ok(Math.abs(sync6.tradeoffCompareStart - 73 * 30) <= 6, `tradeoffCompareStart=${sync6.tradeoffCompareStart}`)
  assert.ok(sync6.tradeoffCompareStart < sync6.impliedStart)
  assert.ok(Math.abs(sync6.impliedStart - 87 * 30) <= 6, `impliedStart=${sync6.impliedStart}`)
  assert.ok(sync6.impliedStart < sync6.impliedStartA)
  assert.ok(Math.abs(sync6.impliedStartA - 93 * 30) <= 6, `impliedStartA=${sync6.impliedStartA}`)
  assert.ok(sync6.impliedStartA < sync6.impliedBullStartA && sync6.impliedBullStartA < sync6.impliedStartB)
  assert.ok(Math.abs(sync6.impliedStartB - 109 * 30) <= 6, `impliedStartB=${sync6.impliedStartB}`)
  assert.ok(sync6.impliedStartB < sync6.impliedBullStartB && sync6.impliedBullStartB < sync6.overviewOutroStart)
  assert.ok(Math.abs(sync6.overviewOutroStart - 125 * 30) <= 6, `overviewOutroStart=${sync6.overviewOutroStart}`)
})

test('Kapitel 7 Zero-Spoiler Scorecard (Zeile & Firma) -> Total Winner Reveal -> Investor Fit & Guardrails', () => {
  const maV = structuredClone(DEFAULT_DUEL_PLAN)
  maV.tickerA = 'MA'
  maV.tickerB = 'V'
  maV.comparison.companyA.ticker = 'MA'
  maV.comparison.companyA.companyName = 'Mastercard Incorporated'
  maV.comparison.companyB.ticker = 'V'
  maV.comparison.companyB.companyName = 'Visa Inc.'

  const ch7Idx = maV.chapters.findIndex((c) => c.id === 'ch07_scorecard_verdict')
  const ch7 = maV.chapters[ch7Idx]!
  const sents = [
    { text: 'Now we bring all five categories together on the 100-point scorecard.', videoSec: 0 },
    { text: 'On Economic Moat, Mastercard earns 17 out of 20 while Visa takes 18 out of 20.', videoSec: 7 },
    { text: 'In Growth durability, Mastercard leads 17 versus 15 for Visa.', videoSec: 17 },
    { text: 'For Profitability and margins, Visa scores 19 compared to Mastercard at 18.', videoSec: 27 },
    { text: 'On Capital Efficiency and Balance Sheet, Mastercard matches Visa at 18 apiece.', videoSec: 37 },
    { text: 'Finally, Valuation breaks the tie as Visa cheaper entry scores 15 versus 12 for Mastercard.', videoSec: 47 },
    { text: 'Adding those tallies out of 100, Visa edges out Mastercard 85 to 82 as the scorecard winner.', videoSec: 58 },
    { text: 'That brings us to investor fit and thesis guardrails.', videoSec: 70 },
    { text: 'Choose Mastercard if you prioritize rapid value-added services expansion. That thesis holds if organic revenue grows double digits, whereas an exit trigger activates if network growth stalls below 7%.', videoSec: 75 },
    { text: 'Choose Visa if you prefer cheaper valuation and relentless buybacks. That guardrail holds if capital returns stay above 5% yearly, while regulatory fee caps remain an exit trigger to watch.', videoSec: 95 },
    { text: 'For full disclosure, we hold no direct shares in either operator and present this strictly for research purposes.', videoSec: 115 },
  ]
  ch7.scriptText = sents.map((s) => s.text).join(' ')
  ch7.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  ch7.durationMs = Math.round(126 * 1000 * 1.1)
  ch7.beats = [
    { id: 'c7-1', anchorPhrase: 'Now we bring all', visualType: 'dual_scorecard_table', focusTarget: 'overview' },
    { id: 'c7-2', anchorPhrase: 'That brings us to investor', visualType: 'investor_fit_guardrails', focusTarget: 'guardrails' },
  ]

  const dur = 126 * 30
  const sync7 = computeCh07SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(ch7, dur, 1.1),
    durationInFrames: dur,
  })

  // Teil A: alle 5 Kategorien monoton & firmengetrennt (Unentschieden deckt beide gleichzeitig auf!)
  maV.comparison.companyA.scorecard100.categories = [
    { id: 'moat', label: 'Economic Moat', score: 17, maxScore: 20, metricSummary: '8.5/10' },
    { id: 'growth', label: 'Growth & Durability', score: 17, maxScore: 20, metricSummary: '+16.5%' },
    { id: 'profitability', label: 'Profitability & Cash', score: 18, maxScore: 20, metricSummary: '57.6% OpM' },
    { id: 'capital', label: 'Capital Efficiency', score: 18, maxScore: 20, metricSummary: '66.9% ROIC' },
    { id: 'valuation', label: 'Valuation & 5Y Return', score: 12, maxScore: 20, metricSummary: '33.0x Fwd' },
  ]
  maV.comparison.companyB.scorecard100.categories = [
    { id: 'moat', label: 'Economic Moat', score: 18, maxScore: 20, metricSummary: '8.8/10' },
    { id: 'growth', label: 'Growth & Durability', score: 15, maxScore: 20, metricSummary: '+13.7%' },
    { id: 'profitability', label: 'Profitability & Cash', score: 19, maxScore: 20, metricSummary: '66.3% OpM' },
    { id: 'capital', label: 'Capital Efficiency', score: 18, maxScore: 20, metricSummary: '40.3% ROIC' },
    { id: 'valuation', label: 'Valuation & 5Y Return', score: 15, maxScore: 20, metricSummary: '28.5x Fwd' },
  ]
  const sync7Explicit = computeCh07SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(ch7, dur, 1.1),
    durationInFrames: dur,
  })
  assert.equal(sync7Explicit.categoryReveals.length, 5)
  const [rMoat, rGrowth, rProf, rCap, rVal] = sync7Explicit.categoryReveals
  assert.ok(rMoat!.revealA > 0 && rMoat!.revealA < rMoat!.revealB)
  assert.ok(rMoat!.revealB < rGrowth!.revealA && rGrowth!.revealA < rGrowth!.revealB)
  assert.ok(rGrowth!.revealB < rProf!.revealB && rProf!.revealB < rProf!.revealA, 'Bei Profitability wird Visa zuerst genannt')
  assert.ok(rProf!.revealA < rCap!.revealA && rCap!.revealA === rCap!.revealB, 'Gleichstand deckt beide Balken gleichzeitig auf')
  assert.ok(rCap!.revealB < rVal!.revealB && rVal!.revealB < rVal!.revealA, 'Bei Valuation wird Visa zuerst genannt')
  assert.ok(rVal!.revealA < sync7Explicit.totalRevealStart)
  assert.ok(Math.abs(sync7Explicit.totalRevealStart - 58 * 30) <= 6, `totalRevealStart=${sync7Explicit.totalRevealStart}`)
  assert.ok(sync7Explicit.totalRevealStart < sync7Explicit.guardrailsStart)
  assert.ok(Math.abs(sync7Explicit.guardrailsStart - 70 * 30) <= 6, `guardrailsStart=${sync7Explicit.guardrailsStart}`)

  // Teil B: Guardrails pro Firma & Bullet (Choose -> Holds If -> Exit Trigger) + Disclosure Neutralität
  assert.ok(sync7Explicit.guardrailsStart < sync7Explicit.fitStartA)
  assert.ok(sync7Explicit.fitStartA < sync7Explicit.holdsIfStartA && sync7Explicit.holdsIfStartA < sync7Explicit.exitTriggerStartA)
  assert.ok(sync7Explicit.exitTriggerStartA < sync7Explicit.fitStartB)
  assert.ok(sync7Explicit.fitStartB < sync7Explicit.holdsIfStartB && sync7Explicit.holdsIfStartB < sync7Explicit.exitTriggerStartB)
  assert.ok(sync7Explicit.disclosureStart != null && sync7Explicit.exitTriggerStartB < sync7Explicit.disclosureStart)
  assert.equal(sync7Explicit.activeCompanyAt(sync7Explicit.disclosureStart!, 'choose_b'), 'both')
})

test('Kapitel 7 Feinschliff: Gleichstand 17vs17 gemeinsam, 3-Stufen-KPI/Bullets, Disclosure & Ch07-Subscribe-Banner', () => {
  const maV = structuredClone(DEFAULT_DUEL_PLAN)
  maV.tickerA = 'MA'
  maV.tickerB = 'V'
  maV.comparison.companyA.ticker = 'MA'
  maV.comparison.companyA.companyName = 'Mastercard'
  maV.comparison.companyA.owned = null
  maV.comparison.companyB.ticker = 'V'
  maV.comparison.companyB.companyName = 'Visa'
  maV.comparison.companyB.owned = null
  maV.comparison.companyA.scorecard100.categories[4] = {
    id: 'valuation',
    label: 'Valuation & 5Y Return',
    score: 17,
    maxScore: 20,
    metricSummary: '33.0x Fwd',
  }
  maV.comparison.companyB.scorecard100.categories[4] = {
    id: 'valuation',
    label: 'Valuation & 5Y Return',
    score: 17,
    maxScore: 20,
    metricSummary: '28.5x Fwd',
  }

  const ch7Only = maV.chapters[6]!
  const valSents = [
    { text: 'On the 100-point scorecard we test five categories.', videoSec: 0 },
    { text: 'Moat goes 18 to 19.', videoSec: 10 },
    { text: 'Growth goes 18 to 15.', videoSec: 20 },
    { text: 'Profitability lands at 17 versus 18.', videoSec: 30 },
    { text: 'Capital efficiency finishes 15 against 17.', videoSec: 38 },
    { text: 'Valuation finishes tied at 17 versus 17.', videoSec: 46 },
    { text: 'Final score finishes 86 out of 100 over 85 out of 100.', videoSec: 50 },
    { text: 'Choose Mastercard for affluent cross-border and VAS growth.', videoSec: 66 },
    { text: 'Choose Visa for 69B quarterly transactions and buybacks.', videoSec: 90 },
    { text: 'I hold shares in both MasterCard and Visa in my personal portfolio.', videoSec: 115 },
  ]
  ch7Only.scriptText = valSents.map((s) => s.text).join(' ')
  ch7Only.wordTimings = buildSentenceTimingsAt(valSents, 1.1)
  ch7Only.durationMs = Math.round(124 * 1000 * 1.1)

  const sync = computeCh07SyncPlan({
    plan: maV,
    beats: resolveDuelChapterBeats(ch7Only, 124 * 30, 1.1),
    durationInFrames: 124 * 30,
  })
  const valRev = sync.categoryReveals[4]!
  assert.equal(valRev.revealA, valRev.revealB, '17 vs 17 muss gemeinsam erscheinen')

  // Guardrail-Bullet-Aufspaltung
  assert.deepEqual(
    buildGuardrailBullets('Switched Tx Growth > 9% and Organic VAS Growth ~18%'),
    ['Switched Tx Growth > 9%', 'Organic VAS Growth ~18%'],
  )
  assert.deepEqual(
    buildGuardrailBullets('Middle East Conflict into H2 or Switched Tx < 9%'),
    ['Middle East Conflict into H2', 'Switched Tx < 9%'],
  )

  // KPI-Badges immer genau 2 Stück pro Firma
  maV.comparison.companyA.businessModel.segments = [
    { name: 'Payment network', sharePct: 59.4, revenueUsdM: 17000, growthPct: 12, operatingMarginPct: null },
    { name: 'Value-Added Services', sharePct: 40.6, revenueUsdM: 11600, growthPct: 18, operatingMarginPct: null },
  ]
  maV.comparison.companyA.guardrail.chooseIf = 'You want VAS compounding and affluent cross-border exposure.'
  const maBadges = buildCh07CompanyKpiBadges(maV.comparison.companyA, maV.comparison.companyB)
  assert.equal(maBadges.length, 2)
  assert.ok(maBadges.some((k) => /40\.6%/.test(k.value)))
  assert.ok(maBadges.some((k) => /Affluent/i.test(k.value)))

  // Disclosure erkennt "hold shares in both" dynamisch aus Skript
  const discLine = resolvePortfolioDisclosureLine({
    tickerA: 'MA',
    tickerB: 'V',
    ownedA: null,
    ownedB: null,
    ch07ScriptText: ch7Only.scriptText,
  })
  assert.ok(discLine.includes('both $MA and $V'))

  // Standalone Ch07 blendet kein 00:55-Subscribe-Overlay mitten im Scorecard-Teil ein
  const standalonePlan = structuredClone(maV)
  standalonePlan.chapters = [ch7Only]
  const standaloneTl = computeDuelTimeline(standalonePlan)
  assert.equal(standaloneTl.silentBanner.durationInFrames, 0)
})

test('ElevenLabs v4 Parität Stock Duel: displayText vs ttsText, Dictionary (E-bit-dah/gap/—), Stability, tempoApplied & UI-SFX', () => {
  const raw = '[leaning in] [pause] [serious] $MSFT trades at 23.1x EV/EBITDA — <break time="0.5s"/> GAAP margins exceed $GOOGL.'
  const { displayText, ttsText } = baueDuelTtsUndDisplayText(raw, {
    tickerMap: { MSFT: 'Microsoft', GOOGL: 'Alphabet' },
  })
  assert.ok(!displayText.includes('['), displayText)
  assert.ok(!displayText.includes('<break'), displayText)
  assert.ok(!ttsText.includes('[leaning in]'), ttsText)
  assert.ok(ttsText.includes('[pause]'), ttsText)
  assert.ok(!ttsText.includes('[serious]'), `Theater-Tag muss gefiltert werden: ${ttsText}`)
  assert.ok(ttsText.includes('—'), `Em-Dash als Atempause erhalten: ${ttsText}`)
  assert.ok(ttsText.includes('E-bit-dah'), ttsText)
  assert.ok(ttsText.includes('gap'), ttsText)
  assert.ok(ttsText.includes('Microsoft'), ttsText)
  assert.ok(ttsText.includes('Alphabet'), ttsText)
  assert.equal(pruefeDuelTtsSanity(ttsText).length, 0, JSON.stringify(pruefeDuelTtsSanity(ttsText)))

  const badTts = 'Unformatted EBITDA and GAAP and <break time="1s"/>.'
  const issues = pruefeDuelTtsSanity(badTts)
  assert.ok(issues.some((i) => /EBITDA/i.test(i.token)))
  assert.ok(issues.some((i) => /GAAP/.test(i.token)))
  assert.ok(issues.some((i) => /SSML/i.test(i.reason)))

  assert.equal(duelKapitelStabilityV4('ch01_reality_check'), 0.5)
  assert.equal(duelKapitelStabilityV4('ch03_moat_edge'), 0.5)
  assert.equal(duelKapitelStabilityV4('ch07_scorecard_verdict'), 0.5)
  assert.equal(duelKapitelStabilityV4('ch02_business_model'), 0.58)
  assert.equal(duelKapitelStabilityV4('ch04_growth_profitability'), 0.58)
  assert.equal(duelKapitelStabilityV4('ch05_capital_balance'), 0.58)
  assert.equal(duelKapitelStabilityV4('ch06_valuation_corridor'), 0.58)
  assert.equal(duelKapitelStabilityV4('ch04_growth_profitability', 0.99), 0.68)
  assert.equal(duelKapitelStabilityV4('ch04_growth_profitability', 0.1), 0.44)

  // tempoApplied verhindert doppelte 1.1x-Beschleunigung in der Timeline
  const preAppliedPlan = structuredClone(DEFAULT_DUEL_PLAN)
  preAppliedPlan.chapters[0]!.durationMs = 30_000
  preAppliedPlan.chapters[0]!.tempoApplied = 1.1
  const normalPlan = structuredClone(DEFAULT_DUEL_PLAN)
  normalPlan.chapters[0]!.durationMs = 30_000
  normalPlan.chapters[0]!.tempoApplied = undefined
  const tlPre = computeDuelTimeline(preAppliedPlan)
  const tlNorm = computeDuelTimeline(normalPlan)
  assert.ok(tlPre.chapters[0]!.durationInFrames > tlNorm.chapters[0]!.durationInFrames)
  assert.equal(tlPre.chapters[0]!.tempoApplied, 1.1)
  assert.equal(tlPre.chapters[0]!.beats[0]!.sfxType, null)
  assert.ok(tlPre.chapters[0]!.beats.slice(1).some((b) => b.sfxType != null))

  // Hook-Rotation vermeidet denselben Einstieg zweimal hintereinander
  const nextHook = waehleRotierendenHookTyp(
    {
      schemaVersion: 1,
      entries: [{ ticker: 'MSFT-VS-GOOGL', companyName: 'Microsoft vs Alphabet', hookType: 'B', accentColor: '#38BDF8', generatedAt: '2026-12-22T00:00:00Z' }],
    },
    'MSFT-GOOGL',
  )
  assert.notEqual(nextHook, 'B')
})

test('Ch03 sauberer Header (ohne COMPETITIVE OVERLAP Box / VERBATIM) & Ch07 Total-Reveal erst nach allen 5 Zeilen', () => {
  const ch03Src = fs.readFileSync(path.join(process.cwd(), 'remotion/duel/scenes/Ch03DuelMoatEdge.tsx'), 'utf8')
  assert.equal(ch03Src.includes('COMPETITIVE OVERLAP'), false, 'Ch03 Header darf keine überladene COMPETITIVE OVERLAP Box enthalten')
  assert.equal(/\bVERBATIM\b/.test(ch03Src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), false, 'Ch03 darf kein VERBATIM Label rendern')

  // Brisk Ch07-Skript: Total-Score wird erst NACH allen 5 Kategorie-Zeilen enthüllt
  const briskPlan = structuredClone(DEFAULT_DUEL_PLAN)
  briskPlan.chapters[6]!.scriptText =
    'Alphabet edges out Microsoft 81 to 78 on our 100-point scorecard. Microsoft commands the moat 18 to 16 and cash conversion 11 to 8. Alphabet leads growth durability 20 to 15 and capital efficiency 19 to 17 while valuation sits 18 to 17. Choose Alphabet if you want faster cloud growth while holding 30 percent margins. Choose Microsoft if you prefer recurring enterprise software. I hold both.'
  const tlBrisk = computeDuelTimeline(briskPlan)
  const sync7 = computeCh07SyncPlan({
    plan: briskPlan,
    beats: tlBrisk.chapters[6]!.beats,
    durationInFrames: tlBrisk.chapters[6]!.durationInFrames,
  })
  for (const cat of sync7.categoryReveals) {
    assert.ok(
      sync7.totalRevealStart >= cat.revealA && sync7.totalRevealStart >= cat.revealB,
      `Kategorie ${cat.id} (${cat.revealA}/${cat.revealB}) darf nicht nach totalRevealStart (${sync7.totalRevealStart}) enthüllt werden`,
    )
  }
})

test('Ch01 3-Phasen-Sync (MU-VS-NVDA Muster), Wort-Drawdown-Trigger, Clash-Metriken & gerundete TTS-Beträge', () => {
  const plan = structuredClone(DEFAULT_DUEL_PLAN)
  plan.wiedergabeTempo = 1.1
  plan.comparison.companyA.growthProfitability.capexPctOfRev = 23.1
  plan.comparison.companyB.growthProfitability.capexPctOfRev = 2.8
  plan.comparison.companyA.valuation.forwardPe.current = 4.0
  plan.comparison.companyB.valuation.forwardPe.current = 14.5

  const ch1 = plan.chapters[0]!
  const sents = [
    {
      text: 'AI silicon runs on two chokepoints — yet Micron absorbs 23.1 percent of revenue in heavy factory capital expenditures while fabless NVIDIA spends just 2.8 percent.',
      videoSec: 0,
    },
    {
      text: 'Over 10 years, pure earnings growth compounded $10,000 into $511,649 for NVIDIA despite a brutal minus 65 percent peak-to-trough wipeout.',
      videoSec: 17.8,
    },
    {
      text: 'With Micron trading at 4x forward earnings versus NVIDIA 14.5x, which chipmaker wins our 5-Year Return Corridor?',
      videoSec: 36.7,
    },
  ]
  ch1.scriptText = sents.map((s) => s.text).join(' ')
  ch1.wordTimings = buildSentenceTimingsAt(sents, 1.1)
  ch1.beats = [
    { id: 'c1', anchorPhrase: 'AI silicon runs', visualType: 'backtest_10y_overlay', focusTarget: 'overview' },
    { id: 'c2', anchorPhrase: 'Over 10 years', visualType: 'return_attribution', focusTarget: 'attribution' },
    { id: 'c3', anchorPhrase: 'which chipmaker wins', visualType: 'return_attribution', focusTarget: 'open_loop' },
  ]
  const dur = 1500 // 50s @ 30fps
  const resolved = resolveDuelChapterBeats(ch1, dur, 1.1)
  const sync1 = computeCh01SyncPlan({ plan, beats: resolved, durationInFrames: dur })

  assert.ok(sync1.clashEndFrame > 0, 'Phase 1 Full-Stage Clash muss aktiv sein wenn Satz 1 nicht über 10Y-Backtest spricht')
  assert.equal(sync1.raceStartFrame, sync1.clashEndFrame, 'Phase 2 Chart-Rennen muss exakt am Ende von Phase 1 starten')
  assert.ok(Math.abs(sync1.clashEndFrame - Math.round(17.8 * 30)) <= 10, `clashEndFrame=${sync1.clashEndFrame} erwartet ~${Math.round(17.8 * 30)}`)
  assert.ok(sync1.ddStart > sync1.attrStart + 120, `Drawdown (${sync1.ddStart}) muss nach attrStart (${sync1.attrStart}) auf Wort-Ebene feuern`)
  assert.equal(sync1.clashMetrics[0]?.id, 'capex', `Erste Clash-Metrik muss capex sein, war: ${sync1.clashMetrics[0]?.id}`)

  const ttsRounded = formatiereDuelFuerElevenLabs('compounded $10,000 into $511,649 vs $328,135')
  assert.ok(ttsRounded.includes('10,000 dollars'), ttsRounded)
  assert.ok(ttsRounded.includes('512 thousand dollars'), ttsRounded)
  assert.ok(ttsRounded.includes('328 thousand dollars'), ttsRounded)
  assert.equal(pruefeDuelTtsSanity(ttsRounded).length, 0, JSON.stringify(pruefeDuelTtsSanity(ttsRounded)))

  // Bereits expandierte TTS-Texte (Re-Voice-Pfad ohne "$") müssen ebenfalls gerundet werden
  const ttsExpanded = formatiereDuelFuerElevenLabs('compounded 10,000 dollars into 511,649 dollars and 328,135 dollars')
  assert.ok(ttsExpanded.includes('10,000 dollars'), ttsExpanded)
  assert.ok(ttsExpanded.includes('512 thousand dollars'), ttsExpanded)
  assert.ok(ttsExpanded.includes('328 thousand dollars'), ttsExpanded)
  assert.equal(pruefeDuelTtsSanity(ttsExpanded).length, 0, JSON.stringify(pruefeDuelTtsSanity(ttsExpanded)))
})

test('Ch02 Upgrade: Semiconductor-Archetyp, If/Yet-Catch Trade-off, Donut-Logos & keine harten Payment-Strings', () => {
  const semiPlan = structuredClone(DEFAULT_DUEL_PLAN)
  semiPlan.tickerA = 'MU'
  semiPlan.tickerB = 'NVDA'
  semiPlan.companyAName = 'Micron Technology'
  semiPlan.companyBName = 'NVIDIA'
  semiPlan.comparison.companyA.companyName = 'Micron Technology'
  semiPlan.comparison.companyA.ticker = 'MU'
  semiPlan.comparison.companyA.industry = 'Semiconductors'
  semiPlan.comparison.companyA.growthProfitability.capexPctOfRev = 23.1
  semiPlan.comparison.companyA.businessModel.segments = [
    { name: 'DRAM', sharePct: 75.6, revenueUsdM: 20000, growthPct: 24.0, operatingMarginPct: null },
    { name: 'NAND', sharePct: 24.4, revenueUsdM: 6500, growthPct: 12.0, operatingMarginPct: null },
  ]
  semiPlan.comparison.companyB.companyName = 'NVIDIA'
  semiPlan.comparison.companyB.ticker = 'NVDA'
  semiPlan.comparison.companyB.industry = 'Semiconductors'
  semiPlan.comparison.companyB.growthProfitability.capexPctOfRev = 2.8
  semiPlan.comparison.companyB.businessModel.segments = [
    { name: 'Compute & Networking', sharePct: 89.6, revenueUsdM: 120000, growthPct: 66.5, operatingMarginPct: 67.3 },
    { name: 'Graphics', sharePct: 10.4, revenueUsdM: 14000, growthPct: 15.0, operatingMarginPct: 35.0 },
  ]
  semiPlan.chapters[1]!.scriptText =
    'Both sell into the exact same AI buildout. Micron is a pure-play memory manufacturer with DRAM generating 75.6 percent. If tight supply holds, Micron captures explosive pricing upside on every gigabit shipped. Yet the catch is structural cyclicality — memory remains standardized hardware.'

  const semiFlow = buildSharedBusinessFlow(semiPlan)
  assert.equal(semiFlow.archetype, 'semiconductor_chain')
  assert.equal(semiFlow.centerEyebrow, 'AI SILICON VALUE CHAIN')
  assert.equal(semiFlow.primaryBadge, 'FAB-HEAVY VS. FABLESS')

  const muTradeoff = extractStrategicTradeoff(semiPlan.chapters[1]!.scriptText)
  assert.ok(muTradeoff, 'If ... Yet the catch is ... muss als Trade-off erkannt werden')
  assert.ok(muTradeoff.pro.toLowerCase().includes('tight supply'), muTradeoff.pro)
  assert.ok(muTradeoff.con.toLowerCase().includes('structural cyclicality'), muTradeoff.con)

  // Dauerhafter Guard: echte Firmenlogos in Donuts & keine hartcodierten Payment-Labels mehr
  const ch02Src = fs.readFileSync(path.join(process.cwd(), 'remotion/duel/scenes/Ch02DuelBusinessModel.tsx'), 'utf8')
  const logoSrc = fs.readFileSync(path.join(process.cwd(), 'remotion/duel/components/DuelBrandLogo.tsx'), 'utf8')
  assert.ok(ch02Src.includes('logoUrl={logoUrl}') && ch02Src.includes('variant="donut"'), 'SegmentDonut muss logoUrl + variant="donut" weiterreichen')
  assert.equal(ch02Src.includes('NETWORK TOLLBOOTH'), false, 'Ch02 darf kein hartcodiertes NETWORK TOLLBOOTH rendern')
  assert.equal(ch02Src.includes('CORE NETWORK VS. DIVERSIFIED SERVICES'), false, 'Ch02 darf kein hartcodiertes Payment-Subtitle rendern')
  assert.ok(logoSrc.includes('logoUrl') && logoSrc.includes("'NVDA'") && logoSrc.includes("'MU'"), 'DuelBrandLogo muss logoUrl, NVDA und MU unterstützen')
})

test('Editorial-Cinema & Logo-Guard: Ch01–Ch07, Bumper & Outro nutzen DuelCinemaBackdrop und logoUrl überall', () => {
  const relFiles = [
    'remotion/duel/scenes/Ch01DuelRealityCheck.tsx',
    'remotion/duel/scenes/Ch02DuelBusinessModel.tsx',
    'remotion/duel/scenes/Ch03DuelMoatEdge.tsx',
    'remotion/duel/scenes/Ch04DuelGrowthProfitability.tsx',
    'remotion/duel/scenes/Ch05DuelCapitalBalance.tsx',
    'remotion/duel/scenes/Ch06DuelValuationCorridor.tsx',
    'remotion/duel/scenes/Ch07DuelScorecardVerdict.tsx',
    'remotion/duel/components/DuelChapterBumper.tsx',
    'remotion/duel/components/DuelDisclaimerOutro.tsx',
  ]
  for (const rel of relFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
    assert.ok(src.includes('DuelCinemaBackdrop'), `${rel} muss DuelCinemaBackdrop verwenden`)
    const logoTags = src.match(/<DuelBrandLogo[\s\S]*?\/>/g) ?? []
    for (const tag of logoTags) {
      assert.ok(
        /\blogoUrl=/.test(tag),
        `${rel}: Jedes <DuelBrandLogo /> muss logoUrl übergeben. Gefunden: ${tag.replace(/\s+/g, ' ')}`,
      )
    }
  }

  // Ch03 3-Akt-Redesign Guards: Radar-Chart & ScoreRing vorhanden, kein doppelter Margin-Benchmark
  const ch03Src = fs.readFileSync(path.join(process.cwd(), 'remotion/duel/scenes/Ch03DuelMoatEdge.tsx'), 'utf8')
  assert.ok(ch03Src.includes('function MoatRadarChart'), 'Ch03 muss MoatRadarChart enthalten')
  assert.ok(ch03Src.includes('function ScoreRing'), 'Ch03 muss ScoreRing enthalten')
  assert.equal(ch03Src.includes('OPERATING MARGIN BENCHMARK'), false, 'Ch03 darf keinen doppelten OPERATING MARGIN BENCHMARK pro Spalte rendern')
  assert.ok(ch03Src.includes('bannerRange'), 'Ch03 muss bannerRange für die Like-&-Subscribe-Freistellung verarbeiten')

  // Overlay Stacking-Context Guards: Banner & Top-Statusbar dürfen nie von Szenen (zIndex: 1) überdeckt werden
  const bannerSrc = fs.readFileSync(path.join(process.cwd(), 'remotion/longform/v2/SilentSubscribeBanner.tsx'), 'utf8')
  const stockDuelSrc = fs.readFileSync(path.join(process.cwd(), 'remotion/duel/StockDuel.tsx'), 'utf8')
  assert.ok(/zIndex:\s*(?:[4-9]\d|\d{3,})/.test(bannerSrc), 'SilentSubscribeBanner muss zIndex >= 40 setzen')
  assert.ok(stockDuelSrc.includes('zIndex: 40') && stockDuelSrc.includes('zIndex: 50'), 'StockDuel muss zIndex auf TopStatusBar & Banner-Sequences setzen')
  assert.ok(stockDuelSrc.includes('bannerRange={chBannerLocal}'), 'StockDuel muss bannerRange an DuelChapterScene durchreichen')
})

test('Full-Video Sync-Audit (MU-VS-NVDA Klasse): Ch03 Spoken-Order, Ch04 CapEx-Sync, Ch05 ROIC/Buyback, Ch06 Anti-Crush/Beats, Ch07 Risk-Act & Disclosure', () => {
  const p = structuredClone(DEFAULT_DUEL_PLAN)
  p.wiedergabeTempo = 1.1
  p.tickerA = 'MU'
  p.tickerB = 'NVDA'
  p.comparison.companyA.ticker = 'MU'
  p.comparison.companyA.companyName = 'Micron Technology'
  p.comparison.companyB.ticker = 'NVDA'
  p.comparison.companyB.companyName = 'NVIDIA'

  // Ch03: Pricing + Switching vor Barriers -> rounds muss switching_costs vor barriers_to_replication sortieren
  const ch3 = p.chapters[2]!
  const s3 = [
    { text: 'Both companies feed the exact same AI buildout, yet rely on opposite playbooks.', videoSec: 0 },
    { text: 'To see which fortress holds, we grade four structural pillars.', videoSec: 7.9 },
    { text: 'Start with pricing power and switching costs, where the sharpest fault line emerges.', videoSec: 17.8 },
    { text: 'Because developers are deeply locked into its CUDA software stack, hyperscalers cannot swap chips.', videoSec: 26.7 },
    { text: 'Yet on barriers to replication, Micron flexes its strongest armor at 8 out of 10.', videoSec: 59.0 },
    { text: 'Finally, in market control, Micron takes 7 out of 10 versus NVIDIA 9 out of 10.', videoSec: 80.4 },
    { text: 'Add all four rounds up: Micron posts 6.5 out of 10 against NVIDIA 9 out of 10.', videoSec: 96.6 },
  ]
  ch3.scriptText = s3.map((x) => x.text).join(' ')
  ch3.wordTimings = buildSentenceTimingsAt(s3, 1.1)
  ch3.durationMs = Math.round(114 * 1000 * 1.1)
  ch3.beats = []
  const sync3 = computeCh03SyncPlan({ plan: p, beats: [], durationInFrames: 114 * 30 })
  const swIdx = sync3.rounds.findIndex((r) => r.id === 'switching_costs')
  const brIdx = sync3.rounds.findIndex((r) => r.id === 'barriers_to_replication')
  assert.ok(swIdx < brIdx, `Ch03 muss switching_costs (${swIdx}) vor barriers_to_replication (${brIdx}) einordnen: ${JSON.stringify(sync3.rounds)}`)

  // Ch04: NVIDIA CapEx erst bei 79.8s -> capexStartB darf nicht 23s zu früh aufpoppen; CapEx-Trade-Off bei 68.6s erkannt
  const ch4 = p.chapters[3]!
  const s4 = [
    { text: 'Over the past five years, NVIDIA compounded revenue at 66.9 percent versus Micron 36.9 percent.', videoSec: 0 },
    { text: 'Yet the margin table reveals a surprising twist at 74.6 percent operating margin vs 60.4 percent.', videoSec: 22.5 },
    { text: 'Look closer at the free cash flow margin around 44.3 percent to 44.8 percent.', videoSec: 34.9 },
    { text: 'Capital intensity tells the whole story.', videoSec: 53.2 },
    { text: 'Micron pours 23.1 percent of revenue — 30.7 billion dollars — back into wafer fabs.', videoSec: 56.2 },
    { text: 'On one hand, building capacity locks in share; on the other hand, fixed depreciation crushes profits fast.', videoSec: 68.6 },
    { text: 'Fabless NVIDIA spends just 2.8 percent of revenue on capital expenditures, freeing cash to shrink its share count.', videoSec: 79.8 },
    { text: 'Still, spending billions only creates value if returns clear the cost of capital.', videoSec: 93.0 },
  ]
  ch4.scriptText = s4.map((x) => x.text).join(' ')
  ch4.wordTimings = buildSentenceTimingsAt(s4, 1.1)
  ch4.durationMs = Math.round(103 * 1000 * 1.1)
  ch4.beats = []
  const sync4 = computeCh04SyncPlan({ plan: p, beats: [], durationInFrames: 103 * 30 })
  assert.ok(sync4.capexStartB >= Math.round(78 * 30), `capexStartB=${sync4.capexStartB} darf nicht vor ~78s aufpoppen`)
  assert.ok(sync4.capexTradeoffFrame != null && sync4.capexTradeoffText != null, 'CapEx-Trade-Off bei 68.6s muss erkannt werden')

  // Ch05: spread vor cost of capital, Share-Count-First in Phase 3, Final Summary erkennt "overpay"
  const ch5 = p.chapters[4]!
  const s5 = [
    { text: 'Look at how efficiently each dollar works.', videoSec: 0 },
    { text: 'NVIDIA posts 146.6 percent return on invested capital — yielding a massive plus 129.5 percentage point spread above its cost of capital.', videoSec: 3.2 },
    { text: 'Micron also crushes its hurdle with a plus 90.7 percentage point spread.', videoSec: 24.2 },
    { text: 'Both carry fortress balance sheets — NVIDIA sits on 51.5 billion in net cash and Micron holds 38.3 billion.', videoSec: 33.7 },
    { text: 'The real trade-off shows up in per-share ownership.', videoSec: 47.3 },
    { text: 'While NVIDIA shrinks its share count by 0.5 percent annually, buybacks mop up stock compensation.', videoSec: 50.8 },
    { text: 'Micron keeps its share count flat at 0 percent.', videoSec: 62.2 },
    { text: 'Yet elite capital efficiency means nothing if you overpay at the peak.', videoSec: 70.9 },
  ]
  ch5.scriptText = s5.map((x) => x.text).join(' ')
  ch5.wordTimings = buildSentenceTimingsAt(s5, 1.1)
  ch5.durationMs = Math.round(80 * 1000 * 1.1)
  ch5.beats = []
  const sync5 = computeCh05SyncPlan({ plan: p, beats: [], durationInFrames: 80 * 30 })
  assert.ok(sync5.spreadStartB <= Math.round(14 * 30), `spreadStartB=${sync5.spreadStartB} muss pünktlich auf "spread" feuern`)
  assert.ok(sync5.allocBuybackStartB <= sync5.allocDivStartB, `allocBuybackStartB (${sync5.allocBuybackStartB}) darf nicht hinter ungenannter Dividende (${sync5.allocDivStartB}) warten`)
  assert.ok(sync5.finalSummaryText && /overpay/i.test(sync5.finalSummaryText), `finalSummaryText muss "overpay" erkennen: ${sync5.finalSummaryText}`)

  // Ch06: Kombisatz "4x forward P/E and 3.3x EV/EBITDA" löst KEIN vorzeitiges evStart aus & valuationBeats >= 4
  const ch6 = p.chapters[5]!
  const s6 = [
    { text: 'That startling pricing gap defines the entire investment puzzle right now.', videoSec: 0 },
    { text: 'Both semiconductor engines look cheap against their own histories for completely different cycle reasons.', videoSec: 4.9 },
    { text: 'Micron trades at just 4 times forward P to E and 3.3 times EV to EBITDA — roughly half its ten-year median.', videoSec: 12.2 },
    { text: 'A compressed four-times multiple signals Wall Street pricing in peak-cycle memory margins before new supply arrives.', videoSec: 25.9 },
    { text: 'NVIDIA sits at 14.5 times forward P to E and 12.1 times EV to EBITDA — a massive discount to its median.', videoSec: 47.3 },
    { text: 'Do not expect a return to fifty-four times earnings; that median was distorted by zero-rate liquidity.', videoSec: 60.2 },
    { text: 'Look at what our five-year return corridor reveals for both stocks.', videoSec: 86.4 },
    { text: 'If Micron holds an 8 to 10 times exit multiple, its implied five-year return spans 39.4 to 50.2 percent.', videoSec: 89.6 },
    { text: 'NVIDIA delivers a 21.9 to 32.1 percent implied five-year annual return.', videoSec: 111.6 },
    { text: 'Which trade-off wins your capital on our final scorecard?', videoSec: 126.3 },
  ]
  ch6.scriptText = s6.map((x) => x.text).join(' ')
  ch6.wordTimings = buildSentenceTimingsAt(s6, 1.1)
  ch6.durationMs = Math.round(140 * 1000 * 1.1)
  ch6.beats = []
  const sync6 = computeCh06SyncPlan({ plan: p, beats: [], durationInFrames: 140 * 30 })
  assert.equal(sync6.evStart, null, `Kombisatz darf evStart nicht auslösen, war: ${sync6.evStart}`)
  assert.ok(sync6.valuationBeats.length >= 4, `Erwartet >= 4 valuationBeats vor impliedStart, erhalten ${sync6.valuationBeats.length}`)

  // Ch07: Frühe 91-vs-85-Zusammenfassung + langer Risiko-Akt + Disclosure + Stay-long/Step-aside
  const ch7 = p.chapters[6]!
  const s7 = [
    { text: 'Put both businesses onto our 100-point framework, and the duel comes down to a narrow 6-point spread.', videoSec: 0 },
    { text: 'Both tie on valuation, growth, and profitability, yet NVIDIA pulls ahead 91 to 85 almost entirely on economic moat.', videoSec: 6.9 },
    { text: 'That moat gap reflects each stock core vulnerability right now.', videoSec: 19.3 },
    { text: 'For Micron, the live bet is pouring 30.7 billion dollars into memory capacity; if demand softens, fixed fab costs crush margins.', videoSec: 23.2 },
    { text: 'NVIDIA avoids heavy fab ownership, shifting its top risk to hyperscaler spending fatigue and any digestion pause.', videoSec: 39.4 },
    { text: 'Choose Micron if you want deep cyclical value at 4 times forward earnings.', videoSec: 61.3 },
    { text: 'Your thesis holds while DRAM growth stays above 8 percent, with a hard exit trigger if DRAM drops below 8 percent.', videoSec: 73.5 },
    { text: 'Choose NVIDIA if you prefer software-locked compounding durability and a wide moat.', videoSec: 82.1 },
    { text: 'Stay long while Compute and Networking growth exceeds 8 percent, and step aside if that segment slips under 8 percent.', videoSec: 97.1 },
    { text: 'I currently hold no shares in either Micron Technology or NVIDIA — not a personal buy or sell recommendation.', videoSec: 109.6 },
  ]
  ch7.scriptText = s7.map((x) => x.text).join(' ')
  ch7.wordTimings = buildSentenceTimingsAt(s7, 1.1)
  ch7.durationMs = Math.round(121 * 1000 * 1.1)
  ch7.beats = []
  const sync7 = computeCh07SyncPlan({ plan: p, beats: [], durationInFrames: 121 * 30 })
  assert.ok(sync7.riskSpotlightStart != null && sync7.riskSpotlightStart < sync7.guardrailsStart, `riskSpotlightStart muss vor guardrailsStart liegen: ${sync7.riskSpotlightStart} vs ${sync7.guardrailsStart}`)
  assert.ok(sync7.totalRevealStart < sync7.riskSpotlightStart!, `totalRevealStart (${sync7.totalRevealStart}) muss vor riskSpotlightStart (${sync7.riskSpotlightStart}) abgeschlossen sein`)
  assert.ok(sync7.disclosureStart != null && sync7.disclosureStart >= Math.round(108 * 30), `disclosureStart muss "hold no shares" erkennen: ${sync7.disclosureStart}`)
  assert.ok(sync7.holdsIfStartB < sync7.exitTriggerStartB, `holdsIfStartB (${sync7.holdsIfStartB}) muss vor exitTriggerStartB (${sync7.exitTriggerStartB}) liegen`)
})

test('YouTube Tag-Sanitizer: verhindert 400 invalidTags (Kommas, <>, Quotes & +2 Mehrwort-Budget <= 500)', () => {
  const dirty = [
    'Micron Technology, Inc. vs NVIDIA',
    '<script>alert(1)</script> stock',
    '"quoted tag"',
    '#nvda',
    'a',
    'line1\nline2;tag',
    'MU vs NVDA',
    'mu vs nvda',
  ]
  const cleaned = sanitiereYoutubeTags(dirty)
  assert.ok(cleaned.includes('Micron Technology Inc. vs NVIDIA'), `Komma muss entfernt sein: ${JSON.stringify(cleaned)}`)
  assert.ok(!cleaned.some((t) => /[,#<>"\r\n]/.test(t)), `Verbotene Zeichen gefunden: ${JSON.stringify(cleaned)}`)
  assert.equal(cleaned.filter((t) => t.toLowerCase() === 'mu vs nvda').length, 1, 'Duplikate müssen entfernt werden')
  assert.ok(!cleaned.includes('a'), 'Zu kurze Tags (<2 Zeichen) müssen verworfen werden')

  // 25 Mehrwort-Tags: naives .join(',').length ist < 500, aber inkl. YouTube-Quotes (+2 je Tag) > 500!
  const multiWordTags = Array.from({ length: 25 }, (_, i) => `stock analysis topic number ${String(i).padStart(2, '0')}`)
  // Jedes Tag ist 30 Zeichen -> 16 tags naive = 16*30+15 = 495 (<500), echte Kosten = 16*32+15 = 527 (>500!)
  const packed = sanitiereYoutubeTags(multiWordTags)
  assert.ok(berechneTagZeichen(packed) <= 480, `Effektive YouTube-Tag-Zeichen müssen <= 480 sein, war ${berechneTagZeichen(packed)}`)
  assert.equal(youtubeTagKosten('nvidia stock'), 'nvidia stock'.length + 2)
  assert.equal(youtubeTagKosten('NVDA'), 4)
})

process.stdout.write(`\nAlle ${passed} Stock-Duel-Tests erfolgreich bestanden!\n`)
