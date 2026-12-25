/**
 * Deterministische Unit-Tests für das „Top 5 Buy Zone“-Format (YPP-Schutz, Anti-Repetition,
 * Drawdown/Valuation-Mathematik & Remotion-Timeline).
 * Aufruf: npm run test:top5
 */
import assert from 'node:assert/strict'
import {
  assignDiverseVariants,
  computeDrawdownSeries,
  computeTop5Valuation,
} from '@/lib/youtube/top5/top5-math'
import { computeTop5YoutubeChapters } from '@/lib/youtube/top5/top5-packaging'
import { pruefeTop5VideoPlan } from '@/lib/youtube/top5/top5-validator'
import { DEFAULT_TOP5_PLAN } from '@/remotion/top5/demo-top5-plan'
import { computeTop5Timeline } from '@/remotion/top5/top5-timeline'

function run(name: string, fn: () => void): void {
  fn()
  console.log(`  PASS  ${name}`)
}

console.log('Running Top 5 Buy Zone unit tests...')

run('computeDrawdownSeries calculates exact 52W high and drawdown %', () => {
  const res = computeDrawdownSeries([
    { date: '2026-01-01', close: 100 },
    { date: '2026-06-01', close: 200 },
    { date: '2026-12-01', close: 160 },
  ])
  assert.equal(res.high52w, 200)
  assert.equal(res.currentPrice, 160)
  assert.equal(res.drawdownPct, -20)
  assert.equal(res.peakDate, '2026-06-01')
})

run('computeTop5Valuation classifies Deep Value & Buy Zone deterministically', () => {
  const dv = computeTop5Valuation({
    metricLabel: 'Forward P/E',
    current: 22,
    series: [26, 28, 30, 31, 32, 33, 30, 29].map((v, i) => ({ year: 2018 + i, value: v })),
    fcfYieldPct: 4.1,
    growthCagrPct: 14,
  })
  assert.equal(dv.buyZoneStatus, 'Deep Value')
  assert.ok((dv.deltaVsMedianPct ?? 0) < -20)
  assert.ok((dv.implied5yBaseCagrPct ?? 0) > 14)

  const watch = computeTop5Valuation({
    metricLabel: 'Forward P/E',
    current: 40,
    series: [25, 26, 27, 28, 29, 30].map((v, i) => ({ year: 2019 + i, value: v })),
    fcfYieldPct: 1.5,
    growthCagrPct: 6,
  })
  assert.equal(watch.buyZoneStatus, 'Watchlist')
})

run('assignDiverseVariants guarantees 5 unique visual lenses & 5 unique opening angles', () => {
  const cloned = DEFAULT_TOP5_PLAN.comparison.stocks.map((s) => ({
    ...s,
    moatVisualVariant: 'moat_pillars' as const,
    openingAngle: 'drawdown_shock' as const,
  }))
  const assigned = assignDiverseVariants(cloned)
  assert.equal(new Set(assigned.map((s) => s.moatVisualVariant)).size, 5)
  assert.equal(new Set(assigned.map((s) => s.openingAngle)).size, 5)
})

run('pruefeTop5VideoPlan blocks clickbait advice and repeated openers (YPP guardrails)', () => {
  const badPlan = {
    ...DEFAULT_TOP5_PLAN,
    chapters: DEFAULT_TOP5_PLAN.chapters.map((c) => {
      if (c.id === 'ch02_stock5') {
        return { ...c, scriptText: 'Next up at number five is Visa which offers guaranteed returns and easy 10x upside.' }
      }
      if (c.id === 'ch03_stock4') {
        return { ...c, scriptText: 'Next up at number four is S&P Global with strong durable margins.' }
      }
      return { ...c, scriptText: 'Clean English institutional analysis explaining business fundamentals and valuation.' }
    }),
  }
  const res = pruefeTop5VideoPlan(badPlan)
  assert.equal(res.ok, false)
  assert.ok(res.errors.some((e) => /guaranteed/i.test(e)))
  assert.ok(res.errors.some((e) => /easy 10x/i.test(e)))
  assert.ok(res.errors.some((e) => /YPP-Repetition/i.test(e)))

  // Clean plan passes
  const goodOpeners = [
    'Five wide-moat businesses just pulled back into interesting territory, and one sits near a decade floor.',
    'Starting with payment networks, Visa trades below its historical multiple despite steady volume.',
    'Credit ratings remain one of the hardest businesses to replicate globally, which defines S&P Global.',
    'Few companies reinvest cash flow at Amazon scale while expanding cloud profitability.',
    'Lithography scarcity gives ASML a unique technological toll booth across leading-edge chips.',
    'At the top of this countdown sits Microsoft, pairing enterprise switching costs with capital discipline.',
    'Stepping back to compare all five side by side highlights distinct risk-reward tradeoffs. Educational only.',
  ]
  const cleanPlan = {
    ...DEFAULT_TOP5_PLAN,
    chapters: DEFAULT_TOP5_PLAN.chapters.map((c, idx) => ({ ...c, scriptText: goodOpeners[idx]! })),
  }
  const cleanRes = pruefeTop5VideoPlan(cleanPlan)
  assert.equal(cleanRes.ok, true, `Expected clean plan ok, got errors: ${cleanRes.errors.join('; ')}`)
})

run('computeTop5Timeline starts hook at frame 0 (no bumper) and generates 7 chapter timestamps', () => {
  const tl = computeTop5Timeline(DEFAULT_TOP5_PLAN)
  assert.equal(tl.chapters.length, 7)
  assert.equal(tl.chapters[0]!.bumperDurationInFrames, 0)
  assert.equal(tl.chapters[0]!.from, 0)
  assert.ok(tl.chapters[1]!.bumperDurationInFrames > 0)
  assert.equal(tl.disclaimerOutro.durationInFrames, 90)
  assert.ok(tl.silentBanner.durationInFrames > 0)

  const ytChapters = computeTop5YoutubeChapters(DEFAULT_TOP5_PLAN)
  assert.equal(ytChapters.length, 7)
  assert.equal(ytChapters[0]!.timestamp, '00:00')
})

console.log('\nAll Top 5 Buy Zone unit tests passed!')
