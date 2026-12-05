/** Reine Typen für den autonomen YouTube-Wochenplan-Agenten und seine QA-Berichte. */
import type { LongformAbschnittId } from '@/lib/youtube/longform/longform-types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

export type AgentVideoTyp = 'longform' | 'short'

export type AgentAuftragStatus =
  | 'wartend'
  | 'laeuft'
  | 'qa_warnung'
  | 'qa_fehler'
  | 'fertig'
  | 'fehler'

export type AgentQaZeitpunkt = {
  id: string
  label: string
  sekunden: number
  frame: number
  kapitelId?: LongformAbschnittId
  szene?: string
  erwarteterText: string
}

export type AgentStilleLuecke = {
  startSek: number
  endSek: number
  dauerSek: number
}

export type AgentAudioMessung = {
  dauerSek: number
  hatVideo: boolean
  hatAudio: boolean
  meanVolumeDb: number | null
  maxVolumeDb: number | null
  stilleLuecken: AgentStilleLuecke[]
}

export type AgentAudioQaBericht = {
  ok: boolean
  messung: AgentAudioMessung
  kritischeFehler: string[]
  warnungen: string[]
}

export type AgentVisionBefund = {
  frameId: string
  label: string
  sekunden: number
  status: 'ok' | 'warnung' | 'fehler'
  beschreibung: string
  problemtyp:
    | 'kein'
    | 'ueberlappung'
    | 'abgeschnitten'
    | 'leerer_frame'
    | 'doppeltes_label'
    | 'zahlen_widerspruch'
    | 'sonstiges'
}

export type AgentVisionQaBericht = {
  ok: boolean
  uebersprungen?: boolean
  gepruefteFrames: number
  score: number
  kritischeAnzahl: number
  warnungenAnzahl: number
  zusammenfassung: string
  befunde: AgentVisionBefund[]
}

export type AgentContentQaBericht = {
  ok: boolean
  kritischeFehler: string[]
  warnungen: string[]
}

export type AgentQaBericht = {
  gesamtStatus: 'PASS' | 'WARN' | 'FAIL'
  uploadErlaubt: boolean
  geprueftAm: string
  datenStand: string
  content: AgentContentQaBericht
  audio: AgentAudioQaBericht
  vision: AgentVisionQaBericht
}

export type AgentAuftrag = {
  id: string
  woche: string | null
  geplantFuer: string
  typ: AgentVideoTyp
  ticker: string
  isin: string | null
  firmenname: string | null
  thema: string
  privacy: YoutubePrivacy
  status: AgentAuftragStatus
  schritt: string
  fortschritt: number
  projektId: string | null
  youtubeVideoId: string | null
  youtubeUrl: string | null
  studioUrl: string | null
  qaBericht: AgentQaBericht | null
  fehler: string | null
  erstelltAm: string
  aktualisiertAm: string
  gestartetAm: string | null
  beendetAm: string | null
}

export type WochenplanEingabeEintrag = {
  geplantFuer: string
  typ: AgentVideoTyp
  ticker: string
  thema: string
}
