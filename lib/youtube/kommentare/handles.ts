/**
 * Zielkanäle für den Kommentar-Co-Pilot.
 * @CameronStewartCFA existiert nicht; der Kanal ist @CstewartCFA
 * („Rational Investing with Cameron Stewart, CFA“).
 */
export const KOMMENTAR_KANAL_HANDLES = [
  '@JosephCarlsonShow',
  '@DividendData',
  '@ReneSellmann',
  '@LongTermMindset',
  '@HamishHodder',
  '@CstewartCFA',
  '@LearntoInvest',
  '@ValueInvestingwithSvenCarlin',
  '@EverythingMoney',
  '@NewMoneyYouTube',
  '@InvestingwithTom',
  '@UnrivaledInvesting',
  '@Asianometry',
  '@TickerSymbolYOU',
  '@AswathDamodaran',
  '@ThePlainBagel',
] as const

export function handleOhneAt(handle: string): string {
  return handle.trim().replace(/^@+/, '')
}
