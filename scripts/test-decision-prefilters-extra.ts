/**
 * Offline-Unit-Tests für die opt-in `gemini-decision-2` Vorfilter
 * in B-Roll-Bildauswahl und Script-Critic.
 *
 * Aufruf:
 *   node scripts/run-with-server-only-stub.cjs scripts/test-decision-prefilters-extra.ts
 */
import assert from 'node:assert/strict'
import type { DecisionApiResult, DecisionNoulAnswer } from '@/lib/ki/gemini-decisions-server'
import {
  BILD_DECISION_FRAGEN,
  bewerteBildKandidatenMitDecisionApi,
  leseBilderDecisionPrefilterConfig,
} from '@/lib/youtube/longform/longform-bilder-server'
import {
  CRITIC_DECISION_FRAGEN,
  leseCriticDecisionPrefilterConfig,
  pruefeSkriptVorabMitDecisionApi,
} from '@/lib/youtube/agent/analyst-script-critic-server'
import type { LongformBildKandidat } from '@/lib/youtube/longform/longform-types'

function makeKandidat(id: string): LongformBildKandidat {
  return {
    quelle: 'wikimedia',
    art: 'foto',
    breite: 1920,
    hoehe: 1080,
    credit: 'Test Author (CC BY 4.0)',
    suchbegriff: 'data center',
    vorschauUrl: `https://example.com/${id}.jpg`,
    originalUrl: `https://example.com/${id}-full.jpg`,
    eignung: null,
    eignungGrund: null,
  }
}

function makeCleanCriticAnswers(val = 0.06): Record<string, DecisionNoulAnswer> {
  const out: Record<string, DecisionNoulAnswer> = {}
  for (const k of Object.keys(CRITIC_DECISION_FRAGEN)) {
    out[k] = { type: 'noul', noul: val, confidence: 1 - val }
  }
  return out
}

function makeBildAnswers(fit: number, watermark = 0.05): Record<string, DecisionNoulAnswer> {
  const out: Record<string, DecisionNoulAnswer> = {}
  for (const k of Object.keys(BILD_DECISION_FRAGEN)) {
    out[k] = { type: 'noul', noul: 0.05, confidence: 0.95 }
  }
  out.passt_zum_thema = { type: 'noul', noul: fit, confidence: fit }
  out.hat_wasserzeichen_oder_text = { type: 'noul', noul: watermark, confidence: Math.max(watermark, 1 - watermark) }
  return out
}

async function main() {
  // 1. B-Roll Default env -> aktiv === false
  const prevBild = process.env.LONGFORM_BILDER_DECISION_PREFILTER
  delete process.env.LONGFORM_BILDER_DECISION_PREFILTER
  assert.equal(leseBilderDecisionPrefilterConfig().aktiv, false)
  if (prevBild !== undefined) process.env.LONGFORM_BILDER_DECISION_PREFILTER = prevBild
  console.log('PASS 1: B-Roll default env -> aktiv === false')

  // 2. B-Roll clean vs watermarked
  {
    const res = await bewerteBildKandidatenMitDecisionApi({
      mitBild: [
        { k: makeKandidat('clean'), b: { mime: 'image/jpeg', base64: 'CLEAN' } },
        { k: makeKandidat('wm'), b: { mime: 'image/jpeg', base64: 'WATERMARK' } },
      ],
      kontextSatz: 'Modern hyperscale server racks inside a data center.',
      apiKey: 'test-key',
      rejectSchwelle: 0.45,
      decisionCaller: async (opts): Promise<DecisionApiResult> => {
        const img = Array.isArray(opts.input) ? opts.input.find((x) => x.type === 'image') : null
        const isWm = img?.type === 'image' && img.data === 'WATERMARK'
        return {
          ok: true,
          model: 'gemini-decision-2',
          answers: isWm ? makeBildAnswers(0.9, 0.88) : makeBildAnswers(0.86, 0.04),
          usage: { inputTokens: 350, cachedInputTokens: 0, outputTokens: 0 },
        }
      },
    })
    assert.equal(res.ok, true)
    if (res.ok) {
      const clean = res.bewertet.find((b) => b.originalUrl.includes('clean'))!
      const wm = res.bewertet.find((b) => b.originalUrl.includes('wm'))!
      assert.ok((clean.eignung ?? 0) >= 8, `clean eignung erwartet >= 8, war ${clean.eignung}`)
      assert.equal(wm.eignung, 0, 'watermarked bild muss eignung 0 bekommen')
    }
    console.log('PASS 2: B-Roll clean >= 8, watermarked === 0')
  }

  // 3. B-Roll API error -> ok: false (fail-open)
  {
    const res = await bewerteBildKandidatenMitDecisionApi({
      mitBild: [{ k: makeKandidat('err'), b: { mime: 'image/jpeg', base64: 'ERR' } }],
      kontextSatz: 'Warehouse logistics.',
      apiKey: 'test-key',
      decisionCaller: async (): Promise<DecisionApiResult> => ({ ok: false, error: 'HTTP 503' }),
    })
    assert.equal(res.ok, false)
    console.log('PASS 3: B-Roll API error -> fail-open ({ ok: false })')
  }

  // 4. Script-Critic Default env -> aktiv === false
  const prevCritic = process.env.AGENT_CRITIC_DECISION_PREFILTER
  delete process.env.AGENT_CRITIC_DECISION_PREFILTER
  assert.equal(leseCriticDecisionPrefilterConfig().aktiv, false)
  if (prevCritic !== undefined) process.env.AGENT_CRITIC_DECISION_PREFILTER = prevCritic
  console.log('PASS 4: Script-Critic default env -> aktiv === false')

  // 5. Script-Critic mit deterministischen Hinweisen -> niemals überspringen, Caller nicht aufgerufen
  {
    let called = false
    const res = await pruefeSkriptVorabMitDecisionApi({
      apiKey: 'test-key',
      modellLabel: 'Deep Dive',
      thema: 'Test',
      hinweise: '',
      analystBriefing: [],
      faktenZusammenfassung: 'Facts',
      kapitelTexte: [{ id: 'chart10k', titel: 'Ch1', text: 'Text', deterministischeHinweise: ['Zahl nicht im Faktenblatt'] }],
      decisionCaller: async () => {
        called = true
        return { ok: true, model: 'gemini-decision-2', answers: makeCleanCriticAnswers(0.01) }
      },
    })
    assert.equal(res.ueberspringen, false)
    assert.equal(called, false)
    console.log('PASS 5: Script-Critic deterministic hints -> never skips, API not called')
  }

  // 6. Script-Critic komplett sauber -> ueberspringen === true, gesamtScore === 90
  {
    const res = await pruefeSkriptVorabMitDecisionApi({
      apiKey: 'test-key',
      modellLabel: 'Quarterly Earnings',
      thema: 'Q3 beat',
      hinweise: '',
      analystBriefing: [],
      faktenZusammenfassung: 'Revenue 10B',
      kapitelTexte: [{ id: 'ch1', titel: 'Ch1', text: 'Clean English script.', deterministischeHinweise: [] }],
      schwelle: 0.35,
      decisionCaller: async (): Promise<DecisionApiResult> => ({
        ok: true,
        model: 'gemini-decision-2',
        answers: makeCleanCriticAnswers(0.08),
        usage: { inputTokens: 1200, cachedInputTokens: 0, outputTokens: 0 },
      }),
    })
    assert.equal(res.ueberspringen, true)
    if (res.ueberspringen) {
      assert.equal(res.rawReview.gesamtScore, 90)
    }
    console.log('PASS 6: Script-Critic clean -> skip generative review (gesamtScore=90)')
  }

  // 7. Script-Critic Defekt (0.71) oder API-Fehler -> Fail-Open (ueberspringen === false)
  {
    const defectAnswers = makeCleanCriticAnswers(0.05)
    defectAnswers.zahlen_widerspruch = { type: 'noul', noul: 0.71, confidence: 0.71 }
    const resDefect = await pruefeSkriptVorabMitDecisionApi({
      apiKey: 'test-key',
      modellLabel: 'Stock Duel',
      thema: 'A vs B',
      hinweise: '',
      analystBriefing: [],
      faktenZusammenfassung: 'Facts',
      kapitelTexte: [{ id: 'ch1', titel: 'Ch1', text: 'Wrong number.', deterministischeHinweise: [] }],
      decisionCaller: async () => ({ ok: true, model: 'gemini-decision-2', answers: defectAnswers }),
    })
    assert.equal(resDefect.ueberspringen, false)

    const resErr = await pruefeSkriptVorabMitDecisionApi({
      apiKey: 'test-key',
      modellLabel: 'Stock Duel',
      thema: 'A vs B',
      hinweise: '',
      analystBriefing: [],
      faktenZusammenfassung: 'Facts',
      kapitelTexte: [{ id: 'ch1', titel: 'Ch1', text: 'Text.', deterministischeHinweise: [] }],
      decisionCaller: async () => ({ ok: false, error: 'HTTP 500' }),
    })
    assert.equal(resErr.ueberspringen, false)
    console.log('PASS 7: Script-Critic defect & API error -> fail-open (ueberspringen === false)')
  }

  console.log('\nALLE 7 EXTRA-TESTS BESTANDEN.')
}

main().catch((err) => {
  console.error('TEST FEHLGESCHLAGEN:', err)
  process.exit(1)
})
