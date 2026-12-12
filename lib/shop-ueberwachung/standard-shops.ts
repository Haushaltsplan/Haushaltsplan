/** Vordefinierte Ski- & Outdoor-Shops für die Shopüberwachung (dedupliziert). */

export type StandardShopVorlage = {
  slug: string
  name: string
  url: string
  sortierung: number
}

export const STANDARD_SHOPS: readonly StandardShopVorlage[] = [
  { slug: 'xspo', name: 'XSPO', url: 'https://www.xspo.de/', sortierung: 1 },
  { slug: 'sport-conrad', name: 'Sport Conrad', url: 'https://www.sport-conrad.com/', sortierung: 2 },
  { slug: 'sport-bittl', name: 'Sport Bittl', url: 'https://www.sport-bittl.com/', sortierung: 3 },
  { slug: 'snowinn', name: 'SnowInn', url: 'https://www.tradeinn.com/snowinn/de', sortierung: 4 },
  { slug: 'ekosport', name: 'Ekosport', url: 'https://www.ekosport.de/', sortierung: 5 },
  { slug: 'sport-schuster', name: 'Sport Schuster', url: 'https://www.sport-schuster.de/', sortierung: 6 },
  { slug: 'skitreff', name: 'Skitreff', url: 'https://www.skitreff.de/', sortierung: 7 },
  { slug: 'bergzeit', name: 'Bergzeit', url: 'https://www.bergzeit.de/', sortierung: 8 },
  { slug: 'sportfits', name: 'Sportfits', url: 'https://www.sportfits.de/', sortierung: 9 },
] as const
