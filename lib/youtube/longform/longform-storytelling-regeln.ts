/**
 * Feste Storytelling-, Pacing- und YPP-Anti-Schablonen-Regeln sowie verbindliche Wort-Budgets
 * für alle Skript-Generatoren (`longform-skript-server.ts`, `longform-v2/script-generator.ts` & `earnings-script-server.ts`).
 *
 * Kein `server-only`, damit auch V2-CLI, Validator und Unit-Tests sie direkt nutzen können.
 */

export const CURRENT_TEMPLATE_VERSIONS = {
  deep_dive: 'dd_v3_hook_depth_visual',
  duel: 'duel_v3_hook_depth_visual',
} as const

export const LONGFORM_WORT_BUDGET = {
  gesamtMin: 1340,
  gesamtMax: 1560,
  zielMinutenMin: 10,
  zielMinutenMax: 12,
} as const

export const LONGFORM_KAPITEL_WORT_BUDGET = {
  chart10k: [70, 90],
  geschaeft: [195, 225],
  burggraben: [225, 255],
  zahlen: [185, 215],
  inhaber: [140, 170],
  bewertung: [275, 315],
  fazit: [250, 290],
} as const satisfies Record<
  'chart10k' | 'geschaeft' | 'burggraben' | 'zahlen' | 'inhaber' | 'bewertung' | 'fazit',
  readonly [number, number]
>

export type BranchenArchetyp =
  | 'software_saas'
  | 'halbleiter_hardware_industrie'
  | 'gesundheit_medtech_pharma'
  | 'konsum_luxus_retail'
  | 'finanzdaten_ratings_zahlung'
  | 'energie_rohstoffe_versorger'
  | 'allgemein'

export type BranchenFokus = {
  id: BranchenArchetyp
  label: string
  kernHebel: string
  hookKonfliktBeispiel: string
  bewertungsMultiples: string
}

const BRANCHEN_FOKUS_MAP: Record<BranchenArchetyp, BranchenFokus> = {
  finanzdaten_ratings_zahlung: {
    id: 'finanzdaten_ratings_zahlung',
    label: 'Financial Data / Ratings / Payment Networks',
    kernHebel:
      'network effects, transaction or debt-issuance volumes, high operating leverage, and regulatory or antitrust pressure',
    hookKonfliktBeispiel:
      'high-margin tollbooth economics vs. regulatory limits or transaction-volume slowdown',
    bewertungsMultiples: 'Forward P/E, EV/EBITDA, and Free Cash Flow Yield',
  },
  gesundheit_medtech_pharma: {
    id: 'gesundheit_medtech_pharma',
    label: 'Healthcare / MedTech / Pharma',
    kernHebel:
      'regulation, patent cliffs and product pipeline depth, reimbursement systems, recurring consumables vs. one-time equipment sales, and demographic demand',
    hookKonfliktBeispiel:
      'durable medical demand vs. patent cliff, pipeline execution, or reimbursement pressure',
    bewertungsMultiples: 'Forward P/E, EV/EBITDA, and Free Cash Flow Yield',
  },
  halbleiter_hardware_industrie: {
    id: 'halbleiter_hardware_industrie',
    label: 'Semiconductors / Hardware / Industrials',
    kernHebel:
      'cyclicality, inventory cycles, CapEx intensity, order backlog visibility, pricing power during bottlenecks, and technological lead',
    hookKonfliktBeispiel:
      'engineering leadership and bottleneck pricing power vs. cycle downturns, inventory swings, or heavy CapEx',
    bewertungsMultiples: 'EV/EBITDA, cycle-normalized Forward P/E, and Free Cash Flow Yield',
  },
  software_saas: {
    id: 'software_saas',
    label: 'Software / SaaS / Platforms',
    kernHebel:
      'recurring revenue durability, Net Retention / RPO, switching costs, real Stock-Based Compensation (SBC) dilution relative to FCF/revenue, and technological disruption (such as AI)',
    hookKonfliktBeispiel:
      'sticky recurring software revenues vs. SBC dilution, valuation compression, or AI seat disruption',
    bewertungsMultiples: 'Free Cash Flow Yield (EV/FCF), SBC-aware Forward P/E, and EV/EBITDA (EV/Sales only if unprofitable)',
  },
  konsum_luxus_retail: {
    id: 'konsum_luxus_retail',
    label: 'Consumer Goods / Luxury / Retail',
    kernHebel:
      'brand strength, gross-margin stability, pricing power against inflation, physical store vs. e-commerce expansion, and repeat customer loyalty',
    hookKonfliktBeispiel:
      'enduring brand moat and pricing power vs. consumer spending pressure, margin squeeze, or valuation ceiling',
    bewertungsMultiples: 'Forward P/E, EV/EBITDA, and Free Cash Flow Yield',
  },
  energie_rohstoffe_versorger: {
    id: 'energie_rohstoffe_versorger',
    label: 'Energy / Materials / Utilities',
    kernHebel:
      'capital allocation discipline, balance-sheet stability, cost structure and break-even price, dividend/FCF coverage, and interest-rate or commodity sensitivity',
    hookKonfliktBeispiel:
      'strong cash yield and asset base vs. commodity price swings, rate sensitivity, or heavy reinvestment needs',
    bewertungsMultiples: 'EV/EBITDA, Free Cash Flow Yield, and Dividend-to-FCF coverage (plus Forward P/E)',
  },
  allgemein: {
    id: 'allgemein',
    label: 'Quality Compounder (Diversified)',
    kernHebel:
      'revenue durability, competitive moat, free-cash-flow conversion, capital allocation discipline, and valuation margin of safety',
    hookKonfliktBeispiel:
      'proven compounding quality vs. real structural risk or an unforgiving valuation multiple',
    bewertungsMultiples: 'Forward P/E, EV/EBITDA, and Free Cash Flow Yield',
  },
}

function testeBranchenMuster(text: string): BranchenArchetyp | null {
  if (!text) return null
  if (
    /\b(payments?|credit\s+services?|card\s+networks?|financial\s+data|stock\s+exchanges?|rating(?:s)?\s+agenc(?:y|ies)|credit\s+ratings?|clearing|capital\s+markets?|transaction\s+networks?|zahlungsnetz(?:werk)?|zahlungsdienst(?:leister)?|kreditratings?|finanzdaten|börsenbetreiber|fintech|acquiring)\b/i.test(
      text,
    )
  ) {
    return 'finanzdaten_ratings_zahlung'
  }
  if (
    /\b(healthcare|health\s+care|medtech|medical\s+(?:devices?|instruments?|equipment|tech)|pharma|pharmaceuticals?|biotech|biotechnology|diagnostics?|drug\s+manufactur(?:er|ing|ers)?|life\s+sciences?|gesundheit|medizintechnik|arzneimittel|surgical|reimbursement|patent\s+cliffs?)\b/i.test(
      text,
    )
  ) {
    return 'gesundheit_medtech_pharma'
  }
  if (
    /\b(semiconductors?|foundr(?:y|ies)|chipmakers?|wafers?|lithography|hardware|computer\s+hardware|industrials?|aerospace|defense|machinery|automation|electrical\s+equipment|electronic\s+components?|halbleiter|industrie|maschinenbau|anlagenbau|railroads?|freight|logistics|specialty\s+industrial|building\s+products?|auto(?:motive)?\s+manufactur(?:er|ing|ers)?)\b/i.test(
      text,
    )
  ) {
    return 'halbleiter_hardware_industrie'
  }
  if (
    /\b(software|saas|cloud\s+platforms?|application\s+software|infrastructure\s+software|cybersecurity|enterprise\s+software|databases?|internet\s+content|interactive\s+media|digital\s+platforms?|subscription\s+software|workflows?|crm|erp)\b/i.test(
      text,
    )
  ) {
    return 'software_saas'
  }
  if (
    /\b(luxury|apparel|footwear|consumer\s+(?:cyclical|defensive|staples|discretionary|goods|products)|retail|discount\s+stores?|specialty\s+retail|grocer(?:y|ies)|beverages?|packaged\s+foods?|restaurants?|household\s+products?|personal\s+products?|cosmetics|luxus|konsumgüter|einzelhandel|markenartikel|home\s+improvement|fashion)\b/i.test(
      text,
    )
  ) {
    return 'konsum_luxus_retail'
  }
  if (
    /\b(energy|oil\s*&?\s*gas|petroleum|refining|pipelines?|midstream|mining|metals?|materials?|basic\s+materials?|chemicals?|steel|copper|gold|utilit(?:y|ies)|electric\s+utilit(?:y|ies)|water\s+utilit(?:y|ies)|gas\s+utilit(?:y|ies)|renewables?|energie|rohstoffe|versorger|bergbau|öl|erdgas|strom)\b/i.test(
      text,
    )
  ) {
    return 'energie_rohstoffe_versorger'
  }
  return null
}

/**
 * Ordnet jedes Unternehmen dynamisch einem branchenspezifischen Analyse-Archetyp zu.
 * Prüfreihenfolge: Branche (präziser) -> Sektor -> Geschäftsbeschreibung -> Fallback `allgemein`.
 */
export function waehleBranchenFokus(input: {
  sektor?: string | null
  branche?: string | null
  beschreibung?: string | null
}): BranchenFokus {
  const branche = input.branche?.trim() ?? ''
  const sektor = input.sektor?.trim() ?? ''
  const beschreibung = (input.beschreibung?.trim() ?? '').slice(0, 1200)

  // Spezifische Branchen-Signale zuerst prüfen, damit z. B. Payments/Ratings nicht in generisches Tech/Finance fallen.
  const treffer =
    testeBranchenMuster(branche) ??
    testeBranchenMuster(sektor) ??
    testeBranchenMuster(beschreibung) ??
    'allgemein'

  return BRANCHEN_FOKUS_MAP[treffer]
}

export function formatiereBranchenFokusFuerPrompt(fokus: BranchenFokus): string {
  return `SECTOR-SPECIFIC ANALYTICAL FOCUS (${fokus.label}):
- Core analytical levers (prioritize these over generic filler): ${fokus.kernHebel}.
- Central hook tension angle (state this sector conflict in the first 15 seconds): ${fokus.hookKonfliktBeispiel}.
- Most meaningful valuation multiples for this business model: ${fokus.bewertungsMultiples}.`
}

/**
 * Verbindliche YPP-Monetarisierungs- & Anti-Schablonen-Regeln (Verbot identischer Textbausteine,
 * dynamische redaktionelle Gewichtung + >= 2 analytische Abwägungen, visuelle/dramaturgische Variation).
 */
export const YPP_ANTI_SCHABLONEN_REGELN = `YPP ORIGINALITY & ANTI-TEMPLATE RULES (MANDATORY ACROSS ALL VIDEOS):
1. ZERO BOILERPLATE POLICY:
   - NEVER reuse identical template sentences for openings, chapter transitions, valuation verdicts, or spoken closing disclaimers across multiple videos.
   - BANNED PHRASES (strictly forbidden): "Imagine investing $10,000", "A $10,000 stake in...", "Now let's look at the moat", "Headline cash generation looks impressive on paper", "Moving on to the next...", and repeated "So what does this mean for investors?".
   - Vary sentence rhythm, opening perspective (risk/pain entry, valuation paradox, or industry disruption), and closing takeaway uniquely to fit THIS specific company.
   - Phrase any spoken ownership disclosure and educational disclaimer naturally in fresh words tailored to the video's conclusion — never paste a rigid copy-paste disclaimer line at the end.
2. DYNAMIC EDITORIAL WEIGHTING & ANALYTICAL TRADE-OFFS:
   - Adapt narrative depth dynamically to THIS company's real story instead of reading a rigid checklist: keep unremarkable areas (such as clean/negligible debt or routine capital allocation) brief (1–2 crisp sentences) and reinvest those saved words into what is actually controversial or decisive for this stock (margin inflection, regulatory risk, moat erosion, CapEx cycle, FX distortion, or valuation disconnect).
   - Include AT LEAST TWO explicit analytical trade-offs per video contrasting a verified strength against a real risk or constraint (e.g., "On one hand [strength], on the other hand [constraint] creates a real trade-off...", "While..., the catch is...", "Yet that expansion comes at the expense of..."), demonstrating genuine editorial judgment rather than metric recitation.
3. VISUAL & DRAMATURGICAL VARIATION (SAME CLEAN DARK-UI SYSTEM):
   - Keep the existing clean Dark-UI design system intact, but vary the sequence, pacing emphasis, callout badge wording (highlightBadge), and quote-card ordering to fit each company's narrative arc so consecutive videos never follow an identical second-by-second mechanical template.`

export const ELEVENLABS_V4_PROSODY_REGELN = `ELEVENLABS V4 VOICE PROSODY & INLINE AUDIO TAG RULES (STRICT):
- Max 1 subtle inline audio tag per paragraph (keep a calm, grounded, natural analyst voice — NEVER theatrical, whispered, or movie-trailer exaggerated).
- Use ONLY these two whitelisted inline tags:
  * Calm pacing before dense financial figures: [calm, measured]
  * Brief beat right before a sharp contrast or takeaway: [pause]
- FORBIDDEN theatrical tags: [curious], [serious], [leaning in], [excited], [dramatic].
- RHYTHM & PAUSES: Let natural sentence structure create emphasis — mix crisp 4–6 word punchy sentences ("Look closer at the cash.", "One number changed everything.") between longer explanatory sentences, and use em-dashes ("—") for natural breathing pauses.
- NEVER output SSML XML tags (<break>, <prosody>, <phoneme>, etc.).`

export const INSTITUTIONAL_PLAIN_ENGLISH_DEPTH_REGELN = `INSTITUTIONAL DEPTH IN PLAIN ENGLISH (MANDATORY FOR DEEP DIVE & DUEL):
1. WHAT IS HAPPENING RIGHT NOW (LIVE CATALYST & DEBATE):
   - Ground the analysis in the company's ACTUAL current operational inflection from the latest filings, Earnings Call, or recent verified context (e.g., AI CapEx wave, segment slowdown, pricing reset, regulatory overhang, margin inflection, spin-off). Never sound like an evergreen textbook biography.
   - Surface what is happening right now in Chapter 1 (hook conflict), Chapter 2 (live business driver), and Chapter 7 (risk-consequence & verdict).
2. CAUSE -> POSITIVE & NEGATIVE IMPACT (REAL SHAREHOLDER CONSEQUENCES):
   - For every major strategic bet, competitive threat, or accounting/capital risk, state concisely in plain everyday English:
     (a) what is happening right now,
     (b) the positive upside for shareholders if it succeeds, and
     (c) the negative downside for shareholders if it stalls or backfires.
3. PLAIN-ENGLISH TRANSLATION RULE (ZERO JARGON WALL):
   - Immediately translate any technical metric or mechanic (ROIC-WACC spread, SBC dilution, RPO backlog, operating leverage, depreciation drag, interchange/regulatory risk, EV/EBITDA) into one concrete, easy-to-grasp takeaway an everyday investor understands instantly.
4. 3-BEAT COLD OPEN (00:00–00:35 | MAX 90 WORDS DEEP DIVE / 95 WORDS DUEL):
   - Beat A (0s–12s): Confront the current market debate directly with ONE hard deterministic metric (no throat-clearing, no "$10,000 history" opener).
   - Beat B (12s–24s): Ultra-compressed 1-sentence 10-year $10k reality check (plus max drawdown only if it sharpens the tension; peak before trough).
   - Beat C (24s–35s): Explicit Open-Loop teaser promising the Fair-Value Corridor & Buy Zone / 5-Year Return Verdict in Chapters 6–7 (ending with "?").`

/**
 * Zentrale Storytelling- und Pacing-Regeln für den System-Prompt:
 * 1. „So What?“-Regel pro Kennzahl (Aktionärs-Konsequenz statt Zahlensalat)
 * 2. „Chart-vs.-Voice“-Regel (max. 1–2 Ankerzahlen pro Grafik, kein Tabellen-Vorlesen)
 * 3. Harte 3-Beat-Hook-Regel (00:00–00:35, 70–90 Wörter, aktueller Konflikt in den ersten 12 Sek.)
 * 4. Spannungsbögen & Kontrast-Brücken zwischen den Kapiteln (ohne neue Zahlen)
 * 5. Striktes Wort- & Längen-Budget (1.340–1.560 Wörter ≈ 10–12 Min) + 1:1 Verdrängungs-Regel
 * 6. Institutionelle Tiefe in klarem Englisch (Cause -> Positiv/Negativ Impact)
 * 7. YPP-Originalität & Anti-Schablonen-Regeln & Eleven v4 Prosodie-Regeln
 */
export const LONGFORM_STORYTELLING_REGELN = `STORYTELLING & PACING RULES (MANDATORY FOR EVERY CHAPTER):
1. THE "SO WHAT?" RULE PER METRIC (CONSEQUENCE OVER DATA DUMP):
   - NEVER rattle off isolated financial numbers back-to-back like a spreadsheet readout.
   - Immediately pair every spoken figure with a crisp "What does this mean for the shareholder?" sentence (cause, consequence, risk, return, or industry reality — strictly grounded in the provided facts/sources without inventing new numbers).
2. THE "CHART-VS.-VOICE" RULE (FEWER NUMBERS, MORE MEANING):
   - Viewers ALREADY see the numbers inside the animated chart. State AT MOST 1 to 2 anchor numbers per chart or graphic (the key trend or the sharpest outlier).
   - NEVER read out all sub-segments, individual historical years, or every historical multiple sequentially.
   - Example logic: never stop at "the multiple sits below its historical average" — immediately interrogate whether the average was distorted by a boom/low-rate era or reflects a genuine slowdown in growth.
3. HARD 3-BEAT HOOK RULE (00:00–00:35 | 70–90 WORDS):
   - Beat A (0–12s): Name the central, current sector-specific investment conflict and catalyst right away with one hard metric (real opportunity or value trap?).
   - Beat B (12–24s): Compress multi-year historical lookbacks to 1 crisp sentence.
   - Beat C (24–35s): End with an explicit open-loop question teasing the Valuation Corridor & Buy Zone verdict in Chapters 6–7.
4. TENSION ARCS & CONTRAST BRIDGES BETWEEN CHAPTERS:
   - End every chapter before the final disclaimer (or open its transition cleanly) with one sharp, curiosity-driven contrast bridge sentence that pulls the viewer directly into the next chapter — WITHOUT introducing any new numbers.
5. ANALYST-AT-THE-TABLE TONE & CROSS-CHAPTER NON-REDUNDANCY:
   - Write like a seasoned equity analyst explaining a stock to a smart friend across a table — direct, calm, matter-of-fact, zero marketing fluff, zero filler sentences.
   - Explain any core risk or quirk (such as high SBC dilution, no dividend, or debt load) ONCE cleanly in its main chapter; in later chapters only reference it briefly instead of re-explaining it from scratch.
6. STRICT WORD & LENGTH BUDGET (10 TO 12 MINUTES | ${LONGFORM_WORT_BUDGET.gesamtMin}–${LONGFORM_WORT_BUDGET.gesamtMax} ENGLISH WORDS TOTAL):
   - Our cloned ElevenLabs voice speaks calmly with deliberate pauses. Stay tightly inside the chapter's word target so the full 7-chapter narration totals strictly ${LONGFORM_WORT_BUDGET.gesamtMin} to ${LONGFORM_WORT_BUDGET.gesamtMax} spoken English words (~10 to 12 minutes). Cut every filler word.
   - DISPLACEMENT RULE (1-FOR-1): Whenever you add a verified insider insight from SEC 10-Q/10-K filings or Earnings Calls, you MUST delete one generic filler sentence of equal length so analytical depth rises while video runtime stays constant.

${INSTITUTIONAL_PLAIN_ENGLISH_DEPTH_REGELN}

${ELEVENLABS_V4_PROSODY_REGELN}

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
      '3-BEAT COLD OPEN (70–90 words total; NEVER use "Imagine investing $10,000"): Beat A (0–12s) confront the current catalyst and sector-specific investment conflict with one hard metric. Beat B (12–24s) compress the $10,000 multi-year return and CAGR into 1 punchy sentence. Beat C (24–35s) end with an open-loop question teasing the Valuation Corridor & Buy Zone verdict in Chapters 6–7.',
    visualFokusHinweis:
      'Emphasize the CAGR badge early right after the starting $10,000 balance, then cut sharply into the historical drawdown pause before comparing against the S&P 500.',
  },
  {
    id: 'kapitalallokations_pivot',
    titel: 'Capital Compounding & Reinvestment Reality',
    promptAnweisung:
      '3-BEAT COLD OPEN (70–90 words total; NEVER use "Imagine investing $10,000 into ..."): Beat A (0–12s) frame today’s current sector-specific conflict — real opportunity or value trap — with one hard metric. Beat B (12–24s) compress the $10,000 compounding result (total return / dividends) into 1 crisp sentence. Beat C (24–35s) tease the Valuation Corridor & Buy Zone check in Chapters 6–7 with one open question.',
    visualFokusHinweis:
      'Highlight price-only vs. total-return compounding first on the split race, save the S&P 500 benchmark race as the midpoint contrast, and punctuate the drawdown pause near the transition.',
  },
  {
    id: 'segment_verschiebung',
    titel: 'Business Transformation & Outcome Contrast',
    promptAnweisung:
      '3-BEAT COLD OPEN (70–90 words total; strictly avoid "Imagine investing $10,000"): Beat A (0–12s) hit viewers with today’s sharpest tension between past profits and the current risk reshaping the business. Beat B (12–24s) compress the $10,000 vs. S&P 500 check into 1 tight sentence. Beat C (24–35s) end with an open-loop question teasing the Fair-Value Corridor & Buy Zone.',
    visualFokusHinweis:
      'Pair the S&P 500 split-race comparison early with custom callout badges showing outperformance or lag, then drop into the drawdown check before posing the valuation question.',
  },
  {
    id: 'drawdown_realitaetscheck',
    titel: 'Drawdown Pain Before the Reward',
    promptAnweisung:
      '3-BEAT COLD OPEN (70–90 words total; do NOT start with "Imagine investing $10,000"): Beat A (0–12s) collide today’s catalyst conflict with the gut-check drawdown shareholders survived, ALWAYS naming the reached peak dollar value BEFORE the trough value. Beat B (12–24s) compress the 10-year $10,000 outcome to 1 crisp sentence. Beat C (24–35s) tease the Valuation Corridor & Buy Zone verdict in Chapters 6–7.',
    visualFokusHinweis:
      'Trigger the drawdown_pause beat early while narrating the gut-check drop, then rebound visually into the S&P 500 comparison and closing open-loop badge.',
  },
  {
    id: 'erwartungs_kontrast',
    titel: 'Expectation Gap & Benchmark Reality',
    promptAnweisung:
      '3-BEAT COLD OPEN (70–90 words total; zero boilerplate): Beat A (0–12s) lead with the current market debate — real compounder opportunity or value trap — anchored in one hard metric. Beat B (12–24s) compress the $10,000 vs. S&P 500 compounding check to 1 punchy sentence. Beat C (24–35s) close tightly on an open-loop teaser for the Valuation Corridor & Buy Zone.',
    visualFokusHinweis:
      'Lead with a benchmark-gap callout badge on split_race_10y, alternate between S&P 500 spread and drawdown check, and end tightly on the valuation open loop.',
  },
] as const

export const EINSTIEGS_PERSPEKTIVEN_EARNINGS: readonly EinstiegsPerspektive[] = [
  {
    id: 'kursreaktion_vs_headline',
    titel: 'Market Reaction vs. Surface Numbers',
    promptAnweisung:
      'In the FIRST 15 SECONDS, state the central sector-specific earnings conflict behind the initial after-hours/post-earnings stock move — pairing one sharp contrast line against the real catalyst (opportunity or trap?) without spoiling Chapter 5 guidance.',
    visualFokusHinweis:
      'Lead with reaction_hero using a bold reaction callout badge, then order headline metric spotlights starting with whichever metric best explains the price move.',
  },
  {
    id: 'erwartungs_luecke',
    titel: 'The Expectation Gap Opening',
    promptAnweisung:
      'In the FIRST 15 SECONDS, collide Wall Street consensus with the single sector-specific surprise gap driving the stock reaction — zero filler, zero "welcome/this quarter" setup.',
    visualFokusHinweis:
      'Spotlight the widest Consensus-vs-Actual surprise metric first before zooming out to reaction_hero and the forensic earnings-quality check.',
  },
  {
    id: 'qualitaets_check_twist',
    titel: 'Headline vs. Forensic Quality Twist',
    promptAnweisung:
      'In the FIRST 15 SECONDS, pair the headline Beat/Miss with the sharpest sector-specific quality tension (FX, one-off tax/other income, prepayment boost, or GAAP vs. Non-GAAP gap) so viewers immediately ask whether this print is truly clean.',
    visualFokusHinweis:
      'Move briskly from the top headline comparison into an early forensic quality callout badge before wrapping up on verdict_summary.',
  },
  {
    id: 'segment_und_guidance_hebel',
    titel: 'Cash & Signal Paradox First',
    promptAnweisung:
      'In the FIRST 15 SECONDS, lead with the real cash, margin, or EPS paradox behind the initial stock move — crisp sector-specific conflict, zero boilerplate, and zero Chapter 5 spoiler.',
    visualFokusHinweis:
      'Highlight EPS and Free Cash Flow beats/misses prominently with distinct callout badges instead of defaulting every video to the same top-to-bottom sequence.',
  },
] as const

export const EINSTIEGS_PERSPEKTIVEN_DUEL: readonly EinstiegsPerspektive[] = [
  {
    id: 'compounding_gap',
    titel: 'Compounding Gap vs. Today’s Trade-Off',
    promptAnweisung:
      '3-BEAT SPLIT-SCREEN COLD OPEN (75–95 words total; strictly avoid "Imagine investing $10,000"): Beat A (0–12s) hit the direct head-to-head conflict and current catalyst between Ticker A and Ticker B with ONE decisive metric clash (never introduce A then B sequentially). Beat B (12–24s) compress the 10-year $10,000 gap into 1 punchy sentence. Beat C (24–35s) close with an open-loop teaser promising the Valuation & 5-Year Return Corridor verdict in Chapters 6–7.',
    visualFokusHinweis:
      'Let the 10-year curves race to completion swiftly (11s), then spotlight ending dollar badges, return attribution, worst drawdowns, and the closing comparison question.',
  },
  {
    id: 'multiple_vs_earnings',
    titel: 'Earnings Engine vs. Multiple Expansion',
    promptAnweisung:
      '3-BEAT SPLIT-SCREEN COLD OPEN (75–95 words total; never start with "Imagine investing $10,000"): Beat A (0–12s) spotlight today’s clash between real earnings power and valuation multiple expansion across both rivals — opportunity or trap. Beat B (12–24s) compress the $10,000 ending gap into 1 crisp sentence. Beat C (24–35s) tease the Valuation & 5-Year Return Corridor verdict in Chapters 6–7.',
    visualFokusHinweis:
      'Build the 3-line backtest race briskly (11s), then transition into return_attribution, drawdown reality check, and the open valuation question.',
  },
  {
    id: 'moat_clash',
    titel: 'Two Giants, Diverging Economics',
    promptAnweisung:
      '3-BEAT SPLIT-SCREEN COLD OPEN (75–95 words total; zero boilerplate): Beat A (0–12s) frame the sharpest current risk-reward clash separating both rivals right now (side by side, zero sequential company bios). Beat B (12–24s) compress the $10,000 outcome and drawdown into 1 tight sentence. Beat C (24–35s) tease the 5-Year Return Corridor & Dual Scorecard verdict.',
    visualFokusHinweis:
      'Alternate focus after the 11s backtest race between Ticker A and Ticker B ending balances, S&P 500 benchmark, drawdown markers, and return attribution.',
  },
  {
    id: 'capital_efficiency_contrast',
    titel: 'Drawdown Pain & Compounding Efficiency',
    promptAnweisung:
      '3-BEAT SPLIT-SCREEN COLD OPEN (75–95 words total): Beat A (0–12s) pair today’s head-to-head debate with the brutal drawdown contrast shareholders survived. Beat B (12–24s) compress the $10,000 compounding gap into 1 crisp sentence. Beat C (24–35s) tease the Valuation & 5-Year Return Corridor verdict in Chapters 6–7.',
    visualFokusHinweis:
      'Complete the backtest race briskly (11s), trigger drawdown markers when narrating peak-to-trough pain, and keep return attribution visible into the closing question.',
  },
  {
    id: 'valuation_paradox',
    titel: 'Winner’s Premium vs. Runner-Up Opportunity',
    promptAnweisung:
      '3-BEAT SPLIT-SCREEN COLD OPEN (75–95 words total): Beat A (0–12s) open with the paradox between which rival won the past decade and which carries the steeper valuation or disruption risk today. Beat B (12–24s) compress the $10,000 gap into 1 punchy sentence. Beat C (24–35s) close on an open-loop teaser for the Valuation & 5-Year Return Corridor verdict.',
    visualFokusHinweis:
      'Run the backtest race first (11s), then spotlight CAGR/end values, worst drawdowns, and earnings vs. multiple attribution before the closing question.',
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
    muster: /\ba\s+\$?10,000\s+stake\s+in\b/i,
    hinweis: 'Schablonen-Einstieg ("A $10,000 stake in...") erkannt — bitte Einstieg variieren.',
  },
  {
    muster: /\bheadline\s+cash\s+generation\s+looks\s+impressive\s+on\s+paper\b/i,
    hinweis: 'Boilerplate-Übergang ("Headline cash generation looks impressive on paper") erkannt — bitte eigenständig formulieren.',
  },
  {
    muster: /\bso\s+what\s+does\s+this\s+mean\s+for\s+investors\?/i,
    hinweis: 'Wiederholte Floskel ("So what does this mean for investors?") erkannt — bitte direkt inhaltlich auflösen.',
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

/**
 * Einheitliche Mid-Roll Like-&-Subscribe-Übergänge (~3–4 Min.) für alle 3 Longform-Formate.
 * Kein plumpes Betteln ("if you liked this so far"), sondern eine organische, wertorientierte
 * Brücke direkt aus dem Kapitel-Urteil ins nächste Kapitel — mit exaktem 1:1 Audio-Visual-Sync.
 */
export const MIDROLL_ABO_KAPITEL = {
  longform: 'burggraben',
  longform_v2: 'ch03_economic_moat',
  duel: 'ch03_moat_edge',
  earnings: 'ch02_growth_kpis',
} as const

export const PLUMPE_ABO_FLOSKELN: readonly RegExp[] = [
  /\bsmash\s+(?:that|the)\s+like\b/i,
  /\bhit\s+the\s+notification\s+bell\b/i,
  /\bring\s+the\s+bell\b/i,
  /\bcomment\s+below\b/i,
  /\bdon'?t\s+forget\s+to\s+(?:like|subscribe)\b/i,
  /\bif\s+you(?:'ve|\s+have)?\s+(?:enjoyed|liked)\s+(?:this|the)\s+video\s+so\s+far\b/i,
  /\bplease\s+(?:like\s+and\s+subscribe|subscribe\s+to\s+(?:my|the|our)\s+channel)\b/i,
]

const NATUERLICHER_ABO_MUSTER =
  /\b(?:like\s+and\s+subscribe|subscribe\s+and\s+(?:tap|hit)\s+like|(?:tap|hit|click)\s+(?:the\s+)?like\s+and\s+subscribe|like,?\s+subscribe|(?:hit|tap|click)\s+(?:that\s+|the\s+)?subscribe|subscribe\s+(?:for|so|if)\b)/i

export function enthaeltPlumpeAboFloskel(text: string): string | null {
  for (const re of PLUMPE_ABO_FLOSKELN) {
    const m = text.match(re)
    if (m) return m[0]
  }
  return null
}

export function enthaeltAboAufruf(text: string): boolean {
  if (!text) return false
  return NATUERLICHER_ABO_MUSTER.test(text) || enthaeltPlumpeAboFloskel(text) != null
}

export type MidrollAboModus = 'longform' | 'duel' | 'earnings'

export type MidrollAboUebergang = {
  stilName: string
  beispielSatz: string
  nextChapterLabel: string
  promptAnweisung: string
}

const NEXT_CHAPTER_LABELS: Record<MidrollAboModus, string> = {
  longform: 'UP NEXT · 04 THE CASH MACHINE',
  duel: 'UP NEXT · 04 GROWTH & CASH MACHINE',
  earnings: 'UP NEXT · 03 MARGINS & CASH FLOW',
}

export function waehleMidrollAboUebergang(opts: {
  modus: MidrollAboModus
  seedKey: string
  companyName: string
  rivalName?: string
  moatVerdict?: string
}): MidrollAboUebergang {
  const name = opts.companyName.replace(/[.\s]+$/, '').trim() || opts.seedKey
  const rival = (opts.rivalName ?? '').replace(/[.\s]+$/, '').trim() || 'the rival'
  const h = hashTickerSeed(`${opts.modus}:${opts.seedKey}`)
  const nextChapterLabel = NEXT_CHAPTER_LABELS[opts.modus]

  const varianten: Record<MidrollAboModus, { stilName: string; beispielSatz: string }[]> = {
    longform: [
      {
        stilName: 'moat-to-cash-bridge',
        beispielSatz: `A moat only protects returns if it turns into cash—so if straight-from-the-filings research cuts through the noise for you, tap like and subscribe before we crack open ${name}'s cash flow.`,
      },
      {
        stilName: 'conviction-to-numbers',
        beispielSatz: `Now we know what defends ${name}—before we test whether that advantage actually hits the cash statement, hit like and subscribe for calm, filing-first breakdowns without the hype.`,
      },
      {
        stilName: 'earnings-proof-pivot',
        beispielSatz: `Next comes the real stress test: does ${name}'s moat print owner cash? If you value honest equity research like this, hit like and subscribe so you catch the next deep dive.`,
      },
      {
        stilName: 'signal-over-noise',
        beispielSatz: `If having the business model and moat distilled straight from the filings helps you invest clearer, tap like and subscribe—and let's see if ${name}'s cash machine backs it up.`,
      },
    ],
    duel: [
      {
        stilName: 'duel-edge-to-cash',
        beispielSatz: `Winning the moat round is half the battle—before we see whether ${name} or ${rival} actually turns it into free cash, tap like and subscribe for data-driven duels without the noise.`,
      },
      {
        stilName: 'scorecard-pivot',
        beispielSatz: `We just settled who owns the wider edge on paper—if sharp, numbers-first head-to-heads help you compare rivals clearly, hit like and subscribe before we open the cash-flow ledger.`,
      },
      {
        stilName: 'rival-cash-test',
        beispielSatz: `Moats don't pay shareholders—cash does. If this kind of side-by-side filing check saves you hours, subscribe and tap like as we put ${name} and ${rival}'s margins under the microscope.`,
      },
      {
        stilName: 'discipline-bridge',
        beispielSatz: `Before the growth and cash-conversion numbers separate ${name} from ${rival}, hit like and subscribe so our next institutional stock duel lands right in your feed.`,
      },
    ],
    earnings: [
      {
        stilName: 'kpi-to-forensic-bridge',
        beispielSatz: `Before we stress-test ${name}'s margins and cash flow, tap like and subscribe for calm, filing-backed earnings decoders.`,
      },
      {
        stilName: 'post-print-edge',
        beispielSatz: `Headlines move the stock for an hour; cash flow moves it for years—hit like and subscribe before we audit ${name}'s margins.`,
      },
      {
        stilName: 'no-hype-earnings',
        beispielSatz: `If straight-from-the-filings breakdowns save you hours on earnings night, tap like and subscribe as we test ${name}'s cash flow.`,
      },
      {
        stilName: 'forensic-pivot',
        beispielSatz: `Those KPIs are half the story—hit like and subscribe for clear quarterly analysis, and let's inspect ${name}'s margins next.`,
      },
    ],
  }

  const liste = varianten[opts.modus]
  const pick = liste[h % liste.length]!

  const zielKapitelBeschreibung =
    opts.modus === 'longform'
      ? `the end of Chapter 3 (Economic Moat verdict) seamlessly pivoting into Chapter 4 (The Cash Machine)`
      : opts.modus === 'duel'
        ? `the end of Chapter 3 (Head-to-Head Moat reveal) seamlessly pivoting into Chapter 4 (Growth, Margins & Cash Machine)`
        : `the end of Chapter 2 (Focus KPIs & Demand durability) seamlessly pivoting into Chapter 3 (Margins, Cash Flow & Forensic Check)`

  const wordRange = opts.modus === 'earnings' ? '12–20 words' : '18–28 words'
  const promptAnweisung = [
    `SEAMLESS MID-ROLL LIKE & SUBSCRIBE BRIDGE (REQUIRED AT ${zielKapitelBeschreibung.toUpperCase()}):`,
    `- Close this chapter with ONE crisp, earned, value-first transition sentence (${wordRange}) that connects the verdict you just delivered directly to the next chapter's proof test and naturally includes "like and subscribe" (e.g. "tap like and subscribe", "hit like and subscribe", or "subscribe and tap like").`,
    `- STYLE ANGLE ("${pick.stilName}") — write fresh wording tailored to ${opts.modus === 'duel' ? `${name} vs. ${rival}` : name} (DO NOT copy verbatim from another video):`,
    `  Inspiration: "${pick.beispielSatz}"`,
    `- STRICT BANS: NEVER say "If you liked this video so far", "Please like and subscribe", "Don't forget to subscribe", "Smash that like button", "Notification bell", or "Comment below". Keep the tone calm, confident, and institutional — like an analyst turning the page to the cash-flow statement.`,
  ].join('\n')

  return {
    stilName: pick.stilName,
    beispielSatz: pick.beispielSatz,
    nextChapterLabel,
    promptAnweisung,
  }
}

export type AboWordTimingLike = {
  text?: string
  word?: string
  startMs: number
  endMs: number
}

/**
 * Findet den exakten Frame für die Like-&-Subscribe-Animation synchron zum gesprochenen Übergangssatz.
 * Funktioniert sowohl mit echten ElevenLabs-Word-Timestamps (inkl. `tempo`-Skalierung) als auch im
 * Draft-Modus ohne Audio (proportionale Satzposition).
 */
export function findeAboUebergangFrame(opts: {
  scriptText: string
  wordTimings?: readonly AboWordTimingLike[]
  chapterFrom: number
  chapterDurationInFrames: number
  fps: number
  tempo?: number
  minFrames?: number
  maxFrames?: number
  leadInFrames?: number
}): { from: number; durationInFrames: number; matched: true } | null {
  const {
    scriptText,
    wordTimings = [],
    chapterFrom,
    chapterDurationInFrames,
    fps,
    tempo = 1,
    minFrames = 150,
    maxFrames = 185,
    leadInFrames = 15,
  } = opts

  if (!scriptText || !enthaeltAboAufruf(scriptText) || chapterDurationInFrames < 90) {
    return null
  }

  const safeTempo = tempo > 0 && Number.isFinite(tempo) ? tempo : 1
  const sentences = scriptText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)

  let matchedSentenceIdx = -1
  for (let i = sentences.length - 1; i >= 0; i--) {
    if (enthaeltAboAufruf(sentences[i]!)) {
      matchedSentenceIdx = i
      break
    }
  }
  if (matchedSentenceIdx < 0) return null

  const targetSentence = sentences[matchedSentenceIdx]!
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const sentStartChar = Math.max(0, scriptText.lastIndexOf(targetSentence))
  const charFrac = Math.max(0, Math.min(0.95, sentStartChar / Math.max(1, scriptText.length)))
  const effectiveMaxDur = Math.min(maxFrames, chapterDurationInFrames)
  const effectiveMinDur = Math.min(minFrames, effectiveMaxDur)

  const msToLocalFrame = (ms: number) => Math.max(0, Math.round((ms / safeTempo / 1000) * fps))

  let localStart: number | null = null
  let localEnd: number | null = null

  if (wordTimings.length >= 4) {
    const startFloor = Math.floor(wordTimings.length * 0.45)
    let hitIdx = -1
    for (let i = wordTimings.length - 1; i >= startFloor; i--) {
      const w = norm(wordTimings[i]!.text ?? wordTimings[i]!.word ?? '')
      if (w === 'subscribe' || w === 'subscribed') {
        hitIdx = i
        break
      }
    }
    if (hitIdx < 0) {
      for (let i = wordTimings.length - 1; i >= 0; i--) {
        const w = norm(wordTimings[i]!.text ?? wordTimings[i]!.word ?? '')
        if (w === 'subscribe' || w === 'subscribed') {
          hitIdx = i
          break
        }
      }
    }

    if (hitIdx >= 0) {
      // Suche rückwärts nach "like" / "tap" / "hit" im selben CTA-Ausschnitt
      let cueIdx = hitIdx
      for (let k = hitIdx - 1; k >= Math.max(0, hitIdx - 5); k--) {
        const wk = norm(wordTimings[k]!.text ?? wordTimings[k]!.word ?? '')
        if (wk === 'like' || wk === 'tap' || wk === 'hit' || wk === 'click') {
          cueIdx = k
        }
      }
      const cueStart = msToLocalFrame(wordTimings[cueIdx]!.startMs)
      localStart = Math.max(0, cueStart - leadInFrames)

      // Suche Satzende nach `hitIdx` (für harmonische Haltezeit)
      let sentEndIdx = Math.min(wordTimings.length - 1, hitIdx + 6)
      for (let k = hitIdx; k < Math.min(wordTimings.length, hitIdx + 16); k++) {
        const raw = (wordTimings[k]!.text ?? wordTimings[k]!.word ?? '').trim()
        if (/[.!?]$/.test(raw)) {
          sentEndIdx = k
          break
        }
      }
      localEnd = msToLocalFrame(wordTimings[sentEndIdx]!.endMs) + 18
    }
  }

  if (localStart == null) {
    // Fallback ohne Audio / ohne passendes Wort-Token: Position innerhalb des Satzes
    const approxCueInSentence = Math.max(
      0,
      targetSentence.toLowerCase().search(/\b(?:tap|hit|click|like|subscribe)\b/),
    )
    const totalCharOffset = sentStartChar + approxCueInSentence
    const frac = Math.max(0, Math.min(0.95, totalCharOffset / Math.max(1, scriptText.length)))
    localStart = Math.max(0, Math.round(frac * chapterDurationInFrames) - leadInFrames)
    localEnd = localStart + effectiveMinDur
  }

  const rawDur = (localEnd ?? localStart + effectiveMinDur) - localStart
  const durationInFrames = Math.max(effectiveMinDur, Math.min(effectiveMaxDur, rawDur))
  const clampedLocalStart = Math.max(
    0,
    Math.min(chapterDurationInFrames - durationInFrames, localStart),
  )

  // Vermeide Start vor Kapitel-Anfang; bei extrem kurzem Kapitel sanft auf charFrac einpendeln
  const finalLocalStart = Number.isFinite(clampedLocalStart)
    ? clampedLocalStart
    : Math.max(0, Math.min(chapterDurationInFrames - durationInFrames, Math.round(charFrac * chapterDurationInFrames)))

  return {
    from: chapterFrom + finalLocalStart,
    durationInFrames,
    matched: true,
  }
}
