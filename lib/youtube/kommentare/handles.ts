/**
 * Zielkanäle für den Kommentar-Co-Pilot.
 * Manche Wunsch-Handles gehören leeren Kanälen; der Long-Form-Feed antwortet dann mit 404.
 * Es stehen die Handles, deren UULF-Feed wirklich Videos liefert.
 * @CameronStewartCFA → @CstewartCFA („Rational Investing with Cameron Stewart, CFA“).
 */
export const KOMMENTAR_KANAL_HANDLES = [
  '@JosephCarlsonShow',
  '@DividendData',
  '@ReneSellmann',
  '@BrianFeroldiYT',
  '@HamishHodder',
  '@CstewartCFA',
  '@LearntoInvest',
  '@Value-Investing',
  '@EverythingMoney',
  '@NewMoneyYouTube',
  '@InvestingwithTom',
  '@unrivaled',
  '@Asianometry',
  '@TickerSymbolYOU',
  '@AswathDamodaranonValuation',
  '@ThePlainBagel',
] as const

/** Bereits gespeicherte Fehl-Handles auf den Kanal mit funktionierendem Feed umbiegen. */
export const KOMMENTAR_HANDLE_ERSETZEN: Record<string, (typeof KOMMENTAR_KANAL_HANDLES)[number]> = {
  '@LongTermMindset': '@BrianFeroldiYT',
  '@ValueInvestingwithSvenCarlin': '@Value-Investing',
  '@UnrivaledInvesting': '@unrivaled',
  '@AswathDamodaran': '@AswathDamodaranonValuation',
  '@CameronStewartCFA': '@CstewartCFA',
}

export function handleOhneAt(handle: string): string {
  return handle.trim().replace(/^@+/, '')
}
