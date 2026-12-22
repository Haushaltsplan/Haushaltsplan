/**
 * Live-Perfektions-Audit für Fiscal.ai-Grade US-SEC Unternehmens-KPIs.
 * Prüft alle 5 Sektionen, lückenlose Jahresfolgen, Quartale, TTM, Margen & Verifikation.
 * Standard-Testliste: MA, GOOGL, TPL, SPGI, CTAS.
 *
 * Aufruf:
 *   npx tsx --conditions=react-server --require ./scripts/mock-server-only.cjs scripts/test-sec-company-kpis.ts --refresh
 */

import { config } from 'dotenv'
config({ path: '.env.local' })

import { ladeSecCompanyKpis } from '../lib/portfolio-analyse/sec-company-kpis-server'
import type { SecCompanyKpiSerie, SecKpiSektion } from '../lib/portfolio-analyse/sec-company-kpis-types'

const DEFAULT_TICKERS = ['MA', 'GOOGL', 'TPL', 'SPGI', 'CTAS']
const SEKTIONEN: SecKpiSektion[] = [
  'segment_umsatz',
  'segment_ergebnis',
  'segment_marge',
  'konzern_marge',
  'operativ',
]

function fehlendeJahre(s: SecCompanyKpiSerie): number[] {
  const ys = [...new Set(s.jahre.map((j) => j.fiskalJahr))].sort((a, b) => a - b)
  if (ys.length < 2) return []
  const missing: number[] = []
  for (let y = ys[0]!; y <= ys.at(-1)!; y++) {
    if (!ys.includes(y)) missing.push(y)
  }
  return missing
}

async function main() {
  const args = process.argv.slice(2)
  const forceRefresh = args.includes('--refresh')
  const tickers = args.filter((a) => !a.startsWith('--'))
  const zielListe = tickers.length > 0 ? tickers.map((t) => t.toUpperCase()) : DEFAULT_TICKERS

  console.log(`=== Fiscal.ai-Grade SEC KPIs Audit (${zielListe.join(', ')}) | refresh=${forceRefresh} ===\n`)

  let fehler = 0

  for (const ticker of zielListe) {
    const t0 = Date.now()
    const p = await ladeSecCompanyKpis({
      ticker,
      allowBypassForTest: true,
      forceRefresh,
    })
    const ms = Date.now() - t0
    console.log(`\n==================== ${ticker} (${p.firmenname}) [${Math.round(ms / 1000)}s] ====================`)
    console.log(
      `Status=${p.status} ok=${p.ok} FY-Ende=${p.geschaeftsjahrEndeMonat} 10-K=${p.anzahl10k} 10-Q=${p.anzahl10q} Cache=${p.ausCache} Modell=${p.kiModell ?? '-'} Abrechnung=${p.kiAbrechnung ?? '-'} (Free=${p.kiCallsFree ?? 0}/Paid=${p.kiCallsPaid ?? 0}, ~$${(p.geschaetzteKostenUsd ?? 0).toFixed(4)}) Verifiziert=${p.verifiziertAnteilPct ?? '-'}%`,
    )
    if (p.hinweis) console.log(`Hinweis: ${p.hinweis}`)

    if (!p.ok) {
      fehler++
      continue
    }

    for (const sek of SEKTIONEN) {
      const list = p.kpis.filter((k) => (k.sektion ?? 'operativ') === sek)
      console.log(`\n  [${sek}] (${list.length} Serien)`)
      for (const k of list) {
        const gaps = fehlendeJahre(k)
        const jSpan = k.jahre.length ? `${k.jahre[0]!.periodenKey}→${k.jahre.at(-1)!.periodenKey}` : '-'
        const qSpan = k.quartale.length ? `${k.quartale[0]!.periodenKey}→${k.quartale.at(-1)!.periodenKey}` : '-'
        const lj = k.jahre.at(-1)
        const lq = k.quartale.at(-1)
        const lt = k.ttm?.at(-1)
        console.log(
          `    - ${k.name} [${k.einheitLabel}|${k.quelle ?? '-'}] J=${k.jahre.length}(${jSpan}) Q=${k.quartale.length}(${qSpan}) TTM=${k.ttm?.length ?? 0}` +
            ` | lastJ=${lj ? `${lj.wert}` : '-'} lastQ=${lq ? `${lq.wert}` : '-'} lastTTM=${lt ? `${lt.wert}` : '-'}` +
            (gaps.length ? ` ⚠ LÜCKEN: ${gaps.join(',')}` : ''),
        )
      }
    }
  }

  console.log(`\n=== SUMMARY: ${fehler} Fehler über ${zielListe.length} Aktien ===`)
  if (fehler > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
