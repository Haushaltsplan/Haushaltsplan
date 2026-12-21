/** Persistenter Segment-Struktur-Cache (Supabase, Service Role). */

import 'server-only'

import type { SecSegmentHistoriePaket } from '@/lib/portfolio-analyse/fundamentaldaten-erweitert-types'
import { segmentPaketPlausibel } from '@/lib/portfolio-analyse/segment-historie-merge-hilfen'
import { createSupabaseAdmin } from '@/lib/supabase-admin'

const TABLE = 'segment_struktur_cache' as const
/** Bei Breaking Changes erhöhen. Ältere Versionen ≥ MIN werden trotzdem gelesen (Repair on Read). */
export const SEGMENT_STRUKTUR_CLOUD_VERSION = 22
/** Unter dieser Version: verwerfen (alte Caches enthielten unskalierte CompanyFacts/Segment-Artefakte). */
const MIN_ACCEPT_CLOUD_VERSION = 22
const MAX_CLOUD_AGE_MS = 45 * 24 * 60 * 60 * 1000

function istCloudKonfiguriert(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim())
}

export async function ladeSegmentStrukturAusCloud(
  isin: string,
  opts?: { erwarteterTicker?: string | null },
): Promise<SecSegmentHistoriePaket | null> {
  if (!istCloudKonfiguriert()) return null
  const key = isin.trim().toUpperCase()
  if (key.length < 10) return null
  try {
    const { data, error } = await createSupabaseAdmin()
      .from(TABLE)
      .select('cache_version, paket_json, aktualisiert_am, ticker')
      .eq('isin', key)
      .maybeSingle()
    if (error || !data) {
      if (error) console.warn('[segment-struktur-cloud] laden', key, error.message)
      return null
    }
    const row = data as {
      cache_version: number
      paket_json: SecSegmentHistoriePaket
      aktualisiert_am: string
      ticker?: string | null
    }
    // Früher: strikte Version → jeder Fix invalidierte SEC-Caches → UI fiel auf StockAnalysis zurück.
    if (row.cache_version < MIN_ACCEPT_CLOUD_VERSION) return null
    const age = Date.now() - new Date(row.aktualisiert_am).getTime()
    if (!Number.isFinite(age) || age > MAX_CLOUD_AGE_MS) return null
    const paket = row.paket_json
    if (!paket?.produkt && !paket?.geo && !paket?.backlog) return null

    // Querzuordnung: gespeicherter Ticker ≠ Anfrage (z. B. MA-Paket unter falscher ISIN)
    const erwartet = opts?.erwarteterTicker?.trim().toUpperCase().split('.')[0]
    const gespeichert = row.ticker?.trim().toUpperCase().split('.')[0]
    if (
      erwartet &&
      gespeichert &&
      erwartet !== gespeichert &&
      erwartet.replace(/-/g, '') !== gespeichert.replace(/-/g, '')
    ) {
      console.warn(
        `[segment-struktur-cloud] Ticker-Mismatch für ${key}: cache=${gespeichert} erwartet=${erwartet}`,
      )
      return null
    }
    return paket
  } catch (e) {
    console.warn('[segment-struktur-cloud] laden fehlgeschlagen', key, e)
    return null
  }
}

export async function speichereSegmentStrukturInCloud(opts: {
  isin: string
  ticker?: string | null
  firmenname?: string | null
  paket: SecSegmentHistoriePaket
}): Promise<void> {
  if (!istCloudKonfiguriert()) return
  const key = opts.isin.trim().toUpperCase()
  if (key.length < 10) return
  if (!opts.paket.produkt && !opts.paket.geo && !opts.paket.backlog) return
  if (
    !segmentPaketPlausibel(opts.paket, {
      ticker: opts.ticker,
      name: opts.firmenname,
      isin: key,
    })
  ) {
    console.warn(
      `[segment-struktur-cloud] Speichern verweigert (Plausibilität) ${key} ${opts.ticker ?? ''}`,
    )
    return
  }
  try {
    const { error } = await createSupabaseAdmin()
      .from(TABLE)
      .upsert(
        {
          isin: key,
          ticker: opts.ticker?.trim().toUpperCase() || null,
          firmenname: opts.firmenname?.trim() || null,
          cache_version: SEGMENT_STRUKTUR_CLOUD_VERSION,
          paket_json: opts.paket,
          quelle: opts.paket.quelle,
          aktualisiert_am: new Date().toISOString(),
        },
        { onConflict: 'isin' },
      )
    if (error) console.warn('[segment-struktur-cloud] speichern', key, error.message)
  } catch (e) {
    console.warn('[segment-struktur-cloud] speichern fehlgeschlagen', key, e)
  }
}
