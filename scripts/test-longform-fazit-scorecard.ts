import assert from 'node:assert/strict'
import { pruefeFazitStruktur, pruefeSatz } from '@/lib/youtube/longform/longform-pruefung'
import { ermittleScorecardReveals, korrigiereFazitSzenen } from '@/lib/youtube/longform/longform-sync'
import { scorecardTextEnglisch } from '@/lib/youtube/longform/longform-format'
import type { LongformFaktenblatt, LongformSatz, LongformSkript } from '@/lib/youtube/longform/longform-types'

function mockFaktenblatt(): LongformFaktenblatt {
  return {
    ticker: 'NVDA',
    firmenname: 'NVIDIA',
    logoUrl: null,
    waehrung: 'USD',
    sektor: 'Technology',
    branche: 'Semiconductors',
    symbolYahoo: 'NVDA',
    isin: null,
    exportDatum: '2026-12-26',
    kursDatum: '2026-12-26',
    imDepot: false,
    chart: null,
    moat: {
      score: 8.5,
      urteil: 'wide moat',
      geschaeftsmodell: 'AI chips',
      pfeiler: [],
      zerstoerung: [],
    },
    burggraben: null,
    scorecard: [
      { titel: 'Dividend yield', score: 6, balken: [] },
      { titel: 'Dividend growth', score: 8, balken: [] },
      { titel: 'Earnings growth', score: 9, balken: [] },
      { titel: 'Moat', score: 8.5, balken: [] },
    ],
    segmente: null,
    geografien: null,
    reihen: [],
    fakten: [
      { id: 'risk.1', label: 'Risk 1', wert: null, text: 'CUDA competition', einheit: 'text', stichtag: '2026-12-26', quelle: 't' },
      { id: 'sc.dividendenertrag', label: 'Div yield', wert: 6, text: '6 out of 10', einheit: 'score', stichtag: '2026-12-26', quelle: 't' },
      { id: 'sc.dividendenwachstum', label: 'Div growth', wert: 8, text: '8 out of 10', einheit: 'score', stichtag: '2026-12-26', quelle: 't' },
      { id: 'sc.gewinnwachstum', label: 'Earn growth', wert: 9, text: '9 out of 10', einheit: 'score', stichtag: '2026-12-26', quelle: 't' },
      { id: 'sc.burggraben', label: 'Moat', wert: 8.5, text: '8.5 out of 10', einheit: 'score', stichtag: '2026-12-26', quelle: 't' },
      { id: 'sc.gesamt', label: 'Total', wert: 31.5, text: '31.5 out of 40', einheit: 'score', stichtag: '2026-12-26', quelle: 't' },
      { id: 'val.fwd_ev_ebitda', label: 'Fwd EV/EBITDA', wert: 12.1, text: '12.1x', einheit: 'x', stichtag: '2026-12-26', quelle: 't' },
      { id: 'fazit.urteil', label: 'Verdict', wert: null, text: 'Yes — attractive.', einheit: 'text', stichtag: '2026-12-26', quelle: 't' },
    ],
    hinweise: [],
  }
}

// 1. NVDA-Fall: "Before calling a buy zone..." darf Risiko & Scorecard NIEMALS verschlucken
{
  const nvdaSaetze = [
    { text: 'Before calling a buy zone, weigh the bull case against three existential cracks.', faktIds: [], visual: { szene: 'fazit_antwort', fokus: 'Bull Case' } },
    { text: 'Networking revenue surged.', faktIds: [], visual: { szene: 'fazit_antwort', fokus: 'NVLink' } },
    { text: 'Open-source compilers challenge CUDA.', faktIds: ['risk.1'], visual: { szene: 'fazit_antwort', fokus: 'CUDA' } },
    { text: 'Putting the scorecard together:', faktIds: [], visual: { szene: 'fazit_antwort', fokus: 'Scorecard' } },
    { text: 'Dividend yield scores 6 out of 10 and dividend growth 8 out of 10.', faktIds: ['sc.dividendenertrag', 'sc.dividendenwachstum'], visual: { szene: 'fazit_antwort', fokus: 'Div' } },
    { text: 'Earnings growth hits 9 out of 10 and moat 8.5 out of 10.', faktIds: ['sc.gewinnwachstum', 'sc.burggraben', 'sc.gesamt'], visual: { szene: 'fazit_antwort', fokus: 'GM' } },
    { text: 'At 12.1x forward EV/EBITDA.', faktIds: ['val.fwd_ev_ebitda'], visual: { szene: 'fazit_antwort', fokus: 'Val' } },
    { text: 'Yes — attractive.', faktIds: ['fazit.urteil'], visual: { szene: 'fazit_antwort', fokus: null } },
    { text: 'I hold zero shares.', faktIds: [], visual: { szene: 'disclaimer', fokus: null } },
    { text: 'See you next time.', faktIds: [], visual: { szene: 'schluss', fokus: null } },
  ]
  const out = korrigiereFazitSzenen(nvdaSaetze)
  assert.deepEqual(
    out.map((s) => s.visual.szene),
    [
      'risiko_karte',
      'risiko_karte',
      'risiko_karte',
      'scorecard_spalten',
      'scorecard_spalten',
      'scorecard_spalten',
      'fazit_antwort',
      'fazit_antwort',
      'disclaimer',
      'schluss',
    ],
    'NVDA buy-zone intro must NOT swallow risiko_karte or scorecard_spalten',
  )
}

// 2. Guardrail-Fall (wie MSFT/NOW): sc.* oder risk.* an guardrails_* darf nicht zurückspringen
{
  const guardSaetze = [
    { text: 'Key threats weigh on sentiment.', faktIds: ['risk.1'], visual: { szene: 'risiko_karte', fokus: 'Risk' } },
    { text: 'Dividend yield scores 6 and growth 8.', faktIds: ['sc.dividendenertrag', 'sc.dividendenwachstum'], visual: { szene: 'scorecard_spalten', fokus: 'Div' } },
    { text: 'Earnings 9 and moat 8.5.', faktIds: ['sc.gewinnwachstum', 'sc.burggraben'], visual: { szene: 'scorecard_spalten', fokus: 'GM' } },
    { text: 'At 12.1x forward EV/EBITDA.', faktIds: ['val.fwd_ev_ebitda'], visual: { szene: 'fazit_antwort', fokus: 'Val' } },
    { text: 'Thesis holds if growth stays above 8%.', faktIds: ['sc.dividendenwachstum'], visual: { szene: 'fazit_antwort', fokus: 'guardrails_hold' } },
    { text: 'Exit if risk.1 escalates.', faktIds: ['risk.1'], visual: { szene: 'fazit_antwort', fokus: 'guardrails_exit' } },
    { text: 'Cheers.', faktIds: [], visual: { szene: 'schluss', fokus: null } },
  ]
  const out = korrigiereFazitSzenen(guardSaetze)
  assert.deepEqual(
    out.map((s) => s.visual.szene),
    ['risiko_karte', 'scorecard_spalten', 'scorecard_spalten', 'fazit_antwort', 'fazit_antwort', 'fazit_antwort', 'schluss'],
    'Guardrails must stay fazit_antwort even if tagged with sc.* or risk.*',
  )
}

// 3. Step-by-Step laufender Gesamtscore ohne Rundungsfehler (6 -> 14 -> 23 -> 31.5)
{
  const spalten = [
    { titel: 'Dividend yield', score: 6 },
    { titel: 'Dividend growth', score: 8 },
    { titel: 'Earnings growth', score: 9 },
    { titel: 'Moat', score: 8.5 },
  ]
  const saetze = [
    {
      text: 'Dividend yield scores 6 and dividend growth scores 8.',
      faktIds: ['sc.dividendenertrag', 'sc.dividendenwachstum'],
      visual: { szene: 'scorecard_spalten', fokus: null },
    },
    {
      text: 'Earnings growth scores 9 and the moat scores 8.5.',
      faktIds: ['sc.gewinnwachstum', 'sc.burggraben'],
      visual: { szene: 'scorecard_spalten', fokus: null },
    },
  ]
  const satzZeiten = [
    {
      from: 0,
      dauer: 120,
      woerter: [
        { text: 'Dividend', from: 10, to: 20 },
        { text: 'yield', from: 20, to: 30 },
        { text: 'dividend', from: 60, to: 70 },
        { text: 'growth', from: 70, to: 80 },
      ],
    },
    {
      from: 125,
      dauer: 120,
      woerter: [
        { text: 'Earnings', from: 135, to: 145 },
        { text: 'growth', from: 145, to: 155 },
        { text: 'moat', from: 195, to: 205 },
      ],
    },
  ]
  const calc = (frame: number) =>
    ermittleScorecardReveals({ spalten, saetze, satzZeiten, laufSaetze: [0, 1], basisFrame: 0, frame })

  assert.equal(calc(0).laufenderGesamtScore, 0)
  assert.equal(calc(15).laufenderGesamtScore, 6)
  assert.equal(calc(65).laufenderGesamtScore, 14)
  assert.equal(calc(140).laufenderGesamtScore, 23)
  assert.equal(calc(210).laufenderGesamtScore, 31.5, 'Moat 8.5 must NOT be rounded to 9 (expected 31.5, not 32)')
}

// 4. pruefeFazitStruktur erkennt fehlende Pflichtszenen
{
  const fb = mockFaktenblatt()
  const badSkript: LongformSkript = {
    leitfrage: 'Test?',
    hookTyp: 'offene_frage',
    kernphrasen: [],
    abschnitte: [
      {
        id: 'fazit',
        titel: 'Verdict',
        saetze: [
          { id: 'f1', text: 'Only verdict.', faktIds: [], visual: { szene: 'fazit_antwort' } },
        ],
      },
    ],
  }
  const err = pruefeFazitStruktur(badSkript, fb)
  assert.equal(err.length, 2, 'Must flag both missing scorecard_spalten and missing risiko_karte')
}

// 5. pruefeSatz darf sc.* (einheit: score) nicht an Prozentwerte ("above 8%") hängen
{
  const fb = mockFaktenblatt()
  const satz: LongformSatz = {
    id: 'g1',
    text: 'Thesis holds as long as growth remains above 8%.',
    faktIds: [],
    visual: { szene: 'fazit_antwort', fokus: 'guardrails_hold' },
  }
  const res = pruefeSatz(satz, { faktenblatt: fb, frueher: [] })
  assert.equal(res.faktIds.includes('sc.dividendenwachstum'), false, 'Must NOT attach score fact to percentage 8%')
}

// 6. scorecardTextEnglisch bereinigt DE-Tokens
{
  assert.equal(scorecardTextEnglisch('keine Dividende'), 'no dividend')
  assert.equal(scorecardTextEnglisch('KGV-pctl. 0 (9J) · 15.23x'), 'P/E-pctl. 0 (9Y) · 15.23x')
  assert.equal(scorecardTextEnglisch('iROIC +60.0% · 5J +38.3%'), 'iROIC +60.0% · 5Y +38.3%')
}

console.log('test-longform-fazit-scorecard.ts: ALL OK')
