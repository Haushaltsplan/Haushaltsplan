/**
 * Live-Audit über diverse schwierige US- & 20-F-Aktien gegen die deterministische Plausibilitäts-Engine.
 *
 *   npx tsx --conditions=react-server --require ./scripts/mock-server-only.cjs scripts/audit-sec-plausibilitaet.ts
 *   npx tsx --conditions=react-server --require ./scripts/mock-server-only.cjs scripts/audit-sec-plausibilitaet.ts TPL NVDA
 */
import { readFileSync } from 'fs'
import { ladeFundamentaldaten } from '../lib/portfolio-analyse/fundamentaldaten-server'
import { pruefeFundamentaldatenPlausibilitaet } from '../lib/portfolio-analyse/fundamentaldaten-plausibilitaet'
import { ladeSecFundamentaldaten } from '../lib/portfolio-analyse/sec-fundamentaldaten-server'
import { ladeSecCompanyFacts } from '../lib/portfolio-analyse/sec-edgar-companyfacts-server'
import { cikFuerTicker } from '../lib/portfolio-analyse/sec-edgar-common-server'
import { ladeCapitalAllocation } from '../lib/portfolio-analyse/capital-allocation-server'
import { ladeSecStrukturExtraktion } from '../lib/portfolio-analyse/sec-edgar-struktur-server'
import { ladeKapitalbasis } from '../lib/portfolio-analyse/kapitalbasis/kapitalbasis-server'
import { runWithPrimaeremOwner } from '../lib/request-owner'

try {
  const raw = readFileSync('.env.local', 'utf8').replace(/^\uFEFF/, '')
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([^#=]+)=(.*)$/)
    if (m && !process.env[m[1]!.trim()]) {
      process.env[m[1]!.trim()] = m[2]!.trim().replace(/^["']|["']$/g, '')
    }
  }
} catch {
  /* */
}

const STANDARD_TITEL = [
  { isin: 'US88262P1021', symbol: 'TPL', name: 'Texas Pacific Land Corporation' },
  { isin: 'US67066G1040', symbol: 'NVDA', name: 'NVIDIA Corporation' },
  { isin: 'US0378331005', symbol: 'AAPL', name: 'Apple Inc.' },
  { isin: 'US1696561059', symbol: 'CMG', name: 'Chipotle Mexican Grill' },
  { isin: 'US57636Q1040', symbol: 'MA', name: 'Mastercard Incorporated' },
  { isin: 'US5949181045', symbol: 'MSFT', name: 'Microsoft Corporation' },
  { isin: 'US6795801009', symbol: 'ODFL', name: 'Old Dominion Freight Line' },
  { isin: 'NL0010273215', symbol: 'ASML', name: 'ASML Holding N.V.' },
]

function zeileTail(
  zeilen: Array<{ id: string; werte: Record<string, number | null> }>,
  perioden: Array<{ iso: string; label: string }>,
  id: string,
  n = 5,
): string {
  const z = zeilen.find((x) => x.id === id)
  if (!z) return 'fehlt'
  return perioden
    .slice(-n)
    .map((p) => `${p.label}:${z.werte[p.iso] == null ? 'null' : Math.round(z.werte[p.iso]! * 100) / 100}`)
    .join(' | ')
}

async function pruefeTicker(t: { isin: string; symbol: string; name: string }): Promise<number> {
  console.log(`\n==================== ${t.symbol} (${t.name}) ====================`)
  let fehlerGesamt = 0

  const paket = await runWithPrimaeremOwner(() =>
    ladeFundamentaldaten({
      isin: t.isin,
      symbolYahoo: t.symbol,
      name: t.name,
      cacheModus: 'erneuern',
      segmentNurCloud: true,
    }),
  )

  if (!paket.ok) {
    console.log(`  [FAIL] ladeFundamentaldaten: ${paket.fehler}`)
    return 1
  }

  const befunde = pruefeFundamentaldatenPlausibilitaet(paket)
  const fehler = befunde.filter((b) => b.schwere === 'fehler')
  fehlerGesamt += fehler.length

  const km = (id: string) => paket.keyMetrics.find((m) => m.id === id)?.wert ?? '–'
  console.log(`  Quelle=${paket.guvQuelle} Währung=${paket.waehrung} Perioden=${paket.perioden.length}`)
  console.log(`  KeyMetrics: EPS5Y=${km('eps_cagr_5y')} Rev5Y=${km('rev_cagr_5y')} Dil=${km('aktien_verwaesserung')} P/FCF=${km('ltm_pfcf')} FCFY=${km('ltm_fcf_rendite')} FCFC=${km('fcf_conversion')} DivY=${km('div_yield')} ROIC=${km('ltm_roic')}`)
  console.log(`  umsatz: ${zeileTail(paket.zeilen, paket.perioden, 'umsatz', 6)}`)
  console.log(`  eps:    ${zeileTail(paket.zeilen, paket.perioden, 'eps', 6)}`)
  console.log(`  aktien: ${zeileTail(paket.zeilen, paket.perioden, 'aktien', 6)}`)
  console.log(`  capex:  ${zeileTail(paket.zeilen, paket.perioden, 'capex', 6)}`)
  console.log(`  fcf:    ${zeileTail(paket.zeilen, paket.perioden, 'fcf', 6)}`)
  console.log(`  divYld: ${zeileTail(paket.zeilen, paket.perioden, 'dividendenrendite', 6)}`)

  const cik = await cikFuerTicker(t.symbol)
  if (cik) {
    const [cf, secJ, ca, struct, kb] = await Promise.all([
      ladeSecCompanyFacts(cik),
      ladeSecFundamentaldaten({ ticker: t.symbol, slug: t.symbol.toLowerCase() }, 'jahr'),
      ladeCapitalAllocation({ ticker: t.symbol, symbolYahoo: t.symbol, isin: t.isin, firmenname: t.name }),
      ladeSecStrukturExtraktion(t.symbol),
      ladeKapitalbasis({ ticker: t.symbol, symbolYahoo: t.symbol, isin: t.isin }),
    ])

    if (cf) {
      for (const [label, arr] of [
        ['capexMio', cf.capexMio],
        ['buybackMio', cf.aktienrueckkaufMio],
        ['daMio', cf.abschreibungMio],
        ['sharesMio', cf.verwässerteAktienMio],
      ] as const) {
        const bad = arr.filter((p) => Math.abs(p.wert) > 1_000_000)
        if (bad.length > 0) {
          console.log(`  [FEHLER] CompanyFacts ${label} unskaliert: ${JSON.stringify(bad)}`)
          fehlerGesamt += bad.length
        }
      }
      console.log(`  CF-Tail: capex=${cf.capexMio.slice(-2).map((x) => `${x.jahr}:${x.wert}`).join(',')} buyback=${cf.aktienrueckkaufMio.slice(-2).map((x) => `${x.jahr}:${x.wert}`).join(',')} eps=${cf.epsGaap.slice(-4).map((x) => `${x.jahr}:${x.wert}`).join(',')}`)
    }
    if (secJ) {
      const ttmRev = secJ.zeilen.find((z) => z.id === 'umsatz')?.werte['__ttm__']
      const ttmOcf = secJ.zeilen.find((z) => z.id === 'ocf')?.werte['__ttm__']
      console.log(`  SEC-TTM: rev=${ttmRev != null ? ttmRev.toFixed(1) : 'null'} ocf=${ttmOcf != null ? ttmOcf.toFixed(1) : 'null'}`)
      if (ttmRev == null) {
        console.log('  [WARNUNG] SEC TTM Umsatz ist null')
      }
    }
    if (ca.ok) {
      const bb = ca.saeulen.find((s) => s.id === 'buyback')
      const cx = ca.saeulen.find((s) => s.id === 'capex')
      console.log(`  CapAlloc (${ca.periodeLabel}): OCF=${ca.ocfMioUsd} FCF=${ca.fcfMioUsd} CapEx=${cx?.betragMioUsd} Buyback=${bb?.betragMioUsd} (${bb?.pctVonOcf}%)`)
      if (bb?.pctVonOcf != null && bb.pctVonOcf > 500) {
        console.log(`  [FEHLER] CapAlloc Buyback/OCF unplausibel: ${bb.pctVonOcf}%`)
        fehlerGesamt++
      }
    }
    if (struct) {
      console.log(`  SecStruktur: pension=${struct.pensionVerpflichtungMio}M lease=${struct.leaseVerpflichtungMio}M segs=${struct.segmente.slice(0, 4).map((s) => `${s.name}:${s.umsatzMio}`).join(' | ')}`)
    }
    if (kb?.jahre?.length) {
      const last = kb.jahre[kb.jahre.length - 1]!
      console.log(`  Kapitalbasis ${last.jahr}: capex=${last.capexMio} (${last.quellen.capexMio}) lease=${last.leasingverbindlichkeitenMio} (${last.quellen.leasingverbindlichkeitenMio})`)
    }
  }

  if (befunde.length === 0) {
    console.log('  [OK] 0 Plausibilitätsbefunde')
  } else {
    for (const b of befunde) {
      console.log(`  [${b.schwere.toUpperCase()}] ${b.code}${b.periode ? ` (${b.periode})` : ''}: ${b.meldung}`)
    }
  }
  return fehlerGesamt
}

async function main() {
  const args = process.argv.slice(2).map((s) => s.toUpperCase())
  const liste = args.length > 0 ? STANDARD_TITEL.filter((t) => args.includes(t.symbol)) : STANDARD_TITEL
  let totalErrors = 0
  for (const t of liste) {
    try {
      totalErrors += await pruefeTicker(t)
    } catch (e) {
      console.error(`  [EXC] ${t.symbol}:`, e)
      totalErrors++
    }
  }
  console.log(`\n=== AUDIT SUMMARY: ${totalErrors} Fehler über ${liste.length} Aktien ===`)
  if (totalErrors > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
