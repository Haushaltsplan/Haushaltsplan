/**
 * Englisch fürs Video: Sektor/Branche und typische DE-Labels aus dem Export,
 * plus grober Leak-Check für gesprochenen Text.
 * On-Screen-Labels werden übersetzt — nie als Deutsch stehen lassen.
 */

const SEKTOR_EN: Record<string, string> = {
  technologie: 'Technology',
  'basiskonsumgüter': 'Consumer Defensive',
  basiskonsumgueter: 'Consumer Defensive',
  'nicht-basiskonsumgüter': 'Consumer Cyclical',
  'nicht-basiskonsumgueter': 'Consumer Cyclical',
  'nicht-zyklische konsumgüter': 'Consumer Defensive',
  'nicht-zyklische konsumgueter': 'Consumer Defensive',
  'zyklische konsumgüter': 'Consumer Cyclical',
  'zyklische konsumgueter': 'Consumer Cyclical',
  'verbrauchsgüter': 'Consumer Goods',
  verbrauchsgueter: 'Consumer Goods',
  finanzdienstleistungen: 'Financial Services',
  finanzen: 'Financial Services',
  gesundheitswesen: 'Healthcare',
  gesundheitsversorgung: 'Healthcare',
  industrials: 'Industrials',
  industrie: 'Industrials',
  grundstoffe: 'Basic Materials',
  rohstoffe: 'Basic Materials',
  energie: 'Energy',
  versorgungsunternehmen: 'Utilities',
  versorger: 'Utilities',
  immobilien: 'Real Estate',
  'telekommunikation & medien': 'Communication Services',
  'telekommunikation und medien': 'Communication Services',
  telekommunikation: 'Communication Services',
  kommunikation: 'Communication Services',
  'kommunikationsdienste': 'Communication Services',
}

const BRANCHE_EN: Record<string, string> = {
  halbleiter: 'Semiconductors',
  'halbleiterausrüstung & -materialien': 'Semiconductor Equipment & Materials',
  'halbleiterausruestung & -materialien': 'Semiconductor Equipment & Materials',
  'halbleiterausrüstung & materialien': 'Semiconductor Equipment & Materials',
  'halbleiterausrüstung': 'Semiconductor Equipment',
  'halbleiterausruestung': 'Semiconductor Equipment',
  software: 'Software',
  'anwendungssoftware': 'Application Software',
  'infrastruktursoftware': 'Infrastructure Software',
  'computer-hardware': 'Computer Hardware',
  'internetinhalte & informationen': 'Internet Content & Information',
  'internetinhalte und informationen': 'Internet Content & Information',
  'verbraucherelektronik': 'Consumer Electronics',
  'unterhaltungselektronik': 'Consumer Electronics',
  unterhaltung: 'Entertainment',
  werbeagenturen: 'Advertising Agencies',
  kommunikationstechnik: 'Communication Equipment',
  biotechnologie: 'Biotechnology',
  'arzneimittelhersteller': 'Drug Manufacturers',
  gesundheitsinformationssysteme: 'Health Information Services',
  'medizinische instrumente & verbrauchsmaterial': 'Medical Instruments & Supplies',
  'medizinische instrumente und verbrauchsmaterial': 'Medical Instruments & Supplies',
  medizintechnik: 'Medical Devices',
  'medizinische geräte': 'Medical Devices',
  'medizinische geraete': 'Medical Devices',
  'wissenschaftliche & technische instrumente': 'Scientific & Technical Instruments',
  'wissenschaftliche und technische instrumente': 'Scientific & Technical Instruments',
  banken: 'Banks',
  'kapitalmärkte': 'Capital Markets',
  'kapitalmaerkte': 'Capital Markets',
  versicherung: 'Insurance',
  einzelhandel: 'Retail',
  'online-einzelhandel': 'Internet Retail',
  'spezial-einzelhandel': 'Specialty Retail',
  'interneteinzelhandel': 'Internet Retail',
  discounter: 'Discount Stores',
  'baumarkt & heimwerker': 'Home Improvement Retail',
  'baumarkt und heimwerker': 'Home Improvement Retail',
  freizeit: 'Leisure',
  'luxusgüter': 'Luxury Goods',
  luxusgueter: 'Luxury Goods',
  'haushalts- & körperpflegeprodukte': 'Household & Personal Products',
  'haushalts- & koerperpflegeprodukte': 'Household & Personal Products',
  'haushalts- und körperpflegeprodukte': 'Household & Personal Products',
  'persönliche dienstleistungen': 'Personal Services',
  'persoenliche dienstleistungen': 'Personal Services',
  autohersteller: 'Auto Manufacturers',
  automobilhersteller: 'Auto Manufacturers',
  automobilzulieferer: 'Auto Parts',
  luftfahrt: 'Aerospace & Defense',
  'luft- & raumfahrt / verteidigung': 'Aerospace & Defense',
  'luft- und raumfahrt / verteidigung': 'Aerospace & Defense',
  eisenbahnen: 'Railroads',
  'spedition / lkw-transport': 'Trucking & Logistics',
  abfallwirtschaft: 'Waste Management',
  industriehandel: 'Industrial Distribution',
  'land- & baumaschinen': 'Farm & Heavy Construction Machinery',
  'land- und baumaschinen': 'Farm & Heavy Construction Machinery',
  spezialmaschinenbau: 'Specialty Industrial Machinery',
  unternehmensberatung: 'Consulting Services',
  'öl- & gasförderung': 'Oil & Gas E&P',
  'oel- & gasfoerderung': 'Oil & Gas E&P',
  'öl- und gasförderung': 'Oil & Gas E&P',
  'öl & gas': 'Oil & Gas',
  'oel & gas': 'Oil & Gas',
  'bergbau & metalle': 'Mining & Metals',
  'finanzdaten & börsen': 'Financial Data & Exchanges',
  'finanzdaten & boersen': 'Financial Data & Exchanges',
  'finanzdaten und börsen': 'Financial Data & Exchanges',
  'finanzdaten und boersen': 'Financial Data & Exchanges',
  finanzdaten: 'Financial Data',
  börsen: 'Exchanges',
  boersen: 'Exchanges',
  'asset management': 'Asset Management',
  vermögensverwaltung: 'Asset Management',
  vermoegensverwaltung: 'Asset Management',
  'informationstechnologiedienste': 'Information Technology Services',
  'it-dienstleistungen': 'IT Services',
  zahlungsdienstleister: 'Payment Processors',
  'kreditdienstleistungen': 'Credit Services',
  'diagnostik & forschung': 'Diagnostics & Research',
  'diagnostik und forschung': 'Diagnostics & Research',
  spezialchemie: 'Specialty Chemicals',
  'spezialchemikalien': 'Specialty Chemicals',
  baustoffe: 'Building Materials',
  elektronikkomponenten: 'Electronic Components',
  'elektronische komponenten': 'Electronic Components',
  'elektrotechnik & zubehör': 'Electrical Equipment & Parts',
  'elektrotechnik & zubehoer': 'Electrical Equipment & Parts',
  'elektrotechnik und zubehör': 'Electrical Equipment & Parts',
}

const EXTRA_VIDEO_TERMS_EN: Record<string, string> = {
  fundamentaldaten: 'Fundamentals',
  nachrichten: 'News',
  berichte: 'Filings',
  'geschäftsbericht': 'Annual Report',
  geschaeftsbericht: 'Annual Report',
  quartalsbericht: 'Quarterly Report',
  'überblick': 'Overview',
  ueberblick: 'Overview',
  'übersicht': 'Overview',
  uebersicht: 'Overview',
  sonstige: 'Other',
  gesamt: 'Total',
  quartal: 'Quarter',
  kapitel: 'Chapter',
  rang: 'Rank',
  aktie: 'Stock',
  aktien: 'Stocks',
  unternehmen: 'Company',
  umsatz: 'Revenue',
  gewinn: 'Earnings',
  burggraben: 'Moat',
  bewertung: 'Valuation',
  wachstum: 'Growth',
  risiko: 'Risk',
  risiken: 'Risks',
  fazit: 'Verdict',
  quellen: 'Sources',
  quelle: 'Source',
}

/** Laufzeit-Cache für KI-Übersetzungen (Server) und feste Nachträge. */
const LABEL_CACHE = new Map<string, string>()

/**
 * Deutsche Leak-Wörter (keine EN-Homonyme wie „was“/„die“).
 * Zusätzlich: Umlaute in klingtNachDeutsch.
 */
const DEUTSCH_LEAK =
  /\b(und|nicht|für|fuer|eine|einer|eines|oder|auch|noch|aber|wenn|warum|heute|morgen|gestern|unternehmen|aktie|aktien|umsatz|gewinn|dividende|bewertung|burggraben|kennzahlen|wachstum|risiko|risiken|zusammenfassung|fazit|überblick|ueberblick|jahre|prozent|technologie|halbleiter|geschäftsmodell|geschaeftsmodell|preissetzungsmacht|replikationsbarriere|wechselkosten|marktdichte|börsen|boersen|finanzdaten)\b/i

function normKey(t: string): string {
  return t
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/\s+/g, ' ')
}

function lookupMap(roh: string): string | null {
  const key = roh.trim().toLowerCase()
  const ascii = normKey(roh)
  if (SEKTOR_EN[key]) return SEKTOR_EN[key]!
  if (BRANCHE_EN[key]) return BRANCHE_EN[key]!
  if (SEKTOR_EN[ascii]) return SEKTOR_EN[ascii]!
  if (BRANCHE_EN[ascii]) return BRANCHE_EN[ascii]!
  const cached = LABEL_CACHE.get(key) ?? LABEL_CACHE.get(ascii)
  if (cached) return cached
  return null
}

/** Feste oder gecachte Übersetzung eintragen (z. B. nach KI). */
export function merkeLabelUebersetzung(roh: string, en: string) {
  const t = roh.trim()
  if (!t || !en.trim()) return
  LABEL_CACHE.set(t.toLowerCase(), en.trim())
  LABEL_CACHE.set(normKey(t), en.trim())
}

/**
 * On-Screen-Label → Englisch. Nie Deutsch zurückgeben, wenn eine Map/Cache-Treffer oder
 * ASCII-Englisch vorliegt. Unübersetzter DE-Rest wird best-effort per Teilstring ersetzt;
 * echte Reste müssen vor dem Render per `uebersetzeLabelMitKi` nachgezogen werden.
 */
export function sektorBrancheEnglisch(roh: string | null | undefined): string | null {
  if (!roh?.trim()) return null
  const t = roh.trim()
  const direkt = lookupMap(t)
  if (direkt) return direkt
  // Schon Englisch (nur ASCII-Buchstaben und &/-)
  if (/^[A-Za-z0-9][A-Za-z0-9 &/'’.-]*$/.test(t) && !DEUTSCH_LEAK.test(t) && !/[äöüÄÖÜß]/.test(t)) return t
  // Fallback: bekannte Teilstrings ersetzen (längere Keys zuerst)
  let out = t
  const eintraege = Object.entries({ ...SEKTOR_EN, ...BRANCHE_EN }).sort((a, b) => b[0].length - a[0].length)
  for (const [de, en] of eintraege) {
    out = out.replace(new RegExp(de.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), en)
  }
  // Umlaute in Restwörtern → ASCII-Heuristik für bekannte Reste
  out = out
    .replace(/Finanzdaten/gi, 'Financial Data')
    .replace(/Börsen|Boersen/gi, 'Exchanges')
    .replace(/Vermögensverwaltung|Vermoegensverwaltung/gi, 'Asset Management')
  if (!klingtNachDeutsch(out) && !/[äöüÄÖÜß]/.test(out)) return out
  // Noch Deutsch: Teilstrings aus Cache
  for (const [k, en] of LABEL_CACHE) {
    if (k.length < 3) continue
    out = out.replace(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), en)
  }
  if (!klingtNachDeutsch(out) && !/[äöüÄÖÜß]/.test(out)) return out
  // Letzter Sync-Fallback: lieber übersetzte Teilstücke als Roh-DE — peele DE-Wörter raus die wir kennen
  return out
}

export function industrieZeileEnglisch(sektor: string | null, branche: string | null): string | null {
  const teile = [sektorBrancheEnglisch(sektor), sektorBrancheEnglisch(branche)].filter(Boolean) as string[]
  const clean = teile.filter((t) => !klingtNachDeutsch(t) && !/[äöüÄÖÜß]/.test(t))
  // Wenn einer noch DE wäre, trotzdem den EN-Teil zeigen und DE-Teil nochmal durch Map jagen
  if (clean.length) return clean.join(' · ')
  if (!teile.length) return null
  // Beide noch problematisch: trotzdem zurückgeben nach aggressiver Ersetzung (KI soll vorher gelaufen sein)
  return teile.map((t) => sektorBrancheEnglisch(t) ?? t).join(' · ')
}

/** true, wenn der Text wie Deutsch klingt (Umlaute oder häufige Funktionswörter). */
export function klingtNachDeutsch(text: string): boolean {
  const t = text.trim()
  if (!t) return false
  if (/[äöüÄÖÜß]/.test(t)) return true
  return DEUTSCH_LEAK.test(t)
}

/** Strenger als der Skript-Check: halb übersetzte Moat-Sätze zählen weiter als Deutsch. */
const BILD_DEUTSCH =
  /\b(die|der|das|den|dem|des|ein|eine|einer|eines|ist|sind|wird|werden|für|fuer|mit|von|auf|aus|bei|nach)\b|\b(erfordert|fertigung|investition|fabrik|halbleiter|milliarden|technisch)\w*/i

export function textIstDeutschFuerBild(text: string | null | undefined): boolean {
  const t = text?.trim() ?? ''
  if (!t) return false
  if (klingtNachDeutsch(t)) return true
  if (/^(die|der|das|den|ein|eine)\b/i.test(t)) return true
  return BILD_DEUTSCH.test(t)
}

/** Nur zurückgeben, wenn der Satz wirklich englisch ist. */
export function englischOderLeer(text: string | null | undefined): string | null {
  const t = text?.trim()
  if (!t || textIstDeutschFuerBild(t)) return null
  return t
}

/** Kurzes Label: Map/Cache, sonst Rohtext wenn schon EN. */
export function labelEnglischOderRoh(roh: string | null | undefined): string | null {
  if (!roh?.trim()) return null
  const en = sektorBrancheEnglisch(roh)
  if (en && !klingtNachDeutsch(en) && !/[äöüÄÖÜß]/.test(en)) return en
  if (!klingtNachDeutsch(roh) && !/[äöüÄÖÜß]/.test(roh)) return roh.trim()
  return en ?? roh.trim()
}

/** Segmentnamen, die keine Produkt-/Geo-Labels sind (Jahreszeilen aus Filings). */
export function istMuellSegmentName(name: string): boolean {
  const t = name.trim()
  if (t.length < 2) return true
  if (/^(for the year ended|year ended|für das jahr|fuer das jahr)\b/i.test(t)) return true
  return /^(gesamt|total|sonstige)$/i.test(t)
}

const SORTED_VIDEO_REPLACEMENTS: Array<[RegExp, string]> = Object.entries({
  ...SEKTOR_EN,
  ...BRANCHE_EN,
  ...EXTRA_VIDEO_TERMS_EN,
})
  .sort((a, b) => b[0].length - a[0].length)
  .map(([de, en]) => {
    const escaped = de.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const startsWord = /^[A-Za-z0-9ÄÖÜäöüß]/.test(de)
    const endsWord = /[A-Za-z0-9ÄÖÜäöüß]$/.test(de)
    const pattern = `${startsWord ? '(?<![A-Za-z0-9ÄÖÜäöüß])' : ''}${escaped}${endsWord ? '(?![A-Za-z0-9ÄÖÜäöüß])' : ''}`
    return [new RegExp(pattern, 'gi'), en] as [RegExp, string]
  })

/**
 * Übersetzt deutsche Sektor-/Branchen-/Finanzbegriffe deterministisch ins Englische
 * (auch eingebettet in englischen Sätzen, z. B. "...in Zyklische Konsumgüter").
 * Längste Keys zuerst, damit zusammengesetzte Begriffe sauber bleiben.
 */
export function sanitiereVideoTextEnglisch(
  text: string | null | undefined,
  fallback = '',
): string {
  const raw = text?.trim() ?? ''
  if (!raw) return fallback
  let out = raw
    .replace(/\bGJ\s*(\d{2,4})\b/g, 'FY$1')
    .replace(/\b(\d)\.\s*Quartal\b/gi, 'Q$1')
    .replace(/\bQ([1-4])\s*GJ\s*(\d{2,4})\b/gi, 'Q$1 FY$2')
  for (const [re, en] of SORTED_VIDEO_REPLACEMENTS) {
    out = out.replace(re, en)
  }
  out = out.replace(/\s{2,}/g, ' ').trim()
  return out || fallback
}

/**
 * Strikter Sektor-/Branchen-Übersetzer: garantiert 100 % Englisch.
 * Wenn nach Mapping/Sanitizing noch Deutsch/Umlaute verbleiben, greift `fallback`.
 */
export function sektorEnglischSicher(
  raw: string | null | undefined,
  fallback = 'Global Equity',
): string {
  if (!raw?.trim()) return fallback
  const direct = sektorBrancheEnglisch(raw)
  if (direct && !klingtNachDeutsch(direct) && !/[äöüÄÖÜß]/.test(direct)) {
    return direct
  }
  const sanitized = sanitiereVideoTextEnglisch(raw, '')
  if (sanitized && !klingtNachDeutsch(sanitized) && !/[äöüÄÖÜß]/.test(sanitized)) {
    return sanitized
  }
  return fallback
}
