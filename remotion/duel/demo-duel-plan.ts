/**
 * Vollständiger Demo-Plan für den „Head-to-Head Stock Duels“-Modus (MSFT vs. GOOGL).
 * Dient als Default-Props für Remotion Studio, Browser-Vorschau und automatisierte Tests.
 */
import {
  aktualisiereDuelBeschreibung,
  berechneDuelYoutubeChapters,
  recalculateAndGroundDuel,
} from '../../lib/youtube/duel/duel-math'
import { formatiereDuelFuerElevenLabs } from '../../lib/youtube/duel/duel-tts'
import { resolveDuelBrandColors } from '../../lib/youtube/duel/duel-colors'
import {
  DUEL_KAPITEL_SPECS,
  DUEL_STANDARD_TEMPO,
  type DuelChapterPlan,
  type DuelCompanyData,
  type DuelComparisonData,
  type DuelVideoPlan,
  type DuelVisualBeat,
} from '../../lib/youtube/duel/duel-types'

const DEMO_COLORS = resolveDuelBrandColors({
  tickerA: 'MSFT',
  tickerB: 'GOOGL',
  sectorA: 'Technology',
  sectorB: 'Communication Services',
})
import { zaehleDuelWoerter } from '../../lib/youtube/duel/duel-validator'

export const DEMO_CORPUS_A = `
Microsoft 10-K FY2025: Intelligent Cloud revenue grew 21% year-over-year driven by Azure and other cloud services. Commercial remaining performance obligations increased to $298 billion with multi-year enterprise commitments.
Earnings Call Q4: Capital expenditures reached $88.2 billion as we expand AI datacenter capacity across North America and Europe. Operating margin remained resilient at 44.6% despite elevated depreciation from cloud infrastructure investments.
Guardrail: Management targets double-digit Intelligent Cloud growth and disciplined operating leverage above 42% operating margin.
`.trim()

export const DEMO_CORPUS_B = `
Alphabet 10-K FY2025: Google Services accounted for 86.2% of consolidated revenue while Google Cloud expanded 31% year-over-year and reached 17.1% operating margin.
Earnings Call Q4: AI Overviews in Search now reach over 1.5 billion monthly users and monetize at a comparable rate to traditional search. Capital expenditures stepped up sharply to $75.0 billion to build custom TPU and datacenter capacity.
Guardrail: Investors should monitor Google Cloud operating margin expansion above 15% and Search monetization durability against generative AI competition.
`.trim()

function makeBacktestPoints() {
  const pts = []
  for (let i = 0; i <= 40; i++) {
    const yr = 2016 + Math.floor(i / 4)
    const mo = ((i % 4) * 3 + 1)
    const date = `${yr}-${String(mo).padStart(2, '0')}-15`
    const dip = i >= 24 && i <= 27 ? 0.72 : 1
    const stockAUsd = Math.round(10_000 * Math.pow(1.258, i / 4) * dip)
    const stockBUsd = Math.round(10_000 * Math.pow(1.214, i / 4) * (i >= 24 && i <= 27 ? 0.64 : 1))
    const spyUsd = Math.round(10_000 * Math.pow(1.132, i / 4) * (i >= 24 && i <= 27 ? 0.78 : 1))
    pts.push({ date, stockAUsd, stockBUsd, spyUsd })
  }
  // Exakte Zielwerte setzen für deterministische Konsistenz
  pts[0] = { date: '2016-01-15', stockAUsd: 10_000, stockBUsd: 10_000, spyUsd: 10_000 }
  pts[pts.length - 1] = { date: '2026-01-15', stockAUsd: 99_300, stockBUsd: 69_700, spyUsd: 34_500 }
  return pts
}

const RAW_COMPANY_A: DuelCompanyData = {
  ticker: 'MSFT',
  companyName: 'Microsoft Corporation',
  brandColor: DEMO_COLORS.colorA,
  currency: 'USD',
  sector: 'Technology',
  industry: 'Infrastructure Software',
  currentPrice: 428.0,
  marketCapUsdM: 3_180_000,
  logoUrl: null,
  owned: true,
  backtest: {
    endUsd: 99_300,
    totalReturnPct: 893.0,
    cagrPct: 25.8,
    priceOnlyCagrPct: 24.4,
    dividendContributionPp: 1.4,
    earningsCagr10yPct: 18.2,
    multipleExpansionPp: 6.2,
    maxDrawdown: { peakDate: '2021-11-15', troughDate: '2022-11-15', pct: -37.2, troughIndex: 27 },
  },
  businessModel: {
    revenueModelTag: 'Recurring',
    summary: 'Enterprise software subscriptions, cloud consumption, and productivity licensing embedded into global corporate workflows.',
    segments: [
      { name: 'Intelligent Cloud', sharePct: 43.2, revenueUsdM: 112_800, growthPct: 21.0, operatingMarginPct: 44.8 },
      { name: 'Productivity & Business', sharePct: 33.4, revenueUsdM: 87_200, growthPct: 12.0, operatingMarginPct: 52.1 },
      { name: 'More Personal Computing', sharePct: 23.4, revenueUsdM: 61_100, growthPct: 6.0, operatingMarginPct: 28.4 },
    ],
    filingInsight: {
      headline: '$298B backlog anchors cloud visibility',
      detail: 'Commercial remaining performance obligations reached $298B as Intelligent Cloud expanded 21% year-over-year.',
      evidenceQuote: 'Commercial remaining performance obligations increased to $298 billion with multi-year enterprise commitments.',
      sourceLabel: '10-K FY2025',
      groundingStatus: 'verified',
    },
  },
  moat: {
    averageScore: 9.0,
    verdict: 'Wide',
    pillars: [
      { id: 'pricing_power', label: 'Pricing Power', score: 9, note: '44.6% Operating Margin | Enterprise E5 Upgrades' },
      { id: 'barriers_to_replication', label: 'Barriers to Replication', score: 9, note: 'Hyperscale Cloud Grid | $88.2B Annual CapEx' },
      { id: 'switching_costs', label: 'Switching Costs', score: 10, note: 'Active Directory Lock-In | Office 365 & Azure' },
      { id: 'market_control', label: 'Market Control / Network', score: 8, note: '43.2% Cloud Mix | Fierce AWS & GCP Rivalry' },
    ],
    edgeSummary: 'Unmatched enterprise distribution combining OS, productivity suites, and hybrid cloud infrastructure.',
    evidenceQuote: 'Intelligent Cloud revenue grew 21% year-over-year driven by Azure and other cloud services.',
    sourceLabel: '10-K FY2025',
    groundingStatus: 'verified',
  },
  growthProfitability: {
    revCagr5yPct: 14.2,
    revCagr10yPct: 12.8,
    epsCagr5yPct: 17.5,
    epsCagr10yPct: 18.2,
    consensusGrowth2yPct: 14.8,
    grossMarginPct: 69.4,
    operatingMarginPct: 44.6,
    netMarginPct: 35.8,
    fcfMarginPct: 28.4,
    fcfConversionPct: 84.0,
    capexPctOfRev: 26.8,
    capexYoYPct: 44.0,
    sbcPctOfRev: 4.3,
    shareCountCagrPct: -0.6,
    oneTimeAnomalyNote: 'Surging AI datacenter CapEx ($88.2B) temporarily compresses FCF conversion to 84% even as operating margin holds 44.6%.',
    anomalyEvidenceQuote: 'Capital expenditures reached $88.2 billion as we expand AI datacenter capacity across North America and Europe.',
    anomalySourceLabel: 'Q4 Earnings Call',
    anomalyGroundingStatus: 'verified',
    series: [
      { year: 2021, revenueUsdM: 168088, operatingMarginPct: 41.6, netMarginPct: 36.4, fcfUsdM: 56118, fcfMarginPct: 33.4, roicPct: 26.2, isEstimate: false },
      { year: 2022, revenueUsdM: 198270, operatingMarginPct: 42.1, netMarginPct: 36.7, fcfUsdM: 65149, fcfMarginPct: 32.9, roicPct: 27.8, isEstimate: false },
      { year: 2023, revenueUsdM: 211915, operatingMarginPct: 41.8, netMarginPct: 34.1, fcfUsdM: 59475, fcfMarginPct: 28.1, roicPct: 25.4, isEstimate: false },
      { year: 2024, revenueUsdM: 245122, operatingMarginPct: 44.6, netMarginPct: 36.0, fcfUsdM: 74071, fcfMarginPct: 30.2, roicPct: 27.1, isEstimate: false },
      { year: 2025, revenueUsdM: 281700, operatingMarginPct: 44.6, netMarginPct: 35.8, fcfUsdM: 79900, fcfMarginPct: 28.4, roicPct: 26.8, isEstimate: false },
    ],
  },
  capitalBalance: {
    roicPct: 26.8,
    waccPct: 8.2,
    valueSpreadPp: 18.6,
    roicSeries: [
      { year: 2021, roicPct: 26.2 },
      { year: 2022, roicPct: 27.8 },
      { year: 2023, roicPct: 25.4 },
      { year: 2024, roicPct: 27.1 },
      { year: 2025, roicPct: 26.8 },
    ],
    netDebtUsdM: -18_500,
    totalDebtUsdM: 61_200,
    cashUsdM: 79_700,
    ebitdaTtmUsdM: 152_400,
    netDebtToEbitda: -0.1,
    interestCoverage: 52.0,
    buybacksTtmM: 18_400,
    dividendsPaidTtmM: 22_900,
    dividendYieldPct: 0.78,
    capexTtmM: 88_200,
    capitalAllocationSummary: 'Net cash balance sheet funds $88.2B of AI infrastructure alongside $22.9B in dividends and steady net buybacks.',
  },
  valuation: {
    forwardPe: {
      id: 'forward_pe',
      label: 'Forward P/E',
      current: 31.2,
      tenYearMedian: 28.5,
      p25: 24.0,
      p75: 32.5,
      deltaVsMedianPct: 9.5,
      isDiscounted: false,
      series: [
        { year: 2017, value: 22.1 },
        { year: 2018, value: 24.4 },
        { year: 2019, value: 26.2 },
        { year: 2020, value: 30.8 },
        { year: 2021, value: 33.4 },
        { year: 2022, value: 24.5 },
        { year: 2023, value: 29.8 },
        { year: 2024, value: 32.1 },
        { year: 2025, value: 31.2 },
      ],
    },
    evEbitda: {
      id: 'ev_ebitda',
      label: 'EV / EBITDA',
      current: 20.8,
      tenYearMedian: 19.2,
      p25: 15.8,
      p75: 22.1,
      deltaVsMedianPct: 8.3,
      isDiscounted: false,
      series: [
        { year: 2017, value: 14.5 },
        { year: 2018, value: 16.0 },
        { year: 2019, value: 18.2 },
        { year: 2020, value: 20.5 },
        { year: 2021, value: 23.1 },
        { year: 2022, value: 17.4 },
        { year: 2023, value: 19.9 },
        { year: 2024, value: 21.4 },
        { year: 2025, value: 20.8 },
      ],
    },
    implied5y: null,
  },
  scorecard100: { total: 82, categories: [] },
  guardrail: {
    chooseIf: 'You prioritize enterprise switching costs, recurring backlog visibility, and lower regulatory risk.',
    thesisHoldsIf: 'Intelligent Cloud grows > 15% and operating margin stays > 42%.',
    exitTriggerIf: 'Operating margin drops < 38% or Azure slows below 12% for 2 quarters.',
    evidenceQuote: 'Management targets double-digit Intelligent Cloud growth and disciplined operating leverage above 42% operating margin.',
    sourceLabel: '10-K / Guidance',
    groundingStatus: 'verified',
  },
}

const RAW_COMPANY_B: DuelCompanyData = {
  ticker: 'GOOGL',
  companyName: 'Alphabet Inc.',
  brandColor: DEMO_COLORS.colorB,
  currency: 'USD',
  sector: 'Communication Services',
  industry: 'Interactive Media & Cloud',
  currentPrice: 186.0,
  marketCapUsdM: 2_280_000,
  logoUrl: null,
  owned: false,
  backtest: {
    endUsd: 69_700,
    totalReturnPct: 597.0,
    cagrPct: 21.4,
    priceOnlyCagrPct: 21.1,
    dividendContributionPp: 0.3,
    earningsCagr10yPct: 19.6,
    multipleExpansionPp: 1.5,
    maxDrawdown: { peakDate: '2021-11-15', troughDate: '2022-11-15', pct: -44.3, troughIndex: 27 },
  },
  businessModel: {
    revenueModelTag: 'Hybrid',
    summary: 'High-margin global search and YouTube advertising paired with rapidly scaling enterprise cloud infrastructure.',
    segments: [
      { name: 'Google Services (Search & YT)', sharePct: 86.2, revenueUsdM: 301_700, growthPct: 12.0, operatingMarginPct: 39.8 },
      { name: 'Google Cloud', sharePct: 13.3, revenueUsdM: 46_600, growthPct: 31.0, operatingMarginPct: 17.1 },
      { name: 'Other Bets', sharePct: 0.5, revenueUsdM: 1_700, growthPct: 10.0, operatingMarginPct: -85.0 },
    ],
    filingInsight: {
      headline: 'Google Cloud inflects to 17.1% margin',
      detail: 'Google Cloud grew 31% year-over-year and reached 17.1% operating margin while Search AI Overviews hit 1.5B users.',
      evidenceQuote: 'Google Services accounted for 86.2% of consolidated revenue while Google Cloud expanded 31% year-over-year and reached 17.1% operating margin.',
      sourceLabel: '10-K FY2025',
      groundingStatus: 'verified',
    },
  },
  moat: {
    averageScore: 8.5,
    verdict: 'Wide',
    pillars: [
      { id: 'pricing_power', label: 'Pricing Power', score: 9, note: '32.1% Operating Margin | Real-Time Ad Auctions' },
      { id: 'barriers_to_replication', label: 'Barriers to Replication', score: 9, note: 'Custom TPU Silicon | $75.0B Annual CapEx' },
      { id: 'switching_costs', label: 'Switching Costs', score: 7, note: 'Low Search Friction | Android & Workspace' },
      { id: 'market_control', label: 'Market Control / Network', score: 9, note: '86.2% Services Mix | Search & YouTube Flywheel' },
    ],
    edgeSummary: 'Unrivaled consumer data scale and full-stack AI compute via proprietary TPUs.',
    evidenceQuote: 'AI Overviews in Search now reach over 1.5 billion monthly users and monetize at a comparable rate to traditional search.',
    sourceLabel: 'Q4 Earnings Call',
    groundingStatus: 'verified',
  },
  growthProfitability: {
    revCagr5yPct: 13.9,
    revCagr10yPct: 16.5,
    epsCagr5yPct: 21.8,
    epsCagr10yPct: 19.6,
    consensusGrowth2yPct: 14.2,
    grossMarginPct: 58.2,
    operatingMarginPct: 32.1,
    netMarginPct: 28.6,
    fcfMarginPct: 21.8,
    fcfConversionPct: 76.2,
    capexPctOfRev: 21.4,
    capexYoYPct: 56.0,
    sbcPctOfRev: 6.4,
    shareCountCagrPct: -1.8,
    oneTimeAnomalyNote: 'CapEx surged 56% year-over-year to $75.0B for TPU/AI infrastructure, compressing FCF conversion to 76%.',
    anomalyEvidenceQuote: 'Capital expenditures stepped up sharply to $75.0 billion to build custom TPU and datacenter capacity.',
    anomalySourceLabel: 'Q4 Earnings Call',
    anomalyGroundingStatus: 'verified',
    series: [
      { year: 2021, revenueUsdM: 257637, operatingMarginPct: 30.6, netMarginPct: 29.5, fcfUsdM: 67012, fcfMarginPct: 26.0, roicPct: 26.4, isEstimate: false },
      { year: 2022, revenueUsdM: 282836, operatingMarginPct: 26.5, netMarginPct: 21.2, fcfUsdM: 60010, fcfMarginPct: 21.2, roicPct: 21.8, isEstimate: false },
      { year: 2023, revenueUsdM: 307394, operatingMarginPct: 27.4, netMarginPct: 24.0, fcfUsdM: 69495, fcfMarginPct: 22.6, roicPct: 24.2, isEstimate: false },
      { year: 2024, revenueUsdM: 350018, operatingMarginPct: 32.1, netMarginPct: 28.6, fcfUsdM: 76300, fcfMarginPct: 21.8, roicPct: 28.5, isEstimate: false },
      { year: 2025, revenueUsdM: 388500, operatingMarginPct: 32.1, netMarginPct: 28.6, fcfUsdM: 84700, fcfMarginPct: 21.8, roicPct: 28.9, isEstimate: false },
    ],
  },
  capitalBalance: {
    roicPct: 28.9,
    waccPct: 8.5,
    valueSpreadPp: 20.4,
    roicSeries: [
      { year: 2021, roicPct: 26.4 },
      { year: 2022, roicPct: 21.8 },
      { year: 2023, roicPct: 24.2 },
      { year: 2024, roicPct: 28.5 },
      { year: 2025, roicPct: 28.9 },
    ],
    netDebtUsdM: -82_400,
    totalDebtUsdM: 13_200,
    cashUsdM: 95_600,
    ebitdaTtmUsdM: 142_000,
    netDebtToEbitda: -0.6,
    interestCoverage: 195.0,
    buybacksTtmM: 62_000,
    dividendsPaidTtmM: 7_400,
    dividendYieldPct: 0.43,
    capexTtmM: 75_000,
    capitalAllocationSummary: 'Fortress net cash of $82.4B fuels $62.0B in annual share buybacks shrinking shares 1.8% yearly while funding $75.0B CapEx.',
  },
  valuation: {
    forwardPe: {
      id: 'forward_pe',
      label: 'Forward P/E',
      current: 20.8,
      tenYearMedian: 23.6,
      p25: 19.5,
      p75: 26.8,
      deltaVsMedianPct: -11.9,
      isDiscounted: true,
      series: [
        { year: 2017, value: 25.1 },
        { year: 2018, value: 23.4 },
        { year: 2019, value: 24.0 },
        { year: 2020, value: 26.5 },
        { year: 2021, value: 25.8 },
        { year: 2022, value: 18.2 },
        { year: 2023, value: 21.4 },
        { year: 2024, value: 21.9 },
        { year: 2025, value: 20.8 },
      ],
    },
    evEbitda: {
      id: 'ev_ebitda',
      label: 'EV / EBITDA',
      current: 15.2,
      tenYearMedian: 16.4,
      p25: 13.5,
      p75: 18.2,
      deltaVsMedianPct: -7.3,
      isDiscounted: true,
      series: [
        { year: 2017, value: 16.8 },
        { year: 2018, value: 15.9 },
        { year: 2019, value: 16.2 },
        { year: 2020, value: 18.4 },
        { year: 2021, value: 17.6 },
        { year: 2022, value: 12.8 },
        { year: 2023, value: 15.0 },
        { year: 2024, value: 15.8 },
        { year: 2025, value: 15.2 },
      ],
    },
    implied5y: null,
  },
  scorecard100: { total: 84, categories: [] },
  guardrail: {
    chooseIf: 'You want a cheaper entry multiple, faster share count reduction, and Cloud margin expansion upside.',
    thesisHoldsIf: 'Google Cloud operating margin holds > 15% and Search monetization stays intact.',
    exitTriggerIf: 'Search share erodes sharply or Cloud margin stalls below 12%.',
    evidenceQuote: 'Investors should monitor Google Cloud operating margin expansion above 15% and Search monetization durability against generative AI competition.',
    sourceLabel: 'Q4 Call / Guardrail',
    groundingStatus: 'verified',
  },
}

const RAW_COMPARISON: DuelComparisonData = {
  schemaVersion: 1,
  loadedAt: '2026-12-11T21:00:00Z',
  years: 10.0,
  startDate: '2016-01-15',
  endDate: '2026-01-15',
  backtestPoints: makeBacktestPoints(),
  spyEndUsd: 34_500,
  spyCagrPct: 13.2,
  companyA: RAW_COMPANY_A,
  companyB: RAW_COMPANY_B,
  competitiveOverlapNote: 'Direct clash in hyperscale AI cloud infrastructure (Azure vs. Google Cloud) while diverging between enterprise software and consumer ad ecosystems.',
  scorecardDeltaAminusB: 0,
  winnerTicker: 'GOOGL',
  warnings: [],
  facts: {},
}

const DEMO_COMPARISON = recalculateAndGroundDuel(RAW_COMPARISON, DEMO_CORPUS_A, DEMO_CORPUS_B)

const CHAPTER_TEXTS: Record<DuelChapterPlan['id'], { text: string; beats: DuelVisualBeat[]; faktIds: string[] }> = {
  ch01_reality_check: {
    faktIds: ['a.end_usd', 'a.cagr_10y', 'a.attr_earnings', 'a.attr_multiple', 'a.max_dd', 'b.end_usd', 'b.cagr_10y', 'b.attr_earnings', 'b.attr_multiple', 'b.max_dd', 'cmp.spy_end', 'cmp.spy_cagr'],
    text: `Over the past decade, Microsoft and Alphabet grew earnings at nearly the same pace, yet one delivered $30,000 more wealth—making today's valuation gap the real clash. Microsoft compounded a $10,000 stake to $99,300 at 25.8% annually, while Alphabet reached $69,700 at 21.4%, both crushing the S&P 500 at $34,500. Alphabet's 19.6% earnings growth drove nearly its entire return, whereas Microsoft relied on 6.2 percentage points of multiple expansion above 18.2% profit growth. Holding either hurt in 2022—Microsoft fell 37.2% and Alphabet 44.3%. Does Microsoft's richer price tag still justify owning it over the next five years?`,
    beats: [
      { id: 'c1_b1', anchorPhrase: 'Over the past decade', visualType: 'backtest_10y_overlay', focusTarget: 'overview', highlightBadge: '10Y $10,000 RACE' },
      { id: 'c1_b2', anchorPhrase: 'Microsoft compounded a', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a', highlightBadge: 'MSFT $99,300' },
      { id: 'c1_b3', anchorPhrase: 'while Alphabet reached', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_b', highlightBadge: 'GOOGL $69,700' },
      { id: 'c1_b4', anchorPhrase: 'crushing the S&P 500', visualType: 'backtest_10y_overlay', focusTarget: 'spy_benchmark', highlightBadge: 'SPY $34,500' },
      { id: 'c1_b5', anchorPhrase: "Alphabet's 19.6% earnings growth", visualType: 'return_attribution', focusTarget: 'attribution', highlightBadge: 'EARNINGS VS MULTIPLE' },
      { id: 'c1_b6', anchorPhrase: 'Holding either hurt in', visualType: 'backtest_10y_overlay', focusTarget: 'drawdown', highlightBadge: '-37.2% VS -44.3%' },
      { id: 'c1_b7', anchorPhrase: 'richer price tag still', visualType: 'return_attribution', focusTarget: 'open_loop', highlightBadge: 'NEXT 5 YEARS?' },
    ],
  },
  ch02_business_model: {
    faktIds: ['a.seg.0.share', 'a.seg.1.share', 'a.seg.2.share', 'b.seg.0.share', 'b.seg.1.share', 'b.seg.2.share'],
    text: `Strip away AI buzzwords and look at how each dollar enters the door. Microsoft runs a recurring enterprise tollbooth on multi-year corporate contracts, while Alphabet pairs dominant consumer ad auctions with fast-scaling cloud subscriptions. On the Microsoft side, Intelligent Cloud drives 43.2% of revenue and grew 21% year-over-year as enterprises move mission-critical workloads to Azure. Productivity and Business Processes adds 33.4% at a 52.1% operating margin through Office 365 and LinkedIn, while More Personal Computing supplies 23.4%. The key filing insight from Microsoft's fiscal 2025 10-K: commercial remaining performance obligations reached $298 billion, locking in tangible multi-year revenue visibility even before new AI seats renew. Contrast that with Alphabet. Google Services generates 86.2% of consolidated sales at a 39.8% operating margin, turning global search and YouTube attention into immediate cash. Google Cloud contributes 13.3% and jumped 31% year-over-year to a 17.1% operating margin, while Other Bets stays at 0.5%. That creates a real analytical trade-off: on one hand, Search prints cash with minimal friction; on the other hand, generative AI keeps testing its long-term durability. Yet Alphabet's fiscal 2025 10-K answers part of that skepticism directly—AI Overviews already serve 1.5 billion monthly users and monetize like traditional search. Both scale effortlessly across global markets, yet they rely on very different customer relationships—so whose competitive fortress holds up better when rivals attack their core profit pools?`,
    beats: [
      { id: 'c2_b1', anchorPhrase: 'Strip away AI buzzwords', visualType: 'segment_donuts_split', focusTarget: 'split_overview', highlightBadge: 'RECURRING VS HYBRID' },
      { id: 'c2_b2', anchorPhrase: 'On the Microsoft side', visualType: 'segment_donuts_split', focusTarget: 'ticker_a_segments', highlightBadge: 'MSFT 43.2% CLOUD', dimOthers: true },
      { id: 'c2_b3', anchorPhrase: 'Productivity and Business Processes', visualType: 'segment_donuts_split', focusTarget: 'ticker_a_productivity', highlightBadge: '52.1% OP MARGIN' },
      { id: 'c2_b4', anchorPhrase: 'key filing insight from', visualType: 'filing_insight_footer', focusTarget: 'filing_a', highlightBadge: '$298B BACKLOG' },
      { id: 'c2_b5', anchorPhrase: 'Contrast that with Alphabet', visualType: 'segment_donuts_split', focusTarget: 'ticker_b_segments', highlightBadge: '86.2% SERVICES', dimOthers: true },
      { id: 'c2_b6', anchorPhrase: 'Google Cloud contributes 13.3%', visualType: 'segment_donuts_split', focusTarget: 'ticker_b_cloud', highlightBadge: '+31% CLOUD GROWTH' },
      { id: 'c2_b7', anchorPhrase: 'real analytical trade-off', visualType: 'filing_insight_footer', focusTarget: 'tradeoff', highlightBadge: 'ADS VS CLOUD' },
      { id: 'c2_b8', anchorPhrase: 'AI Overviews already serve', visualType: 'filing_insight_footer', focusTarget: 'filing_b', highlightBadge: '1.5B USERS' },
      { id: 'c2_b9', anchorPhrase: 'whose competitive fortress holds', visualType: 'segment_donuts_split', focusTarget: 'bridge', highlightBadge: 'MOAT TEST' },
    ],
  },
  ch03_moat_edge: {
    faktIds: ['a.moat.score', 'a.moat.pricing_power', 'a.moat.barriers_to_replication', 'a.moat.switching_costs', 'a.moat.market_control', 'b.moat.score', 'b.moat.pricing_power', 'b.moat.barriers_to_replication', 'b.moat.switching_costs', 'b.moat.market_control'],
    text: `Comparing both moats side by side reveals where these rivals collide head-on and where they defend distinct turf. Without spoiling the winner early, we score Pricing Power, Barriers to Replication, Switching Costs, and Market Control round by round. In Round 1, Pricing Power, both earn 9 out of 10: Microsoft pushes E5 and Copilot upgrades, while Alphabet's automated ad auctions reprice advertiser demand instantly. In Round 2, Barriers to Replication, both score 9 out of 10—hyperscale cloud networks and custom silicon demand tens of billions in annual capital few challengers can afford. Switching Costs breaks the tie sharply in Round 3. Microsoft earns 10 out of 10 because ripping out Active Directory, Windows, Excel, and Azure disrupts enterprise teams severely. Alphabet lands at 7 out of 10: consumers can test rival chatbots quickly, even though Android, Chrome, and Workspace anchor habits. In Round 4, Market Control, Alphabet scores 9 out of 10 behind search and YouTube, while Microsoft earns 8 out of 10 competing against AWS and Google Cloud. The catch is regulatory scrutiny: antitrust pressure keeps testing Alphabet's default search deals. Tally all four rounds and Microsoft edges the moat battle at 9 out of 10 versus Alphabet's 8.5 out of 10. Before we test whether that edge turns into free cash, tap like and subscribe for data-driven duels—now let's examine superior growth and cash flow.`,
    beats: [
      { id: 'c3_b1', anchorPhrase: 'Comparing both moats side', visualType: 'moat_comparison_cards', focusTarget: 'intro', highlightBadge: '4-PILLAR TEST' },
      { id: 'c3_b2', anchorPhrase: 'In Round 1, Pricing', visualType: 'moat_comparison_cards', focusTarget: 'pricing_power', highlightBadge: '9/10 VS 9/10' },
      { id: 'c3_b3', anchorPhrase: 'In Round 2, Barriers', visualType: 'moat_comparison_cards', focusTarget: 'barriers_to_replication', highlightBadge: 'HYPERSCALE WALL' },
      { id: 'c3_b4', anchorPhrase: 'Switching Costs breaks the', visualType: 'moat_comparison_cards', focusTarget: 'switching_costs', highlightBadge: '10/10 VS 7/10' },
      { id: 'c3_b5', anchorPhrase: 'Alphabet lands at 7', visualType: 'moat_comparison_cards', focusTarget: 'switching_costs_b', highlightBadge: 'LOWER LOCK-IN' },
      { id: 'c3_b6', anchorPhrase: 'In Round 4, Market', visualType: 'moat_comparison_cards', focusTarget: 'market_control', highlightBadge: '8/10 VS 9/10' },
      { id: 'c3_b7', anchorPhrase: 'catch is regulatory scrutiny', visualType: 'moat_comparison_cards', focusTarget: 'overlap', highlightBadge: 'ANTITRUST RISK' },
      { id: 'c3_b8', anchorPhrase: 'Tally all four rounds', visualType: 'moat_comparison_cards', focusTarget: 'final_score', highlightBadge: '9.0 VS 8.5 MOAT' },
      { id: 'c3_b9', anchorPhrase: 'superior growth and cash flow', visualType: 'moat_comparison_cards', focusTarget: 'bridge', highlightBadge: 'PROFITABILITY NEXT' },
    ],
  },
  ch04_growth_profitability: {
    faktIds: ['a.rev_cagr_5y', 'a.rev_cagr_10y', 'a.eps_cagr_5y', 'a.eps_cagr_10y', 'a.gross_margin', 'a.op_margin', 'a.fcf_conversion', 'a.capex_pct_rev', 'a.capex_yoy', 'a.sbc_pct_rev', 'a.share_cagr', 'b.rev_cagr_5y', 'b.rev_cagr_10y', 'b.eps_cagr_5y', 'b.eps_cagr_10y', 'b.gross_margin', 'b.op_margin', 'b.fcf_conversion', 'b.capex_pct_rev', 'b.capex_yoy', 'b.sbc_pct_rev', 'b.share_cagr'],
    text: `Put both income statements on the same scale and focus strictly on the numbers that matter to long-term owners. Over five years, Microsoft grew revenue 14.2% annually versus Alphabet's 13.9%, virtually a dead heat—though Alphabet kept the faster ten-year pace at 16.5% versus 12.8%. On the bottom line, Alphabet compounded earnings per share faster at 21.8% versus 17.5% through disciplined operating leverage and aggressive share repurchases. On margins, Microsoft leads clearly. It converts 44.6% of every sales dollar into operating profit against Alphabet's 32.1%, reflecting Microsoft's high-margin software mix versus Alphabet's traffic acquisition costs and YouTube content spending. That income-statement edge looks decisive until you check real cash flow. Here is where AI reality bites both hyperscalers. Microsoft converted 84% of net income into free cash flow, while Alphabet converted 76.2%. Both sit below 100% for one shared reason: massive capital spending. Microsoft lifted CapEx 44% to $88.2 billion, consuming 26.8% of revenue; Alphabet jumped 56% to $75 billion, or 21.4% of sales. That creates a genuine trade-off: those servers build enduring AI capacity for the next decade, yet they depress near-term free cash flow and push future depreciation charges higher on the income statement. Stock-based compensation reinforces the split for shareholders. Alphabet pays 6.4% of revenue in SBC versus Microsoft's leaner 4.3%, yet still retires 1.8% of shares annually through buybacks compared to Microsoft's 0.6%. Paper profits look formidable—so which management team actually turns reinvested dollars into higher returns on capital?`,
    beats: [
      { id: 'c4_b1', anchorPhrase: 'Put both income statements', visualType: 'growth_cagr_parallel', focusTarget: 'rev_cagr', highlightBadge: '14.2% VS 13.9% REV' },
      { id: 'c4_b2', anchorPhrase: 'ten-year pace at 16.5%', visualType: 'growth_cagr_parallel', focusTarget: 'rev_10y', highlightBadge: '10Y COMPOUNDING' },
      { id: 'c4_b3', anchorPhrase: 'compounded earnings per share', visualType: 'growth_cagr_parallel', focusTarget: 'eps_cagr', highlightBadge: '17.5% VS 21.8% EPS' },
      { id: 'c4_b4', anchorPhrase: 'converts 44.6% of every', visualType: 'margins_fcf_parallel', focusTarget: 'margins', highlightBadge: '44.6% VS 32.1% OPM' },
      { id: 'c4_b5', anchorPhrase: 'traffic acquisition costs', visualType: 'margins_fcf_parallel', focusTarget: 'margin_drivers', highlightBadge: 'SOFTWARE VS AD MIX' },
      { id: 'c4_b6', anchorPhrase: 'AI reality bites both', visualType: 'margins_fcf_parallel', focusTarget: 'fcf_conversion', highlightBadge: '84% VS 76.2% FCF' },
      { id: 'c4_b7', anchorPhrase: 'Microsoft lifted CapEx 44%', visualType: 'forensic_quality_check', focusTarget: 'capex_surge', highlightBadge: '+44% VS +56% CAPEX' },
      { id: 'c4_b8', anchorPhrase: 'creates a genuine trade-off', visualType: 'forensic_quality_check', focusTarget: 'depreciation_tradeoff', highlightBadge: 'CAPEX VS FCF' },
      { id: 'c4_b9', anchorPhrase: 'Stock-based compensation reinforces', visualType: 'forensic_quality_check', focusTarget: 'sbc_dilution', highlightBadge: '-0.6% VS -1.8% SHARES' },
      { id: 'c4_b10', anchorPhrase: 'reinvested dollars into higher', visualType: 'margins_fcf_parallel', focusTarget: 'bridge', highlightBadge: 'ROIC CHECK NEXT' },
    ],
  },
  ch05_capital_balance: {
    faktIds: ['a.roic', 'a.wacc', 'a.value_spread', 'a.total_debt', 'a.cash', 'a.net_debt', 'a.buybacks', 'a.dividends_paid', 'a.div_yield', 'b.roic', 'b.wacc', 'b.value_spread', 'b.total_debt', 'b.cash', 'b.net_debt', 'b.buybacks', 'b.dividends_paid', 'b.div_yield'],
    text: `Capital efficiency reveals a quiet Alphabet win. Both clear their cost of capital effortlessly, creating substantial intrinsic value. Microsoft earns a 26.8% ROIC against an 8.2% WACC, an 18.6 percentage-point spread. Alphabet edges ahead at 28.9% ROIC against an 8.5% WACC—a 20.4 point spread fueled by minimal goodwill and rising Cloud margins. The balance sheet check stays brief because neither faces distress risk. Microsoft holds $18.5 billion in net cash ($79.7 billion cash vs. $61.2 billion debt); Alphabet holds $82.4 billion net cash ($95.6 billion cash vs. $13.2 billion debt). That cushion funds distinct capital returns: Microsoft paid $22.9 billion in dividends, yielding 0.78%, plus $18.4 billion in buybacks. Alphabet leans on $62 billion in buybacks and a $7.4 billion dividend yielding 0.43%. Microsoft pays steadier income while Alphabet retires shares nearly triple the pace. Elite returns are proven—now comes the hard question on price.`,
    beats: [
      { id: 'c5_b1', anchorPhrase: 'Capital efficiency reveals', visualType: 'roic_wacc_panels', focusTarget: 'roic_overview', highlightBadge: 'ELITE VALUE SPREADS' },
      { id: 'c5_b2', anchorPhrase: 'Microsoft earns a 26.8%', visualType: 'roic_wacc_panels', focusTarget: 'roic_a', highlightBadge: 'MSFT +18.6 PP' },
      { id: 'c5_b3', anchorPhrase: 'Alphabet edges ahead at', visualType: 'roic_wacc_panels', focusTarget: 'roic_b', highlightBadge: 'GOOGL +20.4 PP' },
      { id: 'c5_b4', anchorPhrase: 'balance sheet check stays', visualType: 'balance_capital_split', focusTarget: 'leverage', highlightBadge: 'FORTRESS NET CASH' },
      { id: 'c5_b5', anchorPhrase: 'Alphabet holds $82.4 billion', visualType: 'balance_capital_split', focusTarget: 'leverage_b', highlightBadge: '$82.4B NET CASH' },
      { id: 'c5_b6', anchorPhrase: 'Microsoft paid $22.9 billion', visualType: 'balance_capital_split', focusTarget: 'allocation', highlightBadge: 'DIVIDENDS VS BUYBACKS' },
      { id: 'c5_b7', anchorPhrase: 'Elite returns are proven', visualType: 'roic_wacc_panels', focusTarget: 'bridge', highlightBadge: 'VALUATION CHECK' },
    ],
  },
  ch06_valuation_corridor: {
    faktIds: ['a.fwd_pe', 'a.fwd_pe_10y_med', 'a.fwd_pe_delta', 'a.ev_ebitda', 'a.ev_ebitda_10y_med', 'a.ev_ebitda_delta', 'a.implied_5y_base', 'a.implied_5y_bull', 'a.implied_exit_low', 'a.implied_exit_high', 'b.fwd_pe', 'b.fwd_pe_10y_med', 'b.fwd_pe_delta', 'b.ev_ebitda', 'b.ev_ebitda_10y_med', 'b.ev_ebitda_delta', 'b.implied_5y_base', 'b.implied_5y_bull', 'b.implied_exit_low', 'b.implied_exit_high'],
    text: `Valuation is where this duel breaks wide open for patient buyers. Comparing both stocks against their own ten-year historical medians exposes two completely opposite pricing regimes. Microsoft trades at 31.2x forward earnings versus a 28.5x median—a 9.5% premium—and 20.8x EV/EBITDA versus 19.2x. Ask yourself seriously whether that elevated median reflects enduring software predictability or a low-rate boom era that leaves zero margin for error today. For Microsoft's current price to work, Azure and Copilot must keep delivering strong double-digit growth with minimal margin slippage; even a modest cooling invites painful multiple compression over a holding period. Alphabet sits on the opposite side of the corridor. At 20.8x forward earnings against its 23.6x ten-year median, it trades at an 11.9% discount, and 15.2x EV/EBITDA sits 7.3% below its 16.4x norm. That discount does not automatically make it a bargain—investors are actively pricing in AI search disruption and antitrust risk, so Alphabet must prove Search monetization stays resilient while Cloud keeps expanding margins. The deterministic five-year return corridor translates those starting multiples into concrete shareholder expectations. Starting from 31.2x, Microsoft's base case assumes mild growth moderation and reversion toward 28.3x—yielding 11.2% annually, or 16.8% in a bull scenario holding 32.8x. Starting at 20.8x, Alphabet needs no multiple heroics: staying flat at 20.8x delivers 12.5% annually, while re-rating toward 24.6x pushes returns to 18.5%. That mathematical spread shows why entry price shapes realized returns just as powerfully as business quality over a full market cycle. Notice the real trade-off: you pay up today for Microsoft's predictability, or accept Alphabet's ad-disruption debate in exchange for a much wider margin of safety. So how do all five pillars add up on our final 100-point scorecard, and who wins on total points?`,
    beats: [
      { id: 'c6_b1', anchorPhrase: 'Valuation is where this', visualType: 'valuation_corridor_stacked', focusTarget: 'forward_pe', highlightBadge: '31.2X VS 20.8X P/E' },
      { id: 'c6_b2', anchorPhrase: 'Microsoft trades at 31.2x', visualType: 'valuation_corridor_stacked', focusTarget: 'forward_pe_a', highlightBadge: '+9.5% VS 10Y MEDIAN' },
      { id: 'c6_b3', anchorPhrase: 'Ask yourself seriously whether', visualType: 'valuation_corridor_stacked', focusTarget: 'median_check', highlightBadge: 'BOOM ERA CHECK' },
      { id: 'c6_b4', anchorPhrase: 'Azure and Copilot must', visualType: 'valuation_corridor_stacked', focusTarget: 'msft_bar', highlightBadge: 'NO MARGIN FOR ERROR' },
      { id: 'c6_b5', anchorPhrase: 'Alphabet sits on the', visualType: 'valuation_corridor_stacked', focusTarget: 'ev_ebitda_b', highlightBadge: '-11.9% DISCOUNT' },
      { id: 'c6_b6', anchorPhrase: 'must prove Search monetization', visualType: 'valuation_corridor_stacked', focusTarget: 'ev_ebitda', highlightBadge: 'PRICED-IN RISKS' },
      { id: 'c6_b7', anchorPhrase: 'deterministic five-year return', visualType: 'implied_cagr_5y', focusTarget: 'implied_a', highlightBadge: 'MSFT 11.2%–16.8% CAGR' },
      { id: 'c6_b8', anchorPhrase: 'Starting at 20.8x, Alphabet', visualType: 'implied_cagr_5y', focusTarget: 'implied_b', highlightBadge: 'GOOGL 12.5%–18.5% CAGR' },
      { id: 'c6_b9', anchorPhrase: 're-rating toward 24.6x', visualType: 'implied_cagr_5y', focusTarget: 'bull_case', highlightBadge: 'UPSIDE SCENARIO' },
      { id: 'c6_b10', anchorPhrase: 'Notice the real trade-off', visualType: 'valuation_corridor_stacked', focusTarget: 'tradeoff', highlightBadge: 'QUALITY VS PRICE' },
      { id: 'c6_b11', anchorPhrase: 'Who wins on total', visualType: 'implied_cagr_5y', focusTarget: 'spread', highlightBadge: 'FINAL SCORECARD' },
    ],
  },
  ch07_scorecard_verdict: {
    faktIds: ['a.scorecard.total', 'a.scorecard.moat', 'a.scorecard.growth', 'a.scorecard.profitability', 'a.scorecard.capital', 'a.scorecard.valuation', 'b.scorecard.total', 'b.scorecard.moat', 'b.scorecard.growth', 'b.scorecard.profitability', 'b.scorecard.capital', 'b.scorecard.valuation', 'cmp.scorecard_delta'],
    text: `Tally all five deterministic pillars on our 100-point scorecard and these two compounders finish dead even—77 out of 100 for Microsoft and 77 out of 100 for Alphabet. Skip reading every single row mechanically and focus on where each stock actually earns its edge. Microsoft wins Economic Moat (18 to 16) and Profitability (14 to 9) through mission-critical enterprise switching costs and superior software margins. Alphabet strikes back decisively on Growth Durability (17 to 16), Capital Efficiency (19 to 17), and Valuation (16 to 12) thanks to faster share buybacks, a wider value spread, and a meaningfully discounted starting multiple. Both remain elite businesses, yet conservative numbers leave very different margins of safety: Microsoft prices in near-flawless execution with limited cushion if growth slows, whereas Alphabet pays you an extra valuation buffer for carrying AI search and regulatory headlines. Rather than forcing one universal pick, match the stock to your own thesis and risk tolerance. Choose Microsoft if you prioritize recurring enterprise backlog visibility, lower regulatory friction, and steady dividends—keeping your thesis intact while Intelligent Cloud grows above 15% and operating margin holds above 42%, and reviewing the position if operating margin drops below 38% or Azure slows below 12% for two straight quarters. Choose Alphabet if you prefer the cheaper entry multiple, stronger buyback accretion, and Cloud margin upside—keeping the thesis intact while Cloud operating margin exceeds 15% with resilient Search monetization, and exiting if Search share erodes sharply or Cloud margin stalls below 12%. For full transparency, I currently hold Microsoft shares and do not own Alphabet shares at recording; treat these figures as independent research input rather than personal investment advice.`,
    beats: [
      { id: 'c7_b1', anchorPhrase: 'Tally all five deterministic', visualType: 'dual_scorecard_table', focusTarget: 'categories', highlightBadge: '5-PILLAR SCORECARD' },
      { id: 'c7_b2', anchorPhrase: 'Skip reading every single', visualType: 'dual_scorecard_table', focusTarget: 'skip_rows', highlightBadge: 'KEY DIVERGENCE' },
      { id: 'c7_b3', anchorPhrase: 'Microsoft wins Economic Moat', visualType: 'dual_scorecard_table', focusTarget: 'profit_capital', highlightBadge: 'MSFT MOAT & MARGINS' },
      { id: 'c7_b4', anchorPhrase: 'Alphabet strikes back decisively', visualType: 'dual_scorecard_table', focusTarget: 'valuation_tiebreak', highlightBadge: 'GOOGL VALUATION EDGE' },
      { id: 'c7_b5', anchorPhrase: '77 out of 100 for Microsoft', visualType: 'dual_scorecard_table', focusTarget: 'total_score', highlightBadge: '77 VS 77 / 100' },
      { id: 'c7_b6', anchorPhrase: 'margins of safety', visualType: 'investor_fit_guardrails', focusTarget: 'safety_margin', highlightBadge: 'RISK VS CUSHION' },
      { id: 'c7_b7', anchorPhrase: 'Choose Microsoft if you', visualType: 'investor_fit_guardrails', focusTarget: 'choose_a', highlightBadge: 'CHOOSE MSFT IF…' },
      { id: 'c7_b8', anchorPhrase: 'reviewing the position if', visualType: 'investor_fit_guardrails', focusTarget: 'exit_a', highlightBadge: 'MSFT EXIT TRIGGER' },
      { id: 'c7_b9', anchorPhrase: 'Choose Alphabet if you', visualType: 'investor_fit_guardrails', focusTarget: 'choose_b', highlightBadge: 'CHOOSE GOOGL IF…' },
      { id: 'c7_b10', anchorPhrase: 'exiting if Search share', visualType: 'investor_fit_guardrails', focusTarget: 'exit_b', highlightBadge: 'GOOGL EXIT TRIGGER' },
      { id: 'c7_b11', anchorPhrase: 'For full transparency, I', visualType: 'investor_fit_guardrails', focusTarget: 'guardrails', highlightBadge: 'DISCLOSURE' },
    ],
  },
}

const chapters: DuelChapterPlan[] = DUEL_KAPITEL_SPECS.map((spec) => {
  const src = CHAPTER_TEXTS[spec.id]
  return {
    id: spec.id,
    nummer: spec.nummer,
    titel: spec.titel,
    targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
    wordCount: zaehleDuelWoerter(src.text),
    scriptText: src.text,
    ttsText: formatiereDuelFuerElevenLabs(src.text),
    textHash: null,
    audioPath: null,
    durationMs: null,
    wordTimings: [],
    beats: src.beats,
    faktIds: src.faktIds,
  }
})

export const DEFAULT_DUEL_PLAN: DuelVideoPlan = {
  schemaVersion: 1,
  mode: 'stock_duel',
  projectId: 'demo-msft-vs-googl',
  tickerA: DEMO_COMPARISON.companyA.ticker,
  tickerB: DEMO_COMPARISON.companyB.ticker,
  companyAName: DEMO_COMPARISON.companyA.companyName,
  companyBName: DEMO_COMPARISON.companyB.companyName,
  colorA: DEMO_COLORS.colorA,
  colorB: DEMO_COLORS.colorB,
  kanalName: 'DailyMoat',
  kanalLogoUrl: 'youtube-longform/dailymoat.jpg',
  generatedAt: '2026-12-11T21:00:00Z',
  updatedAt: '2026-12-11T21:00:00Z',
  musicEnabled: false,
  musicVolume: 0,
  backgroundMusicSrc: null,
  openLoopQuestion: "Does Microsoft's valuation premium still justify its richer price tag over the next five years?",
  wiedergabeTempo: DUEL_STANDARD_TEMPO,
  comparison: DEMO_COMPARISON,
  chapters,
  youtubeChapters: berechneDuelYoutubeChapters(chapters, DUEL_STANDARD_TEMPO),
  youtubeMeta: {
    title: 'Microsoft vs Alphabet Stock: Which One Wins Next?',
    titleOptions: [
      'Microsoft vs Alphabet Stock: Which One Wins Next?',
      'Microsoft vs Alphabet Stock: Only One Is Worth Buying',
      'Microsoft vs Alphabet Stock: The Hidden Valuation Trap',
    ],
    description: '',
    pinnedComment: 'MSFT vs. GOOGL — would you rather own Microsoft’s enterprise switching costs or Alphabet’s valuation discount?',
    tags: ['MSFT vs GOOGL', 'Microsoft vs Alphabet', 'stock comparison', 'fundamental investing'],
    privacy: 'private',
  },
}

DEFAULT_DUEL_PLAN.youtubeMeta.description = aktualisiereDuelBeschreibung(DEFAULT_DUEL_PLAN)
