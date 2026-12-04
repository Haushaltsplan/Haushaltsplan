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
  finanzdienstleistungen: 'Financial Services',
  gesundheitswesen: 'Healthcare',
  industrials: 'Industrials',
  industrie: 'Industrials',
  grundstoffe: 'Basic Materials',
  energie: 'Energy',
  versorgungsunternehmen: 'Utilities',
  immobilien: 'Real Estate',
  kommunikation: 'Communication Services',
  'kommunikationsdienste': 'Communication Services',
}

const BRANCHE_EN: Record<string, string> = {
  halbleiter: 'Semiconductors',
  'halbleiterausrüstung': 'Semiconductor Equipment',
  'halbleiterausruestung': 'Semiconductor Equipment',
  software: 'Software',
  'anwendungssoftware': 'Application Software',
  'infrastruktursoftware': 'Infrastructure Software',
  'verbraucherelektronik': 'Consumer Electronics',
  biotechnologie: 'Biotechnology',
  'arzneimittelhersteller': 'Drug Manufacturers',
  banken: 'Banks',
  'kapitalmärkte': 'Capital Markets',
  'kapitalmaerkte': 'Capital Markets',
  versicherung: 'Insurance',
  einzelhandel: 'Retail',
  'interneteinzelhandel': 'Internet Retail',
  'autohersteller': 'Auto Manufacturers',
  luftfahrt: 'Aerospace & Defense',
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
  'medizinische geräte': 'Medical Devices',
  'medizinische geraete': 'Medical Devices',
  'spezialchemikalien': 'Specialty Chemicals',
  baustoffe: 'Building Materials',
  'elektronische komponenten': 'Electronic Components',
  'halbleiterausrüstung & materialien': 'Semiconductor Equipment & Materials',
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
