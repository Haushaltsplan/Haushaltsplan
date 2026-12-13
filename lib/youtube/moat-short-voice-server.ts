/** ElevenLabs-Konfigurationsprüfung (`server-only`). */
import 'server-only'

export function elevenLabsKonfiguriert(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim() && process.env.ELEVENLABS_VOICE_ID?.trim())
}
