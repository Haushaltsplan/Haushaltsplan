/**
 * Breites globales Markt-Aktien-Universum für die vidIQ Growth Engine.
 * Bewusst ohne `server-only` und 100 % unabhängig vom Nachkauf-Radar / Depot.
 */

export interface MarketStockEntry {
  ticker: string
  name: string
  aliases: string[]
  sector: string
}

/**
 * Kuratiertes Universum (~95 hochvolumige US- & internationale Qualitäts-/Trend-Aktien)
 * über alle stark gesuchten YouTube-Finanzsektoren.
 *
 * Wichtig für `aliases`: Nur eindeutige Firmen-/Markennamen verwenden, KEINE mehrdeutigen
 * englischen Alltagswörter (wie "now", "block", "target", "meta", "elf", "on", "all").
 */
export const MARKET_STOCK_CATALOG: MarketStockEntry[] = [
  // AI & Semiconductors
  { ticker: 'NVDA', name: 'NVIDIA', aliases: ['nvidia'], sector: 'Semiconductors' },
  { ticker: 'AMD', name: 'AMD', aliases: ['advanced micro devices'], sector: 'Semiconductors' },
  { ticker: 'AVGO', name: 'Broadcom', aliases: ['broadcom'], sector: 'Semiconductors' },
  { ticker: 'TSM', name: 'TSMC', aliases: ['tsmc', 'taiwan semiconductor'], sector: 'Semiconductors' },
  { ticker: 'ASML', name: 'ASML', aliases: ['asml'], sector: 'Semiconductors' },
  { ticker: 'INTC', name: 'Intel', aliases: ['intel'], sector: 'Semiconductors' },
  { ticker: 'MU', name: 'Micron Technology', aliases: ['micron'], sector: 'Semiconductors' },
  { ticker: 'ARM', name: 'Arm Holdings', aliases: ['arm holdings'], sector: 'Semiconductors' },
  { ticker: 'SMCI', name: 'Super Micro Computer', aliases: ['super micro', 'supermicro'], sector: 'Semiconductors' },
  { ticker: 'QCOM', name: 'Qualcomm', aliases: ['qualcomm'], sector: 'Semiconductors' },
  { ticker: 'AMAT', name: 'Applied Materials', aliases: ['applied materials'], sector: 'Semiconductors' },
  { ticker: 'MRVL', name: 'Marvell Technology', aliases: ['marvell'], sector: 'Semiconductors' },
  { ticker: 'NBIS', name: 'Nebius Group', aliases: ['nebius'], sector: 'AI Infrastructure' },

  // Big Tech, Cloud & AI Software
  { ticker: 'MSFT', name: 'Microsoft', aliases: ['microsoft'], sector: 'Big Tech' },
  { ticker: 'AAPL', name: 'Apple', aliases: ['apple'], sector: 'Big Tech' },
  { ticker: 'GOOGL', name: 'Alphabet', aliases: ['alphabet', 'google'], sector: 'Big Tech' },
  { ticker: 'AMZN', name: 'Amazon', aliases: ['amazon'], sector: 'Big Tech' },
  { ticker: 'META', name: 'Meta Platforms', aliases: ['meta platforms', 'facebook'], sector: 'Big Tech' },
  { ticker: 'ORCL', name: 'Oracle', aliases: ['oracle'], sector: 'Cloud Software' },
  { ticker: 'PLTR', name: 'Palantir', aliases: ['palantir'], sector: 'AI Software' },
  { ticker: 'CRM', name: 'Salesforce', aliases: ['salesforce'], sector: 'Cloud Software' },
  { ticker: 'NOW', name: 'ServiceNow', aliases: ['servicenow'], sector: 'Cloud Software' },
  { ticker: 'SNOW', name: 'Snowflake', aliases: ['snowflake'], sector: 'Cloud Software' },
  { ticker: 'DDOG', name: 'Datadog', aliases: ['datadog'], sector: 'Cloud Software' },
  { ticker: 'NET', name: 'Cloudflare', aliases: ['cloudflare'], sector: 'Cybersecurity' },
  { ticker: 'CRWD', name: 'CrowdStrike', aliases: ['crowdstrike'], sector: 'Cybersecurity' },
  { ticker: 'PANW', name: 'Palo Alto Networks', aliases: ['palo alto networks', 'palo alto'], sector: 'Cybersecurity' },
  { ticker: 'ADBE', name: 'Adobe', aliases: ['adobe'], sector: 'Cloud Software' },
  { ticker: 'INTU', name: 'Intuit', aliases: ['intuit'], sector: 'Cloud Software' },
  { ticker: 'APP', name: 'AppLovin', aliases: ['applovin'], sector: 'AI Software' },
  { ticker: 'RDDT', name: 'Reddit', aliases: ['reddit stock'], sector: 'Internet' },
  { ticker: 'DUOL', name: 'Duolingo', aliases: ['duolingo'], sector: 'Consumer Tech' },
  { ticker: 'SHOP', name: 'Shopify', aliases: ['shopify'], sector: 'E-Commerce' },
  { ticker: 'UBER', name: 'Uber', aliases: ['uber'], sector: 'Mobility' },
  { ticker: 'ABNB', name: 'Airbnb', aliases: ['airbnb'], sector: 'Travel' },
  { ticker: 'NFLX', name: 'Netflix', aliases: ['netflix'], sector: 'Streaming' },
  { ticker: 'SPOT', name: 'Spotify', aliases: ['spotify'], sector: 'Streaming' },
  { ticker: 'DIS', name: 'Disney', aliases: ['disney'], sector: 'Media' },
  { ticker: 'IBM', name: 'IBM', aliases: ['ibm'], sector: 'Cloud Software' },
  { ticker: 'SAP', name: 'SAP', aliases: ['sap se'], sector: 'Cloud Software' },

  // Fintech, Payments, Crypto-Adjacent & Financials
  { ticker: 'SOFI', name: 'SoFi Technologies', aliases: ['sofi'], sector: 'Fintech' },
  { ticker: 'HOOD', name: 'Robinhood', aliases: ['robinhood'], sector: 'Fintech' },
  { ticker: 'COIN', name: 'Coinbase', aliases: ['coinbase'], sector: 'Crypto' },
  { ticker: 'MSTR', name: 'MicroStrategy', aliases: ['microstrategy', 'strategy inc'], sector: 'Crypto' },
  { ticker: 'PYPL', name: 'PayPal', aliases: ['paypal'], sector: 'Fintech' },
  { ticker: 'XYZ', name: 'Block Inc.', aliases: ['square inc', 'cash app'], sector: 'Fintech' },
  { ticker: 'V', name: 'Visa', aliases: ['visa', 'visa stock', 'visa inc'], sector: 'Payments' },
  { ticker: 'MA', name: 'Mastercard', aliases: ['mastercard'], sector: 'Payments' },
  { ticker: 'NU', name: 'Nu Holdings', aliases: ['nubank', 'nu holdings'], sector: 'Fintech' },
  { ticker: 'MELI', name: 'MercadoLibre', aliases: ['mercadolibre', 'mercado libre'], sector: 'E-Commerce' },
  { ticker: 'ADYEN', name: 'Adyen', aliases: ['adyen'], sector: 'Payments' },
  { ticker: 'SPGI', name: 'S&P Global', aliases: ['s&p global'], sector: 'Financials' },
  { ticker: 'MCO', name: 'Moody\'s', aliases: ['moody\'s', 'moodys'], sector: 'Financials' },
  { ticker: 'JPM', name: 'JPMorgan Chase', aliases: ['jpmorgan', 'jp morgan'], sector: 'Financials' },
  { ticker: 'BAC', name: 'Bank of America', aliases: ['bank of america'], sector: 'Financials' },
  { ticker: 'GS', name: 'Goldman Sachs', aliases: ['goldman sachs'], sector: 'Financials' },
  { ticker: 'BRK.B', name: 'Berkshire Hathaway', aliases: ['berkshire hathaway', 'berkshire'], sector: 'Financials' },
  { ticker: 'BLK', name: 'BlackRock', aliases: ['blackrock'], sector: 'Financials' },
  { ticker: 'AXP', name: 'American Express', aliases: ['american express'], sector: 'Payments' },

  // EV, Space, Defense, Energy & Quantum
  { ticker: 'TSLA', name: 'Tesla', aliases: ['tesla'], sector: 'EV & Robotics' },
  { ticker: 'RKLB', name: 'Rocket Lab', aliases: ['rocket lab'], sector: 'Space' },
  { ticker: 'ASTS', name: 'AST SpaceMobile', aliases: ['ast spacemobile', 'spacemobile'], sector: 'Space' },
  { ticker: 'OKLO', name: 'Oklo', aliases: ['oklo'], sector: 'Nuclear Energy' },
  { ticker: 'VST', name: 'Vistra', aliases: ['vistra'], sector: 'Energy' },
  { ticker: 'CEG', name: 'Constellation Energy', aliases: ['constellation energy'], sector: 'Nuclear Energy' },
  { ticker: 'GEV', name: 'GE Vernova', aliases: ['ge vernova'], sector: 'Energy' },
  { ticker: 'LMT', name: 'Lockheed Martin', aliases: ['lockheed martin', 'lockheed'], sector: 'Defense' },
  { ticker: 'RHM.DE', name: 'Rheinmetall', aliases: ['rheinmetall'], sector: 'Defense' },
  { ticker: 'IONQ', name: 'IonQ', aliases: ['ionq'], sector: 'Quantum' },
  { ticker: 'RGTI', name: 'Rigetti Computing', aliases: ['rigetti'], sector: 'Quantum' },
  { ticker: 'RIVN', name: 'Rivian', aliases: ['rivian'], sector: 'EV & Robotics' },
  { ticker: 'BYDDY', name: 'BYD', aliases: ['byd stock', 'byd auto'], sector: 'EV & Robotics' },

  // Healthcare, Consumer & Luxury
  { ticker: 'LLY', name: 'Eli Lilly', aliases: ['eli lilly'], sector: 'Healthcare' },
  { ticker: 'NVO', name: 'Novo Nordisk', aliases: ['novo nordisk'], sector: 'Healthcare' },
  { ticker: 'HIMS', name: 'Hims & Hers', aliases: ['hims & hers', 'hims'], sector: 'Healthcare' },
  { ticker: 'UNH', name: 'UnitedHealth', aliases: ['unitedhealth', 'united health'], sector: 'Healthcare' },
  { ticker: 'TMO', name: 'Thermo Fisher', aliases: ['thermo fisher'], sector: 'Healthcare' },
  { ticker: 'ISRG', name: 'Intuitive Surgical', aliases: ['intuitive surgical'], sector: 'Healthcare' },
  { ticker: 'COST', name: 'Costco', aliases: ['costco'], sector: 'Retail' },
  { ticker: 'WMT', name: 'Walmart', aliases: ['walmart'], sector: 'Retail' },
  { ticker: 'TGT', name: 'Target', aliases: ['target stock'], sector: 'Retail' },
  { ticker: 'HD', name: 'Home Depot', aliases: ['home depot'], sector: 'Retail' },
  { ticker: 'NKE', name: 'Nike', aliases: ['nike'], sector: 'Consumer' },
  { ticker: 'LULU', name: 'Lululemon', aliases: ['lululemon'], sector: 'Consumer' },
  { ticker: 'SBUX', name: 'Starbucks', aliases: ['starbucks'], sector: 'Consumer' },
  { ticker: 'MCD', name: 'McDonald\'s', aliases: ['mcdonald\'s', 'mcdonalds'], sector: 'Consumer' },
  { ticker: 'KO', name: 'Coca-Cola', aliases: ['coca-cola', 'coca cola'], sector: 'Consumer' },
  { ticker: 'PEP', name: 'PepsiCo', aliases: ['pepsico', 'pepsi'], sector: 'Consumer' },
  { ticker: 'PG', name: 'Procter & Gamble', aliases: ['procter & gamble', 'procter and gamble'], sector: 'Consumer' },
  { ticker: 'CELH', name: 'Celsius Holdings', aliases: ['celsius holdings', 'celsius stock'], sector: 'Consumer' },
  { ticker: 'ELF', name: 'e.l.f. Beauty', aliases: ['elf beauty', 'e.l.f. beauty'], sector: 'Consumer' },
  { ticker: 'CMG', name: 'Chipotle', aliases: ['chipotle'], sector: 'Consumer' },
  { ticker: 'CAVA', name: 'CAVA Group', aliases: ['cava group', 'cava stock'], sector: 'Consumer' },
  { ticker: 'MC.PA', name: 'LVMH', aliases: ['lvmh'], sector: 'Luxury' },
  { ticker: 'RMS.PA', name: 'Hermès', aliases: ['hermes', 'hermès'], sector: 'Luxury' },
  { ticker: 'RACE', name: 'Ferrari', aliases: ['ferrari'], sector: 'Luxury' },
]

export const DEFAULT_EARNINGS_CORE_TICKERS: string[] = [
  'NVDA', 'MSFT', 'AAPL', 'AMZN', 'GOOGL',
  'META', 'TSLA', 'AMD', 'ASML', 'TSM',
  'AVGO', 'NFLX', 'PLTR', 'COST', 'V',
]

export const DEFAULT_HIGH_INTEREST_FALLBACK_TICKERS: string[] = [
  'NVDA', 'PLTR', 'TSLA', 'AMD', 'SOFI', 'MSFT',
  'AMZN', 'META', 'GOOGL', 'NFLX', 'HOOD', 'ASML',
]

export const MARKET_RIVAL_PAIRS: Array<[string, string, string]> = [
  ['NVDA', 'AMD', 'AI GPU & Data Center Showdown'],
  ['NVDA', 'AVGO', 'AI Semiconductor Leaders'],
  ['PLTR', 'SNOW', 'AI Data & Software Platforms'],
  ['SOFI', 'HOOD', 'Next-Gen Fintech Battle'],
  ['TSLA', 'BYDDY', 'Global EV Titans'],
  ['MSFT', 'GOOGL', 'Big Tech Cloud & AI Compounders'],
  ['AMZN', 'MELI', 'E-Commerce & Cloud Empires'],
  ['META', 'GOOGL', 'Digital Advertising Giants'],
  ['ASML', 'TSM', 'Semiconductor Bottleneck Titans'],
  ['NVO', 'LLY', 'GLP-1 Healthcare Leaders'],
  ['COST', 'WMT', 'Warehouse & Retail Moat Showdown'],
  ['V', 'MA', 'Global Payment Duopoly'],
  ['CRWD', 'PANW', 'Cybersecurity Platform Leaders'],
  ['NFLX', 'DIS', 'Streaming Wars Showdown'],
  ['UBER', 'ABNB', 'Marketplace Platform Compounders'],
  ['COIN', 'HOOD', 'Retail Trading & Crypto Gateways'],
  ['AMD', 'INTC', 'CPU & Foundry Turnaround Battle'],
  ['RKLB', 'ASTS', 'New Space Breakout Stocks'],
  ['SPGI', 'MCO', 'Credit Rating Duopoly'],
  ['AAPL', 'MSFT', 'Mega-Cap Quality Showdown'],
]

const BY_EXACT = new Map<string, MarketStockEntry>()
const BY_BASE = new Map<string, MarketStockEntry>()

for (const entry of MARKET_STOCK_CATALOG) {
  const exact = entry.ticker.toUpperCase()
  const base = exact.split('.')[0]
  BY_EXACT.set(exact, entry)
  if (!BY_BASE.has(base)) BY_BASE.set(base, entry)
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function alleMarktTicker(): string[] {
  const out = new Set<string>()
  for (const e of MARKET_STOCK_CATALOG) {
    out.add(e.ticker.split('.')[0].toUpperCase())
  }
  return [...out]
}

export function findeMarktAktie(ticker: string): MarketStockEntry | null {
  const norm = ticker.trim().toUpperCase()
  if (!norm) return null
  return BY_EXACT.get(norm) ?? BY_BASE.get(norm.split('.')[0]) ?? null
}

/**
 * Erkennt Markt-Ticker anhand eindeutiger Firmennamen/Aliase im Text.
 * Gibt Basis-Ticker (ohne `.DE`/`.PA`) zurück, z. B. `['PLTR', 'RKLB']`.
 */
export function erkenneMarktTickerUeberFirmennamen(text: string): string[] {
  if (!text) return []
  const lower = text.toLowerCase()
  const found: string[] = []
  const seen = new Set<string>()

  for (const entry of MARKET_STOCK_CATALOG) {
    const base = entry.ticker.split('.')[0].toUpperCase()
    if (seen.has(base)) continue
    for (const alias of entry.aliases) {
      const a = alias.trim().toLowerCase()
      if (a.length < 3) continue
      const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(a)}(?![a-z0-9])`, 'i')
      if (re.test(lower)) {
        seen.add(base)
        found.push(base)
        break
      }
    }
  }
  return found
}
