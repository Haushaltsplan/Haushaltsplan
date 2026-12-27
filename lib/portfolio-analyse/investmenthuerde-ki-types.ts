import type { InvestmentHuerdePunktId } from '@/lib/portfolio-analyse/investmenthuerde'

export type InvestmentHuerdeKiStatusVorschlag = 'erfuellt' | 'teilweise' | 'nicht_erfuellt'

export type InvestmentHuerdeKiPunkt = {
  id: InvestmentHuerdePunktId
  kommentar: string
  nichtRelevant: boolean
  nichtRelevantGrund: string | null
  statusVorschlag: InvestmentHuerdeKiStatusVorschlag | null
}

export type InvestmentHuerdeKiAntwort = {
  ticker: string
  fingerprint: string
  firmenname: string
  geschaeftsmodell30s: string
  moatQuellen: string[]
  fazit: string
  punkte: InvestmentHuerdeKiPunkt[]
  stand: string
  kiModell: string | null
}
