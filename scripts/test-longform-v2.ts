#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für die 15-Minuten High-End Aktienanalyse-Pipeline (GEMINI.md).
 * Aufruf: npm run test:longform-v2
 */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  baueDeterministischesDeepResearch,
  istZitatInQuellenBelegt,
  verifiziereDeepResearchGrounding,
} from '@/lib/youtube/longform-v2/deep-research'
import {
  fuehrePreUploadAuditAus,
  pruefeQualitaetsAuditDeterministisch,
} from '@/lib/youtube/longform-v2/quality-audit-server'
import {
  leseVideoHistory,
  loeseMarkenAkzentFarbe,
  speichereVideoHistoryEintrag,
  waehleRotierendenHookTyp,
} from '@/lib/youtube/longform-v2/video-history'
import { entdeckeSegmentTextBlockTags } from '@/lib/portfolio-analyse/sec-edgar-dynamic-blocks'
import { tickerKandidaten } from '@/lib/youtube/longform-v2/app-data-bridge'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import {
  berechnePcmLautstaerkeAusWav,
  bewerteAudioMessung,
  fasseQaBerichtZusammen,
  istTransienterAgentFehler,
  parseDuelPair,
  parseFfmpegAudioAusgabe,
  parseWochenplanText,
  waehleDuelQaZeitpunkte,
  waehleEarningsQaZeitpunkte,
  waehleLongformQaZeitpunkte,
} from '@/lib/youtube/agent/qa-logik'
import { auditiereFaktenblattAlsAnalyst } from '@/lib/youtube/agent/analyst-data-auditor'
import {
  berechneNaechstenStartIso,
  formatCountdown,
  istAuftragFaellig,
} from '@/lib/youtube/agent/zeitplan'
import { DEFAULT_DUEL_PLAN } from '@/remotion/duel/demo-duel-plan'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'
import { AKTIEN_ANALYSE_DEFAULT_PROPS } from '@/remotion/longform/long-types'
import {
  bereinigeSegmentLabel,
  istUngueltigerSegmentName,
  pruefeDatenQualitaetV2,
  waehleVerifizierteSegmente,
} from '@/lib/youtube/longform-v2/data-quality-gate'
import { berechneYoutubeKapitelTimestamps, baueKapitelAlignmentArtefakt, kapitelStabilityV4, teileInTtsChunks } from '@/lib/youtube/longform-v2/elevenlabs-cache'
import {
  ABSCHNITT_STIMMUNG,
  LONGFORM_MUSIK_FALLBACK,
  LONGFORM_MUSIK_STIMMUNGEN,
} from '@/lib/youtube/longform/longform-musik'
import {
  bibliothekFingerprint,
  bibliothekSpeicherPfad,
  LONGFORM_BIBLIOTHEK_TRACKS,
  planeBibliothekFuerAbschnitte,
} from '@/lib/youtube/longform/longform-musik-bibliothek'
import {
  fuegeMusikStueckeZusammen,
  musikFingerprint,
  musikPrompt,
  offeneMusikAbschnitte,
  waehleNaechstenMusikAbschnitt,
} from '@/lib/youtube/longform/longform-musik-logik'
import { LONGFORM_AKTIVE_ABSCHNITTE, berechneQuellenFingerprint } from '@/lib/youtube/longform/longform-types'
import { brauchtPdfInlineDaten } from '@/lib/youtube/earnings/earnings-file-parser'
import { baueFaktenblatt, haengeRisikoUndFazit } from '@/lib/youtube/longform/longform-fakten'
import { signiereS3DownloadUrl } from '@/lib/youtube/remotion-lambda-server'
import {
  baueLongformKapitelTimestamps,
  baueLongformTitelKandidaten,
  baueLongformYoutubeBeschreibung,
  baueLongformYoutubeTags,
  baueLongformYoutubeTitel,
  formatYoutubeTimestamp,
  pruefeBrowseTitelQualitaet,
} from '@/lib/youtube/longform/longform-youtube-meta'
import { baueAnalyseProps } from '@/lib/youtube/longform/longform-props'
import {
  baueDeterministischeGuardrails,
  berechneRenditeSpanne5J,
  erkenneAccountingAnomalien,
  ermittleForensicTriggerFrame,
  extrahiereStrukturAuszug,
  formatiereForensicFuerPrompt,
  passtSegmentName,
  validiereForensicInsights,
  verifiziereSourceEvidence,
  zahlenImTextBelegt,
} from '@/lib/youtube/longform/longform-forensic-logik'
import { pruefeLongformPacing, pruefeSatz } from '@/lib/youtube/longform/longform-pruefung'
import { geldKurz, waehrungSymbol } from '@/lib/youtube/longform/longform-format'
import {
  aktiverGeoIndexAusWoertern,
  aktiverMonotonerGeoIndex,
  aktiverMonotonerSegmentIndex,
  aktiverSegmentIndexAusWoertern,
  berechneJahresAchse,
  berechnePfeilerBulletTimings,
  bereinigeAktienklassenImText,
  bereinigeBewertungsReihen,
  bereinigeDoppelteArtikel,
  bereinigeFirmenname,
  bewertungsFazitAusForward,
  ermittleBesitzFokus,
  ermittleChart10kHud,
  ermittleFazitBewertung,
  ermittleMoatFinanzKarten,
  ermittlePullbackHighlightFrame,
  ermittleScorecardReveals,
  findeDrawdownIndizes,
  findeGeoStartFrame,
  findeSegmentStartFrame,
  korrigiereFazitSzenen,
  moatStatusTitelAusScore,
  moatUrteilAusScore,
  waehleSchuldenNetCashOverride,
} from '@/lib/youtube/longform/longform-sync'
import {
  measureIntegratedLufs,
  normalizeMultiClipVoiceBuffers,
  normalizeVoiceChannelsToLufs,
  parsePcm16WavToChannels,
} from '@/lib/youtube/voice-loudness'
import { ein, satzLaeufe, zaehleText } from '@/remotion/longform/long-bausteine'
import { feder } from '@/remotion/longform/long-motion'
import { erkenneInstLogoId } from '@/remotion/longform/LongInstLogo'
import { markenStart, satzZahlen, type ZahlenMarke } from '@/remotion/longform/long-zahlen-satz'
import { LONGFORM_STANDARD_TEMPO, LONGFORM_STIMME_STANDARD, type LongformProjektZustand } from '@/lib/youtube/longform/longform-types'
import {
  DEFAULT_MODEL_DEEP,
  DEFAULT_MODEL_FAST,
  baueGeminiThinkingConfig,
  erfasseGeminiPipelineUsage,
  formatiereGeminiUsageLog,
  leseGeminiFlexConfig,
  leseGeminiPipelineUsageReport,
  lesePipelineModelConfig,
  modellUnterstuetztFlex,
  pipelineDeepModelle,
  pipelineFastModelle,
  resetGeminiPipelineUsage,
  schaetzeGeminiKostenEur,
} from '@/lib/youtube/gemini-pipeline-config'
import {
  LONGFORM_KAPITEL_WORT_BUDGET,
  LONGFORM_STORYTELLING_REGELN,
  LONGFORM_WORT_BUDGET,
  YPP_ANTI_SCHABLONEN_REGELN,
  formatiereBranchenFokusFuerPrompt,
  pruefeYppAntiSchablonen,
  waehleBranchenFokus,
  waehleEinstiegsPerspektive,
  waehleVariiertenDisclaimerHinweis,
  waehleVariiertenSchlussSatz,
} from '@/lib/youtube/longform/longform-storytelling-regeln'
import { KAPITEL_SPECS } from '@/lib/youtube/longform-v2/types'
import {
  berechneAgentGesamtFortschritt,
  formatDauerKurz,
  formatiereRenderSchritt,
  parseRemotionProgressChunk,
  parseRestzeitSekunden,
} from '@/lib/youtube/render-progress'
import { AKTIEN_ANALYSE_DEFAULT_PROPS, LONG_FPS } from '@/remotion/longform/long-types'
import { berechneLongTimeline, LONG_DISCLAIMER_PAUSE } from '@/remotion/longform/long-timeline'
import {
  baueTtsUndDisplayText,
  berechneKapitelHash,
  bereinigeDisplayText,
  bereinigeUndBegrenzeAudioTags,
  ELEVENLABS_V4_AUDIO_TAGS,
  extrahiereHookTestText,
  FINANCE_TTS_DICTIONARY,
  formatiereFuerElevenLabs,
  pruefeTtsSanity,
  waehleHookTestSaetze,
} from '@/lib/youtube/longform-v2/tts-sanitizer'
import {
  elevenLabsVoiceSettings,
  entferneSsmlTags,
} from '@/lib/youtube/elevenlabs-modell'
import { skaliereWordTimingsNachAtempo, woerterAusZeichen } from '@/lib/youtube/moat-short-voice'
import { pruefeAntiMonotonie, pruefeVideoPlan } from '@/lib/youtube/longform-v2/validator'
import { DEFAULT_VIDEO_PLAN } from '@/remotion/longform/v2/demo-plan'
import { normalisiereBeats } from '@/lib/youtube/longform-v2/script-generator'
import { dbZuLinear, erzeugeUiSfxDataUri, erzeugeUiSfxWavBuffer, uiSfxVolumenFuerTyp } from '@/lib/youtube/longform-v2/ui-sfx'
import {
  SAFE_ZONE,
  antiDeadAirCameraTransform,
  antiDeadAirSubFocus,
  berechneQuoteFontSize,
  berechneSpotlightValueFontSize,
  formatiereSpotlightLabel,
  kuerzeQuoteText,
} from '@/remotion/longform/v2/motion-safe'
import { computeHighEndTimeline, fmtMoneyM, fmtSharePrice, pruefeMaxStaticGap, resolveChapterBeats } from '@/remotion/longform/v2/timeline-v2'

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
  const input = '906M shares trade at 28.4x Forward P/E and 24.1x EV/EBITDA vs 10Y Avg, scoring 34/40 on ROIC, FCF, and Rule 10b5-1.'
  const out = formatiereFuerElevenLabs(input)
  assert.ok(out.includes('906 million'), out)
  assert.ok(out.includes('28.4 times'), out)
  assert.ok(out.includes('forward P E'), out)
  assert.ok(out.includes('E V to E-bit-dah'), out)
  assert.ok(out.includes('ten year average'), out)
  assert.ok(out.includes('34 out of 40'), out)
  assert.ok(out.includes('R O I C'), out)
  assert.ok(out.includes('free cash flow'), out)
  assert.ok(out.includes('ten b five one'), out)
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

test('Remotion Timeline startet bei Frame 0 mit Kapitel 1 und synct Like-&-Subscribe auf Moat-Brücke (Fallback 06:30)', () => {
  const longPlan = structuredClone(DEFAULT_VIDEO_PLAN)
  longPlan.chapters.forEach((ch) => {
    ch.durationMs = 128_000 // ~14.9 Minuten gesamt
  })
  const tl = computeHighEndTimeline(longPlan)
  const ch3 = tl.chapters[2]!
  assert.equal(tl.chapters.length, 7)
  assert.equal(tl.chapters[0]!.from, 0)
  assert.equal(tl.silentBanner.spokenBridge, true)
  assert.equal(tl.silentBanner.nextChapterLabel, 'UP NEXT · 04 THE CASH MACHINE')
  assert.ok(tl.silentBanner.from >= ch3.from && tl.silentBanner.from < ch3.from + ch3.durationInFrames)
  assert.ok(tl.silentBanner.durationInFrames >= 150)

  // Legacy-Plan ohne gesprochenen Mid-Roll-Übergang behält den 06:30-Fallback
  const legacyPlan = structuredClone(longPlan)
  legacyPlan.chapters[2]!.scriptText = 'Pricing power scores 9 out of 10. Wide moat.'
  const legacyTl = computeHighEndTimeline(legacyPlan)
  assert.equal(legacyTl.silentBanner.from, 390 * 30)
  assert.equal(legacyTl.silentBanner.durationInFrames, 150)
  assert.equal(legacyTl.silentBanner.spokenBridge, undefined)
})

test('VideoPlan Validator erlaubt organischen Mid-Roll-Übergang in Ch03, blockt Klischees & falsche Kapitel', () => {
  // Natürlicher Mid-Roll-Übergang am Ende von Ch03 ist erlaubt
  const okPlan = structuredClone(DEFAULT_VIDEO_PLAN)
  const okRep = pruefeVideoPlan(okPlan)
  assert.ok(!okRep.errors.some((e) => /like|subscribe/i.test(e)), JSON.stringify(okRep.errors))

  // Plumpe Klischee-Bitte wird auch in Ch03 blockiert
  const clichePlan = structuredClone(DEFAULT_VIDEO_PLAN)
  clichePlan.chapters[2]!.scriptText += ' Please like and subscribe to my channel.'
  const clicheRep = pruefeVideoPlan(clichePlan)
  assert.equal(clicheRep.ok, false)
  assert.ok(clicheRep.errors.some((e) => /like and subscribe/i.test(e)))

  // Selbst eine natürliche CTA in Kapitel 1 oder Kapitel 7 wird blockiert
  const wrongChPlan = structuredClone(DEFAULT_VIDEO_PLAN)
  wrongChPlan.chapters[0]!.scriptText += ' Tap like and subscribe for more.'
  const wrongChRep = pruefeVideoPlan(wrongChPlan)
  assert.equal(wrongChRep.ok, false)
  assert.ok(wrongChRep.errors.some((e) => /ch03_economic_moat/i.test(e)))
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

  // Volles 14-Minuten-Video ohne Moat-Abo-Satz -> stumme Bauchbinde exakt bei 06:30 (390 * 30 = 11700 Frames)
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

  // Mit gesprochenem abo_karte-Übergang im Moat -> Animation synct exakt auf diesen Satz & bleibt Familie 'moat'
  const moatAboProps = structuredClone(AKTIEN_ANALYSE_DEFAULT_PROPS)
  moatAboProps.saetze = [
    { ...AKTIEN_ANALYSE_DEFAULT_PROPS.saetze[0]!, id: 'm-1', abschnittId: 'burggraben', dauerMs: 5000, visual: { szene: 'moat_scorecard' } },
    {
      ...AKTIEN_ANALYSE_DEFAULT_PROPS.saetze[0]!,
      id: 'm-abo',
      abschnittId: 'burggraben',
      text: 'Before we check the cash flow, tap like and subscribe for filing-first research.',
      dauerMs: 5200,
      visual: { szene: 'abo_karte', fokus: 'abo' },
    },
  ]
  const moatTl = berechneLongTimeline(moatAboProps)
  assert.ok(moatTl.silentBanner != null)
  assert.equal(moatTl.silentBanner.spokenBridge, true)
  assert.equal(moatTl.silentBanner.nextChapterLabel, 'UP NEXT · 04 THE CASH MACHINE')
  assert.equal(moatTl.bloecke.some((b) => b.familie === 'karte'), false)
  assert.ok(Math.abs(moatTl.silentBanner.from - moatTl.saetze[1]!.from) <= 10)
})

test('Monotones Vorwärts-Highlighting springt nie auf abgeschlossene Segmente oder Regionen zurück', () => {
  const segmente = [
    { name: 'Google Search & other' },
    { name: 'Google subscriptions, platforms & devices' },
    { name: 'Google Cloud' },
    { name: 'YouTube ads' },
    { name: 'Google Network' },
  ]
  const saetze = [
    {
      index: 0,
      text: 'YouTube ads contribute 10 percent of revenue.',
      faktIds: ['seg.3'],
      fokus: 'seg.3',
      from: 0,
      bis: 120,
      woerter: [
        { text: 'YouTube', from: 0, bis: 15 },
        { text: 'ads', from: 15, bis: 30 },
        { text: 'contribute', from: 30, bis: 50 },
      ],
    },
    {
      index: 1,
      text: 'Google Network adds another 8 percent, unlike YouTube which sells directly.',
      faktIds: ['seg.4'],
      fokus: 'seg.4',
      from: 120,
      bis: 280,
      woerter: [
        { text: 'Google', from: 120, bis: 132 },
        { text: 'Network', from: 132, bis: 148 },
        { text: 'adds', from: 148, bis: 160 },
        { text: 'unlike', from: 200, bis: 215 },
        { text: 'YouTube', from: 215, bis: 235 },
        { text: 'directly.', from: 255, bis: 275 },
      ],
    },
  ]

  // Bei Frame 225 wird "YouTube" im Google-Network-Satz erwähnt — Fokus MUSS strikt auf Index 4 ("Google Network") bleiben!
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 20, segmente }), 3)
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 140, segmente }), 4)
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 225, segmente }), 4)
  assert.equal(
    aktiverSegmentIndexAusWoertern({ woerter: saetze[1]!.woerter, frameAbs: 225, segmente, monotonVorwaerts: true }),
    4,
  )

  // Auch bei Regionen: nach APAC (Index 2) darf eine spätere Erwähnung der United States nicht auf Index 0 zurückspringen
  const geos = [{ name: 'United States' }, { name: 'EMEA' }, { name: 'APAC' }, { name: 'Other Americas' }]
  const geoSaetze = [
    {
      index: 0,
      text: 'The United States leads, followed by EMEA and APAC.',
      faktIds: ['geo.0', 'geo.1', 'geo.2'],
      fokus: null,
      from: 300,
      bis: 480,
      woerter: [
        { text: 'The', from: 300, bis: 305 },
        { text: 'United', from: 305, bis: 315 },
        { text: 'States', from: 315, bis: 325 },
        { text: 'EMEA', from: 360, bis: 375 },
        { text: 'APAC', from: 410, bis: 425 },
      ],
    },
    {
      index: 1,
      text: 'APAC grows faster than the United States right now.',
      faktIds: ['geo.2'],
      fokus: 'geo.2',
      from: 480,
      bis: 620,
      woerter: [
        { text: 'APAC', from: 485, bis: 500 },
        { text: 'United', from: 540, bis: 552 },
        { text: 'States', from: 552, bis: 565 },
      ],
    },
  ]
  assert.equal(aktiverMonotonerGeoIndex({ saetze: geoSaetze, frameAbs: 320, geos, geoStartFrame: 300 }), 0)
  assert.equal(aktiverMonotonerGeoIndex({ saetze: geoSaetze, frameAbs: 420, geos, geoStartFrame: 300 }), 2)
  assert.equal(aktiverMonotonerGeoIndex({ saetze: geoSaetze, frameAbs: 560, geos, geoStartFrame: 300 }), 2)
})

test('Doppelte Artikel ("a another", "the the") werden im Skript und TTS-Sanitizer sauber entfernt', () => {
  assert.equal(
    bereinigeDoppelteArtikel('Google adds a another 10% in the the US. A another point is of of note.'),
    'Google adds another 10% in the US. Another point is of note.',
  )
  const tts = formatiereFuerElevenLabs('Google adds a another 10% in the the US.')
  assert.equal(tts, 'Google adds another 10 percent in the US.')
  assert.equal(pruefeTtsSanity(tts).length, 0)
})

test('Clean-Voice LUFS-Normalisierung (-14 bis -16 LUFS, Peak-Ceiling -1.5 dBFS, Multi-Clip & WAV-Parser)', () => {
  const sampleRate = 48000
  const durationSec = 2.0
  const n = sampleRate * durationSec

  const makeVoiceTone = (amp: number) => {
    const buf = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate
      // Sprachähnliches Mix-Signal (220 Hz + 880 Hz)
      buf[i] = amp * (0.7 * Math.sin(2 * Math.PI * 220 * t) + 0.3 * Math.sin(2 * Math.PI * 880 * t))
    }
    return buf
  }

  // 1) Zu leises Signal (~ -23 LUFS) wird sauber in den -14..-16 LUFS Korridor angehoben
  const quiet = makeVoiceTone(0.14)
  const beforeQuiet = measureIntegratedLufs([quiet], sampleRate)
  assert.ok(beforeQuiet.lufs != null && beforeQuiet.lufs < -20, `Erwartet < -20 LUFS, erhalten: ${beforeQuiet.lufs}`)
  const resQuiet = normalizeVoiceChannelsToLufs([quiet], sampleRate)
  assert.equal(resQuiet.applied, true)
  const afterQuiet = measureIntegratedLufs([quiet], sampleRate)
  assert.ok(
    afterQuiet.lufs != null && afterQuiet.lufs >= -15.6 && afterQuiet.lufs <= -14.4,
    `Erwartet -15.0 +/- 0.6 LUFS, erhalten: ${afterQuiet.lufs}`,
  )
  assert.ok(afterQuiet.peakDb <= -1.4, `Peak-Ceiling verletzt: ${afterQuiet.peakDb} dBFS`)

  // 2) Zu lautes Signal (~ -7 LUFS) wird sauber auf -15 LUFS abgesenkt
  const loud = makeVoiceTone(0.65)
  const beforeLoud = measureIntegratedLufs([loud], sampleRate)
  assert.ok(beforeLoud.lufs != null && beforeLoud.lufs > -10, `Erwartet > -10 LUFS, erhalten: ${beforeLoud.lufs}`)
  const resLoud = normalizeVoiceChannelsToLufs([loud], sampleRate)
  assert.equal(resLoud.applied, true)
  const afterLoud = measureIntegratedLufs([loud], sampleRate)
  assert.ok(
    afterLoud.lufs != null && afterLoud.lufs >= -15.6 && afterLoud.lufs <= -14.4,
    `Erwartet -15.0 +/- 0.6 LUFS, erhalten: ${afterLoud.lufs}`,
  )
  assert.ok(afterLoud.peakDb <= -1.4, `Peak-Ceiling verletzt: ${afterLoud.peakDb} dBFS`)

  // 3) Multi-Clip Normalisierung hält einheitlichen Gain über mehrere Sätze
  const clipA = makeVoiceTone(0.1)
  const clipB = makeVoiceTone(0.1)
  const multi = normalizeMultiClipVoiceBuffers([
    { channels: [clipA], sampleRate },
    { channels: [clipB], sampleRate },
  ])
  assert.equal(multi.applied, true)
  const multiLufs = measureIntegratedLufs([clipA], sampleRate).lufs
  assert.ok(multiLufs != null && multiLufs >= -15.6 && multiLufs <= -14.4, `Multi-Clip LUFS: ${multiLufs}`)

  // 4) PCM16-WAV Parser liest Standard-WAV korrekt
  const wavFrames = 4800
  const wav = Buffer.alloc(44 + wavFrames * 2)
  wav.write('RIFF', 0, 'ascii')
  wav.writeUInt32LE(36 + wavFrames * 2, 4)
  wav.write('WAVEfmt ', 8, 'ascii')
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(48000, 24)
  wav.writeUInt32LE(96000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36, 'ascii')
  wav.writeUInt32LE(wavFrames * 2, 40)
  wav.writeInt16LE(16384, 44)
  const parsed = parsePcm16WavToChannels(wav)
  assert.ok(parsed != null)
  assert.equal(parsed.sampleRate, 48000)
  assert.equal(parsed.channels.length, 1)
  assert.equal(parsed.channels[0]!.length, wavFrames)
  assert.ok(Math.abs(parsed.channels[0]![0]! - 0.5) < 0.001)
})

test('Bugfix Kap.2: Google Cloud wird nie durch "platforms" übersprungen, kein 0.0%-Reset, sofortiger Geo-Wechsel', () => {
  const segmente = [
    { name: 'Google Search & other' },
    { name: 'Google Cloud' },
    { name: 'Google subscriptions, platforms & devices' },
    { name: 'YouTube ads' },
    { name: 'Google Network' },
    { name: 'Other Bets' },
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
      text: 'Google Search & other accounts for 55.7 percent across web platforms and mobile devices.',
      faktIds: ['seg.0'],
      fokus: 'seg.0',
      from: 0,
      bis: 240,
      woerter: [
        { text: 'Google', from: 0, bis: 15 },
        { text: 'Search', from: 15, bis: 30 },
        { text: 'platforms', from: 160, bis: 185 },
        { text: 'devices.', from: 200, bis: 230 },
      ],
    },
    {
      index: 1,
      text: 'Google Cloud adds 14.6 percent with rising enterprise AI demand.',
      faktIds: ['seg.1'],
      fokus: 'seg.1',
      from: 240,
      bis: 480,
      woerter: [
        { text: 'Google', from: 240, bis: 255 },
        { text: 'Cloud', from: 255, bis: 270 },
        { text: 'adds', from: 270, bis: 285 },
      ],
    },
    {
      index: 2,
      text: 'Cloud backlog continues to expand strongly.',
      faktIds: ['seg.1'],
      fokus: 'seg.1',
      from: 480,
      bis: 660,
      woerter: [
        { text: 'Cloud', from: 480, bis: 495 },
        { text: 'backlog', from: 495, bis: 515 },
      ],
    },
    {
      index: 3,
      text: 'Google subscriptions, platforms & devices accounts for 11.9 percent.',
      faktIds: ['seg.2'],
      fokus: 'seg.2',
      from: 660,
      bis: 840,
      woerter: [
        { text: 'Google', from: 660, bis: 675 },
        { text: 'subscriptions,', from: 675, bis: 695 },
      ],
    },
    {
      index: 4,
      text: 'YouTube ads, Google Network and Other Bets round out the mix.',
      faktIds: ['seg.3', 'seg.4', 'seg.5'],
      fokus: null,
      from: 840,
      bis: 1080,
      woerter: [
        { text: 'YouTube', from: 840, bis: 860 },
        { text: 'ads,', from: 860, bis: 875 },
        { text: 'Google', from: 910, bis: 925 },
        { text: 'Network', from: 925, bis: 945 },
        { text: 'Other', from: 990, bis: 1005 },
        { text: 'Bets', from: 1005, bis: 1020 },
      ],
    },
    {
      index: 5,
      text: 'Despite running a borderless digital empire, Alphabet tilts heavily toward its home market.',
      faktIds: [],
      fokus: null,
      from: 1080,
      bis: 1260,
      woerter: [
        { text: 'Despite', from: 1080, bis: 1095 },
        { text: 'borderless', from: 1110, bis: 1135 },
      ],
    },
    {
      index: 6,
      text: 'The United States generates 48.2 percent while EMEA adds 29.1 percent.',
      faktIds: ['geo.0', 'geo.1'],
      fokus: 'geo.0',
      from: 1260,
      bis: 1500,
      woerter: [
        { text: 'The', from: 1260, bis: 1270 },
        { text: 'United', from: 1270, bis: 1285 },
        { text: 'States', from: 1285, bis: 1300 },
      ],
    },
  ]

  // 1. Während Satz 0 ("platforms") darf NICHT auf Index 2 gesprungen werden!
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 190, segmente }), 0)
  // Ab Satz 1 leuchtet strikt Index 1 ("Google Cloud") — niemals übersprungen!
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 250, segmente }), 1)
  // Satz 2 gehört weiterhin zu Segment 1 ("Google Cloud") -> Start-Frame bleibt 240 (kein 0.0%-Reset!)
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 540, segmente }), 1)
  assert.equal(findeSegmentStartFrame({ saetze, targetIdx: 1, segmente }), 240)
  // Satz 3 aktiviert Index 2, Satz 4 durchläuft 3 -> 4 -> 5
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 700, segmente }), 2)
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 865, segmente }), 3)
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 935, segmente }), 4)
  assert.equal(aktiverMonotonerSegmentIndex({ saetze, frameAbs: 1015, segmente }), 5)

  // 3. Szenenwechsel zu Geografie startet EXAKT beim ersten Wort von Satz 5 ("Despite running a borderless...")
  assert.equal(findeGeoStartFrame({ saetze, segmente, geos }), 1080)
})

test('Bugfix Musik: baueAnalyseProps liefert Ambient-Fallback und normalisiert 0..1 Pegel auf 0..100', () => {
  const zustand: LongformProjektZustand = {
    version: 1,
    thema: '',
    hookHinweis: '',
    investiert: false,
    denkstufe: 'medium',
    quellen: [],
    hooks: null,
    gewaehlterHook: null,
    faktenblatt: {
      ticker: 'GOOG',
      firmenname: "Alphabet 'C'",
      isin: 'US02079K1079',
      symbolYahoo: 'GOOG',
      sektor: 'Communication Services',
      branche: 'Internet Content & Information',
      beschreibung: null,
      website: null,
      exportDatum: '2026-12-01',
      kursDatum: '2026-12-01',
      fakten: [],
      chart: null,
      moat: null,
      burggraben: null,
      scorecard: [],
      segmente: null,
      geografien: null,
      reihen: [],
      logoUrl: null,
      waehrung: 'USD',
      imDepot: false,
      hinweise: [],
    },
    skript: {
      leitfrage: 'Is Alphabet undervalued?',
      hookTyp: 'zahl_schock',
      kernphrasen: [],
      abschnitte: [
        {
          id: 'chart10k',
          titel: '10-Year Return',
          saetze: [
            {
              id: 's1',
              text: 'Imagine investing $10,000 in Alphabet ten years ago.',
              faktIds: [],
              visual: { szene: 'chart_endwert', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
        {
          id: 'geschaeft',
          titel: 'Business Model',
          saetze: [
            {
              id: 's2',
              text: 'Alphabet runs core search and cloud platforms.',
              faktIds: [],
              visual: { szene: 'moat_geschaeft', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
      ],
    },
    stimme: { global: { ...LONGFORM_STIMME_STANDARD }, saetze: {} },
    bilder: {},
    konkurrentLogos: {},
    musik: { aktiv: true, pegel: 0.5 },
    musikStuecke: {},
    wiedergabeTempo: 1,
    varianten: {
      hookSzene: 'hook_zahl',
      chartStil: 'linie_flaeche',
      moatLayout: 'karten',
      aboPosition: 0.5,
      aboText: 'Subscribe',
      akzent: '#E9B44C',
      kameraSeed: 1,
    },
    kapitelDateien: {},
  }
  const props = baueAnalyseProps(zustand, LONGFORM_MUSIK_FALLBACK)
  assert.ok(props != null)
  assert.equal(props.musik.aktiv, false)
  assert.equal(props.musik.pegel, 0)
  assert.equal(props.musik.tracks.length, 0)
})

test('Bugfix Kap.1: Drawdown-Minimum, kein -40.8%-Hänger, Outperformance +$36,023 & Open-Loop XX.X% ?', () => {
  // 1) Drawdown-Tiefpunkt rastet exakt auf dem tatsächlichen Portfolio-Minimum ($23,063) ein
  const punkte = [
    { d: '2021-11-01', aktie: 39150 },
    { d: '2022-06-01', aktie: 28400 },
    { d: '2022-10-31', aktie: 24100 },
    { d: '2022-11-04', aktie: 23063 },
    { d: '2023-03-01', aktie: 29500 },
  ]
  const dd = findeDrawdownIndizes(punkte, '2021-11-01', '2022-11-02')
  assert.equal(dd.peakIdx, 0)
  assert.equal(dd.troughIdx, 3)
  assert.equal(dd.troughWert, 23063)

  // 2) Normalisierte feder()-Kurve erreicht exakt 1.0 innerhalb von 15 Frames (kein -40.8%-Hänger)
  assert.equal(feder(15, 30, 0), 1)
  assert.ok(feder(12, 30, 0) >= 0.99, `Erwartet >= 0.99 bei Frame 12, erhalten: ${feder(12, 30, 0)}`)

  const fakten = {
    'k10.spy_endwert': { label: 'Same $10,000 in the S&P 500 (SPY)', text: '$38,700', wert: 38700 },
    'k10.vs_spy': { label: 'Ahead of the S&P 500 by', text: '$36,023', wert: 36023 },
    'k10.cagr': { label: 'Annual return (CAGR)', text: '22.3%', wert: 22.3 },
    'k10.drawdown_wert': { label: 'Your $10,000 at that low', text: '$24,100', wert: 24100 },
  }

  // 3) Outperformance (+$36,023) blendet direkt ab "beat" im Satz in Grün ein
  const satzSpyText = 'The S&P 500 turned that into $38,700, yet Alphabet beat it by $36,023.'
  const woerterSpy = [
    { text: 'The', from: 100, bis: 105 },
    { text: '$38,700,', from: 130, bis: 145 },
    { text: 'yet', from: 150, bis: 158 },
    { text: 'Alphabet', from: 158, bis: 170 },
    { text: 'beat', from: 170, bis: 180 },
    { text: 'by', from: 185, bis: 192 },
    { text: '$36,023.', from: 192, bis: 210 },
  ]
  const vorBeat = ermittleChart10kHud({
    satzText: satzSpyText,
    faktIds: ['k10.spy_endwert', 'k10.vs_spy'],
    woerter: woerterSpy,
    satzFrom: 100,
    satzDauer: 120,
    betonFrame: 130,
    frameAbs: 140,
    istLetzterSatz: false,
    fakten,
    endwertGesamt: 74723,
    endwertSpy: 38700,
  })
  assert.equal(vorBeat?.item.id, 'k10.spy_endwert')
  assert.equal(vorBeat?.item.text, '$38,700')

  const abBeat = ermittleChart10kHud({
    satzText: satzSpyText,
    faktIds: ['k10.spy_endwert'],
    woerter: woerterSpy,
    satzFrom: 100,
    satzDauer: 120,
    betonFrame: 130,
    frameAbs: 175,
    istLetzterSatz: false,
    fakten,
    endwertGesamt: 74723,
    endwertSpy: 38700,
  })
  assert.equal(abBeat?.item.id, 'k10.vs_spy')
  assert.equal(abBeat?.item.label, 'OUTPERFORMANCE VS. S&P 500')
  assert.equal(abBeat?.item.text, '+$36,023')
  assert.equal(abBeat?.item.ton, 'gruen')

  // 4) Open-Loop Abschlussfrage zeigt "22.3% ?" unter FUTURE COMPOUNDING?
  const openLoopHud = ermittleChart10kHud({
    satzText: "can Alphabet still compound at 22.3% a year from today's valuation?",
    faktIds: ['k10.cagr'],
    woerter: [],
    satzFrom: 300,
    satzDauer: 140,
    betonFrame: 310,
    frameAbs: 340,
    istLetzterSatz: true,
    fakten,
  })
  assert.equal(openLoopHud?.item.label, 'FUTURE COMPOUNDING?')
  assert.equal(openLoopHud?.item.text, '22.3%')
  assert.equal(openLoopHud?.item.suffix, '?')
  assert.equal(openLoopHud?.item.istFrage, true)
  assert.equal(openLoopHud?.item.ton, 'akzent')
})

test('Bugfix Kap.3: 3-Karten Financial Moat Evidence, flackerfreie Bullets, Moat-Verdict >=7.0 & <=0.5s Ende', () => {
  // 1) Alle 3 Financial Moat Kennzahlen (Gross Margin, ROIC, Return on New Capital) — auch wenn km.roic nicht in faktIds stand
  const finSaetze = [
    {
      index: 0,
      text: 'This durability shows up in a 59.7 percent gross margin and 24.8 percent return on capital.',
      faktIds: ['km.bruttomarge'],
      fokus: null,
      from: 100,
      bis: 260,
      woerter: [
        { text: 'gross', from: 140, bis: 150 },
        { text: 'margin', from: 150, bis: 165 },
        { text: 'and', from: 170, bis: 175 },
        { text: '24', from: 185, bis: 192 },
        { text: 'point', from: 192, bis: 198 },
        { text: '8', from: 198, bis: 205 },
        { text: 'return', from: 210, bis: 222 },
      ],
    },
    {
      index: 1,
      text: 'Even better, return on new capital sits at 41.7 percent.',
      faktIds: ['km.incrementalRoic'],
      fokus: null,
      from: 260,
      bis: 380,
      woerter: [
        { text: 'return', from: 280, bis: 292 },
        { text: 'new', from: 300, bis: 310 },
        { text: 'capital', from: 310, bis: 325 },
      ],
    },
  ]
  const kmFakten = {
    'km.bruttomarge': { label: 'Pricing power', text: '59.7%', wert: 59.7 },
    'km.roic': { label: 'ROIC', text: '24.8%', wert: 24.8 },
    'km.incrementalRoic': { label: 'Incremental ROIC', text: '41.7%', wert: 41.7 },
  }
  const f1 = ermittleMoatFinanzKarten({ saetze: finSaetze, fakten: kmFakten, frameAbs: 150 })
  assert.equal(f1.karten.length, 3)
  assert.deepEqual(
    f1.karten.map((k) => k.label),
    ['Gross Margin', 'ROIC', 'Return on New Capital'],
  )
  assert.equal(f1.aktivIdx, 0)
  assert.equal(ermittleMoatFinanzKarten({ saetze: finSaetze, fakten: kmFakten, frameAbs: 200 }).aktivIdx, 1)
  assert.equal(ermittleMoatFinanzKarten({ saetze: finSaetze, fakten: kmFakten, frameAbs: 315 }).aktivIdx, 2)

  // 2) Flackerfreie Pillar-Bullets über 2 Sätze (Grund -> Risiko)
  const bulletStarts = berechnePfeilerBulletTimings({
    anzahlGrund: 1,
    anzahlRisiko: 1,
    saetze: [
      { from: 100, bis: 280, text: 'Users rely on Search every single day.', woerter: [] },
      { from: 280, bis: 460, text: 'However, antitrust remedies could restrict default placements.', woerter: [] },
    ],
    laufFrom: 100,
    laufBis: 460,
  })
  assert.deepEqual(bulletStarts, [4, 180])

  // 3) Einheitliche Moat-Verdict-Schwellen (>= 7.0 Wide, 5.0-6.9 Narrow, < 5.0 No Moat)
  assert.equal(moatUrteilAusScore(7.0), 'WIDE MOAT')
  assert.equal(moatUrteilAusScore(8.4), 'WIDE MOAT')
  assert.equal(moatUrteilAusScore(6.9), 'NARROW MOAT')
  assert.equal(moatUrteilAusScore(5.0), 'NARROW MOAT')
  assert.equal(moatUrteilAusScore(4.9), 'NO MOAT')

  // 4) Kapitel endet spätestens 0.5 Sekunden (15 Frames) nach dem letzten gesprochenen Wort (keine 3s Stille)
  const trimmedProps = structuredClone(AKTIEN_ANALYSE_DEFAULT_PROPS)
  trimmedProps.saetze = [
    {
      ...AKTIEN_ANALYSE_DEFAULT_PROPS.saetze[0]!,
      id: 'trim-last',
      abschnittId: 'burggraben',
      audioUrl: '/audio/test.mp3',
      dauerMs: 6000, // 3 Sekunden Stille am MP3-Ende!
      woerter: [{ text: 'done.', startMs: 2500, endMs: 3000 }], // letztes Wort endet bei 3.0s (= Frame 90 relativ)
    },
  ]
  const trimmedTl = berechneLongTimeline(trimmedProps)
  const satzEndFrame = trimmedTl.saetze[0]!.woerter[0]!.bis
  assert.equal(trimmedTl.durationInFrames, satzEndFrame + 15)
})

test('Bugfix Kap.4: 15% Y-Achsen-Headroom, Dezimal-Word-Sync ohne Zwischenhänger & Frame-1 FCF-Start', () => {
  // 1) Net Income $132.2B (= 132_200 M) bekommt mind. 15% Luft obenauf, damit das Label nie mit einer Gitterlinie kollidiert
  const netAxis = berechneJahresAchse(0, 132_200)
  assert.ok(netAxis.oben >= 132_200 * 1.15, `Erwartet >= 152030, erhalten: ${netAxis.oben}`)
  assert.ok(netAxis.ticks[netAxis.ticks.length - 1]! >= 150_000, `Top-Tick zu niedrig: ${JSON.stringify(netAxis.ticks)}`)

  // Margins 59.7% bekommt Headroom bis 80%
  const marginAxis = berechneJahresAchse(0, 59.7)
  assert.ok(marginAxis.oben >= 59.7 * 1.15, `Erwartet >= 68.6, erhalten: ${marginAxis.oben}`)
  assert.equal(marginAxis.ticks[marginAxis.ticks.length - 1], 80)

  // 2) ElevenLabs Dezimal-Sequenz ["16", "point", "9"] trifft direkt auf den exakten Wort-Timestamp
  const baseMarke: Omit<ZahlenMarke, 'id' | 'text' | 'kern'> = {
    wert: 18,
    farbig: 'vorzeichen',
    ton: 'zahl',
    schaetzung: false,
    jahre: [2015, 2025],
    spanne: true,
    linieId: null,
    caption: 'CAGR',
    kurz: '',
  }
  const mStarts = markenStart(
    [
      { ...baseMarke, id: 'm1', text: '+18%', kern: '18' },
      { ...baseMarke, id: 'm2', text: '+16.9%', wert: 16.9, kern: '16.9' },
    ],
    [
      { text: 'Growing', from: 100 },
      { text: '18', from: 112 },
      { text: 'percent', from: 118 },
      { text: 'and', from: 140 },
      { text: '16', from: 150 },
      { text: 'point', from: 156 },
      { text: '9', from: 162 },
      { text: 'percent.', from: 170 },
    ],
    100,
    220,
  )
  assert.deepEqual(mStarts, [100, 150])

  // Fließender Counter ohne Zwischenhänger bei +17%
  assert.equal(zaehleText('+18%', ein(10, 0, 10)), '+18%')
  assert.equal(zaehleText('+18%', ein(8, 0, 10)), '+18%')

  // 3) Free Cash Flow Balken starten sofort ab Frame 1 (relInChart = 0 -> > 0.25 Höhe, kein leeres Koordinatensystem)
  const zeichnenFrame1 = ein(0 + 2, 0, 18)
  assert.ok(zeichnenFrame1 > 0.25, `Erwartet sofort sichtbaren Startwert > 0.25 an Frame 1, erhalten: ${zeichnenFrame1}`)
})

test('Bugfix Kap.5: Sequenzielles Single-Holder Donut-Popout & Insider-Sublabel', () => {
  const liste = [
    { id: 'own.inst1', label: 'BlackRock Inc.', text: '6.6%', gruppe: 'halter' as const },
    { id: 'own.inst2', label: 'Vanguard Capital Management LLC', text: '5.5%', gruppe: 'halter' as const },
    { id: 'own.inst3', label: 'State Street Corporation', text: '3.5%', gruppe: 'halter' as const },
    { id: 'own.institutionen.andere', label: 'Other institutions', text: '46%', gruppe: 'institutionen' as const },
    { id: 'own.insider', label: 'Insiders', text: '0.5%', gruppe: 'insider' as const },
  ]
  const saetze = [
    {
      text: 'Institutional investors own 61.6%, led by BlackRock Inc. at 6.6%, Vanguard Capital Management LLC at 5.5%, and State Street Corporation at 3.5%.',
      faktIds: ['own.institutionen', 'own.inst1', 'own.inst2', 'own.inst3'],
      visual: { fokus: 'own.institutionen' },
    },
    {
      text: 'Insiders hold 0.5%, and insiders sold $23.6 million over 90 days.',
      faktIds: ['own.insider', 'own.insider_netto'],
      visual: { fokus: 'own.insider' },
    },
  ]
  const satzZeiten = [
    {
      from: 100,
      dauer: 180,
      woerter: [
        { text: 'Institutional', from: 100, bis: 112 },
        { text: 'investors', from: 112, bis: 122 },
        { text: 'own', from: 122, bis: 128 },
        { text: '61.6%,', from: 128, bis: 138 },
        { text: 'BlackRock', from: 150, bis: 162 },
        { text: 'at', from: 162, bis: 168 },
        { text: 'Vanguard', from: 185, bis: 198 },
        { text: 'at', from: 198, bis: 205 },
        { text: 'State', from: 220, bis: 228 },
        { text: 'Street', from: 228, bis: 240 },
      ],
    },
    {
      from: 290,
      dauer: 110,
      woerter: [
        { text: 'Insiders', from: 290, bis: 302 },
        { text: 'hold', from: 302, bis: 310 },
        { text: '0.5%,', from: 310, bis: 325 },
        { text: 'sold', from: 345, bis: 356 },
        { text: '$23.6', from: 356, bis: 370 },
        { text: 'million', from: 370, bis: 385 },
      ],
    },
  ]

  // 1) Start: Gesamt-Institutions aktiv, noch kein einzelner Halter hervorgerückt
  const tInst = ermittleBesitzFokus(saetze, satzZeiten, 0, 110, 0, liste)
  assert.equal(tInst.modus, 'institutionen')
  assert.equal(tInst.eineId, null)
  assert.ok(tInst.aktivIds.has('own.inst1') && tInst.aktivIds.has('own.inst2'))

  // 2) BlackRock alleine
  const tBr = ermittleBesitzFokus(saetze, satzZeiten, 0, 155, 0, liste)
  assert.equal(tBr.modus, 'einzeln')
  assert.equal(tBr.eineId, 'own.inst1')
  assert.deepEqual([...tBr.aktivIds], ['own.inst1'])

  // 3) Vanguard alleine
  const tVan = ermittleBesitzFokus(saetze, satzZeiten, 0, 190, 0, liste)
  assert.equal(tVan.modus, 'einzeln')
  assert.equal(tVan.eineId, 'own.inst2')
  assert.deepEqual([...tVan.aktivIds], ['own.inst2'])

  // 4) State Street alleine
  const tSs = ermittleBesitzFokus(saetze, satzZeiten, 0, 230, 0, liste)
  assert.equal(tSs.modus, 'einzeln')
  assert.equal(tSs.eineId, 'own.inst3')
  assert.deepEqual([...tSs.aktivIds], ['own.inst3'])

  // 5) Insiders zuerst ohne Netto-Sublabel, dann inkl. Insider-Netto-Sublabel
  const tInsFrueh = ermittleBesitzFokus(saetze, satzZeiten, 0, 300, 1, liste, 'sold $23.6 million over 90 days')
  assert.equal(tInsFrueh.modus, 'insider')
  assert.equal(tInsFrueh.eineId, 'own.insider')
  assert.equal(tInsFrueh.zeigeInsiderNetto, false)

  const tInsNetto = ermittleBesitzFokus(saetze, satzZeiten, 0, 350, 1, liste, 'sold $23.6 million over 90 days')
  assert.equal(tInsNetto.modus, 'insider')
  assert.equal(tInsNetto.eineId, 'own.insider')
  assert.equal(tInsNetto.zeigeInsiderNetto, true)
})

test('Bugfix Kap.5 Feinschliff: Kein 2025-Label, NET CASH +$67.6B statt 214%, authentische Inst-Logos', () => {
  // 1) Reine Jahreszahl-Fakten (ende_jahr / anfang_jahr) erzeugen keine Hero-Marke über dem Balken
  const schuldenReihe = {
    id: 'schulden' as const,
    label: 'Debt and cash',
    einheit: 'usd' as const,
    art: 'doppel' as const,
    linien: [
      {
        id: 'schulden',
        label: 'Debt',
        punkte: [
          { jahr: 2024, wert: 25400, schaetzung: false },
          { jahr: 2025, wert: 59300, schaetzung: false },
        ],
      },
      {
        id: 'bargeld',
        label: 'Cash',
        punkte: [
          { jahr: 2024, wert: 95600, schaetzung: false },
          { jahr: 2025, wert: 126900, schaetzung: false },
        ],
      },
    ],
    wacc: null,
    schnitt: null,
    quelle: 'Company filings',
    gross: null,
  }
  const jahrOnly = satzZahlen(['reihe.schulden.ende_jahr'], { 'reihe.schulden.ende_jahr': { text: '2025', wert: null } }, schuldenReihe)
  assert.equal(jahrOnly.marken.length, 0)
  assert.deepEqual(jahrOnly.nebenjahre, [2025])

  // 2) Excess-Cash-Abschlusssatz blendet +$67.6B (NET CASH) ein statt 214% zu wiederholen
  const standAloneOverride = waehleSchuldenNetCashOverride({
    satzText: 'Alphabet could pay off every dollar of debt tomorrow and still sit on a fortress of excess cash.',
    woerter: [],
    satzFrom: 400,
    satzDauer: 120,
    frameAbs: 410,
    aktuellerHeroId: 'reihe.schulden.deckung',
    vorherHeroId: 'reihe.schulden.deckung',
    deckungPctText: '214%',
    netMio: 67600,
    waehrung: 'USD',
  })
  assert.deepEqual(standAloneOverride, {
    caption: 'NET CASH',
    text: '+$67.6B',
    istNetCash: true,
    abFrame: 400,
  })

  // Im gemischten Satz erst 214% zeigen (null), ab "fortress" auf +$67.6B schalten
  const woerterKombi = [
    { text: 'Cash', from: 100, bis: 112 },
    { text: 'covers', from: 112, bis: 122 },
    { text: '214%', from: 122, bis: 138 },
    { text: 'leaving', from: 150, bis: 162 },
    { text: 'a', from: 162, bis: 166 },
    { text: 'fortress', from: 166, bis: 180 },
    { text: 'of', from: 180, bis: 186 },
    { text: 'excess', from: 186, bis: 198 },
    { text: 'cash.', from: 198, bis: 215 },
  ]
  const vorFortress = waehleSchuldenNetCashOverride({
    satzText: 'Cash covers 214%, leaving a fortress of excess cash.',
    woerter: woerterKombi,
    satzFrom: 100,
    satzDauer: 120,
    frameAbs: 130,
    aktuellerHeroId: 'reihe.schulden.deckung',
    vorherHeroId: null,
    deckungPctText: '214%',
    netMio: 67600,
    waehrung: 'USD',
  })
  assert.equal(vorFortress, null)

  const abFortress = waehleSchuldenNetCashOverride({
    satzText: 'Cash covers 214%, leaving a fortress of excess cash.',
    woerter: woerterKombi,
    satzFrom: 100,
    satzDauer: 120,
    frameAbs: 170,
    aktuellerHeroId: 'reihe.schulden.deckung',
    vorherHeroId: null,
    deckungPctText: '214%',
    netMio: 67600,
    waehrung: 'USD',
  })
  assert.equal(abFortress?.caption, 'NET CASH')
  assert.equal(abFortress?.text, '+$67.6B')

  // 3) Authentische Vektor-Logos werden zuverlässig für Großaktionäre erkannt
  assert.equal(erkenneInstLogoId('BlackRock Inc.'), 'blackrock')
  assert.equal(erkenneInstLogoId('Vanguard Capital Management LLC'), 'vanguard')
  assert.equal(erkenneInstLogoId('State Street Corporation'), 'statestreet')
  assert.equal(erkenneInstLogoId('FMR LLC'), 'fidelity')
  assert.equal(erkenneInstLogoId('Geode Capital Management, LLC'), 'geode')
  assert.equal(erkenneInstLogoId('Capital World Investors'), 'capitalgroup')
  assert.equal(erkenneInstLogoId('Norges Bank Investment Management'), 'norgesbank')
  assert.equal(erkenneInstLogoId('Unknown Tiny Fund LP'), null)
})

test('Bugfix Kap.6: FCF-Yield 2013-Ausreißer & 2014–2027e Angleichung, saubere 0–8% Achse & kein "valuation."-Fragment', () => {
  const mkPunkte = (startJahr: number, werte: number[], extra2026_2027: [number, number] = [3.1, 3.6]) => [
    ...werte.map((wert, idx) => ({ jahr: startJahr + idx, wert, schaetzung: false })),
    { jahr: 2026, wert: extra2026_2027[0], schaetzung: true },
    { jahr: 2027, wert: extra2026_2027[1], schaetzung: true },
  ]
  const reihen = [
    {
      id: 'kgv',
      einheit: 'x',
      linien: [{ id: 'kgv', label: 'P/E', punkte: mkPunkte(2014, [24, 26, 25, 27, 23, 25, 29, 26, 22, 24, 26, 31.1], [24, 20]) }],
    },
    {
      id: 'ev_ebitda',
      einheit: 'x',
      linien: [{ id: 'ev_ebitda', label: 'EV/EBITDA', punkte: mkPunkte(2014, [15, 16, 15, 17, 14, 15, 19, 17, 13, 15, 18, 27], [16, 13]) }],
    },
    {
      id: 'ev_rev',
      einheit: 'x',
      linien: [{ id: 'ev_rev', label: 'EV/Sales', punkte: mkPunkte(2014, [5.8, 6.2, 5.9, 6.4, 5.5, 5.8, 7.1, 6.9, 4.9, 5.8, 7.2, 10], [6.7, 5.3]) }],
    },
    {
      id: 'fcf_rendite',
      einheit: 'pct',
      linien: [
        {
          id: 'fcf_rendite',
          label: 'Free cash flow yield',
          // Enthält fehlerhaften Ausreißer 58.2 % im Jahr 2013
          punkte: mkPunkte(2013, [58.2, 3.1, 3.4, 4.0, 3.6, 3.2, 3.5, 3.9, 4.4, 5.5, 3.8, 2.7, 1.8], [2.6, 3.3]),
        },
      ],
    },
  ]

  const bereinigt = bereinigeBewertungsReihen(reihen)
  const fcfBereinigt = bereinigt.find((r) => r.id === 'fcf_rendite')!
  const fcfJahre = fcfBereinigt.linien[0]!.punkte.map((p) => p.jahr)
  assert.equal(fcfJahre[0], 2014)
  assert.ok(!fcfJahre.includes(2013), '2013-Ausreißer muss entfernt sein')
  assert.equal(fcfJahre[fcfJahre.length - 1], 2027)

  const maxFcf = Math.max(...fcfBereinigt.linien[0]!.punkte.map((p) => p.wert))
  const fcfAchse = berechneJahresAchse(0, maxFcf)
  assert.ok(fcfAchse.oben <= 8, `Erwartet saubere FCF-Yield-Achse <= 8 %, erhalten: ${fcfAchse.oben}`)

  // Auch isoliert ohne die anderen Multiples wird ein 58%-Startausreißer zuverlässig entfernt
  const fcfSolo = bereinigeBewertungsReihen([reihen[3]!])
  assert.equal(fcfSolo[0]!.linien[0]!.punkte[0]!.jahr, 2014)

  // Isoliertes Einzelwort "valuation." nach Satzende wird sauber entfernt
  assert.equal(
    bereinigeDoppelteArtikel('EV/EBITDA compares enterprise value to profit before interest, tax, and depreciation. valuation.'),
    'EV/EBITDA compares enterprise value to profit before interest, tax, and depreciation.',
  )
})

test('Bugfix Kap.7: Scorecard-Aufdeckung, Wide Moat, flackerfreie Bull-Case-Läufe, Accumulation Zone & 0.6s Disclaimer-Pause', () => {
  // 1) Alle 4 Scorecard-Säulen (auch wenn alles in einem Satz oder mit fokus="scorecard") werden sequenziell aufgedeckt
  const spalten = [
    { titel: 'Dividend yield', score: 6 },
    { titel: 'Dividend growth', score: 7 },
    { titel: 'Earnings growth', score: 9 },
    { titel: 'Moat', score: 7 },
  ]
  const scSaetze = [
    {
      text: 'On the scorecard, dividend yield scores 6 out of 10, dividend growth scores 7 out of 10, earnings growth is 9 out of 10, and moat is 7 out of 10.',
      faktIds: ['sc.dividendenertrag', 'sc.dividendenwachstum', 'sc.gewinnwachstum', 'sc.burggraben'],
      visual: { szene: 'scorecard_spalten', fokus: 'scorecard' },
    },
  ]
  const scZeiten = [
    {
      from: 100,
      dauer: 180,
      woerter: [
        { text: 'dividend', from: 112, bis: 122 },
        { text: 'yield', from: 122, bis: 132 },
        { text: 'dividend', from: 150, bis: 160 },
        { text: 'growth', from: 160, bis: 170 },
        { text: 'earnings', from: 190, bis: 202 },
        { text: 'growth', from: 202, bis: 212 },
        { text: 'moat', from: 235, bis: 248 },
      ],
    },
  ]
  const vorYield = ermittleScorecardReveals({ spalten, saetze: scSaetze, satzZeiten: scZeiten, laufSaetze: [0], basisFrame: 100, frame: 5 })
  assert.deepEqual(vorYield.offen, [false, false, false, false])

  const beiMoat = ermittleScorecardReveals({ spalten, saetze: scSaetze, satzZeiten: scZeiten, laufSaetze: [0], basisFrame: 100, frame: 145 })
  assert.deepEqual(beiMoat.offen, [true, true, true, true])
  assert.equal(beiMoat.aktivIndex, 3)

  // 2) Moat Status Label ("Wide Moat" statt "Warning") & Skript-Korrektur ("7 out of 10 wide moat")
  assert.equal(moatStatusTitelAusScore(7), 'Wide Moat')
  assert.equal(moatStatusTitelAusScore(6), 'Narrow Moat')
  assert.equal(moatStatusTitelAusScore(4), 'No Moat')
  assert.equal(
    bereinigeDoppelteArtikel('Alphabet scores 29 out of 40 with a 7 out of 10 narrow moat.'),
    'Alphabet scores 29 out of 40 with a 7 out of 10 wide moat.',
  )

  // 3) Konsekutive risiko_karte Sätze (verschiedene risk.* fokus) bleiben in EINEM SatzLauf (kein Bull-Case-Flackern)
  const riskProps = {
    ...AKTIEN_ANALYSE_DEFAULT_PROPS,
    saetze: [
      { id: 'r1', abschnittId: 'fazit' as const, text: 'Risk 1', visual: { szene: 'risiko_karte' as const, fokus: 'risk.1', betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] }, faktIds: ['risk.1'], audioUrl: null, dauerMs: 3000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
      { id: 'r2', abschnittId: 'fazit' as const, text: 'Risk 2', visual: { szene: 'risiko_karte' as const, fokus: 'risk.2', betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] }, faktIds: ['risk.2'], audioUrl: null, dauerMs: 3000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
      { id: 'r3', abschnittId: 'fazit' as const, text: 'Bull strengths', visual: { szene: 'risiko_karte' as const, fokus: 'bull', betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] }, faktIds: [], audioUrl: null, dauerMs: 3000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
    ],
  }
  const tlRisk = berechneLongTimeline(riskProps)
  const laeufe = satzLaeufe({ p: riskProps, t: tlRisk, block: tlRisk.bloecke[0]! })
  assert.equal(laeufe.length, 1, 'risiko_karte darf bei Fokuswechsel innerhalb Kap.7 nicht flackern/neu mounten')
  assert.deepEqual(laeufe[0]!.saetze, [0, 1, 2])

  // 4) Accumulation Zone Valuation Callout & AVG-Label stimmen mit dem gesprochenen Multiple überein
  const bew5y = ermittleFazitBewertung({
    fakten: {
      'val.ev_ebitda_abstand': { label: 'Above its own 5-year middle', text: '+21.7%', wert: 21.7 },
      'reihe.ev_ebitda.abstand': { label: 'Above its own 10-year average', text: '+54.2%', wert: 54.2 },
    },
    reihen: [{ id: 'ev_ebitda', schnitt: { jahre: 10, wert: 17.5 } }],
    fazitFaktIds: ['val.ev_ebitda_abstand', 'fazit.urteil'],
  })
  assert.equal(bew5y?.calloutTitle, 'EV / EBITDA VS. 5Y AVG')
  assert.equal(bew5y?.avgLabel, '5Y AVG')
  assert.equal(bew5y?.text, '+21.7%')
  assert.equal(bew5y?.istGuenstiger, false)

  const bew10y = ermittleFazitBewertung({
    fakten: {
      'val.ev_ebitda_abstand': { label: 'Above its own 5-year middle', text: '+21.7%', wert: 21.7 },
      'reihe.ev_ebitda.abstand': { label: 'Above its own 10-year average', text: '+54.2%', wert: 54.2 },
    },
    reihen: [{ id: 'ev_ebitda', schnitt: { jahre: 10, wert: 17.5 } }],
    fazitFaktIds: ['reihe.ev_ebitda.abstand', 'fazit.urteil'],
  })
  assert.equal(bew10y?.calloutTitle, 'EV / EBITDA VS. 10Y AVG')
  assert.equal(bew10y?.avgLabel, '10Y AVG')
  assert.equal(bew10y?.text, '+54.2%')

  // 5) 0,6 Sekunden Pause (LONG_DISCLAIMER_PAUSE = 18 Frames) nach letztem Verdict vor Disclaimer
  const endeProps = {
    ...AKTIEN_ANALYSE_DEFAULT_PROPS,
    saetze: [
      { id: 'f1', abschnittId: 'fazit' as const, text: 'The business yes, the price no.', visual: { szene: 'fazit_antwort' as const, fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] }, faktIds: ['fazit.urteil'], audioUrl: null, dauerMs: 2000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
      { id: 'd1', abschnittId: 'fazit' as const, text: 'I own shares of Alphabet. Cheers.', visual: { szene: 'disclaimer' as const, fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] }, faktIds: [], audioUrl: null, dauerMs: 2000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
    ],
  }
  const tlEnde = berechneLongTimeline(endeProps)
  const sVerdict = tlEnde.saetze[0]!
  const sDisc = tlEnde.saetze[1]!
  assert.equal(sDisc.from - (sVerdict.from + sVerdict.dauer), LONG_DISCLAIMER_PAUSE)
  assert.equal(LONG_DISCLAIMER_PAUSE, 18)
})

test('Bugfix Kap.7 Optimierung: Forward FY26e Bewertung, Dual-Marker Slider, Pullback-Animation & schrittweises TOTAL 0->29/40', () => {
  // 1) Schrittweises TOTAL 0 -> 6 -> 13 -> 22 -> 29 beim Aufdecken der 4 Scorecard-Karten
  const spalten = [
    { titel: 'Dividend yield', score: 6 },
    { titel: 'Dividend growth', score: 7 },
    { titel: 'Earnings growth', score: 9 },
    { titel: 'Moat', score: 7 },
  ]
  const scSaetze = [
    {
      text: 'Dividend yield scores 6, dividend growth scores 7, earnings growth scores 9, and moat scores 7.',
      faktIds: ['sc.dividendenertrag', 'sc.dividendenwachstum', 'sc.gewinnwachstum', 'sc.burggraben'],
      visual: { szene: 'scorecard_spalten', fokus: 'scorecard' },
    },
  ]
  const scZeiten = [
    {
      from: 100,
      dauer: 180,
      woerter: [
        { text: 'Dividend', from: 112, bis: 120 },
        { text: 'yield', from: 120, bis: 128 },
        { text: 'dividend', from: 145, bis: 155 },
        { text: 'growth', from: 155, bis: 165 },
        { text: 'earnings', from: 185, bis: 196 },
        { text: 'growth', from: 196, bis: 206 },
        { text: 'moat', from: 230, bis: 245 },
      ],
    },
  ]
  assert.equal(ermittleScorecardReveals({ spalten, saetze: scSaetze, satzZeiten: scZeiten, laufSaetze: [0], basisFrame: 100, frame: 5 }).laufenderGesamtScore, 0)
  assert.equal(ermittleScorecardReveals({ spalten, saetze: scSaetze, satzZeiten: scZeiten, laufSaetze: [0], basisFrame: 100, frame: 15 }).laufenderGesamtScore, 6)
  assert.equal(ermittleScorecardReveals({ spalten, saetze: scSaetze, satzZeiten: scZeiten, laufSaetze: [0], basisFrame: 100, frame: 50 }).laufenderGesamtScore, 13)
  assert.equal(ermittleScorecardReveals({ spalten, saetze: scSaetze, satzZeiten: scZeiten, laufSaetze: [0], basisFrame: 100, frame: 90 }).laufenderGesamtScore, 22)
  assert.equal(ermittleScorecardReveals({ spalten, saetze: scSaetze, satzZeiten: scZeiten, laufSaetze: [0], basisFrame: 100, frame: 140 }).laufenderGesamtScore, 29)

  // 2) Forward FY26e vs Trailing FY25 auf Basis der Bewertungsreihe
  const evReihe = {
    id: 'ev_ebitda',
    schnitt: { jahre: 10, wert: 17.5 },
    linien: [
      {
        id: 'ev_ebitda',
        punkte: [
          { jahr: 2024, wert: 18.0, schaetzung: false },
          { jahr: 2025, wert: 27.0, schaetzung: false },
          { jahr: 2026, wert: 20.0, schaetzung: true },
          { jahr: 2027, wert: 17.0, schaetzung: true },
        ],
      },
    ],
  }
  const fwdBew = ermittleFazitBewertung({
    fakten: { 'val.ev_ebitda_abstand': { label: 'Above 5y middle', text: '+54%', wert: 54 } },
    reihen: [evReihe],
    fazitFaktIds: ['val.ev_ebitda_abstand', 'fazit.urteil'],
  })
  assert.equal(fwdBew?.istForward, true)
  assert.equal(fwdBew?.calloutTitle, 'EV / EBITDA (FY26e) VS. 10Y AVG')
  assert.equal(fwdBew?.forwardLabel, 'FY26e Forward')
  assert.equal(fwdBew?.forwardMultipleText, '20x')
  assert.equal(fwdBew?.trailingLabel, 'FY25 Trailing')
  assert.equal(fwdBew?.trailingMultipleText, '27x')
  assert.equal(fwdBew?.wert, 14.3)
  assert.equal(fwdBew?.text, '+14.3%')
  assert.ok((fwdBew?.trailingSliderPosPct ?? 0) > (fwdBew?.sliderPosPct ?? 0))

  // 3) 3-stufiges Forward-Verdict-Badge
  assert.equal(bewertungsFazitAusForward(7, -14.0).badge, 'ATTRACTIVE · ACCUMULATE')
  assert.equal(bewertungsFazitAusForward(7, 14.3).badge, 'FAIRLY VALUED · ACCUMULATE ON DIPS')
  assert.equal(bewertungsFazitAusForward(7, 25.0).badge, 'EXPENSIVE · WAIT FOR PULLBACK')
  assert.equal(bewertungsFazitAusForward(5.5, -14.0).badge, 'PASS · WEAK MOAT')

  // 4) Pullback-Highlight startet exakt beim ersten Pullback-/Below-Cue ("pullback" -> 310)
  const pbFrame = ermittlePullbackHighlightFrame({
    saetze: [
      { text: 'On FY26e forward EV/EBITDA, Alphabet trades near 20x.', visual: { szene: 'fazit_antwort' } },
      { text: 'A moderate pullback pushes the multiple below its historical middle.', visual: { szene: 'fazit_antwort' } },
    ],
    satzZeiten: [
      { from: 200, dauer: 90, woerter: [] },
      {
        from: 290,
        dauer: 120,
        woerter: [
          { text: 'A', from: 290, bis: 295 },
          { text: 'moderate', from: 295, bis: 310 },
          { text: 'pullback', from: 310, bis: 330 },
          { text: 'pushes', from: 330, bis: 345 },
        ],
      },
    ],
    laufSaetze: [0, 1],
  })
  assert.equal(pbFrame, 310)
})

test('Bugfix Kap.7 Finale: Kein Rücksprung auf Bull/Bear, -9% Forward-Fazit konsistent, "earning. earnings"-Fix & Musik-Fallback', () => {
  // 1) Monotone Kap.7 Szenenfolge verhindert Rücksprung auf risiko_karte nach der Scorecard (01:10-01:42)
  const fazitSaetze = [
    { text: 'Risk 1 threatens search.', faktIds: ['risk.1'], visual: { szene: 'risiko_karte', fokus: 'risk.1' } },
    { text: 'Dividend yield scores 6.', faktIds: ['sc.dividendenertrag'], visual: { szene: 'scorecard_spalten', fokus: 'dividendenertrag' } },
    { text: 'Moat scores 7.', faktIds: ['sc.burggraben'], visual: { szene: 'scorecard_spalten', fokus: 'burggraben' } },
    { text: 'So how do we price a wide moat business?', faktIds: [], visual: { szene: 'risiko_karte', fokus: null } },
    { text: 'On forward EV/EBITDA it sits below average.', faktIds: ['val.fwd_ev_ebitda_abstand'], visual: { szene: 'risiko_karte', fokus: null } },
    { text: 'I own shares.', faktIds: [], visual: { szene: 'disclaimer', fokus: null } },
    { text: 'Cheers.', faktIds: [], visual: { szene: 'schluss', fokus: null } },
  ]
  const korrigiert = korrigiereFazitSzenen(fazitSaetze)
  assert.deepEqual(
    korrigiert.map((s) => s.visual.szene),
    ['risiko_karte', 'scorecard_spalten', 'scorecard_spalten', 'fazit_antwort', 'fazit_antwort', 'disclaimer', 'schluss'],
  )

  // 2) -9% Forward-Discount erzeugt differenziertes Fazit konsistent zu FAIRLY VALUED · ACCUMULATE ON DIPS
  const fwd9 = bewertungsFazitAusForward(7, -9)
  assert.equal(fwd9.badge, 'FAIRLY VALUED · ACCUMULATE ON DIPS')
  assert.equal(fwd9.text, 'Is it a high-quality business? Yes — and at a forward discount, the price is starting to make sense.')

  // 3) haengeRisikoUndFazit rüstet FY26e Forward-Daten nach und aktualisiert veraltetes "price no"-Fazit
  const blatt = {
    ticker: 'GOOG',
    firmenname: 'Alphabet',
    isin: null,
    symbolYahoo: 'GOOG',
    sektor: 'Technology',
    branche: 'Internet',
    beschreibung: '',
    website: null,
    exportDatum: '2026-12-05',
    kursDatum: '2026-12-05',
    fakten: [
      { id: 'moat.score', label: 'Moat', wert: 7, text: '7 out of 10', einheit: 'score' as const, stichtag: '2026-12-05', quelle: 'Moat' },
      { id: 'fazit.urteil', label: 'Verdict', wert: null, text: 'The business yes, the price no.', einheit: 'text' as const, stichtag: '2026-12-05', quelle: 'alt' },
    ],
    chart: null,
    moat: null,
    burggraben: null,
    scorecard: [],
    segmente: null,
    geografien: null,
    reihen: [
      {
        id: 'ev_ebitda' as const,
        label: 'EV/EBITDA',
        einheit: 'x' as const,
        art: 'linien' as const,
        linien: [
          {
            id: 'ev_ebitda',
            label: 'EV/EBITDA',
            punkte: [
              { jahr: 2025, wert: 27, schaetzung: false },
              { jahr: 2026, wert: 20, schaetzung: true },
            ],
          },
        ],
        wacc: null,
        schnitt: { wert: 22, jahre: 10, fenster: 10, nurPositiv: true },
        quelle: 'Filings',
        gross: null,
      },
    ],
    logoUrl: null,
    waehrung: 'USD',
    hinweise: [],
  }
  haengeRisikoUndFazit(blatt)
  assert.equal(blatt.fakten.find((f) => f.id === 'val.fwd_ev_ebitda')?.text, '20x')
  assert.equal(blatt.fakten.find((f) => f.id === 'val.fwd_ev_ebitda_abstand')?.wert, -9.1)
  assert.equal(
    blatt.fakten.find((f) => f.id === 'fazit.urteil')?.text,
    'Is it a high-quality business? Yes — and at a forward discount, the price is starting to make sense.',
  )

  // 4) Wortstamm-Doppelung "earning. earnings growth" wird sauber entfernt
  assert.equal(
    bereinigeDoppelteArtikel('Dividend growth is 7. earning. earnings growth scores 9.'),
    'Dividend growth is 7. earnings growth scores 9.',
  )

  // 5) Einzelkapitel-Rendern von Kapitel 7 erzwingt Clean Voice ohne Hintergrundmusik
  const fazitProjekt: LongformProjektZustand = {
    version: 1,
    ticker: 'GOOG',
    thema: 'Test',
    denkstufe: 'medium',
    faktenblatt: blatt,
    gewaehlterHook: null,
    skript: {
      leitfrage: 'Can GOOG compound?',
      hookTyp: 'frage',
      abschnitte: [
        {
          id: 'fazit',
          titel: 'Risks & verdict',
          saetze: [
            { id: 'fz1', text: 'Cheers.', faktIds: [], visual: { szene: 'schluss', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] } },
          ],
        },
      ],
      kernphrasen: [],
    },
    stimme: { stimmeId: LONGFORM_STIMME_STANDARD, saetze: {} },
    bilder: {},
    musik: { aktiv: true, pegel: 0, tracks: [] },
    varianten: { akzent: '#E9B44C', kameraSeed: 1, font: 'serif' } as LongformProjektZustand['varianten'],
    investiert: true,
    wiedergabeTempo: 1,
  }
  const fazitProps = baueAnalyseProps(fazitProjekt, [])
  assert.equal(fazitProps?.musik.aktiv, false)
  assert.equal(fazitProps?.musik.pegel, 0)
  assert.equal(fazitProps?.musik.tracks.length ?? 0, 0)
})

test('Bugfix ElevenLabs-Musik: Fingerprint auf dauerMs, gezielte Kapitelwahl & Race-Merge', () => {
  const basisZustand: LongformProjektZustand = {
    version: 1,
    thema: 'Test',
    faktenblatt: {
      ticker: 'AAPL',
      firmenname: 'Apple',
      sektor: 'Technology',
      branche: 'Consumer Electronics',
      datum: '2026-01-01',
      waehrung: 'USD',
      fakten: [],
      chart: null,
      moat: null,
      burggraben: null,
      scorecard: [],
      segmente: null,
      geografien: null,
      reihen: [],
      logoUrl: null,
      hinweise: [],
    },
    quellen: [],
    hooks: null,
    gewaehlterHook: null,
    skript: {
      leitfrage: 'Can Apple compound?',
      hookTyp: 'frage',
      abschnitte: [
        {
          id: 'chart10k',
          titel: '10 years',
          saetze: [
            {
              id: 'c1',
              text: 'Imagine investing ten thousand dollars into Apple ten years ago.',
              faktIds: [],
              visual: { szene: 'chart10k', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
        {
          id: 'fazit',
          titel: 'Verdict',
          saetze: [
            {
              id: 'f1',
              text: 'On a forward basis, Apple looks fairly valued.',
              faktIds: [],
              visual: { szene: 'kaufzone', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
      ],
      kernphrasen: [],
    },
    stimme: {
      global: { tempo: 1, stabilitaet: 0.5, stil: 0.2 },
      saetze: {
        c1: { aktiv: 't1', takes: [{ id: 't1', pfad: 'u/p/stimme/c1.mp3', dauerMs: 12000, woerter: [], fp: 'a' }] },
        f1: { aktiv: 't2', takes: [{ id: 't2', pfad: 'u/p/stimme/f1.mp3', dauerMs: 14000, woerter: [], fp: 'b' }] },
      },
    },
    bilder: {},
    musik: { aktiv: true, pegel: 50 },
    musikStuecke: {},
    varianten: {
      hookSzene: 'hook_zahl',
      chartStil: 'linie_flaeche',
      moatLayout: 'karten',
      aboPosition: 0.5,
      aboText: 'Subscribe',
      akzent: '#E9B44C',
      kameraSeed: 1,
    },
    denkstufe: 'medium',
    investiert: true,
    wiedergabeTempo: 1,
  }

  const cAbschnitt = basisZustand.skript!.abschnitte[0]!
  const fAbschnitt = basisZustand.skript!.abschnitte[1]!
  const fpC12 = musikFingerprint(musikPrompt(basisZustand, cAbschnitt), 12000)
  const fpF14 = musikFingerprint(musikPrompt(basisZustand, fAbschnitt), 14000)

  // 1) SHA-1 16-Hex deterministisch & empfindlich auf dauerMs und Text
  assert.match(fpC12, /^[0-9a-f]{16}$/)
  assert.notEqual(fpC12, musikFingerprint(musikPrompt(basisZustand, cAbschnitt), 15000))
  assert.notEqual(fpC12, musikFingerprint(`${musikPrompt(basisZustand, cAbschnitt)} extra`, 12000))

  // 2) Fehlendes Kapitel (fazit fehlt -> offen) und aktualisiertes dauerMs (-> chart10k offen)
  const nurChart = {
    ...basisZustand,
    musikStuecke: { chart10k: { pfad: 'u/p/musik/chart10k.mp3', fp: fpC12 } },
  }
  assert.deepEqual(
    offeneMusikAbschnitte(nurChart, 'individuell').map((a) => a.id),
    ['fazit'],
  )

  const geaenderteDauer = {
    ...nurChart,
    stimme: {
      ...nurChart.stimme,
      saetze: {
        ...nurChart.stimme.saetze,
        c1: { aktiv: 't1b', takes: [{ id: 't1b', pfad: 'u/p/stimme/c1b.mp3', dauerMs: 18500, woerter: [], fp: 'a2' }] },
      },
    },
  }
  // Spar-Modus ('bibliothek'): bestehendes Bett bleibt auch bei dauerMs-Änderung gültig ($0 Nachkosten)
  assert.deepEqual(
    offeneMusikAbschnitte(geaenderteDauer, 'bibliothek').map((a) => a.id),
    ['fazit'],
  )
  // Individuell-Modus: dauerMs-Änderung markiert Kapitel als offen
  assert.deepEqual(
    offeneMusikAbschnitte(geaenderteDauer, 'individuell').map((a) => a.id),
    ['chart10k', 'fazit'],
  )

  // 3) Gezielte Kapitelauswahl priorisiert 'fazit', obwohl 'chart10k' noch offen ist
  const zielFazit = waehleNaechstenMusikAbschnitt(geaenderteDauer, { abschnittId: 'fazit', modus: 'individuell' })
  assert.equal(zielFazit.ziel?.id, 'fazit')
  assert.equal(zielFazit.offenGesamt, 2)
  assert.equal(zielFazit.offenNachZiel, 1)

  const alleAktuell = {
    ...nurChart,
    musikStuecke: {
      chart10k: { pfad: 'u/p/musik/chart10k.mp3', fp: fpC12 },
      fazit: { pfad: 'u/p/musik/fazit.mp3', fp: fpF14 },
    },
  }
  assert.equal(waehleNaechstenMusikAbschnitt(alleAktuell, { abschnittId: 'fazit' }).ziel, null)
  assert.equal(waehleNaechstenMusikAbschnitt(alleAktuell, { abschnittId: 'fazit', erzwingen: true }).ziel?.id, 'fazit')

  // 4) Race-Condition-Merge erhält bestehende/parallele ElevenLabs-Betten
  const gemergt = fuegeMusikStueckeZusammen(
    { chart10k: { pfad: 'u/p/musik/chart10k.mp3', fp: fpC12 } },
    { fazit: { pfad: 'u/p/musik/fazit.mp3', fp: fpF14 } },
  )
  assert.equal(gemergt?.chart10k?.fp, fpC12)
  assert.equal(gemergt?.fazit?.fp, fpF14)

  // 5) ElevenLabs Spar-Modus Bibliothek: 8 Tracks decken alle Stimmungen, Anti-Monotonie & stabiler Speicherpfad
  assert.equal(LONGFORM_BIBLIOTHEK_TRACKS.length, 8)
  for (const stimmung of LONGFORM_MUSIK_STIMMUNGEN) {
    assert.ok(
      LONGFORM_BIBLIOTHEK_TRACKS.some((t) => t.stimmung === stimmung && t.sekunden >= 120 && t.sekunden <= 135),
      `Stimmung ${stimmung} fehlt in LONGFORM_BIBLIOTHEK_TRACKS`,
    )
  }

  const libPlan = planeBibliothekFuerAbschnitte(LONGFORM_AKTIVE_ABSCHNITTE, 7)
  let vorherTrackId: string | null = null
  for (const kapId of LONGFORM_AKTIVE_ABSCHNITTE) {
    const t = libPlan[kapId]!
    assert.ok(t, `Bibliothek-Track für ${kapId} fehlt`)
    assert.ok(ABSCHNITT_STIMMUNG[kapId].includes(t.stimmung))
    assert.notEqual(t.id, vorherTrackId, `Direkte Track-Wiederholung bei ${kapId}`)
    vorherTrackId = t.id
  }

  const speicherPfad = bibliothekSpeicherPfad('owner-123', 'lib-warm-1')
  assert.equal(speicherPfad, 'owner-123/musik-bibliothek/lib-warm-1.mp3')
  assert.equal(bibliothekFingerprint('lib-warm-1'), 'lib:lib-warm-1')
})

test('YouTube Longform-Upload: Kapitel-Timestamps, Titel, Beschreibung, Disclosure & Tags', () => {
  assert.equal(formatYoutubeTimestamp(0), '00:00')
  assert.equal(formatYoutubeTimestamp(75), '01:15')
  assert.equal(formatYoutubeTimestamp(3665), '1:01:05')

  const zustand: LongformProjektZustand = {
    version: 1,
    thema: 'Test',
    faktenblatt: {
      ticker: 'MSFT',
      firmenname: 'Microsoft Corporation Common Stock',
      sektor: 'Technology',
      branche: 'Software Infrastructure',
      datum: '2026-01-01',
      waehrung: 'USD',
      fakten: [],
      chart: null,
      moat: null,
      burggraben: null,
      scorecard: [],
      segmente: null,
      geografien: null,
      reihen: [],
      logoUrl: null,
      hinweise: [],
    },
    quellen: [],
    hooks: null,
    gewaehlterHook: null,
    skript: {
      leitfrage: 'Can Microsoft keep compounding free cash flow?',
      hookTyp: 'frage',
      abschnitte: [
        {
          id: 'chart10k',
          titel: '10 years, $10,000',
          saetze: [
            {
              id: 's1',
              text: 'Imagine investing $10,000 into Microsoft ten years ago.',
              faktIds: [],
              visual: { szene: 'chart10k', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
        {
          id: 'geschaeft',
          titel: 'How they make money',
          saetze: [
            {
              id: 's2',
              text: 'Cloud and enterprise software drive recurring revenue.',
              faktIds: [],
              visual: { szene: 'text_bild', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
        {
          id: 'fazit',
          titel: 'Risks, scorecard & buy zone',
          saetze: [
            {
              id: 's3',
              text: 'Valuation remains reasonable relative to growth.',
              faktIds: [],
              visual: { szene: 'schluss', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
      ],
      kernphrasen: [],
    },
    stimme: {
      global: { tempo: 1, stabilitaet: 0.5, stil: 0.2 },
      saetze: {
        s1: { aktiv: 't1', takes: [{ id: 't1', pfad: 'u/p/s1.mp3', dauerMs: 75000, woerter: [], fp: 'a' }] },
        s2: { aktiv: 't2', takes: [{ id: 't2', pfad: 'u/p/s2.mp3', dauerMs: 105000, woerter: [], fp: 'b' }] },
        s3: { aktiv: 't3', takes: [{ id: 't3', pfad: 'u/p/s3.mp3', dauerMs: 60000, woerter: [], fp: 'c' }] },
      },
    },
    bilder: {
      s2: { id: 'b1', quelle: 'wikimedia', art: 'foto', pfad: 'u/p/b1.jpg', breite: 1200, hoehe: 800, credit: 'Photo by Example / CC BY 4.0', suchbegriff: 'cloud' },
    },
    kapitelDateien: {
      chart10k: { pfad: 'u/p/k1.mp4', dauerMs: 75000 },
      geschaeft: { pfad: 'u/p/k2.mp4', dauerMs: 105000 },
    },
    musik: { aktiv: true, pegel: 50 },
    varianten: {
      hookSzene: 'hook_zahl',
      chartStil: 'linie_flaeche',
      moatLayout: 'karten',
      aboPosition: 0.5,
      aboText: 'Subscribe',
      akzent: '#E9B44C',
      kameraSeed: 1,
    },
    denkstufe: 'medium',
    investiert: true,
    wiedergabeTempo: 1,
  }

  const ts = baueLongformKapitelTimestamps(zustand, [])
  assert.equal(ts.length, 3)
  assert.equal(ts[0]!.zeit, '00:00')
  assert.equal(ts[1]!.zeit, '01:15')
  assert.equal(ts[2]!.zeit, '03:00')

  const titel = baueLongformYoutubeTitel(zustand)
  assert.ok(titel.length > 10 && titel.length <= 68)
  assert.ok(titel.includes('Microsoft'))
  assert.ok(!/\bstock\s+analysis\b/i.test(titel))
  assert.ok(!/\(MSFT\)/.test(titel))
  assert.equal(pruefeBrowseTitelQualitaet(titel).ok, true)
  const kandidaten = baueLongformTitelKandidaten(zustand)
  assert.ok(kandidaten.length >= 4)
  for (const k of kandidaten) {
    assert.equal(pruefeBrowseTitelQualitaet(k).ok, true, `Kandidat verfehlt Browse-Check: ${k}`)
  }

  const beschreibungJa = baueLongformYoutubeBeschreibung(zustand, [])
  assert.ok(beschreibungJa.length <= 4900)
  assert.ok(beschreibungJa.includes('Chapters:\n00:00 10 years, $10,000\n01:15 How they make money\n03:00 Risks, scorecard & buy zone'))
  assert.ok(beschreibungJa.includes('Disclosure: I hold a position in Microsoft (MSFT)'))
  assert.ok(beschreibungJa.includes('Photo by Example / CC BY 4.0'))
  assert.ok(beschreibungJa.includes('Disclaimer:'))

  const beschreibungNein = baueLongformYoutubeBeschreibung({ ...zustand, investiert: false }, [])
  assert.ok(beschreibungNein.includes('Disclosure: I do not hold a position in Microsoft (MSFT)'))

  const tags = baueLongformYoutubeTags(zustand)
  assert.ok(tags.length >= 5 && tags.length <= 30)
  assert.ok(tags.join(',').length <= 500)
  assert.ok(tags.includes('MSFT'))
  assert.ok(tags.includes('Microsoft'))
})

test('Autonomer Longform-Agent: Scheduler, Daten-Auditor, Wochenplan-Parser, Keyframes & Audio-QA', () => {
  // 1) Wochenplan-Parser für alle 3 Longform-Modelle inkl. Wochentag, Uhrzeit, Thema & Hinweise
  const plan = parseWochenplanText(`
    # Kommentarzeile
    Montag 18:00 | Aktienanalyse | SPGI | Monopol-Preismacht | Fokus auf Ratings
    Mittwoch 19:30 | Aktienduell | MSFT vs GOOGL | Cloud-Kampf | Bruttomarge weglassen
    Freitag 16:00 | Earnings | ASML | Q4 2025 Net Bookings
  `)
  assert.equal(plan.length, 3)
  assert.equal(plan[0]!.typ, 'aktienanalyse')
  assert.equal(plan[0]!.ticker, 'SPGI')
  assert.equal(plan[0]!.wochentag, 'Montag')
  assert.equal(plan[0]!.uhrzeit, '18:00')
  assert.ok(plan[0]!.startAm)
  assert.equal(plan[1]!.typ, 'aktienduell')
  assert.equal(plan[1]!.ticker, 'MSFT')
  assert.equal(plan[1]!.tickerB, 'GOOGL')
  assert.equal(plan[1]!.hinweise, 'Bruttomarge weglassen')
  assert.equal(plan[2]!.typ, 'quarterly_earnings')
  assert.equal(plan[2]!.ticker, 'ASML')

  // 2) Zeitzonen-Scheduler (heute noch zukünftig vs. nächste Woche)
  const moMorgen = new Date('2026-12-14T08:00:00+01:00') // Montag 08:00 Berlin
  const heuteAbend = berechneNaechstenStartIso({ wochentag: 'Montag', uhrzeit: '18:00', jetzt: moMorgen })
  assert.ok(heuteAbend.anzeigeLabel.includes('14.12.2026'))
  const heuteSchonVorbei = berechneNaechstenStartIso({ wochentag: 'Montag', uhrzeit: '07:00', jetzt: moMorgen })
  assert.ok(heuteSchonVorbei.anzeigeLabel.includes('21.12.2026'))
  assert.equal(istAuftragFaellig({ status: 'wartend', startAm: heuteSchonVorbei.startAmIso }, moMorgen), false)
  assert.equal(istAuftragFaellig({ status: 'wartend', startAm: '2026-12-14T06:00:00Z' }, moMorgen), true)
  assert.ok(formatCountdown(heuteAbend.startAmIso, moMorgen.getTime()).includes('Std.'))

  // 3) Keyframe-Auswahl über alle 3 Longform-Modelle (nie Frame 0)
  const lfFrames = waehleLongformQaZeitpunkte(AKTIEN_ANALYSE_DEFAULT_PROPS, 20)
  assert.ok(lfFrames.length >= 1)
  assert.ok(lfFrames.every((f) => f.frame >= 1 && f.sekunden >= 0))

  const duelFrames = waehleDuelQaZeitpunkte(DEFAULT_DUEL_PLAN, 21)
  assert.equal(duelFrames.length, 21)
  assert.ok(duelFrames.every((f) => f.frame >= 1 && f.kapitelId))

  const earningsFrames = waehleEarningsQaZeitpunkte(DEFAULT_EARNINGS_PLAN, 12)
  assert.equal(earningsFrames.length, 12)
  assert.ok(earningsFrames.every((f) => f.frame >= 1 && f.kapitelId))

  // 4) Audio-QA für Aktienanalyse/Aktienduell & Quarterly Earnings
  const probeOkEarnings = JSON.stringify({
    format: { duration: '440.0' },
    streams: [{ codec_type: 'video' }, { codec_type: 'audio' }],
  })
  const ffOk = `
[Parsed_volumedetect_0 @ 0x1] mean_volume: -18.4 dB
[Parsed_volumedetect_0 @ 0x1] max_volume: -1.2 dB
[silencedetect @ 0x2] silence_start: 0.0
[silencedetect @ 0x2] silence_end: 0.35 | silence_duration: 0.35
`
  const audioOkEarnings = bewerteAudioMessung(parseFfmpegAudioAusgabe(probeOkEarnings, ffOk), 'quarterly_earnings')
  assert.equal(audioOkEarnings.ok, true)
  assert.equal(audioOkEarnings.kritischeFehler.length, 0)

  const probeKurz = JSON.stringify({
    format: { duration: '95.0' },
    streams: [{ codec_type: 'video' }, { codec_type: 'audio' }],
  })
  const ffStummUndLuecke = `
[silencedetect @ 0x2] silence_start: 12.0
[silencedetect @ 0x2] silence_end: 16.5 | silence_duration: 4.5
[Parsed_volumedetect_0 @ 0x1] mean_volume: -58.0 dB
[Parsed_volumedetect_0 @ 0x1] max_volume: -42.0 dB
`
  const audioKaputt = bewerteAudioMessung(parseFfmpegAudioAusgabe(probeKurz, ffStummUndLuecke), 'quarterly_earnings')
  assert.equal(audioKaputt.ok, false)
  assert.ok(audioKaputt.kritischeFehler.some((f) => f.includes('stumm')))
  assert.ok(audioKaputt.kritischeFehler.some((f) => f.includes('Stille-Lücken')))

  // 5) Gesamtbewertung blockiert bei Vision-Fehler und erlaubt Upload bei PASS
  const visionOk = {
    ok: true,
    gepruefteFrames: 5,
    score: 100,
    kritischeAnzahl: 0,
    warnungenAnzahl: 0,
    zusammenfassung: 'Alles sauber.',
    befunde: [],
  }
  const passBericht = fasseQaBerichtZusammen({
    content: { ok: true, kritischeFehler: [], warnungen: [] },
    audio: audioOkEarnings,
    vision: visionOk,
  })
  assert.equal(passBericht.gesamtStatus, 'PASS')
  assert.equal(passBericht.uploadErlaubt, true)

  const failBericht = fasseQaBerichtZusammen({
    content: { ok: true, kritischeFehler: [], warnungen: [] },
    audio: audioOkEarnings,
    vision: {
      ...visionOk,
      ok: false,
      kritischeAnzahl: 1,
      score: 75,
      befunde: [
        {
          frameId: 'qe-1-22',
          label: 'Beat/Miss Card',
          sekunden: 4.2,
          status: 'fehler',
          problemtyp: 'ueberlappung',
          beschreibung: 'Label überlappt mit Badge.',
        },
      ],
    },
  })
  assert.equal(failBericht.gesamtStatus, 'FAIL')
  assert.equal(failBericht.uploadErlaubt, false)

  // 6) WAV PCM Pegel-Berechnung
  const wavHeader = Buffer.alloc(44 + 8)
  wavHeader.write('RIFF', 0, 'ascii')
  wavHeader.writeUInt32LE(44, 4)
  wavHeader.write('WAVEfmt ', 8, 'ascii')
  wavHeader.writeUInt32LE(16, 16)
  wavHeader.writeUInt16LE(1, 20)
  wavHeader.writeUInt16LE(1, 22)
  wavHeader.writeUInt32LE(8000, 24)
  wavHeader.write('data', 36, 'ascii')
  wavHeader.writeUInt32LE(8, 40)
  wavHeader.writeInt16LE(16384, 44)
  wavHeader.writeInt16LE(-16384, 46)
  wavHeader.writeInt16LE(16384, 48)
  wavHeader.writeInt16LE(-16384, 50)
  const pegel = berechnePcmLautstaerkeAusWav(wavHeader)
  assert.ok(pegel.meanVolumeDb != null && pegel.meanVolumeDb > -7 && pegel.meanVolumeDb < -5.5)
  assert.ok(pegel.maxVolumeDb != null && pegel.maxVolumeDb > -6.5 && pegel.maxVolumeDb < -5.8)

  // 7) Analyst-Daten-Auditor erkennt Margen-Widerspruch, Split-Sprung & 10/10-Moat-Inflation
  const dirtyFb = {
    ticker: 'TEST',
    symbolYahoo: 'TEST',
    isin: 'US0000000001',
    firmenname: 'Test Corp',
    branche: 'Software',
    sektor: 'Technology',
    waehrung: 'USD',
    exportDatum: '2026-12-10',
    kursDatum: '2026-12-10',
    fakten: [],
    chart: null,
    moat: {
      score: 10,
      urteil: 'wide moat',
      geschaeftsmodell: 'Test',
      pfeiler: [
        { label: 'Pricing power', score: 10, grund: 'A', risiko: 'B' },
        { label: 'Barriers', score: 10, grund: 'A', risiko: 'B' },
        { label: 'Switching', score: 10, grund: 'A', risiko: 'B' },
        { label: 'Network', score: 10, grund: 'A', risiko: 'B' },
      ],
      zerstoerung: [],
    },
    scorecard: [],
    segmente: null,
    geografien: null,
    reihen: [
      {
        id: 'marge' as const,
        label: 'Margins',
        einheit: 'pct' as const,
        art: 'linien' as const,
        wacc: null,
        schnitt: null,
        linien: [
          { id: 'brutto', label: 'Gross', punkte: [{ jahr: 2025, wert: 22, schaetzung: false }] },
          { id: 'ebit', label: 'Operating', punkte: [{ jahr: 2025, wert: 35, schaetzung: false }] },
        ],
      },
      {
        id: 'aktien' as const,
        label: 'Shares',
        einheit: 'zahl' as const,
        art: 'flaeche' as const,
        wacc: null,
        schnitt: null,
        linien: [
          {
            id: 'aktien',
            label: 'Shares',
            punkte: [
              { jahr: 2023, wert: 100, schaetzung: false },
              { jahr: 2024, wert: 1000, schaetzung: false },
              { jahr: 2025, wert: 990, schaetzung: false },
            ],
          },
        ],
      },
    ],
    logoUrl: null,
    imDepot: false,
    hinweise: [],
  }
  const audit = auditiereFaktenblattAlsAnalyst(dirtyFb as unknown as Parameters<typeof auditiereFaktenblattAlsAnalyst>[0])
  assert.equal(audit.ok, false)
  assert.ok(audit.punkte.some((p) => p.id === 'margen_hierarchie' && p.severity === 'kritisch'))
  assert.ok(audit.punkte.some((p) => p.id === 'aktien_splits' && p.autoReparierbar))
  assert.ok(audit.punkte.some((p) => p.id === 'moat_kalibrierung' && p.autoReparierbar))
})

test('Forensic Analyst: Verifikation, Grounding, Word-Sync, Prompt & Props', () => {
  const quellenText = [
    '[EARNINGS CALL: Q4 2025]',
    'Google Network advertising saw a three-year decline as AI summaries reduce clicks to third-party sites.',
    'GAAP net income was lifted by non-operating investment gains, widening the gap over operating margins.',
    'Management highlighted ~30% lower AI compute cost on custom TPUs alongside a $205B capex wave in cloud capacity.',
  ].join('\n')

  assert.equal(
    verifiziereSourceEvidence('AI summaries reduce clicks to third-party sites.', quellenText),
    true,
  )
  assert.equal(
    verifiziereSourceEvidence('Completely invented earnings growth stat of 45%', quellenText),
    false,
  )

  assert.equal(
    zahlenImTextBelegt('Custom TPUs cut AI compute cost by 30%.', 'Custom TPUs cut AI compute cost by ~30%.'),
    true,
  )
  assert.equal(
    zahlenImTextBelegt('CapEx jumped 99% overnight.', 'CapEx wave reached $205B.'),
    false,
  )

  const miniFb = {
    ticker: 'GOOGL',
    symbolYahoo: 'GOOGL',
    isin: 'US02079K1079',
    firmenname: 'Alphabet',
    branche: 'Internet',
    sektor: 'Communication Services',
    waehrung: 'USD',
    exportDatum: '2026-12-05',
    kursDatum: '2026-12-05',
    fakten: [
      { id: 'k10.endwert', label: 'Value', wert: 34210, text: '$34,210', einheit: 'usd' as const, stichtag: '2026-12-05', quelle: 'Yahoo' },
    ],
    chart: null,
    moat: null,
    burggraben: null,
    segmente: {
      art: 'produkt' as const,
      jahr: '2025',
      eintraege: [
        { name: 'Google Search & other', anteilPct: 57, margePct: null, wachstumPct: 12 },
        { name: 'Google Network', anteilPct: 9, margePct: null, wachstumPct: -2.1 },
      ],
    },
    geografien: null,
    reihen: [],
    logoUrl: null,
    imDepot: null,
    hinweise: [],
  }

  assert.equal(passtSegmentName('google network', miniFb.segmente), 'Google Network')
  assert.equal(passtSegmentName('Unknown Segment', miniFb.segmente), null)

  const validiert = validiereForensicInsights(
    {
      segmentInsight: {
        segmentName: 'google network',
        direction: 'gegenwind',
        calloutText: '3-yr decline · AI summaries reduce clicks to third-party sites',
        voiceoverFact: 'Google Network declined as AI summaries reduced clicks to third-party websites.',
        sourceEvidence: 'Google Network advertising saw a three-year decline as AI summaries reduce clicks to third-party sites.',
        sourceLabel: 'Q4 2025 Call',
      },
      accountingInsight: {
        kapitel: 'zahlen',
        targetReihe: 'marge',
        triggerKeywords: ['non-operating', 'investment gains'],
        pillText: 'GAAP NET INCOME LIFTED BY NON-OPERATING GAINS',
        voiceoverFact: 'Non-operating investment gains temporarily lifted GAAP net income above operating margins.',
        sourceEvidence: 'GAAP net income was lifted by non-operating investment gains, widening the gap over operating margins.',
        sourceLabel: '10-K FY2025',
      },
      bullInsight: {
        headlineMetric: '~30% LOWER AI COMPUTE COST',
        detailText: 'Custom TPUs reduce serving cost per query across Search and Cloud.',
        voiceoverFact: 'Custom TPUs lowered AI compute costs by roughly 30 percent at scale.',
        sourceEvidence: 'Management highlighted ~30% lower AI compute cost on custom TPUs alongside a $205B capex wave in cloud capacity.',
        sourceLabel: 'Q4 2025 Call',
      },
      riskInsight: {
        headlineMetric: '$205B CAPEX WAVE',
        detailText: 'Massive data center spending raises future depreciation pressure.',
        voiceoverFact: 'Management warned that a $205 billion capex wave will push depreciation higher.',
        sourceEvidence: 'THIS QUOTE WAS HALLUCINATED BY THE MODEL',
        sourceLabel: 'Q4 2025 Call',
      },
    },
    { quellenText, faktenblatt: miniFb },
  )
  assert.ok(validiert)
  assert.equal(validiert.segmentInsight?.segmentName, 'Google Network')
  assert.equal(validiert.accountingInsight?.pillText, 'GAAP NET INCOME LIFTED BY NON-OPERATING GAINS')
  assert.equal(validiert.bullInsight?.headlineMetric, '~30% LOWER AI COMPUTE COST')
  // Halluzinierter Beleg wird sauber verworfen, ohne valide Insights zu verlieren
  assert.equal(validiert.riskInsight, null)

  // Prompt-Injektion nur für passende Kapitel
  assert.ok(formatiereForensicFuerPrompt(validiert, 'geschaeft').includes('Google Network'))
  assert.ok(formatiereForensicFuerPrompt(validiert, 'zahlen').includes('non-operating'))
  assert.equal(formatiereForensicFuerPrompt(validiert, 'chart10k'), '')

  // Word-Timestamp Trigger-Frame Sync
  const trig = ermittleForensicTriggerFrame({
    saetze: [
      {
        from: 100,
        text: 'Margins widened thanks to non-operating investment gains.',
        woerter: [
          { text: 'Margins', from: 100, bis: 112 },
          { text: 'widened', from: 113, bis: 122 },
          { text: 'non-operating', from: 130, bis: 145 },
          { text: 'gains.', from: 155, bis: 165 },
        ],
      },
    ],
    keywords: ['non-operating', 'investment gains'],
  })
  assert.equal(trig, 130)

  // Script-Fact-Prüfung lässt verifizierte Forensic-Zahlen (30%) zu, lehnt Fantasiezahlen (88%) ab
  const okSatz = pruefeSatz(
    {
      id: 's1',
      abschnittId: 'fazit',
      text: 'Custom TPUs lowered AI compute costs by roughly 30 percent.',
      visual: { szene: 'risiko_karte' },
      faktIds: [],
      bildWunsch: null,
      bildQuery: null,
      konkurrenten: [],
    },
    { faktenblatt: { ...miniFb, forensicInsights: validiert }, frueher: [] },
  )
  assert.equal(okSatz.hinweise?.some((h) => h.art === 'zahl_ohne_fakt') ?? false, false)

  const badSatz = pruefeSatz(
    {
      id: 's2',
      abschnittId: 'fazit',
      text: 'Costs dropped 88 percent yesterday.',
      visual: { szene: 'risiko_karte' },
      faktIds: [],
      bildWunsch: null,
      bildQuery: null,
      konkurrenten: [],
    },
    { faktenblatt: { ...miniFb, forensicInsights: validiert }, frueher: [] },
  )
  assert.equal(badSatz.hinweise?.some((h) => h.art === 'zahl_ohne_fakt') ?? false, true)

  // Props-Übergabe
  const zustand = {
    version: 1 as const,
    thema: 'Alphabet',
    faktenblatt: { ...miniFb, forensicInsights: validiert },
    varianten: AKTIEN_ANALYSE_DEFAULT_PROPS.varianten,
    hookAuswahl: null,
    skript: {
      leitfrage: 'Worth owning?',
      abschnitte: [{ id: 'hook' as const, titel: 'Hook', saetze: [] }],
      kernphrasen: [],
    },
    stimme: { stimmId: LONGFORM_STIMME_STANDARD, saetze: {} },
    bilder: {},
    musik: { aktiv: false, pegel: 50 },
    kapitelDateien: {},
    wiedergabeTempo: 1 as const,
  } as unknown as LongformProjektZustand
  const props = baueAnalyseProps(zustand, [])
  assert.equal(props.forensicInsights?.bullInsight?.headlineMetric, '~30% LOWER AI COMPUTE COST')
  assert.ok(props.thesisGuardrails)
})

test('Senior-Analyst Bausteine 2–4: Accounting-Anomalien, 5J-Renditespanne & Thesis Guardrails', () => {
  const fb: Parameters<typeof berechneRenditeSpanne5J>[0] = {
    ticker: 'GOOGL',
    symbolYahoo: 'GOOGL',
    isin: 'US02079K1079',
    firmenname: 'Alphabet',
    branche: 'Internet',
    sektor: 'Communication Services',
    waehrung: 'USD',
    exportDatum: '2026-12-05',
    kursDatum: '2026-12-05',
    fakten: [
      { id: 'moat.score', label: 'Moat Score', wert: 8.5, text: '8.5 / 10', einheit: 'score', stichtag: '2026-12-05', quelle: 'Moat' },
      { id: 'val.fwd_ev_ebitda_abstand', label: 'Fwd Distance', wert: -8, text: '-8%', einheit: 'pct', stichtag: '2026-12-05', quelle: 'Est' },
      { id: 'km.dividendenrendite', label: 'Dividend Yield', wert: 0.5, text: '0.5%', einheit: 'pct', stichtag: '2026-12-05', quelle: 'TTM' },
    ],
    chart: null,
    moat: null,
    burggraben: null,
    segmente: {
      art: 'produkt',
      jahr: 2025,
      eintraege: [{ name: 'Google Search & other', anteilPct: 57, margePct: null, wachstumPct: 12 }],
    },
    geografien: null,
    reihen: [
      {
        id: 'marge',
        label: 'Operating & Net Margin',
        einheit: 'pct',
        art: 'linien',
        wacc: null,
        schnitt: null,
        quelle: 'Financials',
        gross: null,
        linien: [
          { id: 'marge_op', label: 'Operating Margin', punkte: [{ jahr: 2025, wert: 31.0, schaetzung: false }] },
          { id: 'marge_netto', label: 'Net Margin', punkte: [{ jahr: 2025, wert: 34.2, schaetzung: false }] },
        ],
      },
      {
        id: 'capex',
        label: 'Capital Expenditures',
        einheit: 'usd',
        art: 'balken',
        wacc: null,
        schnitt: null,
        quelle: 'Financials',
        gross: null,
        linien: [
          {
            id: 'capex',
            label: 'CapEx',
            punkte: [
              { jahr: 2024, wert: 52_000, schaetzung: false },
              { jahr: 2025, wert: 80_000, schaetzung: false },
            ],
          },
        ],
      },
      {
        id: 'gewinn',
        label: 'Net Income',
        einheit: 'usd',
        art: 'balken',
        wacc: null,
        schnitt: null,
        quelle: 'Financials',
        gross: null,
        linien: [
          {
            id: 'gewinn',
            label: 'Net Income',
            punkte: [
              { jahr: 2025, wert: 100_000, schaetzung: false },
              { jahr: 2027, wert: 125_440, schaetzung: true }, // 12% consensus CAGR
            ],
          },
        ],
      },
      {
        id: 'kgv',
        label: 'P/E Ratio',
        einheit: 'x',
        art: 'linien',
        wacc: null,
        schnitt: { wert: 24, label: '10Y Avg', jahre: 10, farbig: false, nurPositiv: true },
        quelle: 'Valuation',
        gross: null,
        linien: [
          {
            id: 'kgv',
            label: 'P/E',
            punkte: [
              { jahr: 2025, wert: 23, schaetzung: false },
              { jahr: 2026, wert: 21, schaetzung: true },
            ],
          },
        ],
      },
      {
        id: 'roic',
        label: 'ROIC',
        einheit: 'pct',
        art: 'roic',
        wacc: 9.2,
        schnitt: null,
        quelle: 'Efficiency',
        gross: null,
        linien: [{ id: 'roic', label: 'ROIC', punkte: [{ jahr: 2025, wert: 28, schaetzung: false }] }],
      },
    ],
    logoUrl: null,
    imDepot: null,
    hinweise: [],
  }

  // 1) Accounting-Anomalie-Check erkennt Net Margin > Operating Margin (+3.2pp) + CapEx-Sprung (+54%)
  const anomalien = erkenneAccountingAnomalien(fb)
  assert.equal(anomalien.beschreibungen.length >= 2, true)
  assert.ok(anomalien.deterministicFallback)
  assert.equal(anomalien.deterministicFallback.targetReihe, 'marge')

  // 2) Deterministische 5-Jahres-Renditespanne + haengeRisikoUndFazit-Fakten
  const mitFazit = haengeRisikoUndFazit({ ...fb, fakten: [...fb.fakten] })
  assert.ok(mitFazit.renditeSpanne5J)
  assert.equal(mitFazit.renditeSpanne5J.multipleBasisLabel, 'Forward P/E')
  assert.equal(mitFazit.renditeSpanne5J.baseExitMultiple, 21)
  assert.ok(mitFazit.renditeSpanne5J.bullCagrPct > mitFazit.renditeSpanne5J.baseCagrPct)
  assert.ok(mitFazit.fakten.some((f) => f.id === 'val.cagr5y_range'))
  assert.ok(mitFazit.fakten.some((f) => f.id === 'val.cagr5y_base'))
  assert.ok(mitFazit.fakten.some((f) => f.id === 'val.cagr5y_bull'))

  // 3) Deterministische & quellenbelegte Thesis Guardrails
  const detGuard = baueDeterministischeGuardrails(mitFazit)
  assert.equal(detGuard.holdsIf.length, 2)
  assert.equal(detGuard.exitIf.length, 2)
  assert.ok(detGuard.holdsIf[0].includes('Google Search'))

  const quellen = 'Management noted Cloud growth > 20% and operating margin > 28% keeps the core thesis intact, whereas Search growth < 5% for 2 quarters triggers caution.'
  const okGuard = validiereForensicInsights(
    {
      segmentInsight: null,
      accountingInsight: null,
      bullInsight: null,
      riskInsight: null,
      thesisGuardrails: {
        holdsIf: ['Cloud growth > 20%', 'Operating margin > 28%'],
        exitIf: ['Search growth < 5% for 2 quarters', 'Operating margin < 28%'],
        holdsVoiceover: 'The thesis holds if Cloud growth stays above 20 percent and operating margin stays above 28 percent.',
        exitVoiceover: 'The exit trigger hits if Search growth falls below 5 percent for 2 quarters or margin drops below 28 percent.',
        sourceEvidence: quellen,
        sourceLabel: 'Q4 2025 Call',
      },
    },
    { quellenText: quellen, faktenblatt: mitFazit },
  )
  assert.ok(okGuard?.thesisGuardrails)
  assert.equal(okGuard.thesisGuardrails.holdsIf[0], 'Cloud growth > 20%')

  // Halluziniertes Zitat bei thesisGuardrails wird sauber abgelehnt
  const badGuard = validiereForensicInsights(
    {
      segmentInsight: null,
      accountingInsight: null,
      bullInsight: null,
      riskInsight: null,
      thesisGuardrails: {
        holdsIf: ['Cloud growth > 99%', 'Operating margin > 28%'],
        exitIf: ['Search growth < 5%', 'Margin < 28%'],
        holdsVoiceover: 'Holds if 99 percent.',
        exitVoiceover: 'Exits if below 5 percent.',
        sourceEvidence: 'HALLUCINATED QUOTE NOT IN FILE',
        sourceLabel: 'Call',
      },
    },
    { quellenText: quellen, faktenblatt: mitFazit },
  )
  assert.equal(badGuard, null)

  // Prompt-Injektion für Kapitel 7 enthält 5Y-Renditespanne + Thesis Guardrails
  const promptFazit = formatiereForensicFuerPrompt(okGuard, 'fazit', {
    renditeSpanne5J: mitFazit.renditeSpanne5J,
    fallbackGuardrails: detGuard,
  })
  assert.ok(promptFazit.includes('val.cagr5y_range'))
  assert.ok(promptFazit.includes('guardrails_hold'))
  assert.ok(promptFazit.includes('guardrails_exit'))

  // baueAnalyseProps liefert renditeSpanne5J & thesisGuardrails sauber aus
  const z2 = {
    version: 1 as const,
    thema: 'Alphabet',
    faktenblatt: mitFazit,
    varianten: AKTIEN_ANALYSE_DEFAULT_PROPS.varianten,
    hookAuswahl: null,
    skript: {
      leitfrage: 'Worth owning?',
      abschnitte: [{ id: 'fazit' as const, titel: 'Conclusion', saetze: [] }],
      kernphrasen: [],
    },
    stimme: { stimmId: LONGFORM_STIMME_STANDARD, saetze: {} },
    bilder: {},
    musik: { aktiv: false, pegel: 50 },
    kapitelDateien: {},
    wiedergabeTempo: 1 as const,
  } as unknown as LongformProjektZustand
  const p2 = baueAnalyseProps(z2, [])
  assert.ok(p2.renditeSpanne5J)
  assert.ok(p2.thesisGuardrails)
})

test('Aktienduell Agent-Support: Paar-Parser & Wochenplan-Text', () => {
  assert.deepEqual(parseDuelPair('GOOGL-VS-MSFT'), { tickerA: 'GOOGL', tickerB: 'MSFT' })
  assert.deepEqual(parseDuelPair('spgi vs. mco'), { tickerA: 'SPGI', tickerB: 'MCO' })
  assert.equal(parseDuelPair('ISRG'), null)
  assert.equal(parseDuelPair('MSFT-VS-MSFT'), null)

  const plan = parseWochenplanText(`
Sonntag 10:00 | Aktienduell | GOOGL vs MSFT | Cloud-Duell
Mittwoch 18:30 | Aktienanalyse | SPGI | Aktienanalyse
`)
  assert.equal(plan.length, 2)
  assert.equal(plan[0]!.typ, 'aktienduell')
  assert.equal(plan[0]!.ticker, 'GOOGL')
  assert.equal(plan[0]!.tickerB, 'MSFT')
  assert.equal(plan[1]!.typ, 'aktienanalyse')
})

test('SPGI Longform QA-Fixes: Bewertungs-Ausreißer, aktiver Block-Satz & Longform-Audio-Lücken', () => {
  // 1) Führender Extrem-Ausreißer bei EV/EBITDA (87x vs ~20x) wird entfernt
  const bereinigt = bereinigeBewertungsReihen([
    {
      id: 'ev_ebitda',
      label: 'EV/EBITDA',
      einheit: 'x',
      linien: [
        {
          id: 'ev_ebitda',
          label: 'EV/EBITDA',
          punkte: [
            { jahr: 2014, wert: 87.2, schaetzung: false },
            { jahr: 2015, wert: 18.4, schaetzung: false },
            { jahr: 2016, wert: 19.1, schaetzung: false },
            { jahr: 2017, wert: 20.5, schaetzung: false },
            { jahr: 2018, wert: 21.2, schaetzung: false },
            { jahr: 2026, wert: 22.0, schaetzung: true },
          ],
        },
      ],
    },
  ])
  const pts = bereinigt[0]!.linien[0]!.punkte
  assert.equal(pts.some((p) => p.jahr === 2014), false)
  assert.equal(pts[0]!.jahr, 2015)

  // 2) waehleLongformQaZeitpunkte nimmt bei Multi-Satz-Blöcken exakt den Satz am Prüf-Frame
  const multiProps = {
    ...AKTIEN_ANALYSE_DEFAULT_PROPS,
    saetze: [
      {
        id: 's-1',
        abschnittId: 'inhaber' as const,
        text: 'First sentence about share count.',
        visual: { szene: 'zahl_reihe' as const, fokus: 'aktien' },
        faktIds: [],
        audioUrl: null,
        dauerMs: 3000,
        woerter: [],
        bildUrl: null,
        bildArt: null,
        bildCredit: null,
      },
      {
        id: 's-2',
        abschnittId: 'inhaber' as const,
        text: 'Second sentence about debt and cash.',
        visual: { szene: 'zahl_reihe' as const, fokus: 'schulden' },
        faktIds: [],
        audioUrl: null,
        dauerMs: 5000,
        woerter: [],
        bildUrl: null,
        bildArt: null,
        bildCredit: null,
      },
    ],
  }
  const lfFrames = waehleLongformQaZeitpunkte(multiProps, 10)
  assert.equal(lfFrames.length, 1)
  assert.equal(lfFrames[0]!.erwarteterText, 'Second sentence about debt and cash.')

  // 3) Longform Audio-Bewertung toleriert 2.55s Kapitel-Bumper-Lücke, blockiert >4.2s
  const lfProbe = JSON.stringify({ format: { duration: '900' }, streams: [{ codec_type: 'video' }, { codec_type: 'audio' }] })
  const lfBumperFf = `
[Parsed_volumedetect_0 @ 0x1] mean_volume: -30.5 dB
[Parsed_volumedetect_0 @ 0x1] max_volume: -7.1 dB
[silencedetect @ 0x2] silence_start: 250.7
[silencedetect @ 0x2] silence_end: 253.25 | silence_duration: 2.55
`
  const lfOk = bewerteAudioMessung(parseFfmpegAudioAusgabe(lfProbe, lfBumperFf), 'aktienanalyse')
  assert.equal(lfOk.ok, true)

  const lfBrokenFf = `
[Parsed_volumedetect_0 @ 0x1] mean_volume: -30.5 dB
[Parsed_volumedetect_0 @ 0x1] max_volume: -7.1 dB
[silencedetect @ 0x2] silence_start: 250.0
[silencedetect @ 0x2] silence_end: 255.0 | silence_duration: 5.0
`
  const lfFail = bewerteAudioMessung(parseFfmpegAudioAusgabe(lfProbe, lfBrokenFf), 'aktienanalyse')
  assert.equal(lfFail.ok, false)
})

test('Longform 1,1x Export-Standard skaliert Props, Timeline, Word-Timings und Kapitel-Timestamps', () => {
  assert.equal(LONGFORM_STANDARD_TEMPO, 1.1)

  const basisZustand: LongformProjektZustand = {
    version: 1,
    thema: '1.1x Export Test',
    faktenblatt: {
      ticker: 'SPGI',
      firmenname: 'S&P Global Inc.',
      sektor: 'Financial Services',
      branche: 'Financial Data & Stock Exchanges',
      datum: '2026-12-07',
      waehrung: 'USD',
      fakten: [],
      chart: null,
      moat: null,
      burggraben: null,
      scorecard: [],
      segmente: null,
      geografien: null,
      reihen: [],
      logoUrl: null,
      hinweise: [],
    },
    quellen: [],
    hooks: null,
    gewaehlterHook: null,
    skript: {
      leitfrage: 'Can S&P Global keep compounding?',
      hookTyp: 'frage',
      abschnitte: [
        {
          id: 'chart10k',
          titel: '10 years, $10,000',
          saetze: [
            {
              id: 's1',
              text: 'Imagine investing ten thousand dollars into S&P Global.',
              faktIds: [],
              visual: { szene: 'chart10k', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
        {
          id: 'geschaeft',
          titel: 'How they make money',
          saetze: [
            {
              id: 's2',
              text: 'Ratings and indices generate recurring fees.',
              faktIds: [],
              visual: { szene: 'text_bild', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
            },
          ],
        },
      ],
      kernphrasen: [],
    },
    stimme: {
      global: { ...LONGFORM_STIMME_STANDARD },
      saetze: {
        s1: {
          aktiv: 't1',
          takes: [
            {
              id: 't1',
              pfad: 'u/p/s1.mp3',
              dauerMs: 110_000,
              woerter: [
                { text: 'Imagine', startMs: 1100, endMs: 2200 },
                { text: 'Global.', startMs: 108_000, endMs: 108_900 },
              ],
              fp: 'a',
            },
          ],
        },
        s2: {
          aktiv: 't2',
          takes: [
            {
              id: 't2',
              pfad: 'u/p/s2.mp3',
              dauerMs: 55_000,
              woerter: [{ text: 'Ratings', startMs: 0, endMs: 55_000 }],
              fp: 'b',
            },
          ],
        },
      },
    },
    bilder: {},
    musik: { aktiv: true, pegel: 50 },
    varianten: {
      hookSzene: 'hook_zahl',
      chartStil: 'linie_flaeche',
      moatLayout: 'karten',
      aboPosition: 0.5,
      aboText: 'Subscribe',
      akzent: '#E9B44C',
      kameraSeed: 1,
    },
    denkstufe: 'medium',
    investiert: false,
    wiedergabeTempo: 1,
  }

  const props1x = baueAnalyseProps(basisZustand, [])
  const props11x = baueAnalyseProps({ ...basisZustand, wiedergabeTempo: LONGFORM_STANDARD_TEMPO }, [])
  assert.ok(props1x && props11x)
  assert.equal(props1x.wiedergabeTempo, 1)
  assert.equal(props11x.wiedergabeTempo, 1.1)
  assert.equal(props1x.saetze[0]!.dauerMs, 110_000)
  assert.equal(props11x.saetze[0]!.dauerMs, 100_000)
  assert.deepEqual(props11x.saetze[0]!.woerter[0], { text: 'Imagine', startMs: 1000, endMs: 2000 })
  assert.deepEqual(props11x.saetze[0]!.woerter[1], { text: 'Global.', startMs: 98182, endMs: 99000 })

  const tl1x = berechneLongTimeline(props1x)
  const tl11x = berechneLongTimeline(props11x)
  assert.ok(tl11x.durationInFrames < tl1x.durationInFrames)

  const ts1x = baueLongformKapitelTimestamps(basisZustand, [])
  const ts11x = baueLongformKapitelTimestamps({ ...basisZustand, wiedergabeTempo: LONGFORM_STANDARD_TEMPO }, [])
  assert.equal(ts1x.length, 2)
  assert.equal(ts11x.length, 2)
  assert.equal(ts11x[0]!.sekunden, 0)
  assert.ok(ts11x[1]!.sekunden < ts1x[1]!.sekunden, `Erwartet kürzeren Kap.-2-Start bei 1.1x (${ts11x[1]!.sekunden} < ${ts1x[1]!.sekunden})`)
})

test('Forensik-Schärfung: Struktur-Auszug (tief im 10-Q + HTML-Entities), Spin-off-Step-Down & Prompt-Hinweise', () => {
  const tabellenZeilen = (
    'Income from continuing operations (Loss) income from discontinued operations, net of taxes ' +
    'Current assets of discontinued operations Non-current assets of discontinued operations Cash flows from operating activities. '
  ).repeat(50)
  const note2Html =
    'On July 1, 2026, the previously announced &#8220;Separation&#8221; of Mobility Global Inc. from S&amp;P Global became effective. ' +
    'The separation of Mobility Global was achieved through a distribution of 100% of Mobility Global common stock to holders of S&amp;P Global common stock. ' +
    'Accordingly, the historical results of Mobility have been presented as discontinued operations&#160;for all periods presented.'
  const volltext10Q = `${tabellenZeilen}\n\nNote 2 - Acquisitions, Divestitures and Discontinued Operations\n${note2Html}\n\n${tabellenZeilen.slice(0, 2000)}`
  assert.ok(volltext10Q.length > 10_000)

  const auszug = extrahiereStrukturAuszug(volltext10Q, 2500)
  assert.ok(auszug.length <= 2500)
  assert.ok(!auszug.includes('&#8220;') && !auszug.includes('&#160;') && !auszug.includes('&amp;'))
  assert.ok(auszug.includes('"Separation" of Mobility Global Inc. from S&P Global became effective'))

  const quote = 'the historical results of Mobility have been presented as discontinued operations for all periods presented.'
  assert.equal(verifiziereSourceEvidence(quote, auszug), true)

  const stepDownFb = {
    ticker: 'SPGI',
    firmenname: 'S&P Global Inc.',
    sektor: 'Financial Services',
    branche: 'Financial Data',
    datum: '2026-12-08',
    waehrung: 'USD',
    fakten: [],
    chart: null,
    moat: null,
    burggraben: null,
    scorecard: [],
    segmente: {
      art: 'produkt' as const,
      jahr: 2025,
      eintraege: [{ name: 'Mobility', anteilPct: 11.4, margePct: null, wachstumPct: 10 }],
    },
    geografien: null,
    reihen: [
      {
        id: 'umsatz' as const,
        label: 'Revenue',
        einheit: 'usd' as const,
        art: 'balken' as const,
        linien: [
          {
            id: 'umsatz',
            label: 'Revenue',
            punkte: [
              { jahr: 2024, wert: 14208, schaetzung: false },
              { jahr: 2025, wert: 15336, schaetzung: false },
              { jahr: 2026, wert: 14690, schaetzung: true },
              { jahr: 2027, wert: 15687, schaetzung: true },
            ],
          },
        ],
        wacc: null,
        schnitt: null,
        quelle: 'Test',
        gross: null,
      },
      {
        id: 'fcf' as const,
        label: 'Free Cash Flow',
        einheit: 'usd' as const,
        art: 'balken' as const,
        linien: [
          {
            id: 'fcf',
            label: 'FCF',
            punkte: [
              { jahr: 2025, wert: 5456, schaetzung: false },
              { jahr: 2026, wert: 5332, schaetzung: true },
            ],
          },
        ],
        wacc: null,
        schnitt: null,
        quelle: 'Test',
        gross: null,
      },
      {
        id: 'aktien' as const,
        label: 'Share Count',
        einheit: 'stk' as const,
        art: 'linie' as const,
        linien: [
          {
            id: 'aktien',
            label: 'Shares',
            punkte: [
              { jahr: 2021, wert: 241.8, schaetzung: false },
              { jahr: 2022, wert: 318.5, schaetzung: false },
              { jahr: 2025, wert: 305.1, schaetzung: false },
            ],
          },
        ],
        wacc: null,
        schnitt: null,
        quelle: 'Test',
        gross: null,
      },
    ],
    logoUrl: null,
    hinweise: [],
  }

  const anomalien = erkenneAccountingAnomalien(stepDownFb)
  assert.ok(anomalien.beschreibungen.some((b) => b.includes('CRITICAL STRUCTURAL CHECK') && b.includes('revenue')))
  assert.ok(anomalien.beschreibungen.some((b) => b.includes('CRITICAL STRUCTURAL CHECK') && b.includes('free cash flow')))
  assert.ok(anomalien.beschreibungen.some((b) => b.includes('One-time historical share-count step-up')))

  const spinOffInsights = {
    extractedAt: '2026-12-08T00:00:00Z',
    segmentInsight: {
      segmentName: 'Mobility',
      direction: 'gegenwind' as const,
      calloutText: 'Spun off as independent Mobility Global on July 1, 2026',
      voiceoverFact: 'While Ratings and Indices compound, S&P Global spun off Mobility on July 1, 2026 as discontinued operations.',
      sourceEvidence: quote,
      sourceLabel: 'Q3 2026 10-Q',
    },
    accountingInsight: {
      kapitel: 'zahlen' as const,
      targetReihe: 'umsatz',
      triggerKeywords: ['discontinued', 'spin-off', '2026'],
      pillText: '2026E DIP REFLECTS MOBILITY SPIN-OFF',
      voiceoverFact: 'The 2026 consensus revenue dip reflects the July 1, 2026 Mobility spin-off rather than operational weakness.',
      sourceEvidence: quote,
      sourceLabel: 'Q3 2026 10-Q',
    },
    bullInsight: null,
    riskInsight: null,
    thesisGuardrails: null,
  }
  const promptGeschaeft = formatiereForensicFuerPrompt(spinOffInsights, 'geschaeft')
  const promptZahlen = formatiereForensicFuerPrompt(spinOffInsights, 'zahlen')
  assert.ok(promptGeschaeft.includes('CRITICAL SEPARATION CONTEXT'))
  assert.ok(promptZahlen.includes('earliest estimate year'))
})

test('Live-Render-Progress-Parser erkennt Bundling, Rendering, Encoding, ANSI & Restzeit', () => {
  assert.equal(parseRestzeitSekunden('25s'), 25)
  assert.equal(parseRestzeitSekunden('42m 15s'), 42 * 60 + 15)
  assert.equal(parseRestzeitSekunden('1h 18m 5s'), 3600 + 18 * 60 + 5)

  assert.equal(formatDauerKurz(45), '45 Sek')
  assert.equal(formatDauerKurz(260), '4 Min 20 Sek')
  assert.equal(formatDauerKurz(2520), '42 Min')
  assert.equal(formatDauerKurz(4680), '1 Std 18 Min')

  const start = 1_000_000
  const b = parseRemotionProgressChunk('Bundling 45%', null, start, start + 12_000)
  assert.ok(b && b.phase === 'bundling' && b.prozent === 45)
  assert.equal(berechneAgentGesamtFortschritt(b, 68, 86), 68)
  assert.ok(formatiereRenderSchritt(b, 'Rendere Longform-MP4 (1,1×)').includes('Bündle Remotion-Projekt (45%)'))

  const r1 = parseRemotionProgressChunk('Rendered 13000/26000, time remaining: 42m 15s\rRendered 13050/26000, time remaining: 41m 50s', b, start, start + 2_400_000)
  assert.ok(r1)
  assert.equal(r1.phase, 'rendering')
  assert.equal(r1.gerendertFrames, 13050)
  assert.equal(r1.gesamtFrames, 26000)
  assert.equal(r1.prozent, 50)
  assert.equal(r1.restSekunden, 41 * 60 + 50)
  assert.ok(formatiereRenderSchritt(r1, 'Rendere Longform-MP4 (1,1×)').includes('50% · Frame 13050/26000 · noch ca. 42 Min'))
  assert.equal(berechneAgentGesamtFortschritt(r1, 68, 86), 76)

  // Fallback-ETA über verstrichene Zeit, wenn "time remaining" fehlt
  const rFallback = parseRemotionProgressChunk('Rendered 1000/2000', r1, start, start + 600_000)
  assert.ok(rFallback && rFallback.restSekunden === 600)

  // ANSI-farbiges Encoding
  const e = parseRemotionProgressChunk('\x1b[34mEncoded 25000/26000\x1b[39m', rFallback, start, start + 4_800_000)
  assert.ok(e && e.phase === 'encoding' && e.prozent === 96 && e.gerendertFrames === 25000 && e.restSekunden === null)
  assert.equal(berechneAgentGesamtFortschritt(e, 68, 86), 86)
  assert.ok(formatiereRenderSchritt(e, 'Rendere Longform-MP4 (1,1×)').includes('Encodiere MP4 96%'))
})

test('Storytelling- & Pacing-Regeln: So-What, Chart-vs.-Voice, Hard 3-Beat Hook, 1.340–1.560 Wortbudget & Verdrängungs-Regel', () => {
  assert.equal(LONGFORM_WORT_BUDGET.gesamtMin, 1340)
  assert.equal(LONGFORM_WORT_BUDGET.gesamtMax, 1560)
  assert.equal(LONGFORM_WORT_BUDGET.zielMinutenMin, 10)
  assert.equal(LONGFORM_WORT_BUDGET.zielMinutenMax, 12)
  assert.ok(LONGFORM_KAPITEL_WORT_BUDGET.chart10k[0] >= 70 && LONGFORM_KAPITEL_WORT_BUDGET.chart10k[1] <= 90)

  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('THE "SO WHAT?" RULE'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('THE "CHART-VS.-VOICE" RULE'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('HARD 3-BEAT HOOK RULE'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('WHAT IS HAPPENING RIGHT NOW'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('CROSS-CHAPTER NON-REDUNDANCY'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('CONTRAST BRIDGES BETWEEN CHAPTERS'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('WITHOUT introducing any new numbers'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes('DISPLACEMENT RULE (1-FOR-1)'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes(`${LONGFORM_WORT_BUDGET.gesamtMin} to ${LONGFORM_WORT_BUDGET.gesamtMax}`))

  const ranges = Object.values(LONGFORM_KAPITEL_WORT_BUDGET)
  const sumMin = ranges.reduce((s, [a]) => s + a, 0)
  const sumMax = ranges.reduce((s, [, b]) => s + b, 0)
  const sumMid = Math.round((sumMin + sumMax) / 2)
  assert.ok(sumMid >= LONGFORM_WORT_BUDGET.gesamtMin && sumMid <= LONGFORM_WORT_BUDGET.gesamtMax)
  assert.ok(sumMax <= LONGFORM_WORT_BUDGET.gesamtMax)

  const v2Max = KAPITEL_SPECS.reduce((s, k) => s + k.zielWoerterMax, 0)
  assert.equal(v2Max, sumMax)

  // pruefeVideoPlan warnt konsequent bei Überschreiten von 1.750 Wörtern (z. B. 1.904 Wörter)
  const overPlan = structuredClone(DEFAULT_VIDEO_PLAN)
  const filler = 'word '.repeat(272).trim() // 7 * 272 = 1.904 Wörter
  for (const ch of overPlan.chapters) {
    ch.scriptText = filler
  }
  const repOver = pruefeVideoPlan(overPlan)
  assert.ok(repOver.totalWords > LONGFORM_WORT_BUDGET.gesamtMax)
  assert.ok(repOver.warnings.some((w) => w.includes(`${LONGFORM_WORT_BUDGET.gesamtMin}–${LONGFORM_WORT_BUDGET.gesamtMax}`)))
})

test('Branchen-spezifischer Fokus: alle 6 Archetypen + Fallback werden dynamisch erkannt', () => {
  const saas = waehleBranchenFokus({ sektor: 'Technology', branche: 'Software - Application' })
  assert.equal(saas.id, 'software_saas')
  assert.match(saas.kernHebel, /Net Retention|RPO/i)
  assert.match(saas.kernHebel, /SBC/i)
  assert.match(saas.kernHebel, /AI/i)

  const semi = waehleBranchenFokus({ sektor: 'Technology', branche: 'Semiconductors' })
  assert.equal(semi.id, 'halbleiter_hardware_industrie')
  assert.match(semi.kernHebel, /cyclicality/i)
  assert.match(semi.kernHebel, /CapEx/i)
  assert.match(semi.kernHebel, /backlog/i)

  const ind = waehleBranchenFokus({ sektor: 'Industrials', branche: 'Aerospace & Defense' })
  assert.equal(ind.id, 'halbleiter_hardware_industrie')

  const medtech = waehleBranchenFokus({ sektor: 'Healthcare', branche: 'Medical Devices' })
  assert.equal(medtech.id, 'gesundheit_medtech_pharma')
  assert.match(medtech.kernHebel, /patent|pipeline/i)
  assert.match(medtech.kernHebel, /reimbursement/i)

  const pharma = waehleBranchenFokus({ sektor: 'Healthcare', branche: 'Biotechnology' })
  assert.equal(pharma.id, 'gesundheit_medtech_pharma')

  const luxury = waehleBranchenFokus({ sektor: 'Consumer Cyclical', branche: 'Luxury Goods' })
  assert.equal(luxury.id, 'konsum_luxus_retail')
  assert.match(luxury.kernHebel, /brand/i)
  assert.match(luxury.kernHebel, /gross-margin/i)
  assert.match(luxury.kernHebel, /inflation/i)

  const retail = waehleBranchenFokus({ sektor: 'Consumer Defensive', branche: 'Discount Stores' })
  assert.equal(retail.id, 'konsum_luxus_retail')

  const payments = waehleBranchenFokus({ sektor: 'Financial Services', branche: 'Credit Services', beschreibung: 'Global payment network processing card transactions.' })
  assert.equal(payments.id, 'finanzdaten_ratings_zahlung')
  assert.match(payments.kernHebel, /network effects/i)
  assert.match(payments.kernHebel, /transaction/i)
  assert.match(payments.kernHebel, /operating leverage/i)

  const energy = waehleBranchenFokus({ sektor: 'Energy', branche: 'Oil & Gas Integrated' })
  assert.equal(energy.id, 'energie_rohstoffe_versorger')
  assert.match(energy.kernHebel, /break-even/i)
  assert.match(energy.kernHebel, /balance-sheet/i)
  assert.match(energy.kernHebel, /commodity/i)

  const util = waehleBranchenFokus({ sektor: 'Utilities', branche: 'Utilities - Regulated Electric' })
  assert.equal(util.id, 'energie_rohstoffe_versorger')

  const fallback = waehleBranchenFokus({ sektor: '', branche: '' })
  assert.equal(fallback.id, 'allgemein')

  const block = formatiereBranchenFokusFuerPrompt(saas)
  assert.ok(block.includes(`SECTOR-SPECIFIC ANALYTICAL FOCUS (${saas.label})`))
  assert.ok(block.includes(saas.kernHebel))
  assert.ok(block.includes(saas.bewertungsMultiples))
})

test('YPP Anti-Schablonen-Regeln: Zero Boilerplate, Einstiegsvariation, >=2 Abwägungen & Validator', () => {
  assert.ok(YPP_ANTI_SCHABLONEN_REGELN.includes('ZERO BOILERPLATE POLICY'))
  assert.ok(YPP_ANTI_SCHABLONEN_REGELN.includes('DYNAMIC EDITORIAL WEIGHTING'))
  assert.ok(YPP_ANTI_SCHABLONEN_REGELN.includes('AT LEAST TWO explicit analytical trade-offs'))
  assert.ok(YPP_ANTI_SCHABLONEN_REGELN.includes('VISUAL & DRAMATURGICAL VARIATION'))
  assert.ok(LONGFORM_STORYTELLING_REGELN.includes(YPP_ANTI_SCHABLONEN_REGELN))

  const tickers = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'COST', 'ASML']
  const deepPerspectives = new Set(tickers.map((t) => waehleEinstiegsPerspektive('deepdive', t).id))
  const schlusse = new Set(tickers.map((t) => waehleVariiertenSchlussSatz(t, true, t).disclaimerText))
  const schlussLines = new Set(tickers.map((t) => waehleVariiertenSchlussSatz(t, true, t).schlussText))
  assert.ok(deepPerspectives.size >= 3, `Zu wenig Einstiegsvariation: ${deepPerspectives.size}`)
  assert.ok(schlusse.size >= 3, `Zu wenig Disclaimer-Variation: ${schlusse.size}`)
  assert.ok(schlussLines.size >= 3, `Zu wenig Schluss-Variation: ${schlussLines.size}`)

  const discOwn = waehleVariiertenDisclaimerHinweis('Apple', true, 'AAPL')
  const discNone = waehleVariiertenDisclaimerHinweis('Apple', false, 'AAPL')
  assert.ok(discOwn.includes('DO currently hold shares'))
  assert.ok(discNone.includes('DO NOT currently hold shares'))

  // Boilerplate + <2 Abwägungen wird erkannt
  const badYpp = pruefeYppAntiSchablonen(
    'Imagine investing $10,000 into DemoCorp ten years ago. Now let\'s look at margins. This analysis is for educational purposes only and is not financial advice.',
  )
  assert.ok(badYpp.boilerplateTreffer.length >= 3)
  assert.equal(badYpp.abwaegungsTreffer, 0)
  assert.ok(badYpp.warnings.some((w) => w.includes('Anti-Schablone')))
  assert.ok(badYpp.warnings.some((w) => w.includes('Abwägung')))

  // Sauberer Text mit >=2 Abwägungen und ohne Schablonen-Sätze besteht ohne YPP-Warnung
  const goodYpp = pruefeYppAntiSchablonen(
    'Ten years ago a ten thousand dollar stake compounded sharply. On one hand gross margins expanded, on the other hand rising capital expenditures absorb cash. While buybacks shrink the float, the catch is heavy stock-based compensation.',
  )
  assert.equal(goodYpp.boilerplateTreffer.length, 0)
  assert.ok(goodYpp.abwaegungsTreffer >= 2)
  assert.equal(goodYpp.warnings.length, 0)

  // pruefeVideoPlan warnt bei variiertem Kapitel-1-Einstieg NICHT mehr wegen fehlendem "Imagine investing $10,000"
  const variedPlan = structuredClone(DEFAULT_VIDEO_PLAN)
  variedPlan.chapters[0]!.scriptText = 'Back in 2016 a ten thousand dollar position in this compounder looked expensive. Does the multiple make sense today?'
  const repVaried = pruefeVideoPlan(variedPlan)
  assert.ok(!repVaried.warnings.some((w) => w.includes('Imagine investing $10,000 into [Company]')))
})

test('MSFT Segment-Cross-Source-Guard, Large-Cap Sanity Check, Guardrails-WACC & SEC-Tag-Filter', () => {
  // 1) Dynamic SEC block filter skips balance-sheet liability / deferred revenue tables
  const html = `
    <ix:nonNumeric name="msft:ContractWithCustomerLiabilityBySegmentTableTextBlock" />
    <ix:nonNumeric name="us-gaap:DisaggregationOfRevenueTableTextBlock" />
  `
  const discovered = entdeckeSegmentTextBlockTags(html)
  assert.ok(!discovered.includes('ContractWithCustomerLiabilityBySegmentTableTextBlock'))
  assert.ok(discovered.includes('DisaggregationOfRevenueTableTextBlock'))

  // 2) Cross-source mismatch (e.g. secStruktur 42/41/16 vs ContractLiability 75/21/4) refuses YoY & warns
  const msftCurr = [
    { name: 'Productivity and Business Processes', umsatzMio: 139996, anteilPct: 42.2 },
    { name: 'Intelligent Cloud', umsatzMio: 137791, anteilPct: 41.5 },
    { name: 'More Personal Computing', umsatzMio: 54052, anteilPct: 16.3 },
  ]
  const corruptedHist2025 = [
    { name: 'Productivity and Business Processes', umsatzMio: 211788.3, anteilPct: 75.2 },
    { name: 'Intelligent Cloud', umsatzMio: 58727.9, anteilPct: 20.8 },
    { name: 'More Personal Computing', umsatzMio: 11207.8, anteilPct: 4.0 },
  ]
  const corruptedHist2026 = [
    { name: 'Productivity and Business Processes', umsatzMio: 253928.3, anteilPct: 76.5 },
    { name: 'Intelligent Cloud', umsatzMio: 65489.5, anteilPct: 19.7 },
    { name: 'More Personal Computing', umsatzMio: 12421.2, anteilPct: 3.7 },
  ]
  const mismatch = waehleVerifizierteSegmente({
    kandidaten: [
      {
        quelle: 'secStruktur.segmente',
        liste: msftCurr,
        vorjahr: corruptedHist2025,
        aktuellJahr: 2026,
        vorjahrJahr: 2025,
        vorjahrReferenzAktuell: corruptedHist2026,
      },
    ],
    totalUmsatzMio: 331839,
    art: 'produkt',
  })
  assert.equal(mismatch.status, 'verified')
  assert.ok(mismatch.eintraege.every((e) => e.growthPct === null))
  assert.ok(mismatch.warnungen.some((w) => w.includes('Sanity-Check')))

  // 3) Valid FY2026 vs FY2025 Microsoft segment figures compute +15.9%, +29.7%, -1.1%
  const valid2025 = [
    { name: 'Productivity and Business Processes', umsatzMio: 120810, anteilPct: 42.9 },
    { name: 'Intelligent Cloud', umsatzMio: 106265, anteilPct: 37.7 },
    { name: 'More Personal Computing', umsatzMio: 54649, anteilPct: 19.4 },
  ]
  const validRes = waehleVerifizierteSegmente({
    kandidaten: [
      {
        quelle: 'secStruktur.segmente',
        liste: msftCurr,
        vorjahr: valid2025,
        aktuellJahr: 2026,
        vorjahrJahr: 2025,
        vorjahrReferenzAktuell: msftCurr,
      },
    ],
    totalUmsatzMio: 331839,
    art: 'produkt',
  })
  assert.equal(validRes.eintraege[0]!.growthPct, 15.9)
  assert.equal(validRes.eintraege[1]!.growthPct, 29.7)
  assert.equal(validRes.eintraege[2]!.growthPct, -1.1)
  assert.equal(validRes.warnungen.length, 0)

  // 4) Non-consecutive years & Large-Cap YoY sanity check (< -25% or > +80%)
  const nonConsec = waehleVerifizierteSegmente({
    kandidaten: [{ quelle: 'gap', liste: msftCurr, vorjahr: valid2025, aktuellJahr: 2026, vorjahrJahr: 2024 }],
    totalUmsatzMio: 331839,
    art: 'produkt',
  })
  assert.ok(nonConsec.eintraege.every((e) => e.growthPct === null))
  assert.ok(nonConsec.warnungen.some((w) => w.includes('Perioden-Abstand')))

  const extremeLargeCap = waehleVerifizierteSegmente({
    kandidaten: [
      {
        quelle: 'outlier',
        liste: [
          { name: 'Cloud', umsatzMio: 90000, wachstumPct: 95 },
          { name: 'Legacy', umsatzMio: 30000, wachstumPct: -32 },
        ],
      },
    ],
    totalUmsatzMio: 120000,
    art: 'produkt',
  })
  assert.ok(extremeLargeCap.warnungen.some((w) => w.includes('Sanity-Check')))

  // 5) baueDeterministischeGuardrails uses full English verbs & identical WACC (10%, never 11%)
  const gFb = {
    ticker: 'MSFT',
    firmenname: 'Microsoft',
    isin: null,
    symbolYahoo: 'MSFT',
    sektor: 'Technology',
    branche: 'Software',
    beschreibung: '',
    website: null,
    exportDatum: '2026-12-12',
    kursDatum: null,
    fakten: [{ id: 'km.roic', label: 'ROIC', wert: 27.2, text: '27.2%', einheit: 'pct' as const, stichtag: '2026-12-12', quelle: 't' }],
    chart: null,
    moat: null,
    burggraben: null,
    scorecard: [],
    segmente: { art: 'produkt' as const, jahr: 2026, eintraege: [{ name: 'Productivity and Business Processes', anteilPct: 42.2, margePct: null, wachstumPct: 15.9 }] },
    geografien: null,
    reihen: [
      { id: 'umsatz' as const, label: 'Revenue', einheit: 'usd' as const, art: 'balken' as const, linien: [{ id: 'u', label: 'Rev', punkte: [{ jahr: 2025, wert: 281724, schaetzung: false }, { jahr: 2026, wert: 331839, schaetzung: false }] }], wacc: null, schnitt: null, quelle: 't', gross: null },
      { id: 'roic' as const, label: 'ROIC', einheit: 'pct' as const, art: 'roic' as const, linien: [{ id: 'r', label: 'ROIC', punkte: [{ jahr: 2026, wert: 27.2, schaetzung: false }] }], wacc: 10, schnitt: null, quelle: 't', gross: null },
    ],
    logoUrl: null,
    waehrung: 'USD',
    imDepot: true,
    hinweise: [],
  }
  const guard = baueDeterministischeGuardrails(gFb)
  assert.ok(guard.holdsVoiceover.includes('remains above 8%'))
  assert.ok(guard.exitVoiceover.includes('drops below 8%'))
  assert.ok(!/[<>]/.test(guard.holdsVoiceover))
  assert.ok(!/[<>]/.test(guard.exitVoiceover))
  assert.ok(guard.holdsVoiceover.includes('10% WACC'))
  assert.ok(guard.exitVoiceover.includes('10% cost of capital'))
  assert.ok(!guard.exitVoiceover.includes('11%'))

  // 6) pruefeSatz ignores 10b5-1 and Office 365 proper names
  const s10b5 = pruefeSatz(
    {
      id: 's1',
      text: 'Insiders sold shares under routine 10b5-1 plans while Office 365 subscriptions grew.',
      faktIds: [],
      visual: { szene: 'inhaber_anteile', fokus: null, betonung: null, bildWunsch: null, konkurrenten: [], konkurrentLogos: [] },
    },
    { faktenblatt: gFb, frueher: [] },
  )
  assert.equal(s10b5.hinweise?.filter((h) => h.art === 'zahl_ohne_fakt').length ?? 0, 0)
})

test('Zero-Touch Automatik: Transienter Fehler-Check, Proxy-Freigabe & 5-Minuten-Vercel-Cron', () => {
  // 1) Transiente API-/Netzwerkfehler -> Auto-Retry erlaubt
  assert.equal(istTransienterAgentFehler('HTTP 429 Too Many Requests'), true)
  assert.equal(istTransienterAgentFehler('503 Service Temporarily Unavailable'), true)
  assert.equal(istTransienterAgentFehler('request timeout ECONNRESET fetch failed'), true)
  assert.equal(istTransienterAgentFehler('Gemini Quota exceeded'), true)
  assert.equal(istTransienterAgentFehler('Unterminated string in JSON at position 3084'), true)
  assert.equal(istTransienterAgentFehler('TooManyRequestsException: RateExceeded'), true)
  assert.equal(istTransienterAgentFehler('500 Internal Server Error'), true)

  // 2) Harte fachliche/Auth-Fehler -> kein Auto-Retry
  assert.equal(istTransienterAgentFehler('QA vorab gestoppt (Score 40/100)'), false)
  assert.equal(istTransienterAgentFehler('Kein verbundener YouTube-Kanal in Supabase OAuth gefunden'), false)
  assert.equal(istTransienterAgentFehler('Ungültiger Ticker angegeben'), false)

  // 3) proxy.ts gibt Cron & Inngest als öffentliche Routen frei (Auth erfolgt jeweils intern)
  const proxyRaw = readFileSync(path.join(process.cwd(), 'proxy.ts'), 'utf8')
  assert.ok(proxyRaw.includes("'/api/youtube/agent/cron'"))
  assert.ok(proxyRaw.includes("'/api/inngest'"))

  // 4) vercel.json enthält Hobby-konformen täglichen Cron & 300s Timeout; 5-Min-Takt läuft über GitHub Actions
  const vercelRaw = JSON.parse(readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8')) as {
    functions?: Record<string, { maxDuration?: number }>
    crons?: { path?: string; schedule?: string }[]
  }
  assert.equal(vercelRaw.functions?.['app/api/youtube/agent/cron/route.ts']?.maxDuration, 300)
  assert.equal(vercelRaw.functions?.['app/api/youtube/agent/route.ts']?.maxDuration, 300)
  const agentCron = vercelRaw.crons?.find((c) => c.path === '/api/youtube/agent/cron')
  assert.ok(agentCron)
  assert.ok(!agentCron.schedule?.startsWith('*/5'))

  const ghCronRaw = readFileSync(path.join(process.cwd(), '.github', 'workflows', 'youtube-agent-cron.yml'), 'utf8')
  assert.ok(ghCronRaw.includes('*/5 * * * *'))
  assert.ok(ghCronRaw.includes('/api/youtube/agent/cron?async=1'))

  // 5) Cloud-Runner speichert pro Kapitel, bewahrt Checkpoints beim Auto-Retry & setzt hängende Checkpoints vor Timeout-Reset fort
  const cloudRunnerRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'agent', 'cloud-runner-server.ts'), 'utf8')
  assert.ok(cloudRunnerRaw.includes('deadlineMs - 25_000'))
  assert.ok(cloudRunnerRaw.includes('MAX_CLOUD_HOPS'))
  assert.ok(cloudRunnerRaw.includes('ladeCheckpoint(owner, claimed.id)'))
  assert.ok(cloudRunnerRaw.includes('(cp.renderRetries ?? 0) < 3'))
  const fnStart = cloudRunnerRaw.indexOf('export async function fuehreCloudAgentZyklusAus')
  const cpResumeIdx = cloudRunnerRaw.indexOf('const existingCp = await ladeCheckpoint', fnStart)
  const staleRecoverIdx = cloudRunnerRaw.indexOf('stelleHaengendeAuftraegeWiederHer', fnStart)
  assert.ok(fnStart > 0 && cpResumeIdx > fnStart && staleRecoverIdx > cpResumeIdx)

  const criticRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'agent', 'analyst-script-critic-server.ts'), 'utf8')
  assert.ok(criticRaw.includes('maxOutputTokens: 4096'))
  assert.ok(criticRaw.includes('deterministischesFallbackReview'))

  const visionCloudRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'agent', 'vision-qa-cloud-server.ts'), 'utf8')
  assert.ok(visionCloudRaw.includes('maxOutputTokens: 4096'))
  assert.ok(visionCloudRaw.includes('visionFallbackBericht'))

  const agentRouteRaw = readFileSync(path.join(process.cwd(), 'app', 'api', 'youtube', 'agent', 'route.ts'), 'utf8')
  assert.ok(agentRouteRaw.includes('STALE_LAEUFT_MS'))
  assert.ok(agentRouteRaw.includes('haengenderLaufender'))

  const agentCronRaw = readFileSync(path.join(process.cwd(), 'app', 'api', 'youtube', 'agent', 'cron', 'route.ts'), 'utf8')
  assert.ok(agentCronRaw.includes("url.searchParams.get('async') === '1'"))
  assert.ok(agentCronRaw.includes('status: 202'))
  assert.ok(agentCronRaw.indexOf('NEXT_PUBLIC_APP_URL') < agentCronRaw.indexOf('VERCEL_URL', agentCronRaw.indexOf('function ermittleBasisUrl')))

  // 6) parseLlmJsonRobust + flächendeckende LLM-JSON-Absicherung + Auto-Self-Recovery für transiente Fehler-Jobs
  assert.deepEqual(parseLlmJsonRobust<{ ok: boolean }>('{"ok":true}'), { ok: true })
  assert.deepEqual(parseLlmJsonRobust<{ ok: boolean }>('```json\n{"ok": true}\n```'), { ok: true })
  assert.deepEqual(parseLlmJsonRobust<{ score: number }>('Here is the result:\n{\n  "score": 88,\n}\nDone.'), {
    score: 88,
  })
  assert.throws(
    () => parseLlmJsonRobust('{"a": "unterminated'),
    (err: unknown) => err instanceof Error && istTransienterAgentFehler(err.message),
  )

  const queueServerRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'agent', 'queue-server.ts'), 'utf8')
  assert.ok(queueServerRaw.includes('export async function stelleTransienteFehlerAuftraegeWiederHer'))
  assert.ok(queueServerRaw.includes('istTransienterAgentFehler(row.fehler)'))
  assert.ok(queueServerRaw.includes('versuche >= maxAutoRetries'))

  assert.ok(cloudRunnerRaw.includes('stelleTransienteFehlerAuftraegeWiederHer'))
  assert.ok(agentRouteRaw.includes('istTransienterAgentFehler'))
  assert.ok(agentRouteRaw.includes('recoverbarerFehler'))

  for (const relPath of [
    ['lib', 'youtube', 'longform', 'longform-skript-server.ts'],
    ['lib', 'youtube', 'duel', 'duel-script-server.ts'],
    ['lib', 'youtube', 'earnings', 'earnings-script-server.ts'],
    ['lib', 'youtube', 'earnings', 'earnings-extractor-server.ts'],
    ['lib', 'youtube', 'duel', 'duel-moat-server.ts'],
  ]) {
    const src = readFileSync(path.join(process.cwd(), ...relPath), 'utf8')
    assert.ok(src.includes('parseLlmJsonRobust'), `${relPath.join('/')} muss parseLlmJsonRobust nutzen`)
  }

  // 7) 5J-Renditespanne FCF-Fallback bei GAAP-Gewinnverzerrung + widerspruchsfreies fazit.urteil + Multi-Hop Script-Critic
  const nowLikeFb = haengeRisikoUndFazit({
    ticker: 'NOW',
    firmenname: 'ServiceNow',
    isin: null,
    symbolYahoo: 'NOW',
    sektor: 'Technology',
    branche: 'Software',
    beschreibung: '',
    website: null,
    exportDatum: '2026-12-16',
    kursDatum: null,
    fakten: [
      { id: 'moat.score', label: 'Moat score', wert: 7, text: '7 out of 10', einheit: 'score', stichtag: '2026-12-16', quelle: 't' },
      { id: 'val.fwd_ev_ebitda_abstand', label: 'Discount', wert: -65, text: '-65%', einheit: 'pct', stichtag: '2026-12-16', quelle: 't' },
    ],
    chart: null,
    moat: null,
    burggraben: null,
    scorecard: [],
    segmente: null,
    geografien: null,
    reihen: [
      {
        id: 'gewinn',
        label: 'Net income',
        einheit: 'usd',
        art: 'balken',
        linien: [{ id: 'g', label: 'Net income', punkte: [{ jahr: 2024, wert: 1900, schaetzung: false }, { jahr: 2025, wert: 1700, schaetzung: false }, { jahr: 2026, wert: 1720, schaetzung: true }, { jahr: 2027, wert: 1750, schaetzung: true }] }],
        wacc: null,
        schnitt: null,
        quelle: 't',
        gross: null,
      },
      {
        id: 'fcf',
        label: 'Free cash flow',
        einheit: 'usd',
        art: 'balken',
        linien: [{ id: 'f', label: 'FCF', punkte: [{ jahr: 2024, wert: 3500, schaetzung: false }, { jahr: 2025, wert: 4600, schaetzung: false }, { jahr: 2026, wert: 5500, schaetzung: true }, { jahr: 2027, wert: 6600, schaetzung: true }] }],
        wacc: null,
        schnitt: null,
        quelle: 't',
        gross: null,
      },
      {
        id: 'ev_ebitda',
        label: 'EV / EBITDA',
        einheit: 'x',
        art: 'linie',
        linien: [{ id: 'e', label: 'EV/EBITDA', punkte: [{ jahr: 2022, wert: 60, schaetzung: false }, { jahr: 2023, wert: 55, schaetzung: false }, { jahr: 2024, wert: 50, schaetzung: false }, { jahr: 2025, wert: 45, schaetzung: false }, { jahr: 2026, wert: 16.5, schaetzung: true }] }],
        wacc: null,
        schnitt: { wert: 48, jahre: 5 },
        quelle: 't',
        gross: null,
      },
    ],
    logoUrl: null,
    waehrung: 'USD',
    imDepot: false,
    hinweise: [],
  })
  assert.ok(nowLikeFb.renditeSpanne5J, '5J-Renditespanne muss berechnet sein')
  assert.equal(nowLikeFb.renditeSpanne5J!.growthQuelle, 'Consensus FCF CAGR')
  assert.ok(nowLikeFb.renditeSpanne5J!.bullCagrPct >= 10)

  const lowReturnContradictFb = haengeRisikoUndFazit({
    ...nowLikeFb,
    reihen: [
      {
        id: 'gewinn',
        label: 'Net income',
        einheit: 'usd',
        art: 'balken',
        linien: [{ id: 'g', label: 'Net income', punkte: [{ jahr: 2024, wert: 1700, schaetzung: false }, { jahr: 2025, wert: 1700, schaetzung: false }, { jahr: 2026, wert: 1700, schaetzung: true }] }],
        wacc: null,
        schnitt: null,
        quelle: 't',
        gross: null,
      },
      {
        id: 'kgv',
        label: 'P/E',
        einheit: 'x',
        art: 'linie',
        linien: [{ id: 'k', label: 'P/E', punkte: [{ jahr: 2023, wert: 80, schaetzung: false }, { jahr: 2024, wert: 60, schaetzung: false }, { jahr: 2025, wert: 45, schaetzung: false }, { jahr: 2026, wert: 25, schaetzung: true }] }],
        wacc: null,
        schnitt: { wert: 18, jahre: 5 },
        quelle: 't',
        gross: null,
      },
    ],
  })
  const reconciledUrteil = lowReturnContradictFb.fakten.find((f) => f.id === 'fazit.urteil')?.text ?? ''
  assert.ok(!/\battractive\b/i.test(reconciledUrteil), `Widersprüchliches Urteil bei <6% Bull CAGR: ${reconciledUrteil}`)

  assert.ok(criticRaw.includes('baueVollstaendigesLongformFactSheet'))
  assert.ok(!criticRaw.includes('z.faktenblatt.fakten\n      .slice(0, 60)'))
  assert.ok(criticRaw.includes('normalisiereLongformKapitelId'))
  assert.ok(criticRaw.includes('abgebrochenWegenZeitlimit'))
  assert.ok(criticRaw.includes('const MAX_REVISIONS_RUNDEN = 1'))
  assert.ok(cloudRunnerRaw.includes('criticHopCount'))
  assert.ok(queueServerRaw.includes("in('status', ['fehler', 'qa_fehler'])"))
  assert.ok(queueServerRaw.includes('versuche >= 2'))

  // 8) Gemini API Kostensenkung: Flex-Tier + Smart Routing + kein Doppel-Audit + Vision-Batch=8
  const coachRaw = readFileSync(path.join(process.cwd(), 'lib', 'ki-coach-backend.ts'), 'utf8')
  assert.ok(coachRaw.includes("callOpts.geminiServiceTier === 'flex'"))
  assert.ok(coachRaw.includes('/service_tier|flex/i.test(r.hint)'))

  assert.ok(!criticRaw.includes('pruefeBehauptungen('))
  assert.ok(criticRaw.includes("geminiServiceTier: 'flex'"))
  assert.ok(criticRaw.includes('pipelineFastModelle'))
  assert.ok(!criticRaw.includes('gemini-4-hydrogen'))
  assert.ok(visionCloudRaw.includes('const BATCH_GROESSE = 8'))
  assert.ok(visionCloudRaw.includes("thinkingLevel: 'low'"))
  assert.ok(visionCloudRaw.includes("geminiServiceTier: 'flex'"))
  assert.ok(cloudRunnerRaw.includes('markiereVisionFixBereinigt'))

  for (const relPath of [
    ['lib', 'youtube', 'longform', 'longform-skript-server.ts'],
    ['lib', 'youtube', 'longform', 'longform-moat-en-server.ts'],
    ['lib', 'youtube', 'longform', 'longform-forensic-server.ts'],
    ['lib', 'youtube', 'agent', 'analyst-data-repair-server.ts'],
    ['lib', 'youtube', 'duel', 'duel-loader-server.ts'],
    ['lib', 'youtube', 'duel', 'duel-moat-server.ts'],
  ]) {
    const src = readFileSync(path.join(process.cwd(), ...relPath), 'utf8')
    assert.ok(src.includes("geminiServiceTier: 'flex'"), `${relPath.join('/')} muss geminiServiceTier: 'flex' nutzen`)
  }
  for (const relPath of [
    ['lib', 'youtube', 'duel', 'duel-script-server.ts'],
    ['lib', 'youtube', 'earnings', 'earnings-script-server.ts'],
    ['lib', 'youtube', 'earnings', 'earnings-extractor-server.ts'],
  ]) {
    const src = readFileSync(path.join(process.cwd(), ...relPath), 'utf8')
    assert.ok(src.includes("service_tier: 'flex'"), `${relPath.join('/')} muss service_tier: 'flex' nutzen`)
  }
})

test('ElevenLabs v4 TTS-Pipeline: Settings (0.54 / 0.72 / Speaker Boost / PVC clone_strength), display_text vs tts_text, Finanz-Dictionary, atempo-Timestamps & Hook-Test', () => {
  // 1. Voice Settings & SSML-Strip
  const v4Std = elevenLabsVoiceSettings({ stability: 0.54, similarity: 0.72, style: 0.5, speed: 1.15, modell: 'eleven_v4' })
  assert.equal(v4Std.stability, 0.54)
  assert.equal(v4Std.similarity_boost, 0.72)
  assert.equal(v4Std.use_speaker_boost, true)
  assert.equal('speed' in v4Std, false)
  assert.equal('style' in v4Std, false)
  assert.equal('clone_strength' in v4Std, false)

  const v4ClampedLow = elevenLabsVoiceSettings({ stability: 0.1, similarity: 0.72, modell: 'eleven_v4' })
  assert.equal(v4ClampedLow.stability, 0.44)
  const v4ClampedHigh = elevenLabsVoiceSettings({ stability: 0.85, similarity: 0.72, modell: 'eleven_v4' })
  assert.equal(v4ClampedHigh.stability, 0.68)

  const v4Pvc = elevenLabsVoiceSettings({ stability: 0.54, similarity: 0.72, cloneStrength: 0.45, modell: 'eleven_v4' })
  assert.equal(v4Pvc.clone_strength, 0.45)
  assert.equal(entferneSsmlTags('Revenue rose <break time="0.5s"/> by <emphasis>20%</emphasis>.'), 'Revenue rose by 20%.')

  // 2. Trennung tts_text vs. display_text & Begrenzung auf max 2 Audio-Tags pro Absatz
  const rawWithTags =
    '[curious] Could $NOW sustain its growth — or is valuation stretched? [calm, measured] EBITDA hit $1,907M under GAAP while Non-GAAP multiple sits at 19.1x. [pause] Wait. [shouts] Unapproved tag! [serious] Third approved tag in paragraph should drop.'
  const { display_text, tts_text } = baueTtsUndDisplayText(rawWithTags, {
    ticker: 'NOW',
    companyName: 'ServiceNow',
  })
  assert.ok(!/\[|\]|<|>/.test(display_text), `display_text darf keine Tags enthalten: ${display_text}`)
  assert.ok(display_text.includes('EBITDA'), display_text)
  assert.ok(display_text.includes('GAAP'), display_text)
  assert.ok(display_text.includes('$NOW'), display_text)
  assert.ok(display_text.includes('19.1x'), display_text)

  assert.ok(!tts_text.includes('[curious]'), `Theater-Tag [curious] muss gefiltert werden: ${tts_text}`)
  assert.ok(tts_text.includes('[calm, measured]'), tts_text)
  assert.ok(!tts_text.includes('[shouts]'), `Unerlaubter Tag blieb erhalten: ${tts_text}`)
  assert.ok(!tts_text.includes('[serious]'), `Theater-Tag [serious] muss gefiltert werden: ${tts_text}`)
  assert.ok(tts_text.includes('ServiceNow'), tts_text)
  assert.ok(tts_text.includes('E-bit-dah'), tts_text)
  assert.ok(tts_text.includes('non-gap'), tts_text)
  assert.ok(tts_text.includes('gap'), tts_text)
  assert.ok(tts_text.includes('19.1 times'), tts_text)
  assert.ok(tts_text.includes('—'), `Gedankenstrich für Atempause muss erhalten bleiben: ${tts_text}`)
  assert.equal(pruefeTtsSanity(tts_text).length, 0, `Sanity-Issues: ${JSON.stringify(pruefeTtsSanity(tts_text))}`)

  // Ohne Company-Map wird $NOW zu barem NOW ohne Dollar-Zeichen
  const nakedTicker = formatiereFuerElevenLabs('$NOW trades at 19.1x EBITDA.')
  assert.ok(nakedTicker.includes('NOW trades at 19.1 times E-bit-dah'), nakedTicker)
  assert.equal(pruefeTtsSanity(nakedTicker).length, 0)

  // Große unrunde Dollar-Endwerte werden natürlich auf Tausender gerundet; $10,000 und €2,150 bleiben exakt
  const roundedCash = formatiereFuerElevenLabs('$10,000 became $511,649 while Hermès traded at €2,150.')
  assert.ok(roundedCash.includes('10,000 dollars'), roundedCash)
  assert.ok(roundedCash.includes('512 thousand dollars'), roundedCash)
  assert.ok(roundedCash.includes('2,150 euros'), roundedCash)
  assert.equal(pruefeTtsSanity(roundedCash).length, 0)

  // Bereits expandierte TTS-Texte (Re-Voice-Pfad ohne Währungssymbol)
  const roundedExpanded = formatiereFuerElevenLabs('10,000 dollars became 511,649 dollars and 2,150 euros.')
  assert.ok(roundedExpanded.includes('10,000 dollars'), roundedExpanded)
  assert.ok(roundedExpanded.includes('512 thousand dollars'), roundedExpanded)
  assert.ok(roundedExpanded.includes('2,150 euros'), roundedExpanded)
  assert.equal(pruefeTtsSanity(roundedExpanded).length, 0)
  assert.ok(FINANCE_TTS_DICTIONARY.length >= 20)
  assert.deepEqual([...ELEVENLABS_V4_AUDIO_TAGS], ['calm, measured', 'pause'])

  // 3. Multi-Paragraph Tag-Cap (max 2 pro Absatz, nur ruhige Tags)
  const twoPara = bereinigeUndBegrenzeAudioTags(
    '[calm, measured] First [pause] second [pause] third.\n\n[leaning in] Fourth [calm, measured] fifth [pause] sixth.',
    2,
  )
  assert.equal((twoPara.match(/\[[^\]]+\]/g) ?? []).length, 4)

  // 4. woerterAusZeichen ignoriert [audio_tag]-Tokens für saubere Remotion-Captions + atempo Timestamp-Skalierung
  const chars = [...'[curious] Hello world!']
  const starts = chars.map((_, i) => i * 0.1)
  const ends = chars.map((_, i) => (i + 1) * 0.1)
  const woerter = woerterAusZeichen(chars, starts, ends)
  assert.deepEqual(
    woerter.map((w) => w.text),
    ['Hello', 'world!'],
  )

  const scaled = skaliereWordTimingsNachAtempo(woerter, 2240, 2000) // 1.12x atempo
  assert.equal(scaled[0]!.startMs, Math.round(1000 * (2000 / 2240)))
  assert.ok(scaled[1]!.endMs <= 2000)

  // Takes mit tempoApplied werden in baueAnalyseProps nicht doppelt geteilt
  const fakeZ: LongformProjektZustand = {
    version: 1,
    thema: 'Test',
    faktenblatt: {
      ticker: 'NOW',
      firmenname: 'ServiceNow',
      isin: null,
      symbolYahoo: 'NOW',
      sektor: 'Tech',
      branche: 'Software',
      beschreibung: '',
      website: null,
      exportDatum: '2026-12-18',
      kursDatum: null,
      fakten: [],
      chart: null,
      moat: null,
      burggraben: null,
      scorecard: [],
      segmente: null,
      geografien: null,
      reihen: [],
      logoUrl: null,
      waehrung: 'USD',
      imDepot: false,
      hinweise: [],
    },
    quellen: [],
    hooks: null,
    gewaehlterHook: null,
    skript: {
      leitfrage: 'Worth owning?',
      hookTyp: 'offene_frage',
      kernphrasen: [],
      abschnitte: [
        {
          id: 'chart10k',
          titel: '10Y',
          saetze: [
            {
              id: 's1',
              text: 'Already scaled via atempo.',
              displayText: 'Already scaled via atempo.',
              ttsText: '[calm, measured] Already scaled via atempo.',
              faktIds: [],
              visual: { szene: 'chart_linie' },
            },
          ],
        },
      ],
    },
    stimme: {
      global: { ...LONGFORM_STIMME_STANDARD },
      saetze: {
        s1: {
          aktiv: 't1',
          takes: [{ id: 't1', pfad: 'p.mp3', dauerMs: 2000, tempoApplied: 1.12, woerter: [{ text: 'Already', startMs: 0, endMs: 400 }], fp: 'x', erstellt: '2026-12-18' }],
        },
      },
    },
    bilder: {},
    varianten: {
      hookSzene: 'hook_zahl',
      chartStil: 'linie_flaeche',
      moatLayout: 'karten',
      aboPosition: 0.5,
      aboText: '',
      akzent: '#E9B44C',
      kameraSeed: 1,
    },
    musik: { aktiv: false, pegel: 0 },
    denkstufe: 'low',
    investiert: false,
    wiedergabeTempo: 1.12,
  }
  const built = baueAnalyseProps(fakeZ)
  assert.equal(built?.saetze[0]?.dauerMs, 2000)
  assert.equal(built?.saetze[0]?.tempoApplied, 1.12)

  // 5. Hook-Test-Modus (~30s) + Pipeline/Route Verdrahtung
  const longHookPara = Array.from({ length: 12 }, (_, i) => `[curious] Sentence ${i + 1} delivers a crisp financial observation on EBITDA.`).join(' ')
  const hookSnippet = extrahiereHookTestText(longHookPara, { targetSeconds: 30, wpm: 155, ticker: 'NOW', companyName: 'ServiceNow' })
  assert.ok(hookSnippet.estimatedSeconds <= 38 && hookSnippet.estimatedSeconds >= 10)
  assert.ok(hookSnippet.display_text.includes('EBITDA'))
  assert.ok(!hookSnippet.display_text.includes('[curious]'))
  assert.ok(hookSnippet.tts_text.includes('E-bit-dah'))

  const pickedSaetze = waehleHookTestSaetze(
    Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, text: 'Ten concise words give investors a clean thirty second hook.' })),
    30,
  )
  assert.equal(pickedSaetze.length, 7)

  const cliRaw = readFileSync(path.join(process.cwd(), 'scripts', 'longform-pipeline.ts'), 'utf8')
  assert.ok(cliRaw.includes('--hook-test'))
  assert.ok(cliRaw.includes('vertoneHookTestMitCache'))
  const stimmeApiRaw = readFileSync(path.join(process.cwd(), 'app', 'api', 'youtube', 'longform', 'stimme', 'route.ts'), 'utf8')
  assert.ok(stimmeApiRaw.includes("body.aktion === 'hook_test'"))
  const studioUiRaw = readFileSync(path.join(process.cwd(), 'components', 'youtube', 'longform', 'longform-studio.client.tsx'), 'utf8')
  assert.ok(studioUiRaw.includes('Hook testen (~30s)'))
  assert.ok(studioUiRaw.includes('1.12'))
})

test('Gemini-Modellconfig: MODEL_FAST=gemini-3.8-flash, MODEL_DEEP=gemini-4-carbon, kein Hydrogen & Token-Usage-Log', () => {
  assert.equal(DEFAULT_MODEL_FAST, 'gemini-3.8-flash')
  assert.equal(DEFAULT_MODEL_DEEP, 'gemini-4-carbon')

  const oldFast = process.env.MODEL_FAST
  const oldDeep = process.env.MODEL_DEEP
  delete process.env.MODEL_FAST
  delete process.env.MODEL_DEEP

  try {
    const defCfg = lesePipelineModelConfig()
    assert.equal(defCfg.modelFast, 'gemini-3.8-flash')
    assert.equal(defCfg.modelDeep, 'gemini-4-carbon')
    assert.equal(pipelineFastModelle()[0], 'gemini-3.8-flash')
    assert.equal(pipelineDeepModelle()[0], 'gemini-4-carbon')
    assert.ok(!pipelineFastModelle().includes('gemini-4-hydrogen'))
    assert.ok(!pipelineDeepModelle().includes('gemini-4-hydrogen'))

    process.env.MODEL_FAST = 'custom-fast-model'
    process.env.MODEL_DEEP = 'custom-deep-model'
    assert.equal(lesePipelineModelConfig().modelFast, 'custom-fast-model')
    assert.equal(lesePipelineModelConfig().modelDeep, 'custom-deep-model')
  } finally {
    if (oldFast !== undefined) process.env.MODEL_FAST = oldFast
    else delete process.env.MODEL_FAST
    if (oldDeep !== undefined) process.env.MODEL_DEEP = oldDeep
    else delete process.env.MODEL_DEEP
  }

  // Sicherstellen, dass nirgends unter lib/youtube/ noch gemini-4-hydrogen aktiv steht
  const collectTsFiles = (dir: string): string[] => {
    const out: string[] = []
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) out.push(...collectTsFiles(full))
      else if (entry.name.endsWith('.ts')) out.push(full)
    }
    return out
  }
  const ytFiles = collectTsFiles(path.join(process.cwd(), 'lib', 'youtube'))
  const hydrogenHits = ytFiles.filter((f) => readFileSync(f, 'utf8').includes('gemini-4-hydrogen'))
  assert.deepEqual(hydrogenHits, [], `Alte Hydrogen-Referenzen gefunden: ${hydrogenHits.join(', ')}`)

  // Token-Usage-Telemetrie prüfen
  resetGeminiPipelineUsage()
  erfasseGeminiPipelineUsage({
    schritt: 'V2 Haupt-Skript',
    modell: 'gemini-3.1-pro-preview',
    rolle: 'deep',
    usageMetadata: { promptTokenCount: 4000, cachedContentTokenCount: 2500, candidatesTokenCount: 1800, totalTokenCount: 5800 },
    serviceTier: 'flex',
  })
  erfasseGeminiPipelineUsage({
    schritt: 'Thumbnail-Konzepte & SEO-Titel',
    modell: 'gemini-2.5-flash',
    rolle: 'fast',
    usageMetadata: { promptTokenCount: 1200, candidatesTokenCount: 450, totalTokenCount: 1650 },
    serviceTier: 'flex',
  })
  const report = leseGeminiPipelineUsageReport()
  assert.equal(report.eintraege.length, 2)
  assert.equal(report.gesamtInputTokens, 5200)
  assert.equal(report.gesamtCachedInputTokens, 2500)
  assert.equal(report.gesamtOutputTokens, 2250)
  assert.equal(report.gesamtTokens, 7450)
  const formatted = formatiereGeminiUsageLog(report)
  assert.ok(formatted.includes('gemini-3.1-pro-preview'))
  assert.ok(formatted.includes('gemini-2.5-flash'))
  assert.ok(formatted.includes('5,200'))
  assert.ok(formatted.includes('2,250'))
  assert.ok(formatted.includes('2x Flex'))
  resetGeminiPipelineUsage()
})

async function runAsyncOriginalityAndAuditTest() {
  // 1. Kapitel-Wortbudgets prüfen (exakt im 1.340–1.560 Zielkorridor zentriert)
  const vals = Object.values(LONGFORM_KAPITEL_WORT_BUDGET)
  const sumMin = vals.reduce((s, [lo]) => s + lo, 0)
  const sumMax = vals.reduce((s, [, hi]) => s + hi, 0)
  assert.equal(sumMin, 1340)
  assert.equal(sumMax, 1560)
  assert.ok((sumMin + sumMax) / 2 >= 1340 && (sumMin + sumMax) / 2 <= 1560)
  assert.equal(KAPITEL_SPECS[0]!.zielWoerterMin, 70)
  assert.equal(KAPITEL_SPECS[4]!.zielWoerterMin, 140)
  assert.equal(KAPITEL_SPECS[6]!.zielWoerterMax, 290)

  // 2. Zero-Fabrication Quote-Grounding
  const data = structuredClone(DEFAULT_VIDEO_PLAN.data)
  data.enrichment = {
    sourcesUsed: ['Q3 2026 Earnings Call'],
    peers: [],
    earningsCallHighlights: [
      {
        quarter: 'Q3 2026',
        summary: 'Management emphasized discipline: "We will prioritize free cash flow per share over short-term headline growth."',
      },
    ],
    secRiskHighlights: [],
    beatMissSummary: null,
    capitalAllocationNotes: null,
    moatKiNotes: null,
  }
  const realQuote = 'We will prioritize free cash flow per share over short-term headline growth.'
  const fakeQuote = 'Our competitors have completely surrendered and we own ninety percent of the planet.'
  assert.equal(istZitatInQuellenBelegt(realQuote, data.enrichment.earningsCallHighlights[0]!.summary), true)
  assert.equal(istZitatInQuellenBelegt(fakeQuote, data.enrichment.earningsCallHighlights[0]!.summary), false)

  const baseBrief = baueDeterministischesDeepResearch(data)
  assert.equal(baseBrief.verifiedQuote?.quote, realQuote)
  const stripped = verifiziereDeepResearchGrounding(
    {
      ...baseBrief,
      verifiedQuote: { quote: fakeQuote, speaker: 'CEO', source: 'Q3 2026 Earnings Call' },
    },
    data,
  )
  assert.equal(stripped.verifiedQuote, null, 'Erfundenes Zitat muss zwingend auf null gesetzt werden')

  // 3. video_history.json Hook-Rotation (zwei aufeinanderfolgende Videos nie identisch)
  const tmpHistDir = path.join(os.tmpdir(), `ag-hist-test-${Date.now()}`)
  const tmpHistPath = path.join(tmpHistDir, 'video_history.json')
  try {
    const firstHook = waehleRotierendenHookTyp({ schemaVersion: 1, entries: [] }, 'MSFT')
    await speichereVideoHistoryEintrag(
      {
        ticker: 'MSFT',
        companyName: 'Microsoft',
        hookType: firstHook,
        accentColor: loeseMarkenAkzentFarbe({ ticker: 'MSFT', sector: 'Technology', industry: 'Software' }),
        generatedAt: '2026-12-19T12:00:00.000Z',
      },
      tmpHistPath,
    )
    const loaded = await leseVideoHistory(tmpHistPath)
    assert.equal(loaded.entries.length, 1)
    const secondHookSameTicker = waehleRotierendenHookTyp(loaded, 'MSFT')
    assert.notEqual(secondHookSameTicker, firstHook, 'Hook-Typ darf sich nicht direkt wiederholen')

    // Deduplizierung am selben Tag für denselben Ticker
    await speichereVideoHistoryEintrag(
      {
        ticker: 'MSFT',
        companyName: 'Microsoft',
        hookType: firstHook,
        accentColor: '#38BDF8',
        generatedAt: '2026-12-19T14:00:00.000Z',
      },
      tmpHistPath,
    )
    assert.equal((await leseVideoHistory(tmpHistPath)).entries.length, 1)

    // 4. Erweiterte Anti-Template-Blacklist
    const badText = 'A $10,000 stake in Acme grew steadily. Now let\'s look at the moat. Headline cash generation looks impressive on paper. So what does this mean for investors?'
    const yppRes = pruefeYppAntiSchablonen(badText)
    assert.ok(yppRes.boilerplateTreffer.length >= 4, `Erwartet >= 4 Blacklist-Treffer, erhalten: ${JSON.stringify(yppRes.boilerplateTreffer)}`)

    // 5. Marken-/Branchen-Akzentfarbe (valides Hex, Dark-Mode-tauglich)
    for (const sample of [
      { ticker: 'NOW', sector: 'Technology', industry: 'Software' },
      { ticker: 'ISRG', sector: 'Healthcare', industry: 'Medical Devices' },
      { ticker: 'MA', sector: 'Financial Services', industry: 'Credit Services' },
      { ticker: 'XOM', sector: 'Energy', industry: 'Oil & Gas' },
    ]) {
      const hex = loeseMarkenAkzentFarbe(sample)
      assert.match(hex, /^#[0-9A-F]{6}$/i, `Ungültige Akzentfarbe für ${sample.ticker}: ${hex}`)
    }

    // 6. Dynamische ElevenLabs-v4-Stability pro Kapitel (ausbalanciert 0.44–0.68)
    assert.equal(kapitelStabilityV4('ch01_reality_check'), 0.5)
    assert.equal(kapitelStabilityV4('ch03_economic_moat'), 0.5)
    assert.equal(kapitelStabilityV4('ch07_risks_scorecard_action'), 0.5)
    assert.equal(kapitelStabilityV4('ch02_business_model'), 0.58)
    assert.equal(kapitelStabilityV4('ch04_cash_machine'), 0.58)
    assert.equal(kapitelStabilityV4('ch05_capital_allocation'), 0.58)
    assert.equal(kapitelStabilityV4('ch06_valuation_corridor'), 0.58)
    assert.equal(kapitelStabilityV4('ch01_reality_check', 0.56), 0.56)
    assert.equal(kapitelStabilityV4('ch04_cash_machine', 0.1), 0.44)

    // 7. Pre-Upload Quality Audit (`quality_audit.md`) — FAIL & PASS Cases
    const badPlan = structuredClone(DEFAULT_VIDEO_PLAN)
    badPlan.hookVariant = firstHook
    badPlan.verifiedQuote = { quote: fakeQuote, speaker: 'CEO', source: 'Q3 2026 Earnings Call' }
    badPlan.chapters[0]!.scriptText = 'A $10,000 stake in Acme made money while the trade-off remained sharp.'
    badPlan.chapters[0]!.displayText = badPlan.chapters[0]!.scriptText
    const detBad = pruefeQualitaetsAuditDeterministisch({ plan: badPlan, previousHookType: firstHook })
    assert.equal(detBad.hookRotationOk, false)
    assert.ok(detBad.boilerplateHits.length >= 1)
    assert.ok(detBad.factFindings.some((f) => f.severity === 'FAIL'))

    const reportBad = await fuehrePreUploadAuditAus({
      plan: badPlan,
      projectDir: tmpHistDir,
      historyPath: tmpHistPath,
      skipLlm: true,
    })
    assert.equal(reportBad.status, 'FAIL')
    assert.equal(existsSync(reportBad.markdownPath), true)
    const md = readFileSync(reportBad.markdownPath, 'utf8')
    assert.ok(md.includes('Pre-Upload Quality Audit'))
    assert.ok(md.includes('FAIL'))
  } finally {
    rmSync(tmpHistDir, { recursive: true, force: true })
  }
}

test('Sync-, Beat-Director-, Anti-Dead-Air-, UI-SFX- & Safe-Zone-Regeln', () => {
  // 1. Post-atempo Single-Source-of-Truth Alignment Artefakt (monoton & geklemmt)
  const art = baueKapitelAlignmentArtefakt({
    kapitelId: 'ch04_cash_machine',
    audioPath: 'audio/ch04-abc.mp3',
    durationMs: 6000,
    tempoApplied: 1.12,
    wordTimings: [
      { text: 'Revenue', startMs: 0, endMs: 500 },
      { text: 'margin', startMs: 450, endMs: 1100 }, // leicht überlappend -> wird streng monoton
      { text: 'climbs', startMs: 1500, endMs: 2000 },
      { text: 'while', startMs: 2600, endMs: 2900 },
      { text: 'margin', startMs: 3600, endMs: 4100 },
      { text: 'peaks', startMs: 4200, endMs: 9999 }, // > durationMs -> wird geklemmt
    ],
  })
  assert.equal(art.schemaVersion, 1)
  assert.equal(art.tempoApplied, 1.12)
  assert.equal(art.words[1]!.startMs, 500)
  assert.equal(art.words[5]!.endMs, 6000)
  assert.equal(art.words[4]!.startFrame, Math.round((3600 / 1000) * 30))

  // 2. Exaktes trigger_word Alignment inkl. vorwärts-chronologischem Match bei wiederholten Wörtern & Phonetik
  const chSync = structuredClone(DEFAULT_VIDEO_PLAN.chapters[3]!)
  chSync.durationMs = 6000
  chSync.wordTimings = [
    { text: 'Revenue', startMs: 0, endMs: 400 },
    { text: 'margin', startMs: 600, endMs: 1000 },
    { text: 'climbs', startMs: 1400, endMs: 1800 },
    { text: 'while', startMs: 2400, endMs: 2700 },
    { text: 'E-bit-dah', startMs: 2800, endMs: 3200 },
    { text: 'margin', startMs: 4000, endMs: 4400 },
  ]
  chSync.beats = [
    { id: 's1', anchorPhrase: 'Revenue', trigger_word: 'Revenue', visualType: 'combo_rev_fcf', visual_type: 'combo_rev_fcf', focusTarget: 'rev' },
    { id: 's2', anchorPhrase: 'margin', trigger_word: 'margin', visualType: 'dual_margin_lines', visual_type: 'dual_margin_lines', focusTarget: 'm1' },
    { id: 's3', anchorPhrase: 'EBITDA', trigger_word: 'EBITDA', visualType: 'metric_spotlight', visual_type: 'metric_spotlight', focusTarget: 'ebitda', highlight_value: '42.5%' },
    { id: 's4', anchorPhrase: 'margin', trigger_word: 'margin', visualType: 'roic_wacc_spread', visual_type: 'roic_wacc_spread', focusTarget: 'm2' },
  ]
  const resolved = resolveChapterBeats(chSync, 180)
  assert.equal(resolved[1]!.alignmentSource, 'word_timings')
  assert.equal(resolved[1]!.localFrom, Math.round((600 / 1000) * 30))
  assert.equal(resolved[2]!.alignmentSource, 'word_timings')
  assert.equal(resolved[2]!.localFrom, Math.round((2800 / 1000) * 30))
  assert.equal(resolved[2]!.sfxType, 'soft-pop')
  assert.equal(resolved[3]!.alignmentSource, 'word_timings')
  assert.equal(resolved[3]!.localFrom, Math.round((4000 / 1000) * 30), 'Zweites "margin" muss vorwärts bei 4000ms matchen')
  assert.equal(resolved[3]!.sfxType, 'whoosh')

  // 3. Strukturierte Beat-Director JSON-Normalisierung
  const rawScript = 'Revenue surged strongly. [calm, measured] EBITDA hit $1.9B under GAAP. Cash stayed resilient. Valuation looks balanced today.'
  const normBeats = normalisiereBeats(
    [
      {
        id: 'b1',
        anchorPhrase: 'Revenue surged',
        trigger_word: 'Revenue surged',
        display_text: '[curious] Revenue surged strongly.',
        visualType: 'combo_rev_fcf',
        visual_type: 'combo_rev_fcf',
        focusTarget: 'rev',
        highlight_value: '+14%',
        source: 'FY25 10-K',
      },
      {
        id: 'b2',
        anchorPhrase: 'EBITDA hit',
        trigger_word: 'EBITDA hit',
        display_text: 'EBITDA hit $1.9B under GAAP.',
        visualType: 'metric_spotlight',
        visual_type: 'metric_spotlight',
        focusTarget: 'ebitda',
        highlight_value: '$1.9B',
        source: 'Q3 Earnings Call',
      },
    ],
    ['combo_rev_fcf', 'metric_spotlight'],
    rawScript,
    'ch04_cash_machine',
    { ticker: 'NOW', companyName: 'ServiceNow' },
  )
  assert.ok(!/\[|\]/.test(normBeats[0]!.display_text ?? ''), 'display_text darf keine Tags enthalten')
  assert.ok((normBeats[1]!.tts_text ?? '').includes('E-bit-dah'), normBeats[1]!.tts_text)
  assert.equal(normBeats[1]!.source, 'Q3 Earnings Call')
  assert.equal(normBeats[1]!.highlight_value, '$1.9B')

  // 4. Anti-Dead-Air Motion, Static-Gap-Prüfung & Prozedurale UI-SFX (-26..-20 dB)
  const drift = antiDeadAirCameraTransform(75, 0, 150)
  assert.ok(drift.includes('scale(') && drift.includes('translateY('), drift)
  assert.equal(antiDeadAirSubFocus(0, 0, 4, 135), 0)
  assert.equal(antiDeadAirSubFocus(135, 0, 4, 135), 1)
  assert.equal(antiDeadAirSubFocus(270, 0, 4, 135), 2)

  const gapFail = pruefeMaxStaticGap([
    { ...resolved[0]!, localFrom: 0, localTo: 240 }, // 8.0s > 6s
  ])
  assert.equal(gapFail.violations.length, 1)
  const gapOk = pruefeMaxStaticGap(resolved, 6)
  assert.equal(gapOk.violations.length, 0)

  for (const kind of ['soft-pop', 'whoosh', 'subtle-tick'] as const) {
    const wav = erzeugeUiSfxWavBuffer(kind)
    assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF')
    assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE')
    assert.ok(erzeugeUiSfxDataUri(kind).startsWith('data:audio/wav;base64,'))
    const vol = uiSfxVolumenFuerTyp(kind)
    assert.ok(vol >= 0.049 && vol <= 0.101, `UI SFX Volumen außerhalb -26..-20 dB: ${vol}`)
  }
  assert.ok(Math.abs(dbZuLinear(-99) - Math.pow(10, -26 / 20)) < 1e-6)
  assert.ok(Math.abs(dbZuLinear(0) - Math.pow(10, -20 / 20)) < 1e-6)

  // 5. Safe Zones & Layout-sicheres Text-Clamping
  assert.ok(SAFE_ZONE.marginX >= 80)
  assert.ok(SAFE_ZONE.marginTop >= 80)
  assert.ok(SAFE_ZONE.captionReserveBottom >= 120)
  const longQuote = Array.from({ length: 30 }, (_, i) => `word${i + 1}`).join(' ')
  const clampedQ = kuerzeQuoteText(longQuote, 22)
  assert.ok(clampedQ.split(/\s+/).length <= 22, clampedQ)
  assert.ok(berechneQuoteFontSize('Short crisp line here.') > berechneQuoteFontSize(clampedQ))
  assert.equal(formatiereSpotlightLabel('One Two Three Four Five Six Seven', 5).split(' ').length, 5)
  assert.ok(berechneSpotlightValueFontSize('42.5%') > berechneSpotlightValueFontSize('$123,456,789.00'))
})

test('Kapitel-Schreiben Speed- & Timeout-Fix: Flex Fast-Fail -> Standard-Tier, Fast-Critic, kompatible thinkingConfig & Deep-Fallback', () => {
  const oldDisable = process.env.GEMINI_DISABLE_FLEX
  const oldMs = process.env.GEMINI_FLEX_TIMEOUT_MS
  delete process.env.GEMINI_DISABLE_FLEX
  delete process.env.GEMINI_FLEX_TIMEOUT_MS
  try {
    const defFlex = leseGeminiFlexConfig()
    assert.equal(defFlex.flexDeaktiviert, false)
    assert.equal(defFlex.flexTimeoutMs, 95_000)

    process.env.GEMINI_DISABLE_FLEX = '1'
    process.env.GEMINI_FLEX_TIMEOUT_MS = '25000'
    const customFlex = leseGeminiFlexConfig()
    assert.equal(customFlex.flexDeaktiviert, true)
    assert.equal(customFlex.flexTimeoutMs, 25_000)
  } finally {
    if (oldDisable !== undefined) process.env.GEMINI_DISABLE_FLEX = oldDisable
    else delete process.env.GEMINI_DISABLE_FLEX
    if (oldMs !== undefined) process.env.GEMINI_FLEX_TIMEOUT_MS = oldMs
    else delete process.env.GEMINI_FLEX_TIMEOUT_MS
  }

  // Modellkompatible Thinking-Config & Flex-Support
  assert.deepEqual(baueGeminiThinkingConfig('gemini-2.5-flash', 'low'), { thinkingBudget: 1024 })
  assert.deepEqual(baueGeminiThinkingConfig('gemini-2.5-pro', 'minimal'), { thinkingBudget: 0 })
  assert.deepEqual(baueGeminiThinkingConfig('gemini-3.1-pro-preview', 'low'), { thinkingLevel: 'low' })
  assert.deepEqual(baueGeminiThinkingConfig('gemini-3.1-pro-preview', 'minimal'), { thinkingLevel: 'low' })
  assert.equal(modellUnterstuetztFlex('gemini-4-carbon'), true)
  assert.equal(modellUnterstuetztFlex('gemini-4-argon'), true)
  assert.equal(modellUnterstuetztFlex('gemini-4-neon'), true)
  assert.equal(modellUnterstuetztFlex('gemini-3.8-flash'), true)
  assert.equal(modellUnterstuetztFlex('gemini-decision-2'), false)

  const deepChain = pipelineDeepModelle()
  assert.equal(deepChain[0], 'gemini-4-carbon')
  assert.ok(deepChain.includes('gemini-4-neon'), 'Fallback gemini-4-neon muss enthalten sein')
  assert.ok(deepChain.includes('gemini-4-argon'), 'Fallback gemini-4-argon muss enthalten sein')
  assert.ok(deepChain.includes('gemini-3.1-pro-preview'), 'Fallback gemini-3.1-pro-preview muss enthalten sein')

  const top5ScriptRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'top5', 'top5-script-server.ts'), 'utf8')
  assert.ok(top5ScriptRaw.includes("geminiServiceTier: 'flex'"))
  assert.ok(top5ScriptRaw.includes("pipelineDeepModelle('LONGFORM_GEMINI_SCHREIBEN')"))

  const coachRaw = readFileSync(path.join(process.cwd(), 'lib', 'ki-coach-backend.ts'), 'utf8')
  assert.ok(coachRaw.includes('leseGeminiFlexConfig'))
  assert.ok(coachRaw.includes('baueGeminiThinkingConfig'))
  assert.ok(coachRaw.includes('modellUnterstuetztFlex'))
  assert.ok(coachRaw.includes('sofortiger Fallback auf Standard-Tier'))

  const skriptRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'longform', 'longform-skript-server.ts'), 'utf8')
  assert.ok(skriptRaw.includes("pruefen: () => pipelineFastModelle('LONGFORM_GEMINI_PRUEFEN')"))

  for (const rel of [
    ['lib', 'youtube', 'duel', 'duel-script-server.ts'],
    ['lib', 'youtube', 'earnings', 'earnings-script-server.ts'],
    ['lib', 'youtube', 'longform-v2', 'script-generator.ts'],
    ['lib', 'youtube', 'longform-v2', 'deep-research.ts'],
    ['lib', 'youtube', 'longform-v2', 'quality-audit-server.ts'],
  ]) {
    const src = readFileSync(path.join(process.cwd(), ...rel), 'utf8')
    assert.ok(src.includes("baueGeminiThinkingConfig(modell, 'low')"), `${rel.join('/')} muss baueGeminiThinkingConfig(modell, 'low') nutzen`)
    assert.ok(src.includes('modellUnterstuetztFlex'), `${rel.join('/')} muss modellUnterstuetztFlex prüfen`)
  }
})

test('Gemini-Kostenbremse: Quellen-Digest-Fingerprint, keine PDF-Doppel-Tokenisierung, exakte 2026-Tarife, Prefix-Caching & Fast-Routing', () => {
  // 1. Deterministischer Quellen-Fingerprint
  const fp1 = berechneQuellenFingerprint([
    { id: 'q2', name: 'b.pdf', art: 'pdf', pfad: 'p/b.pdf', mime: 'application/pdf' },
    { id: 'q1', name: 'a.pdf', art: 'pdf', pfad: 'p/a.pdf', mime: 'application/pdf' },
  ])
  const fp2 = berechneQuellenFingerprint([
    { id: 'q1', name: 'a.pdf', art: 'pdf', pfad: 'p/a.pdf', mime: 'application/pdf' },
    { id: 'q2', name: 'b.pdf', art: 'pdf', pfad: 'p/b.pdf', mime: 'application/pdf' },
  ])
  const fp3 = berechneQuellenFingerprint([
    { id: 'q1', name: 'a.pdf', art: 'pdf', pfad: 'p/a.pdf', mime: 'application/pdf' },
  ])
  assert.equal(fp1, fp2)
  assert.notEqual(fp1, fp3)

  // 2. Keine PDF-Doppel-Tokenisierung bei bereits extrahierten Text-PDFs
  assert.equal(brauchtPdfInlineDaten({ sourceKind: 'pdf', text: 'A'.repeat(1200), inlineData: { byteLength: 5000 } }), false)
  assert.equal(brauchtPdfInlineDaten({ sourceKind: 'pdf', text: 'scan only', inlineData: { byteLength: 5000 } }), true)
  assert.equal(brauchtPdfInlineDaten({ sourceKind: 'screenshot', text: '', inlineData: { byteLength: 5000 } }), true)
  assert.equal(brauchtPdfInlineDaten({ sourceKind: 'pdf', text: '', inlineData: null }), false)

  // 3. Exakte 2026-EUR-Kostenschätzung: Standard vs. Flex (-50%) vs. Implicit Cache (-90%) vs. Carbon
  resetGeminiPipelineUsage()
  erfasseGeminiPipelineUsage({
    schritt: 'Fast Std',
    modell: 'gemini-2.5-flash',
    rolle: 'fast',
    usageMetadata: { promptTokenCount: 20_000, candidatesTokenCount: 2_000, thoughtsTokenCount: 500 },
    serviceTier: 'standard',
  })
  const fastStdEur = schaetzeGeminiKostenEur(leseGeminiPipelineUsageReport())
  assert.ok(fastStdEur > 0 && fastStdEur < 0.02, `Erwartet günstige 2.5-Flash-Kosten (<€0.02), erhalten: €${fastStdEur}`)
  const logText = formatiereGeminiUsageLog(leseGeminiPipelineUsageReport())
  assert.ok(logText.includes('Geschätzte API-Kosten: ~€'))

  resetGeminiPipelineUsage()
  erfasseGeminiPipelineUsage({
    schritt: 'Fast Flex',
    modell: 'gemini-2.5-flash',
    rolle: 'fast',
    usageMetadata: { promptTokenCount: 20_000, candidatesTokenCount: 2_000, thoughtsTokenCount: 500 },
    serviceTier: 'flex',
  })
  const fastFlexEur = schaetzeGeminiKostenEur(leseGeminiPipelineUsageReport())
  assert.ok(Math.abs(fastFlexEur - fastStdEur / 2) < 0.002, `Flex muss ~50% günstiger sein (${fastFlexEur} vs ${fastStdEur})`)

  resetGeminiPipelineUsage()
  erfasseGeminiPipelineUsage({
    schritt: 'Pro Cached Flex',
    modell: 'gemini-3.1-pro-preview',
    rolle: 'deep',
    usageMetadata: { promptTokenCount: 10_000, cachedContentTokenCount: 8_000, candidatesTokenCount: 1_500, thoughtsTokenCount: 500 },
    serviceTier: 'flex',
  })
  const proCachedFlexEur = schaetzeGeminiKostenEur(leseGeminiPipelineUsageReport())

  resetGeminiPipelineUsage()
  erfasseGeminiPipelineUsage({
    schritt: 'Carbon Std',
    modell: 'gemini-4-carbon',
    rolle: 'deep',
    usageMetadata: { promptTokenCount: 10_000, candidatesTokenCount: 1_500, thoughtsTokenCount: 500 },
    serviceTier: 'standard',
  })
  const carbonStdEur = schaetzeGeminiKostenEur(leseGeminiPipelineUsageReport())
  assert.ok(carbonStdEur > proCachedFlexEur * 4, `Carbon Standard (€${carbonStdEur}) muss deutlich teurer als 3.1-Pro Cached+Flex (€${proCachedFlexEur}) sein`)
  resetGeminiPipelineUsage()

  // 4. Wiring-Checks in Longform, Earnings, Duel, Critic & lokalem Vision-QA
  const skriptRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'longform', 'longform-skript-server.ts'), 'utf8')
  assert.ok(skriptRaw.includes('quellenDigest'))
  assert.ok(skriptRaw.includes("rolle: 'klein'"))
  assert.ok(skriptRaw.includes('useFastModel?: boolean'))
  const extractorRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'earnings', 'earnings-extractor-server.ts'), 'utf8')
  assert.ok(extractorRaw.includes('brauchtPdfInlineDaten'))
  assert.ok(extractorRaw.includes('pipelineFastModelle'))
  assert.ok(extractorRaw.includes("baueGeminiThinkingConfig(modell, 'low')"))

  const earningsScriptRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'earnings', 'earnings-script-server.ts'), 'utf8')
  assert.ok(earningsScriptRaw.includes('sharedContextPrefix'))
  assert.ok(earningsScriptRaw.includes("rolle: 'fast'"))
  const duelScriptRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'duel', 'duel-script-server.ts'), 'utf8')
  assert.ok(duelScriptRaw.includes('sharedContextPrefix'))
  assert.ok(duelScriptRaw.includes("modelRolle?: 'deep' | 'fast'"))

  const criticRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'agent', 'analyst-script-critic-server.ts'), 'utf8')
  assert.ok(criticRaw.includes('const MAX_REVISIONS_RUNDEN = 1'))
  assert.ok(criticRaw.includes("thinkingLevel: 'low'"))
  assert.ok(criticRaw.includes('useFastModel: true'))
  assert.ok(criticRaw.includes("modelRolle: 'fast'"))

  const localVisionRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'agent', 'vision-qa-server.ts'), 'utf8')
  assert.ok(localVisionRaw.includes('waehleAusgeduennteZeitpunkte'))
  assert.ok(localVisionRaw.includes('MAX_LOCAL_VISION_FRAMES = 8'))
})

test('Systemische Moat-Kalibrierung: Intakter qualitativer Wide Moat wird durch CapEx-Scorecard nicht auf 6/10 gedrückt', () => {
  const paket = {
    ticker: 'CLDC',
    firmenname: 'CloudScale Corp',
    symbolYahoo: 'CLDC',
    sektor: 'Technology',
    branche: 'Cloud Infrastructure',
    waehrung: 'USD',
    beschreibung: 'Cloud infrastructure and logistics platform.',
    website: 'https://example.com',
    perioden: [
      { iso: '2023-12-31', label: '2023', istLtm: false, istNtm: false, istSchaetzung: false },
      { iso: '2024-12-31', label: '2024', istLtm: false, istNtm: false, istSchaetzung: false },
      { iso: '2025-12-31', label: '2025', istLtm: false, istNtm: false, istSchaetzung: false },
    ],
    zeilen: [
      { id: 'umsatz', label: 'Revenue', einheit: 'mio', werte: { '2023-12-31': 10000, '2024-12-31': 12000, '2025-12-31': 14500 } },
      { id: 'brutto_marge', label: 'Gross Margin', einheit: 'pct', werte: { '2023-12-31': 42, '2024-12-31': 46, '2025-12-31': 50 } },
      { id: 'ebit_marge', label: 'Operating Margin', einheit: 'pct', werte: { '2023-12-31': 8, '2024-12-31': 10, '2025-12-31': 12 } },
      { id: 'fcf', label: 'FCF', einheit: 'mio', werte: { '2023-12-31': 1200, '2024-12-31': 900, '2025-12-31': 200 } },
      { id: 'net_income', label: 'Net Income', einheit: 'mio', werte: { '2023-12-31': 1100, '2024-12-31': 1400, '2025-12-31': 2100 } },
    ],
    keyMetrics: [
      { id: 'ltm_brutto', label: 'Gross margin', value: '50.0%', zahl: 50 },
      { id: 'fcf_conversion', label: 'FCF conversion', value: '9.5%', zahl: 9.5 },
      { id: 'incremental_roic', label: 'Incremental ROIC', value: '35.0%', zahl: 35 },
    ],
  } as unknown as Parameters<typeof baueFaktenblatt>[0]['paket']

  const blatt = baueFaktenblatt({
    paket,
    isin: 'US0000000001',
    exportDatum: '2026-12-20',
    chart: null,
    logoUrl: null,
    imDepot: null,
    moatKi: {
      ticker: 'CLDC',
      isin: 'US0000000001',
      firmenname: 'CloudScale Corp',
      stand: '2026-12-20T00:00:00.000Z',
      score: 8.5,
      urteil: 'tief',
      kaufwuerdig: true,
      kaufHinweis: 'Starkes Wide Moat',
      geschaeftsmodell: 'Profitable cloud infrastructure paired with capital-intensive logistics.',
      zerstoerungsszenarien: ['Antitrust breakup'],
      pfeiler: [
        { id: 'preissetzungsmacht', score: 7, begruendung: 'Strong cloud pricing.', risiko: 'Retail price pressure.' },
        { id: 'replikationsbarriere', score: 9, begruendung: 'Custom silicon and robotics.', risiko: 'High CapEx.' },
        { id: 'wechselkosten', score: 9, begruendung: 'Enterprise data gravity.', risiko: 'Multi-cloud tools.' },
        { id: 'marktdichte', score: 9, begruendung: 'Leading cloud share.', risiko: 'Regulation.' },
      ],
    },
  })

  assert.ok(blatt.moat, 'moat must exist')
  assert.equal(blatt.moat!.score, 8.5, `Qualitativer Wide Moat darf nicht gedrückt werden, war: ${blatt.moat!.score}`)
  assert.equal(blatt.moat!.urteil, 'wide moat')
  assert.equal(blatt.moat!.pfeiler.find((p) => p.id === 'replikationsbarriere')?.score, 9)
  assert.equal(blatt.moat!.pfeiler.find((p) => p.id === 'preissetzungsmacht')?.score, 7)

  if (blatt.burggraben) {
    assert.equal(blatt.burggraben.score, 8.5)
    const statusBar = blatt.burggraben.balken.find((b) => b.label === 'Moat status')
    if (statusBar) assert.equal(statusBar.wertText, 'Wide Moat')
  }
  const scCol = blatt.scorecard.find((s) => s.titel === 'Moat')
  if (scCol) assert.equal(scCol.score, 8.5)

  const moatFakt = blatt.fakten.find((f) => f.id === 'moat.score')
  const scFakt = blatt.fakten.find((f) => f.id === 'sc.burggraben')
  assert.equal(moatFakt?.wert, 8.5)
  if (scFakt) assert.equal(scFakt.wert, 8.5)

  const promptRaw = readFileSync(path.join(process.cwd(), 'lib', 'portfolio-analyse', 'moat-ki-prompt.ts'), 'utf8')
  assert.ok(promptRaw.includes('Multi-Segment / Profit-Engine-Regel'))
  const projektServerRaw = readFileSync(path.join(process.cwd(), 'lib', 'youtube', 'longform', 'longform-projekt-server.ts'), 'utf8')
  assert.ok(projektServerRaw.includes('maxOutputTokens: 8_192'))
})

test('Lambda-Download-Fix: SigV4 Attachment-URL, format=json API & alle 3 Studios ohne CORS/401-Falle', () => {
  const signed = signiereS3DownloadUrl({
    region: 'eu-north-1',
    bucketName: 'test-bucket',
    objectKey: 'renders/abc123/AMZN-LF.mp4',
    accessKeyId: 'AKIAEXAMPLE',
    secretAccessKey: 'SECRETEXAMPLE',
    dateiname: '../AMZN LF!.mp4',
    expiresInSeconds: 3600,
    now: new Date('2026-12-20T18:00:00.000Z'),
  })
  assert.ok(signed.startsWith('https://test-bucket.s3.eu-north-1.amazonaws.com/renders/abc123/AMZN-LF.mp4?'))
  assert.ok(signed.includes('X-Amz-Algorithm=AWS4-HMAC-SHA256'))
  assert.ok(signed.includes('X-Amz-Signature='))
  assert.ok(signed.includes('response-content-type=video%2Fmp4'))
  assert.ok(signed.includes('response-content-disposition=attachment%3B%20filename%3D%22AMZN_LF_.mp4%22'))

  const routeRaw = readFileSync(path.join(process.cwd(), 'app', 'api', 'youtube', 'render', 'route.ts'), 'utf8')
  assert.ok(routeRaw.includes("format === 'json'"))
  for (const rel of [
    ['components', 'youtube', 'longform', 'longform-studio.client.tsx'],
    ['components', 'youtube', 'duel', 'duel-studio.client.tsx'],
    ['components', 'youtube', 'earnings', 'earnings-studio.client.tsx'],
  ]) {
    const raw = readFileSync(path.join(process.cwd(), ...rel), 'utf8')
    assert.ok(raw.includes('&download=1&format=json'), `${rel.join('/')} muss format=json nutzen`)
    assert.ok(!raw.includes("a.target = '_blank'"), `${rel.join('/')} darf keinen unauthentifizierten _blank-Download nutzen`)
  }
})

test('Upgrade v3: catalystInsight Grounding, pruefeLongformPacing, Frame-0 kein Bumper, Ch06-CTA & Browse-Titel-Gate', () => {
  // 1) catalystInsight Strict Grounding
  const quellenText = 'Management stepped up AI datacenter CapEx to $88 billion in fiscal 2025 to serve cloud backlog.'
  const dummyFb = {
    ticker: 'MSFT',
    firmenname: 'Microsoft',
    isin: null,
    symbolYahoo: 'MSFT',
    sektor: 'Technology',
    branche: 'Software',
    beschreibung: null,
    website: null,
    exportDatum: '2026-12-01',
    kursDatum: null,
    fakten: [],
    chart: null,
    moat: null,
    burggraben: null,
    segmente: null,
    reihen: [],
    logoUrl: null,
    imDepot: null,
    hinweise: [],
  }
  const okRes = validiereForensicInsights(
    {
      catalystInsight: {
        headlineMetric: '$88B AI CAPEX WAVE',
        whatIsHappening: 'Microsoft raised AI datacenter spending to $88 billion to meet cloud demand.',
        positiveImpact: 'Captures long-term enterprise AI workloads.',
        negativeImpact: 'Pressures near-term free cash flow and adds depreciation.',
        voiceoverFact: 'AI datacenter spending hit $88 billion, squeezing near-term cash flow.',
        sourceEvidence: quellenText,
        sourceLabel: 'Q4 Call',
      },
    },
    { quellenText, faktenblatt: dummyFb },
  )
  assert.ok(okRes?.catalystInsight != null)
  assert.ok(formatiereForensicFuerPrompt(okRes, 'chart10k').includes('$88B AI CAPEX WAVE'))

  const badRes = validiereForensicInsights(
    {
      catalystInsight: {
        headlineMetric: '$999B INVENTED CAPEX',
        whatIsHappening: 'Spending jumped to $999 billion.',
        positiveImpact: 'More growth.',
        negativeImpact: 'Less cash.',
        voiceoverFact: 'Spending hit $999 billion.',
        sourceEvidence: quellenText,
        sourceLabel: 'Q4 Call',
      },
    },
    { quellenText, faktenblatt: dummyFb },
  )
  assert.equal(badRes?.catalystInsight ?? null, null)

  // 2) pruefeLongformPacing erkennt aufgeblähte Hook/Mittelteil & Floskel-Einstieg
  const pacingIssues = pruefeLongformPacing({
    leitfrage: 'Test?',
    hookTyp: 'offene_frage',
    kernphrasen: [],
    abschnitte: [
      { id: 'chart10k', titel: '10y', saetze: [{ id: 'a', text: `Imagine investing ${'word '.repeat(110).trim()}?`, faktIds: [], visual: { szene: 'chart_linie' } }] },
      { id: 'zahlen', titel: 'Cash', saetze: [{ id: 'b', text: 'metric '.repeat(250).trim(), faktIds: [], visual: { szene: 'zahl_reihe' } }] },
      { id: 'inhaber', titel: 'Cap', saetze: [{ id: 'c', text: 'debt '.repeat(205).trim(), faktIds: [], visual: { szene: 'zahl_reihe' } }] },
    ],
  })
  assert.ok(pacingIssues.some((i) => i.kapitelId === 'chart10k' && /zu lang/i.test(i.hinweis)))
  assert.ok(pacingIssues.some((i) => i.kapitelId === 'chart10k' && /Floskel/i.test(i.hinweis)))
  assert.ok(pacingIssues.some((i) => i.kapitelId === 'zahlen'))
  assert.ok(pacingIssues.some((i) => i.kapitelId === 'inhaber'))

  // 3) Frame-0 Start ohne Ch01-Bumper + 33f Bumper ab Ch02 + Ch06 silent CTA
  const legacyTl = berechneLongTimeline({
    ...AKTIEN_ANALYSE_DEFAULT_PROPS,
    saetze: [
      { id: 'l1', abschnittId: 'chart10k', text: 'Alpha hook sentence.', visual: { szene: 'chart_linie' }, faktIds: [], audioUrl: null, dauerMs: 12000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
      { id: 'l2', abschnittId: 'burggraben', text: 'Moat check sentence.', visual: { szene: 'moat_scorecard' }, faktIds: [], audioUrl: null, dauerMs: 12000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
      { id: 'l3', abschnittId: 'bewertung', text: 'Valuation corridor check sentence.', visual: { szene: 'zahl_reihe', fokus: 'ev_ebitda' }, faktIds: [], audioUrl: null, dauerMs: 18000, woerter: [], bildUrl: null, bildArt: null, bildCredit: null },
    ],
  })
  assert.equal(legacyTl.bumper.some((b) => b.abschnittId === 'chart10k'), false, 'Ch01 darf keinen Frame-0-Bumper haben')
  assert.equal(legacyTl.bumper.find((b) => b.abschnittId === 'burggraben')?.dauer, 33)
  assert.ok(legacyTl.ch06Banner != null, 'Ch06-CTA muss 3s nach Bewertungs-Start erscheinen')
  assert.equal(legacyTl.ch06Banner!.spokenBridge, false)

  // 4) Browse-Titel-Gate blockt "Stock Analysis" & Ticker-Klammern
  assert.equal(pruefeBrowseTitelQualitaet('NVIDIA ($NVDA) Stock Analysis: Buy?').ok, false)
  assert.equal(pruefeBrowseTitelQualitaet('Alphabet Stock: The Real Reason to Buy Now').ok, true)
})

void runAsyncOriginalityAndAuditTest()
  .then(() => {
    passed += 1
    process.stdout.write('  [PASS] Originalitäts-, Tiefen- & Anti-Halluzinations-System: Grounding, Hook-Rotation, Blacklist, Accent, Dynamic v4 Stability & Pre-Upload Audit\n')
    process.stdout.write(`\nAlle ${passed} Tests erfolgreich bestanden!\n`)
  })
  .catch((err) => {
    process.stderr.write(`\n[FAIL] Originalitäts-/Audit-Test: ${err instanceof Error ? err.stack || err.message : String(err)}\n`)
    process.exit(1)
  })
