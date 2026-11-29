/** YouTube-Kommentar-Co-Pilot: Typen für API und Oberfläche. */

export type KommentarStatusSichtbar = 'offen' | 'kommentiert' | 'ignoriert'

export type KommentarEntwuerfe = {
  moat_insight: string
  risk_counterpoint: string
  concise_takeaway: string
}

export type KommentarKanal = {
  id: string
  handle: string
  channelId: string | null
  playlistId: string | null
  kanalName: string | null
  initialSyncAm: string | null
  letzterFehler: string | null
}

export type KommentarVideo = {
  id: string
  videoId: string
  kanalName: string | null
  titel: string
  veroeffentlichtAm: string | null
  status: KommentarStatusSichtbar
  quelle: 'transkript' | 'rss' | null
  entwuerfe: KommentarEntwuerfe | null
  fehler: string | null
  url: string
}

export type KommentarAnsicht = {
  kanaele: KommentarKanal[]
  videos: KommentarVideo[]
  gesehenAnzahl: number
}

export type KommentarHinweis = {
  videoId: string
  titel: string
  kanalName: string
}

export type SyncBericht = {
  ok: true
  gesehen: number
  analysiert: number
  fehlgeschlagen: number
  uebrig: number
  hinweise: string[]
  neue: KommentarHinweis[]
}
