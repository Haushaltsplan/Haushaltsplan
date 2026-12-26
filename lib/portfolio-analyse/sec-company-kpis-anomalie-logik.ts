/**
 * Event-gesteuerte Anomalie-Erkennung für US-SEC Unternehmens-KPIs (Agent 2, ohne `server-only`).
 *
 * Reine Logik (0 €): Liefert Trigger NUR dann, wenn der deterministische Validator
 * Auffälligkeiten sieht. Ist die Liste leer, startet KEIN LLM-Call.
 */

import type { SecCompanyKpisPaket } from '@/lib/portfolio-analyse/sec-company-kpis-types'
import type { VerifikationStatistik } from '@/lib/portfolio-analyse/sec-company-kpis-verifikation'

export type SecKpiAnomalieTrigger = {
  typ:
    | 'niedrige_verifikation'
    | 'ytd_bleed_gehaeuft'
    | 'skalierungs_ausreisser'
    | 'segment_umbruch'
    | 'segment_oi_verlust'
  detail: string
}

export type SecKpiAnomalieDiagnose = {
  ursache:
    | 'segment_reclassification'
    | 'einheiten_wechsel'
    | 'ytd_tabelle'
    | 'discontinued_ops'
    | 'quelle_unvollstaendig'
    | 'sonstiges'
  erklaerung: string
  betroffeneNamen: string[]
  handlungsHinweis: 'ok_erklaerbar' | 'ebene_b_sperren' | 'manuell_pruefen'
  quellBeleg: string | null
}

export type SecKpiAnomalieBericht = {
  status: 'sauber' | 'geprueft' | 'nur_trigger'
  geprueftAm: string
  modell: string | null
  trigger: SecKpiAnomalieTrigger[]
  diagnose: SecKpiAnomalieDiagnose | null
}

function normSegName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function erkenneSecKpiAnomalien(
  paket: Pick<SecCompanyKpisPaket, 'segmenteJahr' | 'verifiziertAnteilPct' | 'kpis'>,
  statistik?: Partial<VerifikationStatistik> | null,
): SecKpiAnomalieTrigger[] {
  const trigger: SecKpiAnomalieTrigger[] = []

  // 1. Niedrige MD&A-Verifikation oder gehäuft verworfene Zahlen
  const verif = paket.verifiziertAnteilPct
  const unverif = statistik?.verworfenUnverifiziert ?? 0
  if ((verif != null && verif < 85) || unverif >= 3) {
    trigger.push({
      typ: 'niedrige_verifikation',
      detail: `MD&A-Verifikation ${verif != null ? `${verif}%` : 'n/a'}, ${unverif} unverifizierte Rohwerte verworfen.`,
    })
  }

  // 2. Gehäufter YTD-Bleed
  if ((statistik?.verworfenYtdBleed ?? 0) >= 2) {
    trigger.push({
      typ: 'ytd_bleed_gehaeuft',
      detail: `${statistik!.verworfenYtdBleed} Quartalswerte als 6M/9M-YTD-Summen erkannt und verworfen.`,
    })
  }

  // 3. Gehäufte Skalierungs-/1.000×-Ausreißer
  if ((statistik?.verworfenAusreisser ?? 0) >= 2) {
    trigger.push({
      typ: 'skalierungs_ausreisser',
      detail: `${statistik!.verworfenAusreisser} Ausreißer (mögliche Einheiten-Skalierung) verworfen.`,
    })
  }

  // 4. Segment-Umbruch / Margin-Sprung > 40 Pp. zwischen den letzten beiden Geschäftsjahren
  const jahre = [...paket.segmenteJahr].sort((a, b) => a.endDate.localeCompare(b.endDate))
  if (jahre.length >= 2) {
    const prev = jahre[jahre.length - 2]!
    const curr = jahre[jahre.length - 1]!
    const prevTop = prev.segmente.filter((s) => s.ebene !== 'sublinie')
    const currTop = curr.segmente.filter((s) => s.ebene !== 'sublinie')
    const prevList = prevTop.length > 0 ? prevTop : prev.segmente
    const currList = currTop.length > 0 ? currTop : curr.segmente

    const currByName = new Map(currList.map((s) => [normSegName(s.name), s]))
    const verschwunden = prevList
      .filter((s) => !currByName.has(normSegName(s.name)))
      .map((s) => s.name)
    if (verschwunden.length > 0) {
      trigger.push({
        typ: 'segment_umbruch',
        detail: `Segment(e) aus ${prev.label} fehlen in ${curr.label}: ${verschwunden.slice(0, 4).join(', ')} (mögliche Umbenennung/Reclassification).`,
      })
    } else {
      for (const ps of prevList) {
        const cs = currByName.get(normSegName(ps.name))
        if (ps.margePct != null && cs?.margePct != null && Math.abs(cs.margePct - ps.margePct) > 40) {
          trigger.push({
            typ: 'segment_umbruch',
            detail: `Segment "${ps.name}": Margensprung von ${ps.margePct.toFixed(1)}% (${prev.label}) auf ${cs.margePct.toFixed(1)}% (${curr.label}).`,
          })
          break
        }
      }
    }

    // 5. Verlust aller Segment-Operating-Income-Werte im neuesten Jahr
    const prevOi = prevList.filter((s) => s.operatingIncomeMio != null).length
    const currOi = currList.filter((s) => s.operatingIncomeMio != null).length
    if (prevOi >= 1 && currOi === 0) {
      trigger.push({
        typ: 'segment_oi_verlust',
        detail: `In ${curr.label} fehlen alle Segment-Operating-Income-Werte (Vorjahr ${prev.label}: ${prevOi} Segmente).`,
      })
    }
  }

  return trigger
}
