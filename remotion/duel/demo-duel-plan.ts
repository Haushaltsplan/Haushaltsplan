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
      { id: 'pricing_power', label: 'Pricing Power', score: 9, note: 'Annual enterprise E5 upgrades and Copilot seat pricing expansion.' },
      { id: 'barriers_to_replication', label: 'Barriers to Replication', score: 9, note: 'Global hyperscale cloud footprint and $88.2B annual CapEx wall.' },
      { id: 'switching_costs', label: 'Switching Costs', score: 10, note: 'Deep Active Directory, Office 365, and Azure workload lock-in.' },
      { id: 'market_control', label: 'Market Control / Network', score: 8, note: 'Strong enterprise dominance, though AWS and Google Cloud compete fiercely.' },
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
      { id: 'pricing_power', label: 'Pricing Power', score: 9, note: 'Auction-based Search and YouTube ad demand scales pricing automatically.' },
      { id: 'barriers_to_replication', label: 'Barriers to Replication', score: 9, note: 'Custom TPU silicon, global fiber network, and $75B annual CapEx.' },
      { id: 'switching_costs', label: 'Switching Costs', score: 7, note: 'Users can switch search portals easily, though Android and Workspace retain ecosystems.' },
      { id: 'market_control', label: 'Market Control / Network', score: 9, note: 'Dominant global search and video attention flywheel, though antitrust scrutiny persists.' },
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
    text: `Over the past decade, Microsoft and Alphabet compounded underlying earnings at almost the exact same annual pace, yet one delivered nearly $30,000 more wealth on a $10,000 investment. The reason sits in how much valuation expansion versus real profit growth powered those two curves. A $10,000 stake in Microsoft compounded with reinvested dividends to $99,300 at a 25.8% annual return. Alphabet turned that same $10,000 into $69,700 at 21.4% annually, while both crushed the S&P 500 benchmark at $34,500 and 13.2% per year. That gap already separates the two narratives before you even read a single income statement. Now pull apart the engine behind those gains. Alphabet delivered 19.6% annual earnings growth over 10 years, meaning almost every dollar of shareholder return came from core profits, with just 1.5 percentage points from multiple expansion and 0.3 percentage points from dividends. Microsoft posted slightly slower 18.2% annual earnings growth, so an extra 6.2 percentage points of its annual gain relied on valuation expansion alongside 1.4 percentage points from dividends. That distinction matters directly to new buyers right now, because multiple expansion rarely repeats on command. Holding either winner also demanded real discipline during the 2022 drawdown, when Microsoft fell 37.2% from peak to trough and Alphabet dropped 44.3% before rebounding. When two compounders grow profits at nearly the same clip, does Microsoft's valuation premium still justify its richer price tag over the next five years?`,
    beats: [
      { id: 'c1_b1', anchorPhrase: 'Over the past decade', visualType: 'backtest_10y_overlay', focusTarget: 'overview', highlightBadge: '10Y $10,000 RACE' },
      { id: 'c1_b2', anchorPhrase: 'Microsoft compounded with reinvested', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_a', highlightBadge: 'MSFT $99,300' },
      { id: 'c1_b3', anchorPhrase: 'Alphabet turned that same', visualType: 'backtest_10y_overlay', focusTarget: 'ticker_b', highlightBadge: 'GOOGL $69,700' },
      { id: 'c1_b4', anchorPhrase: 'crushed the S&P 500', visualType: 'backtest_10y_overlay', focusTarget: 'spy_benchmark', highlightBadge: 'SPY $34,500' },
      { id: 'c1_b5', anchorPhrase: 'Alphabet delivered 19.6% annual', visualType: 'return_attribution', focusTarget: 'attribution', highlightBadge: 'EARNINGS VS MULTIPLE' },
      { id: 'c1_b6', anchorPhrase: 'during the 2022 drawdown', visualType: 'backtest_10y_overlay', focusTarget: 'drawdown', highlightBadge: '-37.2% VS -44.3%' },
      { id: 'c1_b7', anchorPhrase: 'justify its richer price', visualType: 'return_attribution', focusTarget: 'open_loop', highlightBadge: 'NEXT 5 YEARS?' },
    ],
  },
  ch02_business_model: {
    faktIds: ['a.seg.0.share', 'a.seg.1.share', 'a.seg.2.share', 'b.seg.0.share', 'b.seg.1.share', 'b.seg.2.share'],
    text: `To see how those compounding engines operate today, strip away the AI buzzwords and look at how each dollar actually enters the door. Microsoft runs a recurring enterprise tollbooth built around multi-year corporate software contracts, while Alphabet runs a hybrid model combining dominant consumer advertising auctions with fast-scaling cloud subscriptions. On the Microsoft side, Intelligent Cloud represents 43.2% of revenue and grew 21% year-over-year as enterprises migrate mission-critical workloads onto Azure. Productivity and Business Processes contributes 33.4% of revenue with 52.1% operating margins from Office 365 and LinkedIn, giving Microsoft an extraordinarily sticky cash engine. More Personal Computing provides the remaining 23.4% across Windows, Xbox, and devices at 28.4% operating margin. The key filing insight from Microsoft's fiscal 2025 10-K is that commercial remaining performance obligations increased to $298 billion with multi-year enterprise commitments, giving shareholders tangible revenue visibility even before new AI seats renew. Contrast that with Alphabet's revenue engine, which remains heavily anchored in consumer advertising demand. Google Services—spanning Search, YouTube, and Network—generates 86.2% of consolidated revenue and remains a cash-printing auction machine at 39.8% operating margins. Google Cloud makes up 13.3% of sales, while experimental Other Bets accounts for just 0.5%. That heavy reliance on Search creates a real analytical trade-off: on one hand, advertising scales globally with minimal friction, on the other hand, investors constantly debate generative AI search disruption. Yet Alphabet's fiscal 2025 10-K and Q4 call answer part of that skepticism directly: Google Cloud expanded 31% year-over-year and reached a 17.1% operating margin, while AI Overviews in Search already serve over 1.5 billion monthly users and monetize at comparable rates to traditional search. Both ecosystems clearly monetize massive global scale across enterprise and consumer channels, yet their revenue durability rests on very different customer relationships—so whose competitive fortress holds up better when well-funded rivals attack their core profit pools?`,
    beats: [
      { id: 'c2_b1', anchorPhrase: 'strip away the AI', visualType: 'segment_donuts_split', focusTarget: 'split_overview', highlightBadge: 'RECURRING VS HYBRID' },
      { id: 'c2_b2', anchorPhrase: 'On the Microsoft side', visualType: 'segment_donuts_split', focusTarget: 'ticker_a_segments', highlightBadge: 'MSFT 43.2% CLOUD', dimOthers: true },
      { id: 'c2_b3', anchorPhrase: 'Productivity and Business Processes', visualType: 'segment_donuts_split', focusTarget: 'ticker_a_productivity', highlightBadge: '52.1% OP MARGIN' },
      { id: 'c2_b4', anchorPhrase: 'key filing insight from', visualType: 'filing_insight_footer', focusTarget: 'filing_a', highlightBadge: '$298B BACKLOG' },
      { id: 'c2_b5', anchorPhrase: 'Contrast that with Alphabet', visualType: 'segment_donuts_split', focusTarget: 'ticker_b_segments', highlightBadge: '86.2% SERVICES', dimOthers: true },
      { id: 'c2_b6', anchorPhrase: 'Google Cloud makes up', visualType: 'segment_donuts_split', focusTarget: 'ticker_b_cloud', highlightBadge: '+31% CLOUD GROWTH' },
      { id: 'c2_b7', anchorPhrase: 'real analytical trade-off', visualType: 'filing_insight_footer', focusTarget: 'tradeoff', highlightBadge: 'ADS VS CLOUD' },
      { id: 'c2_b8', anchorPhrase: 'answer part of that', visualType: 'filing_insight_footer', focusTarget: 'filing_b', highlightBadge: '17.1% CLOUD MARGIN' },
      { id: 'c2_b9', anchorPhrase: 'whose competitive fortress holds', visualType: 'segment_donuts_split', focusTarget: 'bridge', highlightBadge: 'MOAT TEST' },
    ],
  },
  ch03_moat_edge: {
    faktIds: ['a.moat.score', 'a.moat.pricing_power', 'a.moat.barriers_to_replication', 'a.moat.switching_costs', 'a.moat.market_control', 'b.moat.score', 'b.moat.pricing_power', 'b.moat.barriers_to_replication', 'b.moat.switching_costs', 'b.moat.market_control'],
    text: `Evaluating both competitive moats side by side exposes where these two technology giants collide head-on and where they protect completely different economic turf. On our four-pillar framework, Microsoft earns an average moat score of 9 out of 10, while Alphabet scores 8.5 out of 10—both qualifying as wide-moat franchises, yet built on meaningfully different competitive pillars. In Pricing Power, both earn 9 out of 10: Microsoft captures value through recurring enterprise E5 tier upgrades and Copilot licenses, while Alphabet's automated ad auctions reprice global advertiser demand in real time. In Barriers to Replication, both also earn 9 out of 10 because building global hyperscale cloud networks and proprietary silicon requires tens of billions in annual capital that virtually no challenger can match. Where they separate sharply is Switching Costs. Microsoft achieves a full 10 out of 10 because ripping out Active Directory, Windows, Excel, and Azure infrastructure introduces severe operational disruption for any Fortune 500 chief information officer. Alphabet scores 7 out of 10 on switching costs: consumers can test an alternative search box or AI chatbot in two seconds, even though Android, Chrome, and Google Workspace anchor everyday habits. In Market Control and Network Effects, the advantage flips: Alphabet scores 9 out of 10 for its unmatched search and YouTube attention loop, whereas Microsoft earns 8 out of 10 because Azure competes fiercely against Amazon Web Services and Google Cloud. Here lies the regulatory catch for Alphabet: that search market dominance invites persistent antitrust scrutiny over default distribution agreements and browser placement deals. Still, Microsoft's corporate lock-in and Alphabet's consumer scale are both formidable structural advantages—so do those moats show up equally in revenue growth, profit margins, and cash conversion?`,
    beats: [
      { id: 'c3_b1', anchorPhrase: 'Evaluating both competitive moats', visualType: 'moat_comparison_cards', focusTarget: 'overview', highlightBadge: '9.0 VS 8.5 MOAT' },
      { id: 'c3_b2', anchorPhrase: 'In Pricing Power, both', visualType: 'moat_comparison_cards', focusTarget: 'pricing_power', highlightBadge: '9/10 VS 9/10' },
      { id: 'c3_b3', anchorPhrase: 'In Barriers to Replication', visualType: 'moat_comparison_cards', focusTarget: 'barriers_to_replication', highlightBadge: 'HYPERSCALE WALL' },
      { id: 'c3_b4', anchorPhrase: 'separate sharply is Switching', visualType: 'moat_comparison_cards', focusTarget: 'switching_costs', highlightBadge: '10/10 VS 7/10' },
      { id: 'c3_b5', anchorPhrase: 'In Market Control and', visualType: 'moat_comparison_cards', focusTarget: 'market_control', highlightBadge: '8/10 VS 9/10' },
      { id: 'c3_b6', anchorPhrase: 'regulatory catch for Alphabet', visualType: 'moat_comparison_cards', focusTarget: 'overlap', highlightBadge: 'ANTITRUST RISK' },
      { id: 'c3_b7', anchorPhrase: 'corporate lock-in and Alphabet', visualType: 'moat_comparison_cards', focusTarget: 'quotes', highlightBadge: 'GROUNDED EVIDENCE' },
      { id: 'c3_b8', anchorPhrase: 'show up equally in', visualType: 'moat_comparison_cards', focusTarget: 'bridge', highlightBadge: 'PROFITABILITY NEXT' },
    ],
  },
  ch04_growth_profitability: {
    faktIds: ['a.rev_cagr_5y', 'a.rev_cagr_10y', 'a.eps_cagr_5y', 'a.eps_cagr_10y', 'a.gross_margin', 'a.op_margin', 'a.fcf_conversion', 'a.capex_pct_rev', 'a.capex_yoy', 'a.sbc_pct_rev', 'a.share_cagr', 'b.rev_cagr_5y', 'b.rev_cagr_10y', 'b.eps_cagr_5y', 'b.eps_cagr_10y', 'b.gross_margin', 'b.op_margin', 'b.fcf_conversion', 'b.capex_pct_rev', 'b.capex_yoy', 'b.sbc_pct_rev', 'b.share_cagr'],
    text: `Put both income statements on the exact same scale and the operational contrast becomes crystal clear for long-term shareholders. Over the past five years, Microsoft compounded revenue at 14.2% annually versus Alphabet's 13.9%, nearly a dead heat, though Alphabet retains the higher ten-year sales pace at 16.5% versus Microsoft's 12.8%. Looking ahead, consensus expects 14.8% growth for Microsoft and 14.2% for Alphabet. On the bottom line, Alphabet actually compounded earnings per share faster over five years at 21.8% compared to 17.5% for Microsoft, boosted by disciplined operating leverage and aggressive share repurchases. That margin story deserves closer inspection for shareholders. Microsoft delivers a 69.4% gross margin and a towering 44.6% operating margin, turning nearly 45 cents of every revenue dollar into operating profit before taxes, with a 35.8% net margin. Alphabet posts a 58.2% gross margin, a 32.1% operating margin, and a 28.6% net margin, reflecting higher traffic acquisition costs and content outlays on YouTube. On pure income-statement efficiency, Microsoft takes the clear lead. Yet the cash-flow audit reveals an important nuance that every AI investor must watch closely. Microsoft converted 84% of net income into free cash flow with a 28.4% free cash flow margin, while Alphabet converted 76.2% at a 21.8% margin. Why did both cash conversion ratios sit below 100%? Because both hyperscalers are in the middle of an unprecedented capital spending wave. Microsoft lifted capital expenditures 44% year-over-year to $88.2 billion, consuming 26.8% of revenue, while Alphabet jumped capital expenditures 56% to $75 billion, or 21.4% of sales. That spending surge creates a genuine trade-off: it builds enduring AI capacity today, yet it weighs on near-term free cash flow and lifts future depreciation charges on the income statement. Meanwhile, stock-based compensation tells a subtle dilution story. Alphabet's stock-based compensation equals 6.4% of revenue versus Microsoft's leaner 4.3%, yet Alphabet still shrinks its share count by 1.8% per year through massive buybacks compared to Microsoft's 0.6% annual reduction. Those cash margins look formidable on paper, so which management team actually earns a higher return on every incremental dollar reinvested?`,
    beats: [
      { id: 'c4_b1', anchorPhrase: 'Put both income statements', visualType: 'growth_cagr_parallel', focusTarget: 'rev_cagr', highlightBadge: '14.2% VS 13.9% REV' },
      { id: 'c4_b2', anchorPhrase: 'compounded earnings per share', visualType: 'growth_cagr_parallel', focusTarget: 'eps_cagr', highlightBadge: '17.5% VS 21.8% EPS' },
      { id: 'c4_b3', anchorPhrase: 'Microsoft delivers a 69.4%', visualType: 'margins_fcf_parallel', focusTarget: 'margins', highlightBadge: '44.6% VS 32.1% OPM' },
      { id: 'c4_b4', anchorPhrase: 'Alphabet posts a 58.2%', visualType: 'margins_fcf_parallel', focusTarget: 'net_fcf_margins', highlightBadge: 'TRAFFIC & CLOUD MIX' },
      { id: 'c4_b5', anchorPhrase: 'cash-flow audit reveals', visualType: 'margins_fcf_parallel', focusTarget: 'fcf_conversion', highlightBadge: '84% VS 76.2% FCF CONV' },
      { id: 'c4_b6', anchorPhrase: 'Microsoft lifted capital expenditures', visualType: 'forensic_quality_check', focusTarget: 'capex_surge', highlightBadge: '+44% VS +56% CAPEX' },
      { id: 'c4_b7', anchorPhrase: 'creates a genuine trade-off', visualType: 'forensic_quality_check', focusTarget: 'depreciation_tradeoff', highlightBadge: 'CAPEX VS FCF' },
      { id: 'c4_b8', anchorPhrase: 'stock-based compensation tells', visualType: 'forensic_quality_check', focusTarget: 'sbc_dilution', highlightBadge: '-0.6% VS -1.8% SHARES' },
      { id: 'c4_b9', anchorPhrase: 'higher return on every', visualType: 'margins_fcf_parallel', focusTarget: 'bridge', highlightBadge: 'ROIC CHECK NEXT' },
    ],
  },
  ch05_capital_balance: {
    faktIds: ['a.roic', 'a.wacc', 'a.value_spread', 'a.total_debt', 'a.cash', 'a.net_debt', 'a.buybacks', 'a.dividends_paid', 'a.div_yield', 'b.roic', 'b.wacc', 'b.value_spread', 'b.total_debt', 'b.cash', 'b.net_debt', 'b.buybacks', 'b.dividends_paid', 'b.div_yield'],
    text: `Moving from income statements to capital efficiency uncovers a surprising twist for quality-focused investors. Both businesses generate elite returns on invested capital far above their cost of capital, meaning every retained dollar compounds intrinsic value rapidly. Microsoft achieves a 26.8% ROIC against an 8.2% WACC, producing a +18.6 percentage point value spread. Alphabet actually edges ahead slightly at 28.9% ROIC against an 8.5% WACC, generating a +20.4 percentage point value spread thanks to minimal goodwill on its balance sheet and rising Cloud profitability. Turning to balance sheet safety, neither company carries financial distress risk, keeping our leverage check brief and decisive. Microsoft holds $79.7 billion in cash against $61.2 billion in total debt, sitting on $18.5 billion of net cash, while Alphabet boasts an even larger fortress with $95.6 billion in cash versus just $13.2 billion in debt for $82.4 billion of net cash. Both easily clear any liquidity stress test, freeing management to return excess cash aggressively. Here their capital allocation philosophies diverge meaningfully for shareholders. Microsoft balances reinvestment with $22.9 billion in annual dividends—a 0.78% yield—alongside $18.4 billion in share repurchases. Alphabet returns capital almost exclusively through $62 billion in annual share buybacks, complemented by a newer $7.4 billion dividend yielding 0.43%. In practical ownership terms, Microsoft pays you a steadier cash dividend while shrinking shares modestly, whereas Alphabet retires stock at nearly triple the dollar pace, boosting per-share earnings growth automatically. Both franchises deploy capital at nearly 30% returns on a fortress balance sheet—so is the market already charging a steep premium for one while discounting the other?`,
    beats: [
      { id: 'c5_b1', anchorPhrase: 'Moving from income statements', visualType: 'roic_wacc_panels', focusTarget: 'roic_overview', highlightBadge: 'ELITE VALUE SPREADS' },
      { id: 'c5_b2', anchorPhrase: 'Microsoft achieves a 26.8%', visualType: 'roic_wacc_panels', focusTarget: 'roic_a', highlightBadge: 'MSFT +18.6 PP SPREAD' },
      { id: 'c5_b3', anchorPhrase: 'Alphabet actually edges ahead', visualType: 'roic_wacc_panels', focusTarget: 'roic_b', highlightBadge: 'GOOGL +20.4 PP SPREAD' },
      { id: 'c5_b4', anchorPhrase: 'Turning to balance sheet', visualType: 'balance_capital_split', focusTarget: 'leverage', highlightBadge: 'FORTRESS NET CASH' },
      { id: 'c5_b5', anchorPhrase: 'capital allocation philosophies diverge', visualType: 'balance_capital_split', focusTarget: 'allocation', highlightBadge: 'DIVIDENDS VS BUYBACKS' },
      { id: 'c5_b6', anchorPhrase: 'Alphabet retires stock at', visualType: 'balance_capital_split', focusTarget: 'buybacks_b', highlightBadge: '$62B BUYBACKS' },
      { id: 'c5_b7', anchorPhrase: 'charging a steep premium', visualType: 'roic_wacc_panels', focusTarget: 'bridge', highlightBadge: 'VALUATION CHECK' },
    ],
  },
  ch06_valuation_corridor: {
    faktIds: ['a.fwd_pe', 'a.fwd_pe_10y_med', 'a.fwd_pe_delta', 'a.ev_ebitda', 'a.ev_ebitda_10y_med', 'a.ev_ebitda_delta', 'a.implied_5y_base', 'a.implied_5y_bull', 'a.implied_exit_low', 'a.implied_exit_high', 'b.fwd_pe', 'b.fwd_pe_10y_med', 'b.fwd_pe_delta', 'b.ev_ebitda', 'b.ev_ebitda_10y_med', 'b.ev_ebitda_delta', 'b.implied_5y_base', 'b.implied_5y_bull', 'b.implied_exit_low', 'b.implied_exit_high'],
    text: `Valuation is where this head-to-head duel breaks wide open for patient buyers. Stacking both valuation corridors vertically against each company's own ten-year historical median reveals two completely opposite pricing regimes. Microsoft trades at 31.2x forward earnings compared to its ten-year median of 28.5x, sitting at a +9.5% premium. On EV/EBITDA, Microsoft stands at 20.8x versus a 19.2x historical median, an +8.3% premium. Investors are paying top-quartile multiples for Microsoft's predictability, leaving a thinner margin of safety if cloud growth cools down. Alphabet trades in the opposite zone. At 20.8x forward earnings against its 23.6x ten-year median, Alphabet sits at an 11.9% discount to its own history, and on EV/EBITDA it trades at 15.2x versus a 16.4x median, a 7.3% discount. That wide valuation gap on forward earnings translates directly into our deterministic five-year return corridor. Starting from Microsoft's 31.2x forward multiple, assuming consensus growth moderates slightly in our base case and the exit multiple mean-reverts toward 28.3x, Microsoft's implied five-year return lands at 11.2% annually, rising to 16.8% per year in a bull scenario holding 32.8x. Alphabet starts from a far lower 20.8x base. Even if its exit multiple remains conservative at 20.8x in the base case and re-rates toward 24.6x in the bull case, Alphabet's implied five-year total return spans 12.5% to 18.5% annually. That valuation math shows why lower starting expectations matter just as much as business quality when compounding shareholder capital over a full market cycle—so how do all five pillars add up on our final 100-point scorecard?`,
    beats: [
      { id: 'c6_b1', anchorPhrase: 'Valuation is where this', visualType: 'valuation_corridor_stacked', focusTarget: 'forward_pe', highlightBadge: '31.2X VS 20.8X P/E' },
      { id: 'c6_b2', anchorPhrase: 'Microsoft trades at 31.2x', visualType: 'valuation_corridor_stacked', focusTarget: 'forward_pe_a', highlightBadge: '+9.5% VS 10Y MEDIAN' },
      { id: 'c6_b3', anchorPhrase: 'On EV/EBITDA, Microsoft', visualType: 'valuation_corridor_stacked', focusTarget: 'ev_ebitda', highlightBadge: '20.8X VS 15.2X EV/EBITDA' },
      { id: 'c6_b4', anchorPhrase: 'Alphabet trades in the', visualType: 'valuation_corridor_stacked', focusTarget: 'ev_ebitda_b', highlightBadge: '-11.9% DISCOUNT' },
      { id: 'c6_b5', anchorPhrase: 'deterministic five-year return', visualType: 'implied_cagr_5y', focusTarget: 'implied_a', highlightBadge: 'MSFT 11.2%–16.8% CAGR' },
      { id: 'c6_b6', anchorPhrase: 'Alphabet starts from a', visualType: 'implied_cagr_5y', focusTarget: 'implied_b', highlightBadge: 'GOOGL 12.5%–18.5% CAGR' },
      { id: 'c6_b7', anchorPhrase: 'add up on our', visualType: 'implied_cagr_5y', focusTarget: 'spread', highlightBadge: 'FINAL SCORECARD' },
    ],
  },
  ch07_scorecard_verdict: {
    faktIds: ['a.scorecard.total', 'a.scorecard.moat', 'a.scorecard.growth', 'a.scorecard.profitability', 'a.scorecard.capital', 'a.scorecard.valuation', 'b.scorecard.total', 'b.scorecard.moat', 'b.scorecard.growth', 'b.scorecard.profitability', 'b.scorecard.capital', 'b.scorecard.valuation', 'cmp.scorecard_delta'],
    text: `When all five deterministic categories are tallied across our 100-point scorecard, these two compounders finish in an exact dead heat—yet for completely different reasons. On Economic Moat and Pricing Power, Microsoft edges ahead 18 out of 20 versus Alphabet's 16 out of 20 on stronger switching costs and gross margins. In Growth Durability, Alphabet takes 17 out of 20 while Microsoft sits closely behind at 16 out of 20. In Profitability and Cash Conversion, Microsoft wins convincingly at 14 out of 20 versus Alphabet's 9 out of 20 on superior operating margins. In Capital Efficiency and Balance Sheet, both shine, with Alphabet earning 19 out of 20 against Microsoft's 17 out of 20 due to faster share-count shrinkage and a wider value spread. Finally, Valuation and the Five-Year Return Corridor balances the ledger cleanly: Alphabet captures 16 out of 20 while Microsoft scores 12 out of 20 due to its historical premium. That puts the final tally at an even 77 out of 100 for Microsoft and 77 out of 100 for Alphabet. Rather than forcing one universal winner, align the pick with your thesis. Choose Microsoft if you prioritize enterprise switching costs, recurring backlog visibility, and lower regulatory friction, keeping the thesis intact while Intelligent Cloud grows above 15% and operating margin holds above 42%, and reviewing the position if operating margin drops below 38% or Azure slows below 12% for two quarters. Choose Alphabet if you want a discounted entry multiple, faster buyback accretion, and Cloud margin upside, watching that Cloud operating margin stays above 15% with intact Search monetization, and exiting if Search share erodes sharply or Cloud margin stalls below 12%. For transparency, I currently hold Microsoft shares and do not own Alphabet shares at recording; treat these numbers as independent research input rather than personal investment advice.`,
    beats: [
      { id: 'c7_b1', anchorPhrase: 'tallied across our 100-point', visualType: 'dual_scorecard_table', focusTarget: 'categories', highlightBadge: '5-PILLAR SCORECARD' },
      { id: 'c7_b2', anchorPhrase: 'Profitability and Cash Conversion', visualType: 'dual_scorecard_table', focusTarget: 'profit_capital', highlightBadge: 'MSFT OP MARGIN EDGE' },
      { id: 'c7_b3', anchorPhrase: 'balances the ledger cleanly', visualType: 'dual_scorecard_table', focusTarget: 'valuation_tiebreak', highlightBadge: 'GOOGL VALUATION EDGE' },
      { id: 'c7_b4', anchorPhrase: 'puts the final tally', visualType: 'dual_scorecard_table', focusTarget: 'total_score', highlightBadge: '77 VS 77 / 100' },
      { id: 'c7_b5', anchorPhrase: 'Choose Microsoft if you', visualType: 'investor_fit_guardrails', focusTarget: 'choose_a', highlightBadge: 'CHOOSE MSFT IF…' },
      { id: 'c7_b6', anchorPhrase: 'Choose Alphabet if you', visualType: 'investor_fit_guardrails', focusTarget: 'choose_b', highlightBadge: 'CHOOSE GOOGL IF…' },
      { id: 'c7_b7', anchorPhrase: 'For transparency, I currently', visualType: 'investor_fit_guardrails', focusTarget: 'guardrails', highlightBadge: 'THESIS GUARDRAILS' },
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
  backgroundMusicSrc: 'youtube-music/brain-trust.mp3',
  openLoopQuestion: "Does Microsoft's valuation premium still justify its richer price tag over the next five years?",
  wiedergabeTempo: DUEL_STANDARD_TEMPO,
  comparison: DEMO_COMPARISON,
  chapters,
  youtubeChapters: berechneDuelYoutubeChapters(chapters, DUEL_STANDARD_TEMPO),
  youtubeMeta: {
    title: 'Microsoft (MSFT) vs Alphabet (GOOGL): Which Stock Wins Today?',
    titleOptions: [
      'Microsoft (MSFT) vs Alphabet (GOOGL): Which Stock Wins Today?',
      'MSFT vs GOOGL: Why Valuation Tilts the 5-Year Return Corridor',
      'MSFT vs GOOGL Stock Duel: 10-Year Returns, Moat & 100-Point Scorecard',
    ],
    description: '',
    pinnedComment: 'MSFT vs. GOOGL — would you rather own Microsoft’s enterprise switching costs or Alphabet’s valuation discount?',
    tags: ['MSFT vs GOOGL', 'Microsoft vs Alphabet', 'stock duel', 'fundamental investing'],
    privacy: 'private',
  },
}

DEFAULT_DUEL_PLAN.youtubeMeta.description = aktualisiereDuelBeschreibung(DEFAULT_DUEL_PLAN)
