#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für den Quarterly-Earnings-Videomodus (6–8 Minuten).
 * Aufruf: npm run test:earnings
 */
import assert from 'node:assert/strict'
import {
  berechneEarningsYoutubeChapters,
  computeBeatMiss,
  computeGuidanceDelta,
  computeMarginBps,
  computeYoY,
  recalculateAndGroundExtraction,
  verifyEvidenceQuote,
} from '@/lib/youtube/earnings/earnings-math'
import { formatiereEarningsFuerElevenLabs, pruefeEarningsTtsSanity } from '@/lib/youtube/earnings/earnings-tts'
import { EARNINGS_WORT_BUDGET } from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsAntiMonotonie, pruefeEarningsVideoPlan, zaehleEarningsWoerter } from '@/lib/youtube/earnings/earnings-validator'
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
  edited.headlineMetrics[0]!.actualValue = 8.5
  edited.headlineMetrics[0]!.consensusValue = 9.0
  const recalc = recalculateAndGroundExtraction(edited)
  assert.equal(recalc.headlineMetrics[0]!.status, 'MISS')
  assert.equal(recalc.headlineMetrics[0]!.surprisePct, -5.6)
  assert.equal(recalc.headlineMetrics[0]!.actualDisplay, '€8.5B')
  assert.ok(recalc.facts['ch1.revenue_actual'])
})

test('TTS Sanitizer für Earnings formatiert bps, cRPO, Non-GAAP, Währungen und % sauber', () => {
  const raw = 'Operating margin expanded +310 bps while cRPO grew 22.5% YoY, Non-GAAP EPS reached $3.45 and revenue hit €9.26B.'
  const tts = formatiereEarningsFuerElevenLabs(raw)
  assert.ok(tts.includes('plus 310 basis points'), tts)
  assert.ok(tts.includes('C R P O'), tts)
  assert.ok(tts.includes('22 point 5 percent'), tts)
  assert.ok(tts.includes('non GAAP'), tts)
  assert.ok(tts.includes('3.45 dollars'), tts)
  assert.ok(tts.includes('9.26 billion euros'), tts)
  assert.equal(pruefeEarningsTtsSanity(tts).length, 0, JSON.stringify(pruefeEarningsTtsSanity(tts)))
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

test('Timeline & YouTube-Kapitel-Timestamps starten bei 00:00 und Dateiname-Regex akzeptiert -QE-', () => {
  const tl = computeEarningsTimeline(DEFAULT_EARNINGS_PLAN)
  assert.equal(tl.chapters.length, 4)
  assert.equal(tl.chapters[0]!.from, 0)
  assert.ok(tl.silentBanner.from > 0 && tl.silentBanner.durationInFrames === 150)

  const planWithAudio = structuredClone(DEFAULT_EARNINGS_PLAN)
  planWithAudio.chapters.forEach((c, idx) => {
    c.durationMs = (idx === 0 ? 90 : 120) * 1000
  })
  const ytChaps = berechneEarningsYoutubeChapters(planWithAudio.chapters)
  assert.equal(ytChaps[0]!.timestamp, '00:00')
  assert.equal(ytChaps[1]!.timestamp, '01:30')

  assert.equal(istMoatShortDateiname('ASML-QE-20261211201500.mp4'), true)
  assert.equal(istMoatShortDateiname('ASML-LF-20261211201500.mp4'), true)
})

process.stdout.write(`\nAlle ${passed} Quarterly-Earnings-Tests erfolgreich bestanden!\n`)
