/**
 * Demo-Plan für Remotion Studio & Vorschau-Fallback von „Top 5 Buy Zone“.
 */
import {
  baueLeerenTop5Plan,
  computeDrawdownSeries,
  recalculateAndGroundTop5,
} from '../../lib/youtube/top5/top5-math'
import type { Top5StockData, Top5VideoPlan } from '../../lib/youtube/top5/top5-types'

function mockPriceSeries(start: number, peak: number, end: number) {
  const pts: { date: string; close: number }[] = []
  for (let i = 0; i < 40; i++) {
    const t = i / 39
    const close = t < 0.45 ? start + (peak - start) * (t / 0.45) : peak - (peak - end) * ((t - 0.45) / 0.55)
    pts.push({ date: `2026-${String(Math.min(12, Math.floor(i / 3.3) + 1)).padStart(2, '0')}-15`, close })
  }
  return computeDrawdownSeries(pts)
}

function makeStock(
  rank: 5 | 4 | 3 | 2 | 1,
  ticker: string,
  companyName: string,
  brandColor: string,
  sector: string,
  moatVisualVariant: Top5StockData['moatVisualVariant'],
  openingAngle: Top5StockData['openingAngle'],
  pStart: number,
  pPeak: number,
  pEnd: number,
  moatScore: number,
  roic: number,
  opm: number,
  fcfm: number,
  mult: number,
  median: number,
  cagr: number,
  status: Top5StockData['valuation']['buyZoneStatus'],
): Top5StockData {
  const dd = mockPriceSeries(pStart, pPeak, pEnd)
  const valSeries = Array.from({ length: 10 }, (_, idx) => ({
    year: 2017 + idx,
    value: Math.round((median + Math.sin(idx) * 3.5) * 10) / 10,
  }))
  return {
    rank,
    ticker,
    companyName,
    brandColor,
    currency: 'USD',
    sector,
    industry: sector,
    currentPrice: dd.currentPrice,
    high52w: dd.high52w,
    drawdownPct: dd.drawdownPct,
    peakDate: dd.peakDate,
    marketCapUsdM: 450_000,
    logoUrl: null,
    owned: rank === 1 || rank === 3,
    userNote: '',
    moatVisualVariant,
    openingAngle,
    priceSeries1y: dd.series,
    bearCaseSummary: `Market caution around near-term capex intensity and slower enterprise spending pushed ${ticker} ${Math.abs(dd.drawdownPct).toFixed(1)}% below its 52-week peak.`,
    moatScore,
    moatVerdict: 'Wide',
    moatPillars: [
      { id: 'pricing_power', label: 'Pricing Power', score: 9.0, note: `${opm}% operating margin` },
      { id: 'barriers_to_replication', label: 'Barriers to Entry', score: 9.2, note: 'High capital & scale moat' },
      { id: 'switching_costs', label: 'Switching Costs', score: 8.8, note: `${roic}% ROIC efficiency` },
      { id: 'market_control', label: 'Market Position', score: 8.9, note: 'Category leader' },
    ],
    moatArguments: [
      `Deeply embedded customer workflows drive recurring high-margin revenue across cycles.`,
      `Industry-leading ${roic}% return on invested capital funds reinvestment without excessive leverage.`,
      `Global scale creates durable pricing power and strong free cash flow conversion (${fcfm}%).`,
    ],
    keyRisk: 'Regulatory scrutiny or margin compression from aggressive competitive reinvestment.',
    secEvidenceQuote: `${companyName} delivered record recurring cash flows despite macro volatility.`,
    sourceLabel: `${ticker} Fundamental Audit`,
    revCagr5yPct: 12.4,
    roicPct: roic,
    waccPct: 8.5,
    grossMarginPct: Math.min(90, opm + 24),
    operatingMarginPct: opm,
    fcfMarginPct: fcfm,
    netDebtToEbitda: 0.4,
    annualSeries: [2021, 2022, 2023, 2024, 2025].map((year, i) => ({
      year,
      revenueUsdM: Math.round(40_000 * Math.pow(1.12, i)),
      operatingMarginPct: opm - 2 + i * 0.5,
      fcfMarginPct: fcfm - 1.5 + i * 0.4,
      roicPct: roic - 2 + i * 0.5,
      isEstimate: false,
    })),
    valuation: {
      metricLabel: 'Forward P/E',
      current: mult,
      tenYearMedian: median,
      p25: Math.round((median * 0.85) * 10) / 10,
      p75: Math.round((median * 1.15) * 10) / 10,
      deltaVsMedianPct: Math.round(((mult - median) / median) * 1000) / 10,
      fcfYieldPct: 3.4,
      implied5yBaseCagrPct: cagr,
      implied5yBullCagrPct: cagr + 4.2,
      buyZoneStatus: status,
      series: valSeries,
    },
  }
}

const DEMO_COMPARISON = recalculateAndGroundTop5({
  schemaVersion: 1,
  loadedAt: '2026-12-25T12:00:00Z',
  themeNote: 'Quality Compounders Pullback Audit',
  warnings: [],
  stocks: [
    makeStock(5, 'V', 'Visa', '#3B82F6', 'Financials', 'margin_power', 'metric_contrast', 270, 315, 275, 9.1, 38, 67, 56, 25.4, 29.0, 12.1, 'Buy Zone'),
    makeStock(4, 'SPGI', 'S&P Global', '#E11D48', 'Financials', 'moat_pillars', 'market_fear', 460, 540, 468, 9.0, 18, 48, 38, 28.2, 31.5, 11.8, 'Buy Zone'),
    makeStock(3, 'AMZN', 'Amazon', '#FF9900', 'Technology', 'revenue_scale', 'historical_parallel', 190, 240, 198, 8.7, 17, 12, 9, 26.5, 36.0, 14.5, 'Buy Zone'),
    makeStock(2, 'ASML', 'ASML Holding', '#38BDF8', 'Semiconductors', 'fcf_compounding', 'valuation_gap', 780, 1080, 742, 9.5, 34, 32, 28, 26.0, 33.2, 15.8, 'Deep Value'),
    makeStock(1, 'MSFT', 'Microsoft', '#00A4EF', 'Technology', 'roic_wacc', 'drawdown_shock', 410, 485, 392, 9.4, 29, 45, 32, 25.8, 31.0, 14.9, 'Deep Value'),
  ],
})

export const DEFAULT_TOP5_PLAN: Top5VideoPlan = baueLeerenTop5Plan(DEMO_COMPARISON, 'demo-top5')
