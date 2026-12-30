/**
 * Deterministische Unit-Tests für das „Top 5 Buy Zone“-Format (YPP-Schutz, Anti-Repetition,
 * Drawdown/Valuation-Mathematik & Remotion-Timeline).
 * Aufruf: npm run test:top5
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  klingtNachDeutsch,
  sanitiereVideoTextEnglisch,
  sektorEnglischSicher,
} from '@/lib/youtube/longform/longform-en'
import {
  assignDiverseVariants,
  computeDrawdownSeries,
  computeTop5Valuation,
} from '@/lib/youtube/top5/top5-math'
import { computeTop5YoutubeChapters } from '@/lib/youtube/top5/top5-packaging'
import {
  activeStockSubActAt,
  computeTop5ComparisonSync,
  computeTop5HookSync,
  computeTop5StockSceneSync,
} from '@/lib/youtube/top5/top5-scene-sync'
import {
  bereinigeKonkateniertesMp3,
  verbindeMp3ChunksSauber,
  zaehleMp3MetaFrames,
} from '@/lib/youtube/mp3-concat'
import { pruefeTop5Kapitel, pruefeTop5VideoPlan } from '@/lib/youtube/top5/top5-validator'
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

run('computeTop5HookSync detects spoken stock mentions and #1 mystery tease', () => {
  const stocks = DEFAULT_TOP5_PLAN.comparison.stocks
  const words = [
    'Market', 'volatility', 'pushed', 'five', 'businesses', 'down', 'sharply.',
    'Today', 'we', 'cover', 'Visa', 'and', 'S&P', 'Global', 'before', 'revealing',
    'our', 'top-ranked', 'company', 'trading', 'nearly', 'in', 'half.',
  ].map((text, idx) => ({ text, startMs: idx * 500, endMs: idx * 500 + 450 }))

  const sync = computeTop5HookSync({
    scriptText: words.map((w) => w.text).join(' '),
    wordTimings: words,
    stocks,
    durationInFrames: 420,
    tempo: 1,
  })
  assert.ok(sync.cardSpotlights.length >= 1, 'Expected at least 1 spoken stock spotlight')
  assert.ok(sync.mysteryFrom >= 180, `Expected mystery tease late in hook, got ${sync.mysteryFrom}`)
})

run('computeTop5StockSceneSync prevents spoilers and detects SEC segment & risk cues', () => {
  const baseStock = DEFAULT_TOP5_PLAN.comparison.stocks.find((s) => s.rank === 5)!
  const stockWithSegs = {
    ...baseStock,
    verifiedSecKpis: {
      asOfPeriod: 'FY2025',
      asOfDate: '2025-12-31',
      verifiedPct: 95,
      filingsCountLabel: '10-K',
      segments: [
        { name: 'Google Services', revenueUsdM: 280000, sharePct: 85.1, operatingMarginPct: 40.7, marginDeltaPp: 1.2, yoyGrowthPct: 12.4, filing: '10-K' },
        { name: 'Google Cloud', revenueUsdM: 48000, sharePct: 14.6, operatingMarginPct: 23.7, marginDeltaPp: 4.1, yoyGrowthPct: 35.8, filing: '10-K' },
      ],
      operationalKpis: [],
      corporateMargins: [],
    },
  }
  const beats = [
    { id: 'b1', anchorPhrase: 'down', visualType: 'drawdown_bear_case' as const, localFrom: 0, localTo: 400, sfxType: null },
    { id: 'b2', anchorPhrase: 'moat', visualType: 'moat_deep_dive' as const, localFrom: 400, localTo: 1300, sfxType: 'whoosh' as const },
    { id: 'b3', anchorPhrase: 'valuation', visualType: 'valuation_buy_zone' as const, localFrom: 1300, localTo: 1800, sfxType: 'soft-pop' as const },
    { id: 'b4', anchorPhrase: 'summary', visualType: 'verdict_bridge' as const, localFrom: 1800, localTo: 2000, sfxType: 'whoosh' as const },
  ]
  const wordTimings = [
    { text: 'Market', startMs: 2000, endMs: 2400 },
    { text: 'caution', startMs: 3000, endMs: 3400 },
    { text: 'moat', startMs: 14000, endMs: 14500 },
    { text: 'Google', startMs: 18000, endMs: 18400 },
    { text: 'Services', startMs: 18500, endMs: 19000 },
    { text: 'Google', startMs: 25000, endMs: 25400 },
    { text: 'Cloud', startMs: 25500, endMs: 26000 },
    { text: 'key', startMs: 36000, endMs: 36300 },
    { text: 'risk', startMs: 36400, endMs: 36800 },
    { text: 'fair', startMs: 49000, endMs: 49400 },
    { text: 'value', startMs: 49500, endMs: 50000 },
  ]
  const sync = computeTop5StockSceneSync({
    scriptText: wordTimings.map((w) => w.text).join(' '),
    wordTimings,
    stock: stockWithSegs,
    beats,
    durationInFrames: 2000,
    tempo: 1,
  })
  assert.ok(sync.moatUnlockFrame >= 400 && sync.moatUnlockFrame <= 625, 'Moat must unlock strictly inside Beat 2')
  assert.ok(sync.buyZoneUnlockFrame >= 1300 && sync.buyZoneUnlockFrame <= 1700, 'Buy Zone must unlock strictly inside Beat 3')
  assert.ok(sync.segmentSpotlight != null && sync.segmentSpotlight.items.length === 2, 'Expected 2 SEC segment spotlights')
  assert.ok(sync.riskCueFrame >= 868 && sync.riskCueFrame < 1300, 'Risk cue must land in second half of Beat 2')
})

run('computeTop5ComparisonSync detects disclosure, crown and watchlist CTA cues', () => {
  const words = [
    'Comparing', 'all', 'five', 'stocks.',
    'Visa', 'leads', 'payments.',
    'Our', 'number', 'one', 'stands', 'out.',
    'For', 'full', 'portfolio', 'transparency', 'we', 'hold', 'positions.',
    'Which', 'tops', 'your', 'watchlist', 'in', 'the', 'comments?',
  ].map((text, idx) => ({ text, startMs: idx * 1000, endMs: idx * 1000 + 800 }))

  const sync = computeTop5ComparisonSync({
    scriptText: words.map((w) => w.text).join(' '),
    wordTimings: words,
    stocks: DEFAULT_TOP5_PLAN.comparison.stocks,
    durationInFrames: 850,
    tempo: 1,
  })
  assert.ok(sync.disclosureFrame > sync.topPickFrame, 'Disclosure must come after top pick cue')
  assert.ok(sync.ctaFrame > sync.disclosureFrame, 'CTA must come after disclosure cue')
  assert.ok(sync.rowHighlights.length >= 1, 'Expected row highlight windows')
  assert.ok(
    sync.rowHighlights.every((w) => w.label.trim().length > 0),
    'Every comparison highlight window must carry a descriptive label',
  )
})

run('activeStockSubActAt switches cleanly across multi-act Beat 1-4 stages (with and without SEC KPIs)', () => {
  const baseStock = DEFAULT_TOP5_PLAN.comparison.stocks.find((s) => s.rank === 5)!
  const beats = [
    { id: 'b1', anchorPhrase: 'down', visualType: 'drawdown_bear_case' as const, localFrom: 0, localTo: 400, sfxType: null },
    { id: 'b2', anchorPhrase: 'moat', visualType: 'moat_deep_dive' as const, localFrom: 400, localTo: 1600, sfxType: 'whoosh' as const },
    { id: 'b3', anchorPhrase: 'valuation', visualType: 'valuation_buy_zone' as const, localFrom: 1600, localTo: 2100, sfxType: 'soft-pop' as const },
    { id: 'b4', anchorPhrase: 'summary', visualType: 'verdict_bridge' as const, localFrom: 2100, localTo: 2400, sfxType: 'whoosh' as const },
  ]
  const stockWithSegsAndKpis = {
    ...baseStock,
    verifiedSecKpis: {
      asOfPeriod: 'FY2025',
      asOfDate: '2025-12-31',
      verifiedPct: 95,
      filingsCountLabel: '10-K',
      segments: [
        { name: 'Land Management', revenueUsdM: 250, sharePct: 30.7, operatingMarginPct: 80.4, marginDeltaPp: 1.0, yoyGrowthPct: 11.3, filing: '10-K' },
        { name: 'Water Service', revenueUsdM: 180, sharePct: 19.3, operatingMarginPct: 64.3, marginDeltaPp: 2.0, yoyGrowthPct: 16.0, filing: '10-K' },
      ],
      operationalKpis: [
        {
          id: 'oil_vol',
          name: 'Oil Royalty Production',
          latestValueText: '4,936 MBbl',
          latestPeriod: 'FY2025',
          ttmValueText: null,
          yoyPct: 19.9,
          yoyDeltaPp: null,
          cagr3yPct: null,
          cagr5yPct: null,
          filing: '10-K',
          quote: null,
        },
      ],
      corporateMargins: [],
    },
  }
  const wordTimings = [
    { text: 'Market', startMs: 2000, endMs: 2400 },
    { text: 'caution', startMs: 6000, endMs: 6400 },
    { text: 'moat', startMs: 14000, endMs: 14500 },
    { text: 'Land', startMs: 21000, endMs: 21400 },
    { text: 'Management', startMs: 21500, endMs: 22000 },
    { text: 'barrels', startMs: 31000, endMs: 31500 },
    { text: 'Water', startMs: 35000, endMs: 35400 },
    { text: 'key', startMs: 44000, endMs: 44400 },
    { text: 'risk', startMs: 44500, endMs: 44900 },
    { text: 'fair', startMs: 61000, endMs: 61400 },
    { text: 'value', startMs: 61500, endMs: 62000 },
    { text: 'let', startMs: 75000, endMs: 75300 },
    { text: 'us', startMs: 75400, endMs: 75600 },
    { text: 'compare', startMs: 75700, endMs: 76100 },
  ]
  const syncA = computeTop5StockSceneSync({
    scriptText: wordTimings.map((w) => w.text).join(' '),
    wordTimings,
    stock: stockWithSegsAndKpis,
    beats,
    durationInFrames: 2400,
    tempo: 1,
  })
  assert.equal(activeStockSubActAt(10, syncA), 'drawdown_hero')
  assert.equal(activeStockSubActAt(syncA.bearCaseFocusFrame + 2, syncA), 'bear_case')
  assert.equal(activeStockSubActAt(syncA.moatFrom + 2, syncA), 'moat_lens')
  assert.ok(syncA.segmentSpotlight != null, 'Expected SEC segment spotlight window')
  assert.equal(activeStockSubActAt(syncA.segmentSpotlight!.startFrame + 2, syncA), 'segments')
  assert.ok(syncA.opKpiSpotlight != null, 'Expected SEC operational KPI spotlight window')
  assert.equal(activeStockSubActAt(syncA.opKpiSpotlight!.startFrame + 2, syncA), 'op_kpis')
  assert.equal(activeStockSubActAt(syncA.riskCueFrame + 2, syncA), 'risk_interlude')
  assert.equal(activeStockSubActAt(syncA.valuationFrom + 2, syncA), 'valuation_reset')
  assert.equal(activeStockSubActAt(syncA.buyZoneUnlockFrame + 2, syncA), 'buy_zone_verdict')
  assert.equal(activeStockSubActAt(syncA.verdictFrom + 2, syncA), 'summary_verdict')
  assert.equal(activeStockSubActAt(syncA.bridgeCueFrame + 2, syncA), 'next_bridge')
  assert.ok(syncA.bearDriverSwitchFrames.length >= 1, 'Expected bear driver switch frames')

  // Without SEC segments (e.g. ASML) -> moat_arguments spotlight
  const stockNoSec = { ...baseStock, verifiedSecKpis: null }
  const syncB = computeTop5StockSceneSync({
    scriptText: wordTimings.map((w) => w.text).join(' '),
    wordTimings,
    stock: stockNoSec,
    beats,
    durationInFrames: 2400,
    tempo: 1,
  })
  assert.equal(activeStockSubActAt(syncB.lensHeroEndFrame + 2, syncB), 'moat_arguments')
  assert.equal(activeStockSubActAt(syncB.riskCueFrame + 2, syncB), 'risk_interlude')
})

run('source guards enforce anti-spoiler hook, DuelBrandLogo usage, and no unavailable fallback', () => {
  const read = (rel: string) => readFileSync(path.resolve(process.cwd(), rel), 'utf8')
  const ch01 = read('remotion/top5/scenes/Ch01Top5Hook.tsx')
  const ch02 = read('remotion/top5/scenes/Ch02Top5StockScene.tsx')
  const ch07 = read('remotion/top5/scenes/Ch07Top5Comparison.tsx')
  const wrapper = read('remotion/top5/Top5BuyZone.tsx')

  // Ch01 Anti-Spoiler
  assert.ok(!/moatScore/.test(ch01), 'Ch01Top5Hook must NOT reveal moatScore')
  assert.ok(!/buyZoneStatus/.test(ch01), 'Ch01Top5Hook must NOT reveal buyZoneStatus')

  // Logos everywhere
  for (const [name, src] of [['Ch01', ch01], ['Ch02', ch02], ['Ch07', ch07], ['Top5BuyZone', wrapper]] as const) {
    assert.ok(src.includes('DuelBrandLogo'), `${name} must use DuelBrandLogo`)
  }

  // No ugly unavailable text in Beat 3
  assert.ok(!ch02.includes('Historical multiple series unavailable'), 'Ch02Top5StockScene must not show unavailable placeholder')
})

run('all German DB sectors/industries and embedded terms translate cleanly to 100% English', () => {
  const germanSectors: Array<[string, string]> = [
    ['Energie', 'Energy'],
    ['Finanzdienstleistungen', 'Financial Services'],
    ['Gesundheitswesen', 'Healthcare'],
    ['Grundstoffe', 'Basic Materials'],
    ['Industrie', 'Industrials'],
    ['Nicht-zyklische Konsumgüter', 'Consumer Defensive'],
    ['Technologie', 'Technology'],
    ['Telekommunikation & Medien', 'Communication Services'],
    ['Zyklische Konsumgüter', 'Consumer Cyclical'],
  ]
  for (const [de, expected] of germanSectors) {
    const out = sektorEnglischSicher(de, 'FALLBACK')
    assert.equal(out, expected, `Sector "${de}" should translate to "${expected}", got "${out}"`)
    assert.equal(klingtNachDeutsch(out), false, `Translated sector "${out}" must not sound German`)
    assert.equal(/[äöüÄÖÜß]/.test(out), false, `Translated sector "${out}" must not contain umlauts`)
  }

  const germanIndustries: Array<[string, string]> = [
    ['Halbleiterausrüstung & -materialien', 'Semiconductor Equipment & Materials'],
    ['Internetinhalte & Informationen', 'Internet Content & Information'],
    ['Persönliche Dienstleistungen', 'Personal Services'],
    ['Öl- & Gasförderung', 'Oil & Gas E&P'],
    ['Medizinische Instrumente & Verbrauchsmaterial', 'Medical Instruments & Supplies'],
  ]
  for (const [de, expected] of germanIndustries) {
    const out = sektorEnglischSicher(de, 'FALLBACK')
    assert.equal(out, expected, `Industry "${de}" should translate to "${expected}", got "${out}"`)
    assert.equal(/[äöüÄÖÜß]/.test(out), false)
  }

  const riskSentence =
    'Sustained multiple compression or competitive disruption in Zyklische Konsumgüter could delay recovery.'
  assert.equal(
    sanitiereVideoTextEnglisch(riskSentence),
    'Sustained multiple compression or competitive disruption in Consumer Cyclical could delay recovery.',
  )
  assert.equal(
    sektorEnglischSicher('Unbekannter Deutscher Begriff mit ü', 'Global Equity'),
    'Global Equity',
  )

  const read = (rel: string) => readFileSync(path.resolve(process.cwd(), rel), 'utf8')
  for (const rel of [
    'lib/youtube/top5/top5-loader-server.ts',
    'remotion/top5/scenes/Ch01Top5Hook.tsx',
    'remotion/top5/scenes/Ch02Top5StockScene.tsx',
    'remotion/top5/Top5BuyZone.tsx',
  ]) {
    const src = read(rel)
    assert.ok(
      src.includes('sektorEnglischSicher') || src.includes('sanitiereVideoTextEnglisch'),
      `${rel} must enforce English sanitization`,
    )
  }
})

function makeMpeg1L3Frame(size: 417 | 418, tag?: 'Info' | 'Xing' | 'VBRI', fill = 0x55): Uint8Array {
  const frame = new Uint8Array(size)
  frame.fill(fill)
  // MPEG-1 Layer III, 128 kbps (idx 9 -> 0x90), 44100 Hz (idx 0), padding bit for 418
  frame[0] = 0xff
  frame[1] = 0xfb
  frame[2] = size === 418 ? 0x92 : 0x90
  frame[3] = 0x00 // stereo (sideInfo = 32 bytes -> tag at offset 36)
  if (tag) {
    const off = 4 + 32
    for (let i = 0; i < tag.length; i++) frame[off + i] = tag.charCodeAt(i)
  }
  return frame
}

function makeId3v2Header(payloadSize = 40): Uint8Array {
  const buf = new Uint8Array(10 + payloadSize)
  buf[0] = 0x49 // I
  buf[1] = 0x44 // D
  buf[2] = 0x33 // 3
  buf[3] = 0x04
  buf[9] = payloadSize & 0x7f
  return buf
}

function joinBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.byteLength, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of parts) {
    out.set(p, pos)
    pos += p.byteLength
  }
  return out
}

run('mp3-concat strips all ID3v2/ID3v1/Xing/Info frames while preserving 100% of audio frames', () => {
  const c0Audio1 = makeMpeg1L3Frame(417, undefined, 0x11)
  const c0Audio2 = makeMpeg1L3Frame(418, undefined, 0x22)
  const c1Audio1 = makeMpeg1L3Frame(417, undefined, 0x33)
  const c1Audio2 = makeMpeg1L3Frame(418, undefined, 0x44)
  const id3v1 = new Uint8Array(128)
  id3v1[0] = 0x54 // T
  id3v1[1] = 0x41 // A
  id3v1[2] = 0x47 // G

  const chunk0 = joinBytes([makeId3v2Header(20), makeMpeg1L3Frame(417, 'Info', 0x00), c0Audio1, c0Audio2])
  const chunk1 = joinBytes([makeId3v2Header(16), makeMpeg1L3Frame(417, 'Xing', 0x00), c1Audio1, c1Audio2, id3v1])

  const naiveConcat = joinBytes([chunk0, chunk1])
  assert.equal(zaehleMp3MetaFrames(naiveConcat), 2, 'Expected 2 meta frames before cleanup')

  const expectedAudioLen = c0Audio1.byteLength + c0Audio2.byteLength + c1Audio1.byteLength + c1Audio2.byteLength
  const cleanJoined = verbindeMp3ChunksSauber([chunk0, chunk1])
  assert.equal(zaehleMp3MetaFrames(cleanJoined), 0, 'Expected 0 meta frames after verbindeMp3ChunksSauber')
  assert.equal(cleanJoined.byteLength, expectedAudioLen, 'Expected all 4 audio frames preserved')
  assert.equal(cleanJoined[4], 0x11)
  assert.equal(cleanJoined[417 + 418 + 4], 0x33)

  const cleanRepaired = bereinigeKonkateniertesMp3(naiveConcat)
  assert.equal(zaehleMp3MetaFrames(cleanRepaired), 0, 'Expected 0 meta frames after bereinigeKonkateniertesMp3')
  assert.equal(cleanRepaired.byteLength, expectedAudioLen, 'Expected all 4 audio frames preserved on repair')

  // Fast-path when already clean
  const alreadyClean = bereinigeKonkateniertesMp3(cleanRepaired)
  assert.equal(alreadyClean.byteLength, expectedAudioLen)
})

run('pruefeTop5Kapitel rejects non-USD currencies and accepts USD', () => {
  const baseChapter = DEFAULT_TOP5_PLAN.chapters.find((c) => c.id === 'ch05_stock2')!
  const eurRes = pruefeTop5Kapitel({
    ...baseChapter,
    scriptText: 'ASML trades at 1,294 euros per share, well below its 1,721 euro 52-week high.',
  })
  assert.ok(eurRes.errors.some((e) => /Nicht-USD-Währung/i.test(e)), 'Expected error for euros')

  const euroSymRes = pruefeTop5Kapitel({
    ...baseChapter,
    scriptText: 'ASML trades at €1,294 per share today.',
  })
  assert.ok(euroSymRes.errors.some((e) => /Nicht-USD-Währung/i.test(e)), 'Expected error for € symbol')

  const usdRes = pruefeTop5Kapitel({
    ...baseChapter,
    scriptText: 'ASML trades at $1,398 per share, or 1,398 dollars, below its prior high.',
  })
  assert.ok(!usdRes.errors.some((e) => /Nicht-USD-Währung/i.test(e)), 'USD text must be accepted')
})

console.log('\nAll Top 5 Buy Zone unit tests passed!')
