/**
 * Feste Storytelling- & Pacing-Regeln sowie verbindliche Wort-Budgets
 * für beide Longform-Skript-Generatoren (`longform-skript-server.ts` & `longform-v2/script-generator.ts`).
 *
 * Kein `server-only`, damit auch V2-CLI, Validator und Unit-Tests sie direkt nutzen können.
 */

export const LONGFORM_WORT_BUDGET = {
  gesamtMin: 1950,
  gesamtMax: 2150,
  zielMinutenMin: 13,
  zielMinutenMax: 14.5,
} as const

export const LONGFORM_KAPITEL_WORT_BUDGET = {
  chart10k: [155, 180],
  geschaeft: [225, 255],
  burggraben: [250, 285],
  zahlen: [420, 470],
  inhaber: [255, 285],
  bewertung: [270, 305],
  fazit: [295, 330],
} as const satisfies Record<
  'chart10k' | 'geschaeft' | 'burggraben' | 'zahlen' | 'inhaber' | 'bewertung' | 'fazit',
  readonly [number, number]
>

/**
 * Zentrale Storytelling- und Pacing-Regeln für den System-Prompt:
 * 1. „So What?“-Regel pro Kennzahl (Aktionärs-Konsequenz statt Zahlensalat)
 * 2. Spannungsbögen & Kontrast-Brücken zwischen den Kapiteln (ohne neue Zahlen)
 * 3. Striktes Wort- & Längen-Budget (1.950–2.150 Wörter ≈ 13–14,5 Min) + 1:1 Verdrängungs-Regel
 */
export const LONGFORM_STORYTELLING_REGELN = `STORYTELLING & PACING RULES (MANDATORY FOR EVERY CHAPTER):
1. THE "SO WHAT?" RULE PER METRIC (CONSEQUENCE OVER DATA DUMP):
   - NEVER rattle off isolated financial numbers back-to-back like a spreadsheet readout.
   - Immediately pair every important figure with a crisp, concrete consequence clause translating what it actually means for me as a shareholder (e.g. instead of just "SBC rose to $22B", explain the shareholder impact such as roughly how much of buybacks only offsets dilution, or what a margin shift means for cash per dollar of sales — strictly grounded in the provided facts/sources without inventing new numbers).
2. TENSION ARCS & CONTRAST BRIDGES BETWEEN CHAPTERS:
   - End every chapter before the final disclaimer (or open its transition cleanly) with one sharp, curiosity-driven contrast bridge sentence that pulls the viewer directly into the next chapter — WITHOUT introducing any new numbers (e.g. "Those operating margins look untouchable — until you look at the cash required to defend them" leading into Free Cash Flow / CapEx, or "That wide moat creates real pricing power — so does it actually show up in cash conversion?").
3. STRICT WORD & LENGTH BUDGET (13 TO MAX 14.5 MINUTES | ${LONGFORM_WORT_BUDGET.gesamtMin}–${LONGFORM_WORT_BUDGET.gesamtMax} ENGLISH WORDS TOTAL):
   - Stay tightly inside the chapter's word target so the full 7-chapter narration totals strictly ${LONGFORM_WORT_BUDGET.gesamtMin} to ${LONGFORM_WORT_BUDGET.gesamtMax} spoken English words (~13 to max 14.5 minutes).
   - DISPLACEMENT RULE (1-FOR-1): Whenever you add a verified insider insight from SEC 10-Q/10-K filings or Earnings Calls, you MUST delete one generic filler sentence of equal length so analytical depth rises while video runtime stays constant.`
