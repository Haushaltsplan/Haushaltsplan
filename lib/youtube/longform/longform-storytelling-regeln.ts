/**
 * Feste Storytelling-, Pacing- und YPP-Anti-Schablonen-Regeln sowie verbindliche Wort-Budgets
 * für alle Skript-Generatoren (`longform-skript-server.ts`, `longform-v2/script-generator.ts` & `earnings-script-server.ts`).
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
 * Verbindliche YPP-Monetarisierungs- & Anti-Schablonen-Regeln (Verbot identischer Textbausteine,
 * dynamische redaktionelle Gewichtung + >= 2 analytische Abwägungen, visuelle/dramaturgische Variation).
 */
export const YPP_ANTI_SCHABLONEN_REGELN = `YPP ORIGINALITY & ANTI-TEMPLATE RULES (MANDATORY ACROSS ALL VIDEOS):
1. ZERO BOILERPLATE POLICY:
   - NEVER reuse identical template sentences for openings, chapter transitions, valuation verdicts, or spoken closing disclaimers across multiple videos.
   - Vary sentence rhythm, opening perspective (e.g., valuation anomaly, capital allocation pivot, segment/margin shift, drawdown reality check, expectation gap), and closing takeaway uniquely to fit THIS specific company.
   - Phrase any spoken ownership disclosure and educational disclaimer naturally in fresh words tailored to the video's conclusion — never paste a rigid copy-paste disclaimer line at the end.
2. DYNAMIC EDITORIAL WEIGHTING & ANALYTICAL TRADE-OFFS:
   - Adapt narrative depth dynamically to THIS company's real story instead of reading a rigid checklist: keep unremarkable areas (such as clean/negligible debt or routine capital allocation) brief (1–2 crisp sentences) and reinvest those saved words into what is actually controversial or decisive for this stock (margin inflection, regulatory risk, moat erosion, CapEx cycle, FX distortion, or valuation disconnect).
   - Include AT LEAST TWO explicit analytical trade-offs per video contrasting a verified strength against a real risk or constraint (e.g., "On one hand [strength], on the other hand [constraint] creates a real trade-off...", "While..., the catch is...", "Yet that expansion comes at the expense of..."), demonstrating genuine editorial judgment rather than metric recitation.
3. VISUAL & DRAMATURGICAL VARIATION (SAME CLEAN DARK-UI SYSTEM):
   - Keep the existing clean Dark-UI design system intact, but vary the sequence, pacing emphasis, callout badge wording (highlightBadge), and quote-card ordering to fit each company's narrative arc so consecutive videos never follow an identical second-by-second mechanical template.`

/**
 * Zentrale Storytelling- und Pacing-Regeln für den System-Prompt:
 * 1. „So What?“-Regel pro Kennzahl (Aktionärs-Konsequenz statt Zahlensalat)
 * 2. Spannungsbögen & Kontrast-Brücken zwischen den Kapiteln (ohne neue Zahlen)
 * 3. Striktes Wort- & Längen-Budget (1.950–2.150 Wörter ≈ 13–14,5 Min) + 1:1 Verdrängungs-Regel
 * 4. YPP-Originalität & Anti-Schablonen-Regeln
 */
export const LONGFORM_STORYTELLING_REGELN = `STORYTELLING & PACING RULES (MANDATORY FOR EVERY CHAPTER):
1. THE "SO WHAT?" RULE PER METRIC (CONSEQUENCE OVER DATA DUMP):
   - NEVER rattle off isolated financial numbers back-to-back like a spreadsheet readout.
   - Immediately pair every important figure with a crisp, concrete consequence clause translating what it actually means for me as a shareholder (e.g. instead of just "SBC rose to $22B", explain the shareholder impact such as roughly how much of buybacks only offsets dilution, or what a margin shift means for cash per dollar of sales — strictly grounded in the provided facts/sources without inventing new numbers).
2. TENSION ARCS & CONTRAST BRIDGES BETWEEN CHAPTERS:
   - End every chapter before the final disclaimer (or open its transition cleanly) with one sharp, curiosity-driven contrast bridge sentence that pulls the viewer directly into the next chapter — WITHOUT introducing any new numbers (e.g. "Those operating margins look untouchable — until you look at the cash required to defend them" leading into Free Cash Flow / CapEx, or "That wide moat creates real pricing power — so does it actually show up in cash conversion?").
3. STRICT WORD & LENGTH BUDGET (13 TO MAX 14.5 MINUTES | ${LONGFORM_WORT_BUDGET.gesamtMin}–${LONGFORM_WORT_BUDGET.gesamtMax} ENGLISH WORDS TOTAL):
   - Stay tightly inside the chapter's word target so the full 7-chapter narration totals strictly ${LONGFORM_WORT_BUDGET.gesamtMin} to ${LONGFORM_WORT_BUDGET.gesamtMax} spoken English words (~13 to max 14.5 minutes).
   - DISPLACEMENT RULE (1-FOR-1): Whenever you add a verified insider insight from SEC 10-Q/10-K filings or Earnings Calls, you MUST delete one generic filler sentence of equal length so analytical depth rises while video runtime stays constant.

${YPP_ANTI_SCHABLONEN_REGELN}`

export type EinstiegsPerspektive = {
  id: string
  titel: string
  promptAnweisung: string
  visualFokusHinweis: string
}

/** Deterministischer FNV-1a-String-Hash ohne `node:crypto` (browser-/Edge-/CLI-sicher). */
export function hashTickerSeed(input: string): number {
  let h = 2166136261
  const clean = input.trim().toUpperCase() || 'STOCK'
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export const EINSTIEGS_PERSPEKTIVEN_DEEPDIVE: readonly EinstiegsPerspektive[] = [
  {
    id: 'bewertungs_anomalie',
    titel: 'Valuation Anomaly vs. Track Record',
    promptAnweisung:
      'Open directly with the tension between the multi-year $10,000 compounding result and what investors assume the market is pricing in today — immediately framing a valuation paradox without using the cliché phrase "Imagine investing $10,000".',
    visualFokusHinweis:
      'Emphasize the CAGR badge early right after the starting $10,000 balance, then cut sharply into the historical drawdown pause before comparing against the S&P 500.',
  },
  {
    id: 'kapitalallokations_pivot',
    titel: 'Capital Compounding & Reinvestment Reality',
    promptAnweisung:
      'Open on what a $10,000 stake actually experienced in real ownership terms — spotlighting dividends reinvested vs. price appreciation alone — so the viewer feels how compounding did the heavy lifting (NEVER use the stock phrase "Imagine investing $10,000 into ...").',
    visualFokusHinweis:
      'Highlight price-only vs. total-return compounding first on the split race, save the S&P 500 benchmark race as the midpoint contrast, and punctuate the drawdown pause near the transition.',
  },
  {
    id: 'segment_verschiebung',
    titel: 'Business Transformation & Outcome Contrast',
    promptAnweisung:
      'Open by contrasting how far this business has compounded a $10,000 initial stake relative to the S&P 500 benchmark, hinting at the structural shift that drove those returns before testing whether past winners can repeat (strictly avoid "Imagine investing $10,000").',
    visualFokusHinweis:
      'Pair the S&P 500 split-race comparison early with custom callout badges showing outperformance or lag, then drop into the drawdown check before posing the valuation question.',
  },
  {
    id: 'drawdown_realitaetscheck',
    titel: 'Drawdown Pain Before the Reward',
    promptAnweisung:
      'Lead right into the emotional reality check of holding a $10,000 position through the worst peak-to-trough drop in the window, ALWAYS naming the reached peak dollar value BEFORE stating the trough value it compressed down to (never say "$10,000 compressed down to $64,326" — e.g. "After growing from $10,000 to a peak of over $95,000, the position compressed down to $64,326..."), then contrast that pain with the final reinvested portfolio outcome and CAGR (do NOT start with "Imagine investing $10,000").',
    visualFokusHinweis:
      'Trigger the drawdown_pause beat early while narrating the gut-check drop, then rebound visually into the S&P 500 comparison and closing open-loop badge.',
  },
  {
    id: 'erwartungs_kontrast',
    titel: 'Expectation Gap & Benchmark Reality',
    promptAnweisung:
      'Open with a crisp direct claim testing whether a $10,000 stake in this stock actually beat putting the same money into the S&P 500 once dividends and volatility are counted — setting up the core question naturally without boilerplate.',
    visualFokusHinweis:
      'Lead with a benchmark-gap callout badge on split_race_10y, alternate between S&P 500 spread and drawdown check, and end tightly on the valuation open loop.',
  },
] as const

export const EINSTIEGS_PERSPEKTIVEN_EARNINGS: readonly EinstiegsPerspektive[] = [
  {
    id: 'kursreaktion_vs_headline',
    titel: 'Market Reaction vs. Surface Numbers',
    promptAnweisung:
      'Open in the FIRST TWO SENTENCES with a punchy contrast hook: pair the exact initial after-hours/post-earnings stock move with a sharp twist showing WHY the market reacted that way — planting an open curiosity loop without spoiling Chapter 5 guidance.',
    visualFokusHinweis:
      'Lead with reaction_hero using a bold reaction callout badge, then order headline metric spotlights starting with whichever metric best explains the price move.',
  },
  {
    id: 'erwartungs_luecke',
    titel: 'The Expectation Gap Opening',
    promptAnweisung:
      'Open in the FIRST TWO SENTENCES with a razor-sharp expectation collision: contrast the consensus bar Wall Street priced in against the surprise gap in reality (one short punchy line + one crisp explanation), avoiding generic "welcome/this quarter" filler.',
    visualFokusHinweis:
      'Spotlight the widest Consensus-vs-Actual surprise metric first before zooming out to reaction_hero and the forensic earnings-quality check.',
  },
  {
    id: 'qualitaets_check_twist',
    titel: 'Headline vs. Forensic Quality Twist',
    promptAnweisung:
      'Open in the FIRST TWO SENTENCES with a detective hook putting the headline Beat/Miss side-by-side with the forensic quality check (FX, one-off tax/other income, or GAAP vs. Non-GAAP gap), making viewers immediately wonder whether the print is truly clean.',
    visualFokusHinweis:
      'Move briskly from the top headline comparison into an early forensic quality callout badge before wrapping up on verdict_summary.',
  },
  {
    id: 'segment_und_guidance_hebel',
    titel: 'Cash & Signal Paradox First',
    promptAnweisung:
      'Open in the FIRST TWO SENTENCES on the real cash or EPS signal behind the stock reaction — pairing one short dramatic contrast line with the concrete fundamental reason investors cared or shrugged — with zero boilerplate phrasing and without spoiling Chapter 5.',
    visualFokusHinweis:
      'Highlight EPS and Free Cash Flow beats/misses prominently with distinct callout badges instead of defaulting every video to the same top-to-bottom sequence.',
  },
] as const

export const EINSTIEGS_PERSPEKTIVEN_DUEL: readonly EinstiegsPerspektive[] = [
  {
    id: 'compounding_gap',
    titel: 'Compounding Gap vs. Today’s Trade-Off',
    promptAnweisung:
      'Open in the FIRST TWO SENTENCES with the sharpest tension contrast between Ticker A and Ticker B (for example, how closely their fundamental earnings growth tracked each other versus how widely their 10-year $10,000 returns diverged through multiple expansion), BEFORE resolving the exact $10,000 ending values and S and P 500 numbers — strictly avoid "Imagine investing $10,000".',
    visualFokusHinweis:
      'Let the 10-year curves race to completion in the first 20 seconds, then spotlight the ending dollar badges, return attribution, worst historical drawdowns, and the closing comparison question.',
  },
  {
    id: 'multiple_vs_earnings',
    titel: 'Earnings Engine vs. Multiple Expansion',
    promptAnweisung:
      'Lead the FIRST TWO SENTENCES with the surprise gap between fundamental EPS compounding and valuation multiple expansion across both rivals over the past decade, then resolve the exact $10,000 ending balances and benchmark spread cleanly.',
    visualFokusHinweis:
      'Build the 3-line backtest race briskly inside 20 seconds, then transition into return_attribution, drawdown reality check, and the open valuation question.',
  },
  {
    id: 'moat_clash',
    titel: 'Two Giants, Diverging Economics',
    promptAnweisung:
      'Open in the FIRST TWO SENTENCES with a razor-sharp contrast framing why two businesses with comparable scale produced meaningfully different 10-year compounding paths and risk profiles, before unpacking the exact $10,000 figures and worst drawdowns.',
    visualFokusHinweis:
      'Alternate focus after the 20-second chart build-up between Ticker A and Ticker B ending balances, S and P 500 benchmark, drawdown markers, and return attribution.',
  },
  {
    id: 'capital_efficiency_contrast',
    titel: 'Drawdown Pain & Compounding Efficiency',
    promptAnweisung:
      'Start the FIRST TWO SENTENCES by framing the tension between multi-year compounding rewards and the gut-check drawdowns shareholders had to survive along the way, then reveal the exact $10,000 outcomes, earnings vs. multiple split, and trough drops.',
    visualFokusHinweis:
      'Complete the 10-year chart build-up inside 20 seconds, then trigger drawdown markers when narrating peak-to-trough pain and keep return attribution visible into the closing question.',
  },
  {
    id: 'valuation_paradox',
    titel: 'Winner’s Premium vs. Runner-Up Opportunity',
    promptAnweisung:
      'Open in the FIRST TWO SENTENCES with the paradox between which rival won the past decade and which one demands the steeper valuation today, before walking through the verified $10,000 ending values, S and P 500 benchmark, and attribution split.',
    visualFokusHinweis:
      'Run the 20-second backtest race first, then spotlight CAGR/end values, worst drawdowns, and earnings vs. multiple attribution before the closing question.',
  },
] as const

export function waehleEinstiegsPerspektive(
  mode: 'deepdive' | 'earnings' | 'duel',
  ticker: string,
  seedOffset = 0,
): EinstiegsPerspektive {
  const pool =
    mode === 'earnings'
      ? EINSTIEGS_PERSPEKTIVEN_EARNINGS
      : mode === 'duel'
        ? EINSTIEGS_PERSPEKTIVEN_DUEL
        : EINSTIEGS_PERSPEKTIVEN_DEEPDIVE
  const idx = (hashTickerSeed(ticker) + Math.abs(seedOffset)) % pool.length
  return pool[idx]!
}

const DISCLAIMER_STILE: readonly string[] = [
  'Fold the ownership statement conversationally into your closing thought (e.g., a crisp first-person note on whether you hold shares, followed by a natural reminder that this breakdown reflects independent research rather than tailored advice).',
  'Close on a calm analytical note stating your exact share-ownership status cleanly and noting in fresh words that viewers should treat the numbers as research input for their own process.',
  'End directly after the verdict with one brief, unscripted-sounding ownership disclosure and a grounded reminder that the figures frame a thesis rather than a personal recommendation.',
  'Pair your exact ownership disclosure with a short forward-looking sign-off about watching the next catalyst play out — no copy-paste legal boilerplate.',
  'Keep the disclosure human, direct, and distinct to this company: state accurately whether you own shares, add one concise research-only caveat in your own words, and finish cleanly.',
]

export function waehleVariiertenDisclaimerHinweis(
  companyName: string,
  owned: boolean | null,
  ticker: string,
): string {
  const stil = DISCLAIMER_STILE[hashTickerSeed(ticker) % DISCLAIMER_STILE.length]!
  const truth =
    owned === true
      ? `TRUE OWNERSHIP STATUS: You DO currently hold shares of ${companyName}. State this clearly and truthfully in fresh, natural wording.`
      : owned === false
        ? `TRUE OWNERSHIP STATUS: You DO NOT currently hold shares of ${companyName}. State this clearly and truthfully in fresh, natural wording.`
        : `TRUE OWNERSHIP STATUS: No personal share position is claimed for ${companyName}. Give a brief, natural educational-research note without asserting ownership.`
  return `${truth}\nSTYLE VARIATION (NO BOILERPLATE): ${stil} NEVER use the verbatim stock string "This analysis is for educational purposes only and is not financial advice." or "I own shares of ${companyName}. Cheers."`
}

export function waehleVariiertenDuelDisclaimerHinweis(
  companyA: string,
  tickerA: string,
  ownedA: boolean | null,
  companyB: string,
  tickerB: string,
  ownedB: boolean | null,
): string {
  const seed = `${tickerA}-${tickerB}`
  const stil = DISCLAIMER_STILE[hashTickerSeed(seed) % DISCLAIMER_STILE.length]!
  const statusOf = (name: string, owned: boolean | null) =>
    owned === true
      ? `You DO currently hold shares of ${name}`
      : owned === false
        ? `You DO NOT currently hold shares of ${name}`
        : `No personal share position is claimed for ${name}`
  return `TRUE OWNERSHIP STATUS: ${statusOf(companyA, ownedA)}. ${statusOf(companyB, ownedB)}. State both accurately and naturally.\nSTYLE VARIATION (NO BOILERPLATE): ${stil} NEVER use the verbatim stock string "This analysis is for educational purposes only and is not financial advice."`
}

export function waehleVariiertenSchlussSatz(
  companyName: string,
  investiert: boolean | null,
  ticker: string,
): { disclaimerText: string | null; schlussText: string } {
  const name = companyName.replace(/[.\s]+$/, '').trim() || ticker
  const h = hashTickerSeed(ticker)

  const ownTrue = [
    `Full transparency, ${name} is a position I currently hold in my own portfolio.`,
    `For disclosure, I am an existing shareholder of ${name}.`,
    `To keep everything transparent, I currently own shares of ${name} myself.`,
    `Note on positioning: I hold ${name} shares as part of my personal portfolio.`,
    `Full disclosure before we wrap up: I do own stock in ${name}.`,
  ]
  const ownFalse = [
    `Full transparency, I do not hold any shares of ${name} right now.`,
    `For disclosure, I have no personal position in ${name} at the time of recording.`,
    `To keep things clear, I am currently on the sidelines with zero shares in ${name}.`,
    `Note on positioning: I do not own ${name} stock today.`,
    `Full disclosure before wrapping up: there are no ${name} shares in my portfolio.`,
  ]
  const closings = [
    'Do your own homework before putting capital to work.',
    'Thanks for watching, and keep focusing on the fundamentals.',
    'Keep watching the cash flows, and we will see what the next few quarters bring.',
    'As always, weigh the numbers against your own risk tolerance.',
    'Stay disciplined on valuation, and thank you for spending time on the numbers.',
  ]

  const disclaimerText =
    investiert === true ? ownTrue[h % ownTrue.length]! : investiert === false ? ownFalse[h % ownFalse.length]! : null
  const schlussText = closings[(h >>> 3) % closings.length]!
  return { disclaimerText, schlussText }
}

export const YPP_BOILERPLATE_MUSTER: readonly { muster: RegExp; hinweis: string }[] = [
  {
    muster: /\bimagine investing \$10,000 into\b/i,
    hinweis: 'Schablonen-Einstieg ("Imagine investing $10,000 into...") erkannt — bitte Einstiegs-Perspektive variieren.',
  },
  {
    muster: /\bthis (?:analysis|breakdown|video) is for educational purposes only and is not financial advice\b/i,
    hinweis: 'Identischer Standard-Disclaimer ("...for educational purposes only and is not financial advice") erkannt — bitte natürlich variieren.',
  },
  {
    muster: /\bwelcome back to (?:the|my) channel\b/i,
    hinweis: 'Standard-Kanal-Intro ("Welcome back to the channel") erkannt.',
  },
  {
    muster: /\bnow let'?s (?:look at|turn to|move on to)\b/i,
    hinweis: 'Fließband-Überleitung ("Now let\'s look at / move on to") erkannt — bitte inhaltliche Kontrast-Brücke nutzen.',
  },
  {
    muster: /\bmoving on to (?:the next|our next)\b/i,
    hinweis: 'Fließband-Überleitung ("Moving on to the next...") erkannt.',
  },
]

const ABWAEGUNGS_MUSTER: readonly RegExp[] = [
  /\bon (?:the )?one hand\b/i,
  /\bon the other hand\b/i,
  /\btrade[- ]?off\b/i,
  /\bthe catch is\b/i,
  /\bthe flip side\b/i,
  /\bcomes at the (?:cost|expense) of\b/i,
  /\bweighed against\b/i,
  /\bbalanced against\b/i,
  /\bthe tension (?:here|is)\b/i,
  /\boffset by\b/i,
  /\bthe downside is\b/i,
  /\bhowever,\s+/i,
  /\byet\s+[a-z]/i,
  /\bwhile\s+[^.!?]{12,140},/i,
  /\bat the same time,\s+/i,
]

export function pruefeYppAntiSchablonen(fullScriptText: string): {
  boilerplateTreffer: string[]
  abwaegungsTreffer: number
  warnings: string[]
} {
  const boilerplateTreffer: string[] = []
  const warnings: string[] = []

  for (const item of YPP_BOILERPLATE_MUSTER) {
    const m = fullScriptText.match(item.muster)
    if (m) {
      boilerplateTreffer.push(m[0])
      warnings.push(`[YPP Anti-Schablone] ${item.hinweis}`)
    }
  }

  const sentences = fullScriptText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  let abwaegungsTreffer = 0
  for (const s of sentences) {
    if (ABWAEGUNGS_MUSTER.some((re) => re.test(s))) {
      abwaegungsTreffer += 1
    }
  }

  if (abwaegungsTreffer < 2) {
    warnings.push(
      `[YPP Editorial] Nur ${abwaegungsTreffer} explizite analytische Abwägung(en) erkannt (empfohlen >= 2, z. B. "On one hand... on the other hand..." / "trade-off" / "the catch is").`,
    )
  }

  return { boilerplateTreffer, abwaegungsTreffer, warnings }
}
