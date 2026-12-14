/**
 * Server-seitige Zuweisung & Erzeugung der geteilten ElevenLabs-Musikbibliothek
 * für Quarterly-Earnings-Videos (`<owner>/musik-bibliothek/<trackId>.mp3` im Bucket `youtube-longform`).
 * Identisches Spar-Modus-Konzept wie bei Aktienanalysen & Stock Duels: bereits erzeugte Tracks kosten $0,00.
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { earningsMusicSeed, planeBibliothekFuerEarnings } from '@/lib/youtube/earnings/earnings-music'
import {
  EARNINGS_KAPITEL_IDS,
  type EarningsKapitelId,
  type EarningsMusicTrackEntry,
  type EarningsVideoPlan,
} from '@/lib/youtube/earnings/earnings-types'
import {
  ladeHerunter,
  ladeHoch,
  LONGFORM_BUCKET,
  signiereUrls,
} from '@/lib/youtube/longform/longform-db-server'
import { bibliothekSpeicherPfad } from '@/lib/youtube/longform/longform-musik-bibliothek'

const MIN_BYTES = 20_000

async function erzeugeElevenMusic(key: string, prompt: string, ms: number): Promise<Buffer> {
  const res = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      music_length_ms: ms,
      model_id: 'music_v1',
      force_instrumental: true,
    }),
    signal: AbortSignal.timeout(180_000),
  })
  if (!res.ok) throw new Error(`Eleven Music ${res.status}: ${(await res.text()).slice(0, 280)}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < MIN_BYTES) throw new Error('Eleven Music lieferte eine zu kleine Datei.')
  return bytes
}

async function vorhandeneBibliothekDateien(owner: string): Promise<Set<string>> {
  const out = new Set<string>()
  const { data, error } = await createSupabaseAdmin()
    .storage.from(LONGFORM_BUCKET)
    .list(`${owner}/musik-bibliothek`, { limit: 100 })
  if (error || !data) return out
  for (const d of data as { name: string; metadata?: { size?: number } | null }[]) {
    if (!d.name.endsWith('.mp3')) continue
    const size = d.metadata?.size
    if (size != null && size < MIN_BYTES) continue
    out.add(d.name)
  }
  return out
}

export async function ladeOderErzeugeEarningsMusik(opts: {
  ticker: string
  quarterLabel?: string
  existing?: EarningsVideoPlan['musicTracks']
  generateMissing?: boolean
}): Promise<{
  musicTracks: Partial<Record<EarningsKapitelId, EarningsMusicTrackEntry>>
  assignedCount: number
  totalChapters: number
  missingCount: number
  generatedTrackId: string | null
}> {
  const owner = requireOwnerUserId()
  const seed = earningsMusicSeed(opts.ticker, opts.quarterLabel)
  const plan = planeBibliothekFuerEarnings(seed)
  const vorhandene = await vorhandeneBibliothekDateien(owner)

  const assigned: Partial<Record<EarningsKapitelId, EarningsMusicTrackEntry>> = {}

  for (const chapterId of EARNINGS_KAPITEL_IDS) {
    const planned = plan[chapterId]
    const prev = opts.existing?.[chapterId]
    if (
      prev?.pfad &&
      prev.pfad.startsWith(`${owner}/`) &&
      prev.trackId === planned.id
    ) {
      assigned[chapterId] = {
        trackId: planned.id,
        stimmung: planned.stimmung,
        pfad: prev.pfad,
      }
      continue
    }
    if (vorhandene.has(`${planned.id}.mp3`)) {
      assigned[chapterId] = {
        trackId: planned.id,
        stimmung: planned.stimmung,
        pfad: bibliothekSpeicherPfad(owner, planned.id),
      }
    }
  }

  let missingChapters = EARNINGS_KAPITEL_IDS.filter((id) => !assigned[id]?.pfad)
  let generatedTrackId: string | null = null

  if (opts.generateMissing === true && missingChapters.length > 0) {
    const targetChapter = missingChapters[0]!
    const targetTrack = plan[targetChapter]
    const pfad = bibliothekSpeicherPfad(owner, targetTrack.id)
    const schonDa = await ladeHerunter(pfad)
    if (!schonDa || schonDa.length < MIN_BYTES) {
      const key = process.env.ELEVENLABS_MUSIC_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim()
      if (!key) throw new Error('ELEVENLABS_API_KEY fehlt.')
      const bytes = await erzeugeElevenMusic(key, targetTrack.prompt, targetTrack.sekunden * 1000)
      await ladeHoch(pfad, bytes, 'audio/mpeg')
    }
    generatedTrackId = targetTrack.id
    for (const chapterId of missingChapters) {
      if (plan[chapterId].id === targetTrack.id) {
        assigned[chapterId] = {
          trackId: targetTrack.id,
          stimmung: targetTrack.stimmung,
          pfad,
        }
      }
    }
    missingChapters = EARNINGS_KAPITEL_IDS.filter((id) => !assigned[id]?.pfad)
  }

  const pfade = Object.values(assigned)
    .map((entry) => entry?.pfad)
    .filter((p): p is string => Boolean(p))
  const urls = await signiereUrls(pfade)

  const musicTracks: Partial<Record<EarningsKapitelId, EarningsMusicTrackEntry>> = {}
  for (const chapterId of EARNINGS_KAPITEL_IDS) {
    const entry = assigned[chapterId]
    if (!entry) continue
    musicTracks[chapterId] = {
      ...entry,
      url: urls[entry.pfad] ?? entry.url,
    }
  }

  const assignedCount = EARNINGS_KAPITEL_IDS.filter((id) => Boolean(musicTracks[id]?.url)).length
  return {
    musicTracks,
    assignedCount,
    totalChapters: EARNINGS_KAPITEL_IDS.length,
    missingCount: missingChapters.length,
    generatedTrackId,
  }
}
