/**
 * Browser-sichere Display-Text-Bereinigung (ohne Node-APIs wie `node:crypto`).
 * Entfernt ALLE `[...]`-Audio-Tags und `<...>`-SSML-Tags restlos für Remotion,
 * Studio-Vorschau, Captions, Untertitel & Prüfer.
 */
import { entferneSsmlTags } from '@/lib/youtube/elevenlabs-modell'
import { bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'

export function bereinigeDisplayText(raw: string): string {
  if (!raw) return ''
  const ohneSsml = entferneSsmlTags(raw)
  const ohneTags = ohneSsml.replace(/\[[^\]]{1,48}\]/g, ' ')
  return bereinigeDoppelteArtikel(
    ohneTags
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/([—–])\s+([,.;:!?])/g, '$2')
      .replace(/\s{2,}/g, ' ')
      .trim(),
  )
}
