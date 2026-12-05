#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für die 15-Minuten High-End Aktienanalyse-Pipeline (GEMINI.md).
 * Aufruf: npm run test:longform-v2
 */
import assert from 'node:assert/strict'
import { tickerKandidaten } from '@/lib/youtube/longform-v2/app-data-bridge'
import {
  bereinigeSegmentLabel,
  istUngueltigerSegmentName,
  pruefeDatenQualitaetV2,
  waehleVerifizierteSegmente,
} from '@/lib/youtube/longform-v2/data-quality-gate'
import { berechneYoutubeKapitelTimestamps, teileInTtsChunks } from '@/lib/youtube/longform-v2/elevenlabs-cache'
import { geldKurz, waehrungSymbol } from '@/lib/youtube/longform/longform-format'
import {
  aktiverGeoIndexAusWoertern,
  aktiverSegmentIndexAusWoertern,
  bereinigeAktienklassenImText,
  bereinigeFirmenname,
  findeGeoStartFrame,
} from '@/lib/youtube/longform/longform-sync'
import { AKTIEN_ANALYSE_DEFAULT_PROPS, LONG_FPS } from '@/remotion/longform/long-types'
import { berechneLongTimeline } from '@/remotion/longform/long-timeline'
import { berechneKapitelHash, formatiereFuerElevenLabs, pruefeTtsSanity } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { pruefeAntiMonotonie, pruefeVideoPlan } from '@/lib/youtube/longform-v2/validator'
import { DEFAULT_VIDEO_PLAN } from '@/remotion/longform/v2/demo-plan'
import { computeHighEndTimeline, fmtMoneyM, fmtSharePrice } from '@/remotion/longform/v2/timeline-v2'

let passed = 0
function test(name: string, fn: () => void) {
  fn()
  passed += 1
  process.stdout.write(`  [PASS] ${name}\n`)
}

process.stdout.write('Starte Longform-V2 Unit-Tests...\n')

test('TTS Sanitizer formatiert Währungen, Suffixe, Vorzeichen und Prozent sauber', () => {
  const input = "Alphabet 'C' grew 7.4% while share count changed -2.1%, revenue hit $906M, margins grew +3.4% and 10% YoY in FY2025."
  const out = formatiereFuerElevenLabs(input)
  assert.ok(!out.includes("'C'"), `Aktienklasse nicht entfernt: ${out}`)
  assert.ok(out.includes('Alphabet grew 7 point 4 percent'), `Erwartet "7 point 4 percent", erhalten: ${out}`)
  assert.ok(out.includes('906 million dollars'), `Erwartet "906 million dollars", erhalten: ${out}`)
  assert.ok(out.includes('minus 2 point 1 percent'), `Erwartet "minus 2 point 1 percent", erhalten: ${out}`)
  assert.ok(out.includes('plus 3 point 4 percent'), `Erwartet "plus 3 point 4 percent", erhalten: ${out}`)
  assert.ok(out.includes('10 percent'), `Erwartet "10 percent", erhalten: ${out}`)
  assert.ok(out.includes('fiscal year 2025'), `Erwartet "fiscal year 2025", erhalten: ${out}`)
  assert.equal(pruefeTtsSanity(out).length, 0, `Unerwartete Sanity-Issues: ${JSON.stringify(pruefeTtsSanity(out))}`)
})

test('TTS Sanitizer formatiert nackte M/B/T, Multiples, Scores und Finanz-Kürzel', () => {
  const input = '906M shares trade at 28.4x Forward P/E and 24.1x EV/EBITDA vs 10Y Avg, scoring 34/40 on ROIC and FCF.'
  const out = formatiereFuerElevenLabs(input)
  assert.ok(out.includes('906 million'), out)
  assert.ok(out.includes('28.4 times'), out)
  assert.ok(out.includes('forward P to E'), out)
  assert.ok(out.includes('E V to EBITDA'), out)
  assert.ok(out.includes('ten year average'), out)
  assert.ok(out.includes('34 out of 40'), out)
  assert.ok(out.includes('R O I C'), out)
  assert.ok(out.includes('free cash flow'), out)
  assert.equal(pruefeTtsSanity(out).length, 0, `Sanity-Issues: ${JSON.stringify(pruefeTtsSanity(out))}`)
})

test('Hash-Caching ist deterministisch und invalidiert nur geänderte Kapitel', () => {
  const base = { ttsText: 'Imagine investing 10,000 dollars.', voiceId: 'v1', modelId: 'eleven_v4', stability: 0.42, similarity: 0.8 }
  const h1 = berechneKapitelHash(base)
  const h2 = berechneKapitelHash({ ...base })
  const h3 = berechneKapitelHash({ ...base, ttsText: 'Imagine investing 20,000 dollars.' })
  assert.equal(h1, h2)
  assert.notEqual(h1, h3)
  assert.equal(h1.length, 16)
})

test('TTS Chunking teilt lange Kapitel sauber an Satzgrenzen', () => {
  const longText = Array.from({ length: 120 }, (_, i) => `Sentence number ${i + 1} explains cash flow quality clearly.`).join(' ')
  const chunks = teileInTtsChunks(longText, 1200)
  assert.ok(chunks.length >= 4)
  for (const c of chunks) {
    assert.ok(c.length <= 1200)
    assert.ok(c.endsWith('.'))
  }
})

test('Anti-Monotonie erkennt doppelte Chart-Typen ohne Fokus-Wechsel', () => {
  const text = 'Revenue grows steadily while margins expand and free cash flow compounds over ten years.'
  const bad = pruefeAntiMonotonie(
    [
      { id: 'b1', anchorPhrase: 'Revenue grows', visualType: 'combo_rev_fcf', focusTarget: 'rev' },
      { id: 'b2', anchorPhrase: 'margins expand', visualType: 'combo_rev_fcf', focusTarget: 'rev' },
    ],
    text,
  )
  assert.ok(bad.some((m) => m.includes('Anti-Monotonie')), `Erwartete Anti-Monotonie-Meldung, erhalten: ${JSON.stringify(bad)}`)
})

test('YouTube-Kapitel-Timestamps starten exakt bei 00:00 und summieren Audio-Dauern korrekt', () => {
  const chapters = DEFAULT_VIDEO_PLAN.chapters.map((ch, idx) => ({
    ...ch,
    durationMs: (idx === 0 ? 75 : 120) * 1000,
  }))
  const ts = berechneYoutubeKapitelTimestamps(chapters)
  assert.equal(ts.length, 7)
  assert.equal(ts[0]!.timestamp, '00:00')
  assert.equal(ts[1]!.timestamp, '01:15')
  assert.equal(ts[2]!.timestamp, '03:15')
})

test('Remotion Timeline startet bei Frame 0 mit Kapitel 1 und setzt stumme Bauchbinde bei ~06:30', () => {
  const longPlan = structuredClone(DEFAULT_VIDEO_PLAN)
  longPlan.chapters.forEach((ch) => {
    ch.durationMs = 128_000 // ~14.9 Minuten gesamt
  })
  const tl = computeHighEndTimeline(longPlan)
  assert.equal(tl.chapters.length, 7)
  assert.equal(tl.chapters[0]!.from, 0)
  assert.equal(tl.silentBanner.from, 390 * 30) // exakt 06:30 bei 30 FPS
  assert.equal(tl.silentBanner.durationInFrames, 150)
})

test('VideoPlan Validator erkennt verbotene Like-&-Subscribe-Sprache', () => {
  const badPlan = structuredClone(DEFAULT_VIDEO_PLAN)
  badPlan.chapters[2]!.scriptText += ' Please like and subscribe to my channel.'
  const rep = pruefeVideoPlan(badPlan)
  assert.equal(rep.ok, false)
  assert.ok(rep.errors.some((e) => /like and subscribe/i.test(e)))
})

test('Multi-Währung TTS Sanitizer & Remotion-Formatter für EU/UK/CH-Aktien', () => {
  const input = 'Hermes generated €15.2B revenue, trades at €2,150 with P/B of 12.4x, while Sika sits at CHF 240 and Halma at £26.50.'
  const out = formatiereFuerElevenLabs(input)
  assert.ok(out.includes('15.2 billion euros'), out)
  assert.ok(out.includes('2,150 euros'), out)
  assert.ok(out.includes('price to book'), out)
  assert.ok(out.includes('240 Swiss francs'), out)
  assert.ok(out.includes('26.50 pounds'), out)
  assert.equal(pruefeTtsSanity(out).length, 0, `Sanity-Issues: ${JSON.stringify(pruefeTtsSanity(out))}`)

  assert.equal(fmtMoneyM(15200, 'EUR'), '€15.2B')
  assert.equal(fmtMoneyM(480, 'GBP'), '£480M')
  assert.equal(fmtSharePrice(240, 'CHF', 0), 'CHF 240')
})

test('Ticker-Kandidaten matchen EU-, ADR- und Share-Class-Ticker sauber in Supabase', () => {
  assert.deepEqual(tickerKandidaten('RMS.PA'), ['RMS.PA', 'RMS'])
  assert.deepEqual(tickerKandidaten('HLMA.L'), ['HLMA.L', 'HLMA', 'HLMA-L'])
  assert.ok(tickerKandidaten('BRK-B').includes('BRK.B'))
  assert.ok(tickerKandidaten('BRK.B').includes('BRK-B'))
})

test('Segment-Bereinigung entfernt Fußnoten und blockiert Kosten-, RSU- und Header-Müll', () => {
  assert.equal(bereinigeSegmentLabel('Google Cloud (e)(f)'), 'Google Cloud')
  assert.equal(bereinigeSegmentLabel('Compute & Networking (1)*'), 'Compute & Networking')

  assert.equal(istUngueltigerSegmentName('Dollars in millions'), true)
  assert.equal(istUngueltigerSegmentName('Options, RSUs and PSUs'), true)
  assert.equal(istUngueltigerSegmentName('For the year ended 2026'), true)
  assert.equal(istUngueltigerSegmentName('Segment Earnings (Loss) from Operations'), true)
  assert.equal(istUngueltigerSegmentName('Other costs of revenues'), true)
  assert.equal(istUngueltigerSegmentName('Cost of subscription and support'), true)
  assert.equal(istUngueltigerSegmentName('Assets employed'), true)

  assert.equal(istUngueltigerSegmentName('Google Cloud'), false)
  assert.equal(istUngueltigerSegmentName('YouTube ads'), false)
  assert.equal(istUngueltigerSegmentName('DRAM'), false)
})

test('Segment-Auswahl verwirft Doppelzählung (>118%) sowie Geos als Produkt und wählt granulare 100%-Listen', () => {
  const dirtyDouble = [
    { name: 'Systems', umsatzMio: 21700 },
    { name: 'Service and field option', umsatzMio: 6500 },
    { name: 'EUV', umsatzMio: 18000 },
    { name: 'ArFi', umsatzMio: 10200 },
  ]
  const cleanProd = [
    { name: 'Google Search & other (1)', umsatzMio: 198000 },
    { name: 'YouTube ads', umsatzMio: 36100 },
    { name: 'Google Network', umsatzMio: 30400 },
    { name: 'Google subscriptions, platforms & devices', umsatzMio: 40300 },
    { name: 'Google Cloud', umsatzMio: 43200 },
    { name: 'Other Bets', umsatzMio: 1600 },
  ]
  const geoOnly = [
    { name: 'United States', umsatzMio: 168000 },
    { name: 'EMEA', umsatzMio: 102000 },
    { name: 'APAC', umsatzMio: 58000 },
    { name: 'Other Americas', umsatzMio: 21600 },
  ]

  const rejectedGeoAsProd = waehleVerifizierteSegmente({
    kandidaten: [{ quelle: 'geo-falsch', liste: geoOnly }],
    totalUmsatzMio: 349600,
    art: 'produkt',
  })
  assert.equal(rejectedGeoAsProd.eintraege.length, 0)

  const selected = waehleVerifizierteSegmente({
    kandidaten: [
      { quelle: 'doppelt', liste: dirtyDouble },
      { quelle: 'sauber', liste: cleanProd },
    ],
    totalUmsatzMio: 349600,
    art: 'produkt',
  })
  assert.equal(selected.status, 'verified')
  assert.equal(selected.eintraege.length, 6)
  assert.equal(selected.eintraege[0]?.name, 'Google Search & other')
  const sum = selected.eintraege.reduce((s, e) => s + e.sharePct, 0)
  assert.ok(sum >= 99.5 && sum <= 100.5, `Unerwartete Summe: ${sum}`)
})

test('Datenqualitäts-Gate erkennt inkonsistente Fair-Value-Spannen und besteht saubere Demo-Daten', () => {
  const cleanDq = pruefeDatenQualitaetV2(DEFAULT_VIDEO_PLAN.data)
  assert.equal(cleanDq.status, 'pass', JSON.stringify(cleanDq.checks))

  const broken = structuredClone(DEFAULT_VIDEO_PLAN.data)
  broken.chapter7.actionZone.currentPrice = 100
  broken.chapter7.actionZone.targetZoneLow = 500
  broken.chapter7.actionZone.targetZoneHigh = 650
  const badDq = pruefeDatenQualitaetV2(broken)
  assert.equal(badDq.status, 'block')
  assert.ok(badDq.checks.some((c) => !c.ok && c.severity === 'error'))
})

test('Unternehmensnamen werden universell von Aktienklassen-Suffixen bereinigt', () => {
  assert.equal(bereinigeFirmenname("Alphabet 'C'"), 'Alphabet')
  assert.equal(bereinigeFirmenname("Berkshire Hathaway 'B'"), 'Berkshire Hathaway')
  assert.equal(bereinigeFirmenname('Alphabet Inc. Class C'), 'Alphabet')
  assert.equal(bereinigeFirmenname('Mastercard Incorporated'), 'Mastercard')
  assert.equal(bereinigeFirmenname('ASML Holding N.V.'), 'ASML')
  assert.equal(bereinigeAktienklassenImText("Alphabet 'C' scales while Berkshire Hathaway 'B' compounds."), 'Alphabet scales while Berkshire Hathaway compounds.')
})

test('Geo-Word-Sync springt nie durch Stopwords ("the"/"other") auf Other Americas und wartet auf echtes Regionswort', () => {
  const geos = [
    { name: 'United States' },
    { name: 'EMEA' },
    { name: 'APAC' },
    { name: 'Other Americas' },
  ]
  const woerter = [
    { text: 'In', from: 100, bis: 105 },
    { text: 'the', from: 105, bis: 110 },
    { text: 'Asia', from: 112, bis: 120 },
    { text: 'Pacific', from: 120, bis: 130 },
    { text: 'region', from: 130, bis: 140 },
    { text: 'revenue', from: 142, bis: 150 },
    { text: 'is', from: 150, bis: 155 },
    { text: '16', from: 156, bis: 162 },
    { text: 'percent.', from: 162, bis: 175 },
  ]
  // Vor "Asia" (z. B. bei "the") darf KEIN Highlight gesetzt werden (nie Index 3 "Other Americas"!)
  assert.equal(aktiverGeoIndexAusWoertern({ woerter, frameAbs: 108, geos }), null)
  // Ab "Asia Pacific" leuchtet exakt APAC (Index 2) und springt nie zurück auf Index 3
  assert.equal(aktiverGeoIndexAusWoertern({ woerter, frameAbs: 125, geos }), 2)
  assert.equal(aktiverGeoIndexAusWoertern({ woerter, frameAbs: 170, geos }), 2)

  // Gegentest: Bindestrich-Tokens ("Asia-Pacific") sowie "APAC", "APAC's", "A-P-A-C" aktivieren exakt APAC (Index 2)
  assert.equal(
    aktiverGeoIndexAusWoertern({
      woerter: [{ text: 'Asia-Pacific', from: 112, bis: 128 }, { text: 'leads.', from: 130, bis: 140 }],
      frameAbs: 120,
      geos,
    }),
    2,
  )
  assert.equal(
    aktiverGeoIndexAusWoertern({
      woerter: [{ text: "APAC's", from: 112, bis: 128 }, { text: 'share', from: 130, bis: 140 }],
      frameAbs: 120,
      geos,
    }),
    2,
  )
  assert.equal(
    aktiverGeoIndexAusWoertern({
      woerter: [{ text: 'A-P-A-C', from: 112, bis: 128 }, { text: 'grew', from: 130, bis: 140 }],
      frameAbs: 120,
      geos,
    }),
    2,
  )

  // Gegentest: explizit "Other Americas" trifft exakt Index 3
  const wAmericas = [
    { text: 'While', from: 200, bis: 206 },
    { text: 'Other', from: 208, bis: 214 },
    { text: 'Americas', from: 214, bis: 224 },
    { text: 'contributes', from: 225, bis: 235 },
  ]
  assert.equal(aktiverGeoIndexAusWoertern({ woerter: wAmericas, frameAbs: 220, geos }), 3)
})

test('Segment-zu-Geo-Wechsel koppelt exakt an das Ende aller Segment-Sätze und Wort-Timestamps', () => {
  const segmente = [
    { name: 'Google Search & other' },
    { name: 'Google Cloud' },
    { name: 'YouTube ads' },
  ]
  const geos = [
    { name: 'United States' },
    { name: 'EMEA' },
    { name: 'APAC' },
    { name: 'Other Americas' },
  ]
  const saetze = [
    {
      index: 0,
      text: 'Google Search generates 55.7 percent of revenue globally.',
      faktIds: ['seg.0'],
      fokus: 'seg.0',
      from: 0,
      bis: 180,
      woerter: [
        { text: 'Google', from: 0, bis: 10 },
        { text: 'Search', from: 10, bis: 22 },
      ],
    },
    {
      index: 1,
      text: 'YouTube ads add international reach without stopping segment explanation.',
      faktIds: [],
      fokus: null,
      from: 180,
      bis: 360,
      woerter: [
        { text: 'YouTube', from: 180, bis: 192 },
        { text: 'ads', from: 192, bis: 200 },
        { text: 'add', from: 200, bis: 206 },
        { text: 'international', from: 206, bis: 220 },
      ],
    },
    {
      index: 2,
      text: 'Geographically, the United States leads with 48.2 percent while EMEA adds 29.1 percent.',
      faktIds: ['geo.0', 'geo.1'],
      fokus: 'geo.0',
      from: 360,
      bis: 600,
      woerter: [
        { text: 'Geographically,', from: 360, bis: 378 },
        { text: 'the', from: 378, bis: 382 },
        { text: 'United', from: 382, bis: 392 },
        { text: 'States', from: 392, bis: 404 },
      ],
    },
  ]

  // Trotz "international" und fehlendem seg.* bei Satz 1 wechselt das Bild ERST exakt bei Frame 360 (Satz 2)
  assert.equal(findeGeoStartFrame({ saetze, segmente, geos }), 360)

  // Segment-Highlight in Satz 1 trifft exakt "YouTube ads" (Index 2)
  assert.equal(
    aktiverSegmentIndexAusWoertern({ woerter: saetze[1]!.woerter, frameAbs: 210, segmente }),
    2,
  )
})

test('Multi-Währung Formatter & Web-Studio Timeline setzen dynamische Achsen und stumme 06:30 Bauchbinde', () => {
  assert.equal(waehrungSymbol('EUR'), '€')
  assert.equal(waehrungSymbol('GBP'), '£')
  assert.equal(waehrungSymbol('CHF'), 'CHF ')
  assert.equal(geldKurz(15_200_000_000, 'EUR'), '€15.2B')
  assert.equal(geldKurz(480_000_000, 'GBP'), '£480M')
  assert.equal(geldKurz(2_400_000_000, 'CHF'), 'CHF 2.4B')

  // Kurzes Einzelsatz-Demo -> keine Bauchbinde
  const shortTl = berechneLongTimeline(AKTIEN_ANALYSE_DEFAULT_PROPS)
  assert.equal(shortTl.silentBanner, null)

  // Volles 14-Minuten-Video -> stumme Bauchbinde exakt bei 06:30 (390 * 30 = 11700 Frames)
  const longProps = structuredClone(AKTIEN_ANALYSE_DEFAULT_PROPS)
  longProps.saetze = Array.from({ length: 14 }, (_, k) => ({
    ...AKTIEN_ANALYSE_DEFAULT_PROPS.saetze[0]!,
    id: `s-${k}`,
    abschnittId: k < 2 ? 'chart10k' : 'zahlen',
    dauerMs: 60_000,
  }))
  const fullTl = berechneLongTimeline(longProps)
  assert.ok(fullTl.silentBanner != null)
  assert.equal(fullTl.silentBanner.from, 390 * LONG_FPS)
})

process.stdout.write(`\nAlle ${passed} Tests erfolgreich bestanden!\n`)
