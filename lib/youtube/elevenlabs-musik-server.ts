/**
 * ElevenLabs Music für Stock Race.
 * Liegt neben dem Stimm-Client, ändert den Moat-Check-Katalog nicht.
 * Gleiche Datei und gleicher Prompt werden unter public/youtube-music/stock-race gecacht.
 */
import 'server-only'

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { STOCK_RACE_MUSIK_ORDNER, STOCK_RACE_MUSIK_PROMPT, STOCK_RACE_MUSIK_SEKUNDEN } from '@/lib/youtube/stock-race/stock-race-musik'

const MIN_BYTES = 80_000

export function stockRaceMusikRelativ(prompt = STOCK_RACE_MUSIK_PROMPT, sekunden = STOCK_RACE_MUSIK_SEKUNDEN): string {
  const hash = createHash('sha1').update(`${sekunden}|${prompt}`).digest('hex').slice(0, 12)
  return `${STOCK_RACE_MUSIK_ORDNER}/${hash}.mp3`
}

function absPfad(relativ: string): string {
  return path.join(process.cwd(), 'public', ...relativ.split('/'))
}

async function dateiBrauchbar(relativ: string): Promise<boolean> {
  try {
    const stat = await fs.stat(absPfad(relativ))
    return stat.size >= MIN_BYTES
  } catch {
    return false
  }
}

async function erzeuge(key: string, prompt: string, sekunden: number): Promise<Buffer> {
  const res = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      music_length_ms: sekunden * 1000,
      model_id: 'music_v1',
      force_instrumental: true,
    }),
    signal: AbortSignal.timeout(90_000),
  })
  if (!res.ok) throw new Error(`Eleven Music ${res.status}: ${(await res.text()).slice(0, 280)}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < MIN_BYTES) throw new Error('Eleven Music lieferte eine zu kleine Datei.')
  return bytes
}

export async function erzeugeStockRaceMusik(
  prompt = STOCK_RACE_MUSIK_PROMPT,
  sekunden = STOCK_RACE_MUSIK_SEKUNDEN,
): Promise<{ relativ: string; audioBase64: string; cached: boolean }> {
  const relativ = stockRaceMusikRelativ(prompt, sekunden)
  if (await dateiBrauchbar(relativ)) {
    const bytes = await fs.readFile(absPfad(relativ))
    return { relativ, audioBase64: bytes.toString('base64'), cached: true }
  }
  const key = process.env.ELEVENLABS_MUSIC_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) throw new Error('ELEVENLABS_MUSIC_API_KEY oder ELEVENLABS_API_KEY fehlt.')
  const bytes = await erzeuge(key, prompt, sekunden)
  if (!process.env.VERCEL && existsSync(path.join(process.cwd(), 'public'))) {
    const ziel = absPfad(relativ)
    await fs.mkdir(path.dirname(ziel), { recursive: true })
    await fs.writeFile(ziel, bytes)
  }
  return { relativ, audioBase64: bytes.toString('base64'), cached: false }
}
