/**
 *   npx tsx lib/portfolio-analyse/bestand-splits.test.ts
 *
 * Splits nach dem letzten Buchungsdatum müssen im aktuellen Bestand landen
 * (Amundi NASDAQ-100 1:60 am 2026-11-23 — und jede andere CA danach).
 */
import { bestandAusBuchungen } from '@/lib/portfolio-analyse/bestand'
import { alleSplits } from '@/lib/portfolio-analyse/corporate-actions'
import type { PortfolioBuchung } from '@/lib/portfolio-analyse/types'

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg)
}

const NASDAQ_ETF = 'LU1681038243'

const split = alleSplits().find((s) => s.isin === NASDAQ_ETF && s.datum === '2026-11-23')
assert(!!split && split.faktor === 60, 'Amundi-Nasdaq-Split 60:1 muss im Katalog stehen')

const buchungen: PortfolioBuchung[] = [
  {
    buchungsHash: 'test-kauf-anx',
    datum: '2026-06-01',
    typ: 'kauf',
    isin: NASDAQ_ETF,
    wertpapierName: 'Amundi NASDAQ-100 SWAP UCITS ETF EUR ACC',
    stueck: 10,
    kursEur: 280,
    betragEur: 2800,
    assetKlasse: 'etf',
    quelle: 'csv',
  },
]

const pos = bestandAusBuchungen(buchungen)
const anx = pos.find((p) => p.isin === NASDAQ_ETF)
assert(!!anx, 'Position muss existieren')
assert(
  Math.abs(anx!.stueck - 600) < 1e-6,
  `Erwarte 600 Stk. nach 1:60-Split, got ${anx!.stueck}`,
)
assert(
  Math.abs(anx!.wertEur - 2800) < 0.02,
  `Einstandswert bleibt 2800 €, got ${anx!.wertEur}`,
)

console.log('OK bestand-splits: Amundi NASDAQ 10 → 600 nach Split ohne Folgebuchung')
