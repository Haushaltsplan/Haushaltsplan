/**
 * Event-gesteuerter SEC-KPI Anomalie-Prüfer (Agent 2, `server-only`).
 *
 * Springt NUR an, wenn `erkenneSecKpiAnomalien` mind. 1 Trigger liefert (saubere Aktien = 0 LLM-Calls, $0.00).
 * Nutzt den bestehenden Free→Paid Cooldown-Router (`runKpiGeminiJsonCall`).
 * Strikt read-only: verändert NIEMALS Zahlen im Paket — liefert nur Diagnose & Sperrhinweis.
 */

import 'server-only'

import { runKpiGeminiJsonCall } from '@/lib/portfolio-analyse/sec-company-kpis-ki-router-server'
import {
  erkenneSecKpiAnomalien,
  type SecKpiAnomalieBericht,
  type SecKpiAnomalieDiagnose,
} from '@/lib/portfolio-analyse/sec-company-kpis-anomalie-logik'
import type { SecCompanyKpisPaket } from '@/lib/portfolio-analyse/sec-company-kpis-types'
import type { VerifikationStatistik } from '@/lib/portfolio-analyse/sec-company-kpis-verifikation'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'

const DIAGNOSE_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    ursache: {
      type: 'string',
      enum: [
        'segment_reclassification',
        'einheiten_wechsel',
        'ytd_tabelle',
        'discontinued_ops',
        'quelle_unvollstaendig',
        'sonstiges',
      ],
    },
    erklaerung: { type: 'string' },
    betroffeneNamen: { type: 'array', items: { type: 'string' } },
    handlungsHinweis: {
      type: 'string',
      enum: ['ok_erklaerbar', 'ebene_b_sperren', 'manuell_pruefen'],
    },
    quellBeleg: { type: 'string', nullable: true },
  },
  required: ['ursache', 'erklaerung', 'betroffeneNamen', 'handlungsHinweis'],
}

export async function pruefeSecKpiAnomalienMitAgent(opts: {
  paket: SecCompanyKpisPaket
  statistik?: Partial<VerifikationStatistik> | null
  filingTextAuszug?: string | null
}): Promise<SecKpiAnomalieBericht> {
  const geprueftAm = new Date().toISOString()
  const trigger = erkenneSecKpiAnomalien(opts.paket, opts.statistik)

  // Saubere Aktien kosten exakt 0 LLM-Calls und 0,00 $
  if (trigger.length === 0) {
    return {
      status: 'sauber',
      geprueftAm,
      modell: null,
      trigger: [],
      diagnose: null,
    }
  }

  try {
    const jahreKurz = [...opts.paket.segmenteJahr]
      .sort((a, b) => a.endDate.localeCompare(b.endDate))
      .slice(-2)
      .map((j) => ({
        label: j.label,
        filing: j.quelleFiling,
        segmente: j.segmente.map((s) => ({
          name: s.name,
          umsatzMio: s.umsatzMio,
          oiMio: s.operatingIncomeMio,
          margePct: s.margePct,
        })),
      }))

    const system = `Du bist ein forensischer SEC-XBRL-Datenqualitätsprüfer.
Analysiere die gemeldeten Validator-Trigger für ${opts.paket.ticker}.
STRIKTE REGELN:
- Erfinde oder schätze KEINE Zahlen.
- Nutze \`ebene_b_sperren\` NUR, wenn die MD&A-KPI-Extraktion offensichtlich unzuverlässig ist (z. B. Tabellen verwechselt / YTD-Fehler / stark abweichende Einheiten).
- Nutze \`ok_erklaerbar\`, wenn die Auffälligkeit klar auf Reclassification, Umbenennung oder Discontinued Operations beruht.
- Sprache: Deutsch, prägnant (1–2 Sätze).`

    const user = [
      `Unternehmen: ${opts.paket.firmenname} (${opts.paket.ticker})`,
      `MD&A-Verifikation: ${opts.paket.verifiziertAnteilPct != null ? `${opts.paket.verifiziertAnteilPct} %` : 'n/a'}`,
      `Validator-Trigger:\n${trigger.map((t) => `- [${t.typ}] ${t.detail}`).join('\n')}`,
      `Letzte 2 Segment-Jahre:\n${JSON.stringify(jahreKurz)}`,
      opts.filingTextAuszug?.trim()
        ? `Filing-Auszug (max. 6.000 Zeichen):\n${opts.filingTextAuszug.slice(0, 6_000)}`
        : 'Kein Filing-Textauszug übergeben.',
    ].join('\n\n')

    const res = await runKpiGeminiJsonCall({
      system,
      user,
      schema: DIAGNOSE_SCHEMA,
      maxOutputTokens: 1_024,
      preferSmartModel: false,
    })

    if (!res.ok || !res.reply?.trim()) {
      return {
        status: 'nur_trigger',
        geprueftAm,
        modell: null,
        trigger,
        diagnose: null,
      }
    }

    const parsed = parseLlmJsonRobust<Partial<SecKpiAnomalieDiagnose>>(res.reply)
    const diagnose: SecKpiAnomalieDiagnose = {
      ursache: parsed.ursache ?? 'sonstiges',
      erklaerung: (parsed.erklaerung ?? 'Anomalie erkannt — bitte manuell gegen Original-Filing prüfen.').trim(),
      betroffeneNamen: Array.isArray(parsed.betroffeneNamen)
        ? parsed.betroffeneNamen.map((n) => String(n).trim()).filter(Boolean).slice(0, 6)
        : [],
      handlungsHinweis:
        parsed.handlungsHinweis === 'ok_erklaerbar' || parsed.handlungsHinweis === 'ebene_b_sperren'
          ? parsed.handlungsHinweis
          : 'manuell_pruefen',
      quellBeleg: parsed.quellBeleg?.trim().slice(0, 220) || null,
    }

    return {
      status: 'geprueft',
      geprueftAm,
      modell: res.model,
      trigger,
      diagnose,
    }
  } catch {
    return {
      status: 'nur_trigger',
      geprueftAm,
      modell: null,
      trigger,
      diagnose: null,
    }
  }
}
