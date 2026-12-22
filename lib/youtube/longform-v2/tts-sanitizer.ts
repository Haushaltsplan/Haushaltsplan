/**
 * ElevenLabs v4 Sanity-Check, Trennung von `display_text` vs. `tts_text` & erweiterbares Finanz-Dictionary.
 * Formatiert alle Zahlen, Währungen, Vorzeichen, Multiples, Ticker und Finanz-Abkürzungen
 * sauber ausgeschrieben, damit Eleven v4 beim Vorlesen nichts verschluckt — während `display_text`
 * komplett frei von `[...]`-Audio-Tags und phonetischen Umschreibungen für Remotion bleibt.
 */
import { createHash } from 'node:crypto'
import { entferneSsmlTags } from '@/lib/youtube/elevenlabs-modell'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'
import {
  ELEVENLABS_V4_AUDIO_TAGS,
  bereinigeDisplayText,
  bereinigeUndBegrenzeAudioTags,
  normAudioTagName,
  type ElevenLabsV4AudioTag,
} from '@/lib/youtube/longform-v2/display-text'

import {
  FINANCE_TTS_DICTIONARY,
  formatiereFuerElevenLabs,
  type FinanceTtsRule,
  type TtsFormatOptions,
} from '@/lib/youtube/longform-v2/tts-formatter'

export {
  ELEVENLABS_V4_AUDIO_TAGS,
  FINANCE_TTS_DICTIONARY,
  bereinigeDisplayText,
  bereinigeUndBegrenzeAudioTags,
  formatiereFuerElevenLabs,
  type ElevenLabsV4AudioTag,
  type FinanceTtsRule,
  type TtsFormatOptions,
}

export type TtsSanityIssue = {
  token: string
  reason: string
}

/**
 * Liefert konsequent getrennte `display_text`- (für Remotion/Captions) und `tts_text`-Versionen (für Eleven v4).
 */
export function baueTtsUndDisplayText(
  raw: string,
  opts?: TtsFormatOptions,
): { display_text: string; tts_text: string } {
  const display_text = bereinigeDisplayText(raw)
  const tts_text = formatiereFuerElevenLabs(raw, opts)
  return { display_text, tts_text }
}

/**
 * Schneidet nur die ersten ~`targetSeconds` (Standard 30s) satzsauber für den schnellen Hook-Test heraus.
 */
export function extrahiereHookTestText(
  raw: string,
  opts?: TtsFormatOptions & { targetSeconds?: number; wpm?: number },
): { display_text: string; tts_text: string; estimatedSeconds: number } {
  const targetSec = Math.max(10, opts?.targetSeconds ?? 30)
  const wpm = opts?.wpm ?? 155
  const maxWords = Math.max(25, Math.round((targetSec / 60) * wpm))

  const taggedParagraphs = bereinigeUndBegrenzeAudioTags(raw, opts?.maxTagsPerParagraph ?? 2)
  const sentences = taggedParagraphs
    .replace(/\r?\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)

  const picked: string[] = []
  let wordCount = 0
  for (const s of sentences) {
    const cleanWords = bereinigeDisplayText(s).split(/\s+/).filter(Boolean).length
    if (picked.length >= 2 && wordCount + cleanWords > maxWords) break
    picked.push(s)
    wordCount += cleanWords
    if (wordCount >= maxWords) break
  }

  const snippetRaw = picked.join(' ').trim() || raw
  const { display_text, tts_text } = baueTtsUndDisplayText(snippetRaw, opts)
  const actualWords = display_text.split(/\s+/).filter(Boolean).length
  return {
    display_text,
    tts_text,
    estimatedSeconds: Math.max(1, Math.round((actualWords / wpm) * 60)),
  }
}

/** Wählt satzweise die ersten ~`targetSeconds` (mind. 2 Sätze) für den Hook-Stimmtest aus. */
export function waehleHookTestSaetze<T extends { text: string }>(
  saetze: T[],
  targetSeconds = 30,
  wpm = 155,
): T[] {
  const maxWords = Math.max(25, Math.round((targetSeconds / 60) * wpm))
  const out: T[] = []
  let words = 0
  for (const s of saetze) {
    const wc = bereinigeDisplayText(s.text).split(/\s+/).filter(Boolean).length
    if (out.length >= 2 && words + wc > maxWords) break
    out.push(s)
    words += wc
    if (words >= maxWords) break
  }
  return out
}

/**
 * Prüft den fertig aufbereiteten TTS-Text auf Restmuster, die Eleven v4 verschlucken könnte.
 * Ignoriert gültige `[curious]` / `[serious]` / `[leaning in]` / `[calm, measured]` / `[pause]` Tags.
 */
export function pruefeTtsSanity(ttsText: string): TtsSanityIssue[] {
  const withoutValidTags = ttsText.replace(/\[([^\]]{1,48})\]/g, (full, inner: string) =>
    normAudioTagName(inner) ? ' ' : full,
  )
  const issues: TtsSanityIssue[] = []
  const checks: { re: RegExp; reason: string }[] = [
    { re: /[$€£¥]\d/g, reason: 'Unformatiertes Währungszeichen gefunden' },
    { re: /\$[A-Z]{1,5}\b/g, reason: 'Unaufgelöstes Ticker-Prefix ($) gefunden' },
    { re: /\bEBITDA\b/gi, reason: 'Unformatiertes EBITDA (soll E-bit-dah sein)' },
    { re: /\bGAAP\b/g, reason: 'Unformatiertes GAAP (soll gap sein)' },
    { re: /<[^>]+>/g, reason: 'Veralteter SSML-XML-Tag gefunden' },
    { re: /\d\s*%/g, reason: 'Unformatiertes %-Zeichen gefunden' },
    { re: /\b\d+(?:\.\d+)?[MBKT]\b/g, reason: 'Abgekürzte Einheit (K/M/B/T) gefunden' },
    { re: /\b\d+(?:\.\d+)?x\b/gi, reason: 'Unformatiertes Multiple (x) gefunden' },
    { re: /(^|\s)[+-]\d/g, reason: 'Vorzeichen (+/-) direkt vor Zahl gefunden' },
    { re: /\b\d+\/\d+\b/g, reason: 'Schrägstrich-Score (z. B. 8/10) gefunden' },
    { re: /\b(?:a|an)\s+another\b|\b(the|a|an)\s+\1\b/gi, reason: 'Doppelter Artikel gefunden' },
    { re: /\b\d+\.0+\b|\bpoint\s+0+\b/gi, reason: 'Unnötige ".0"- bzw. "point 0"-Aussprache gefunden' },
  ]
  for (const { re, reason } of checks) {
    for (const m of withoutValidTags.matchAll(re)) {
      issues.push({ token: m[0].trim(), reason })
    }
  }
  return issues
}

/**
 * Stabiler SHA-256 Hash für kapitelweises ElevenLabs-Caching.
 */
export function berechneKapitelHash(opts: {
  ttsText: string
  voiceId: string
  modelId: string
  stability: number
  similarity: number
  tempo?: number
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        opts.ttsText.trim(),
        opts.voiceId,
        opts.modelId,
        opts.stability,
        opts.similarity,
        opts.tempo ?? 1,
      ]),
    )
    .digest('hex')
    .slice(0, 16)
}
