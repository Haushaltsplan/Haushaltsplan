/**
 * Browser-sichere Display-Text-Bereinigung & ElevenLabs-v4 Audio-Tag-Whitelist
 * (ohne Node-APIs wie `node:crypto`).
 * Entfernt ALLE `[...]`-Audio-Tags und `<...>`-SSML-Tags restlos für Remotion,
 * Studio-Vorschau, Captions, Untertitel & Prüfer.
 */
import { entferneSsmlTags } from '@/lib/youtube/elevenlabs-modell'
import { bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'

/** Verbindliche Whitelist erlaubter ElevenLabs-v4-Inline-Audio-Tags (seriöse Finance-Moderation). */
export const ELEVENLABS_V4_AUDIO_TAGS = [
  'curious',
  'serious',
  'leaning in',
  'calm, measured',
  'pause',
] as const

export type ElevenLabsV4AudioTag = (typeof ELEVENLABS_V4_AUDIO_TAGS)[number]

const ALLOWED_TAG_MAP = new Map<string, ElevenLabsV4AudioTag>(
  ELEVENLABS_V4_AUDIO_TAGS.map((tag) => [tag.toLowerCase().replace(/\s+/g, ' '), tag]),
)

export function normAudioTagName(inner: string): ElevenLabsV4AudioTag | null {
  const key = inner.trim().toLowerCase().replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ')
  return ALLOWED_TAG_MAP.get(key) ?? null
}

/**
 * Lässt ausschließlich die erlaubten ElevenLabs-v4-Audio-Tags durch und begrenzt sie
 * auf maximal `maxProAbsatz` (Standard: 2) pro Absatz, damit die Stimme seriös & natürlich bleibt.
 */
export function bereinigeUndBegrenzeAudioTags(raw: string, maxProAbsatz = 2): string {
  if (!raw) return ''
  const ohneSsml = entferneSsmlTags(raw)
  const paragraphs = ohneSsml.split(/\n{2,}/)
  const cleanedParagraphs = paragraphs.map((para) => {
    let count = 0
    return para
      .replace(/\[([^\]]{1,48})\]/g, (_, inner: string) => {
        const canonical = normAudioTagName(inner)
        if (!canonical) return ' '
        if (count >= maxProAbsatz) return ' '
        count += 1
        return `[${canonical}]`
      })
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim()
  })
  return cleanedParagraphs.filter(Boolean).join('\n\n')
}

export function strippeGueltigeAudioTags(raw: string): string {
  if (!raw) return ''
  return raw.replace(/\[([^\]]{1,48})\]/g, (full, inner: string) => (normAudioTagName(inner) ? ' ' : full))
}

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
