#!/usr/bin/env tsx
/**
 * Unit-Tests für Best-Fit-Auswahl, Abwechslungs-Rotation & Entwurf-Normalisierung
 * des YouTube-Kommentar-Co-Piloten.
 */
import assert from 'node:assert/strict'
import { normalisiereEntwuerfe, userPrompt, waehleEmpfohlenenEntwurf } from '@/lib/youtube/kommentare/entwurf'

let passed = 0
function test(name: string, fn: () => void) {
  fn()
  passed += 1
  process.stdout.write(`  [PASS] ${name}\n`)
}

process.stdout.write('Starte YouTube-Kommentar Unit-Tests...\n')

test('normalisiereEntwuerfe übernimmt recommended_key & recommended_reason sauber', () => {
  const res = normalisiereEntwuerfe({
    moat_insight:
      'ASML holds an unmatched monopoly in extreme ultraviolet lithography. Customer switching costs are reinforced by multi-year fab integration. Installed base service adds recurring margin stability.',
    risk_counterpoint:
      'Valuation already prices in smooth High-NA EUV scaling. Any customer fab delay or export tightening can compress bookings quickly. Capital intensity remains heavy across cycles.',
    concise_takeaway:
      'Bookings confirm structural AI demand across leading-edge foundries. Execution on High-NA gross margin dilution decides the next multiple expansion.',
    recommended_key: 'risk_counterpoint',
    recommended_reason: 'Video betont Wachstum, lässt Bewertungs- und High-NA-Risiko offen.',
  })
  assert.ok(res)
  assert.equal(res.recommended_key, 'risk_counterpoint')
  assert.equal(res.recommended_reason, 'Video betont Wachstum, lässt Bewertungs- und High-NA-Risiko offen.')
})

test('normalisiereEntwuerfe bleibt abwärtskompatibel ohne recommended_key', () => {
  const res = normalisiereEntwuerfe(
    JSON.stringify({
      moat_insight: 'First sentence about durable pricing power across software workflows. Second sentence explains high net retention across enterprise customers.',
      risk_counterpoint: 'Competition in mid-market pricing could slow seat expansion next year. Margin expansion slows as R&D ramps.',
      concise_takeaway: 'Cash generation supports the core compounding thesis. Watch net dollar retention over the next two quarters.',
    }),
  )
  assert.ok(res)
  assert.equal(res.recommended_key, undefined)
})

test('waehleEmpfohlenenEntwurf behält Best-Fit bei Abwechslung und rotiert nach 2x gleicher Kategorie weg', () => {
  const ent = normalisiereEntwuerfe({
    moat_insight: 'Strong competitive advantage driven by proprietary network effects and deep switching costs across enterprise workflows.',
    risk_counterpoint: 'Valuation multiples leave little margin of safety if enterprise IT budgets tighten unexpectedly in the second half.',
    concise_takeaway: 'Pricing power remains intact across core accounts. Watch net retention closely next quarter.',
    recommended_key: 'moat_insight',
    recommended_reason: 'Fokus auf Netzwerkeffekte',
  })!

  assert.equal(waehleEmpfohlenenEntwurf(ent, ['risk_counterpoint', 'moat_insight']), 'moat_insight')
  // Bei 2x hintereinander moat_insight wird automatisch rotiert
  const rotated = waehleEmpfohlenenEntwurf(ent, ['moat_insight', 'moat_insight'])
  assert.notEqual(rotated, 'moat_insight')
})

test('userPrompt gibt Hinweis auf zuletzt genutzte Kategorien weiter', () => {
  const prompt = userPrompt({
    kanal: 'The Plain Bagel',
    titel: 'Why Return on Invested Capital Matters',
    quelle: 'transkript',
    text: 'Transcript text...',
    zuletztGenutzt: ['moat_insight', 'concise_takeaway'],
  })
  assert.ok(prompt.includes('Recent posted categories (newest first): moat_insight, concise_takeaway'))
})

process.stdout.write(`\nAlle ${passed} YouTube-Kommentar-Tests erfolgreich bestanden!\n`)
