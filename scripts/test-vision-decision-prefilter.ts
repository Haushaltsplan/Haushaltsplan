/**
 * Offline-Unit-Test für den opt-in `gemini-decision-2` Vision-QA-Vorfilter.
 *
 * Aufruf:
 *   node scripts/run-with-server-only-stub.cjs scripts/test-vision-decision-prefilter.ts
 */
import assert from 'node:assert/strict'
import type { DecisionApiResult, DecisionNoulAnswer } from '@/lib/ki/gemini-decisions-server'
import {
  VISION_DECISION_FRAGEN,
  leseVisionDecisionPrefilterConfig,
  vorfiltereFramesMitDecisionApi,
} from '@/lib/youtube/agent/vision-qa-cloud-server'
import type { AgentQaZeitpunkt } from '@/lib/youtube/agent/types'

function makeFrame(id: string, sekunden = 10) {
  const zp: AgentQaZeitpunkt = {
    id,
    label: `Test Frame ${id}`,
    sekunden,
    frame: sekunden * 30,
    erwarteterText: 'Revenue grew 12 percent year over year.',
  }
  return {
    zp,
    image: { mimeType: 'image/jpeg', base64: 'AAAA' },
  }
}

function makeAllCleanAnswers(value = 0.05): Record<string, DecisionNoulAnswer> {
  const out: Record<string, DecisionNoulAnswer> = {}
  for (const k of Object.keys(VISION_DECISION_FRAGEN)) {
    out[k] = { type: 'noul', noul: value, confidence: 1 - value }
  }
  return out
}

async function main() {
  // 1. Standardmäßig DEAKTIVIERT
  const prevPrefilter = process.env.AGENT_VISION_DECISION_PREFILTER
  delete process.env.AGENT_VISION_DECISION_PREFILTER
  const defaultCfg = leseVisionDecisionPrefilterConfig()
  assert.equal(defaultCfg.aktiv, false, 'Prefilter muss standardmäßig AUS sein')
  if (prevPrefilter !== undefined) process.env.AGENT_VISION_DECISION_PREFILTER = prevPrefilter
  console.log('PASS 1: Default env -> aktiv === false')

  // 2. Saubere Frames (max noul < 0.35) -> unauffaellig
  {
    const frames = [makeFrame('clean-1', 10), makeFrame('clean-2', 20)]
    const res = await vorfiltereFramesMitDecisionApi({
      geladen: frames,
      apiKey: 'test-key',
      typ: 'deep_dive',
      ticker: 'ACME',
      firmenname: 'Acme Corp',
      schwelle: 0.35,
      decisionCaller: async (): Promise<DecisionApiResult> => ({
        ok: true,
        model: 'gemini-decision-2',
        answers: makeAllCleanAnswers(0.08),
        usage: { inputTokens: 400, cachedInputTokens: 0, outputTokens: 0 },
      }),
    })
    assert.equal(res.unauffaellig.length, 2)
    assert.equal(res.verdaechtig.length, 0)
    console.log('PASS 2: Clean frames -> unauffaellig=2, verdaechtig=0')
  }

  // 3. Verdächtiger Frame (ueberlappung = 0.62) -> verdaechtig
  {
    const frames = [makeFrame('clean-a', 10), makeFrame('suspect-b', 25)]
    const res = await vorfiltereFramesMitDecisionApi({
      geladen: frames,
      apiKey: 'test-key',
      typ: 'duel',
      ticker: 'ACME',
      firmenname: 'Acme Corp',
      schwelle: 0.35,
      decisionCaller: async (opts): Promise<DecisionApiResult> => {
        const text = Array.isArray(opts.input) && opts.input[0]?.type === 'text' ? opts.input[0].text : ''
        const answers = makeAllCleanAnswers(0.05)
        if (text.includes('suspect-b')) {
          answers.ueberlappung = { type: 'noul', noul: 0.62, confidence: 0.62 }
        }
        return {
          ok: true,
          model: 'gemini-decision-2',
          answers,
        }
      },
    })
    assert.equal(res.unauffaellig.length, 1)
    assert.equal(res.unauffaellig[0]!.zp.id, 'clean-a')
    assert.equal(res.verdaechtig.length, 1)
    assert.equal(res.verdaechtig[0]!.zp.id, 'suspect-b')
    console.log('PASS 3: Suspicious frame -> escalated to verdaechtig')
  }

  // 4. API-Fehler -> Fail-Open in verdaechtig
  {
    const frames = [makeFrame('err-1', 15)]
    const res = await vorfiltereFramesMitDecisionApi({
      geladen: frames,
      apiKey: 'test-key',
      typ: 'earnings',
      ticker: 'ACME',
      firmenname: 'Acme Corp',
      decisionCaller: async (): Promise<DecisionApiResult> => ({
        ok: false,
        error: 'HTTP 503',
      }),
    })
    assert.equal(res.unauffaellig.length, 0)
    assert.equal(res.verdaechtig.length, 1)
    assert.equal(res.verdaechtig[0]!.zp.id, 'err-1')
    console.log('PASS 4: Decision API error -> fail-open into verdaechtig')
  }

  // 5. Unvollständige Antworten -> Fail-Open in verdaechtig
  {
    const frames = [makeFrame('incomplete-1', 30)]
    const res = await vorfiltereFramesMitDecisionApi({
      geladen: frames,
      apiKey: 'test-key',
      typ: 'deep_dive',
      ticker: 'ACME',
      firmenname: 'Acme Corp',
      decisionCaller: async (): Promise<DecisionApiResult> => {
        const answers = makeAllCleanAnswers(0.02)
        delete answers.vorzeichen_farbe
        return {
          ok: true,
          model: 'gemini-decision-2',
          answers,
        }
      },
    })
    assert.equal(res.unauffaellig.length, 0)
    assert.equal(res.verdaechtig.length, 1)
    assert.equal(res.verdaechtig[0]!.zp.id, 'incomplete-1')
    console.log('PASS 5: Incomplete answers -> fail-open into verdaechtig')
  }

  console.log('\nALLE 5 TESTS BESTANDEN.')
}

main().catch((err) => {
  console.error('TEST FEHLGESCHLAGEN:', err)
  process.exit(1)
})
