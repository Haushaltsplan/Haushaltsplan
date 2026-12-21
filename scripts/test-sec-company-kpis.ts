/**
 * Live-Test für US-SEC Unternehmens-KPIs (Ebene A + Ebene B, jährlich & quartalsweise).
 * Standard-Testliste: MA, GOOGL, TPL, SPGI, CTAS.
 *
 * Aufruf:
 *   npx tsx --conditions=react-server --require ./scripts/mock-server-only.cjs scripts/test-sec-company-kpis.ts
 */

import { config } from 'dotenv'
config({ path: '.env.local' })

import { ladeSecCompanyKpis } from '../lib/portfolio-analyse/sec-company-kpis-server'

const DEFAULT_TICKERS = ['MA', 'GOOGL', 'TPL', 'SPGI', 'CTAS']

async function main() {
  const args = process.argv.slice(2)
  const forceRefresh = args.includes('--refresh')
  const tickers = args.filter((a) => !a.startsWith('--'))
  const zielListe = tickers.length > 0 ? tickers.map((t) => t.toUpperCase()) : DEFAULT_TICKERS

  console.log(`=== SEC Company KPIs Live-Test (${zielListe.join(', ')}) | refresh=${forceRefresh} ===\n`)

  let fehler = 0

  for (const ticker of zielListe) {
    const t0 = Date.now()
    const p = await ladeSecCompanyKpis({
      ticker,
      allowBypassForTest: true,
      forceRefresh,
    })
    const ms = Date.now() - t0
    console.log(`\n==================== ${ticker} (${p.firmenname}) [${ms}ms] ====================`)
    console.log(
      `Status=${p.status} ok=${p.ok} FY-Ende=${p.geschaeftsjahrEndeMonat} 10-K=${p.anzahl10k} 10-Q=${p.anzahl10q} Cache=${p.ausCache} Modell=${p.kiModell ?? '-'} Abrechnung=${p.kiAbrechnung ?? '-'} (Free=${p.kiCallsFree ?? 0}/Paid=${p.kiCallsPaid ?? 0}, ~$${(p.geschaetzteKostenUsd ?? 0).toFixed(4)}) Verifiziert=${p.verifiziertAnteilPct ?? '-'}%`,
    )
    if (p.hinweis) console.log(`Hinweis: ${p.hinweis}`)

    if (!p.ok) {
      fehler++
      continue
    }

    // Ebene A Zusammenfassung
    const jFirst = p.segmenteJahr[0]?.label ?? '-'
    const jLast = p.segmenteJahr.at(-1)?.label ?? '-'
    const qFirst = p.segmenteQuartal[0]?.label ?? '-'
    const qLast = p.segmenteQuartal.at(-1)?.label ?? '-'
    console.log(
      `\n  [Ebene A] Segmente Jahr: ${p.segmenteJahr.length} (${jFirst} → ${jLast}) | Quartal: ${p.segmenteQuartal.length} (${qFirst} → ${qLast})`,
    )
    const latestJ = p.segmenteJahr.at(-1)
    if (latestJ) {
      console.log(`    Letztes GJ (${latestJ.label}):`)
      for (const s of latestJ.segmente) {
        console.log(
          `      - ${s.name}: Rev=${s.umsatzMio ?? '-'}M | OI=${s.operatingIncomeMio ?? '-'}M | Marge=${s.margePct ?? '-'}% | YoY Rev=${s.yoyUmsatzPct ?? '-'}%`,
        )
      }
    }
    const latestQ = p.segmenteQuartal.at(-1)
    if (latestQ) {
      console.log(`    Letztes Q (${latestQ.label}${latestQ.segmente.some((x) => x.abgeleitet) ? ' *abgeleitet' : ''}):`)
      for (const s of latestQ.segmente) {
        console.log(
          `      - ${s.name}: Rev=${s.umsatzMio ?? '-'}M | OI=${s.operatingIncomeMio ?? '-'}M | Marge=${s.margePct ?? '-'}% | YoY Rev=${s.yoyUmsatzPct ?? '-'}%`,
        )
      }
    }

    // Ebene B Zusammenfassung
    console.log(`\n  [Ebene B] Operative KPIs: ${p.kpis.length}`)
    for (const k of p.kpis) {
      const lj = k.jahre.at(-1)
      const lq = k.quartale.at(-1)
      console.log(
        `    - ${k.name} [${k.kategorie} | ${k.einheitLabel}] J=${k.jahre.length} Q=${k.quartale.length}` +
          ` | letztes J: ${lj ? `${lj.label}=${lj.wert} (${lj.yoyPct ?? '-'}%)` : '-'}` +
          ` | letztes Q: ${lq ? `${lq.label}=${lq.wert}${lq.abgeleitet ? '*' : ''} (${lq.yoyPct ?? '-'}%)` : '-'}`,
      )
    }
  }

  console.log(`\n=== SUMMARY: ${fehler} Fehler über ${zielListe.length} Aktien ===`)
  if (fehler > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
