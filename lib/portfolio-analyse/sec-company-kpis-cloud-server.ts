/**
 * Persistenter Cache für US-SEC Unternehmens-KPIs.
 *
 * Primär: Supabase-Tabelle `sec_company_kpis_cache`.
 * Automatischer Fallback (wenn Migration noch nicht eingespielt ist):
 *   1. Supabase `sec_segment_historie_cache` unter Key `KPI:<TICKER>`
 *   2. Lokale Datei `dateiCachePfad('sec-company-kpis-cache.json')`
 */

import 'server-only'

import { promises as fs } from 'fs'
import path from 'path'

import { dateiCachePfad } from '@/lib/datei-cache-pfad'
import type { SecCompanyKpisPaket } from '@/lib/portfolio-analyse/sec-company-kpis-types'
import { createSupabaseAdmin } from '@/lib/supabase-admin'

const TABLE_PRIMARY = 'sec_company_kpis_cache' as const
const TABLE_FALLBACK = 'sec_segment_historie_cache' as const
const FALLBACK_PREFIX = 'KPI:'
const FILE_PATH = dateiCachePfad('sec-company-kpis-cache.json')

export const SEC_COMPANY_KPIS_CACHE_VERSION = 2

let primaryTableFehlt: boolean | null = null
let memoryFileCache: Record<string, SecCompanyKpisPaket> | null = null

function istCloudKonfiguriert(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  )
}

function tickerNorm(ticker: string): string {
  const t = ticker.trim().toUpperCase().split('.')[0] || ticker.trim().toUpperCase()
  return t === 'GOOG' ? 'GOOGL' : t
}

function istTabelleFehltFehler(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false
  const code = err.code ?? ''
  const msg = err.message ?? ''
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /could not find the table/i.test(msg) ||
    /does not exist/i.test(msg)
  )
}

async function leseDateiCache(): Promise<Record<string, SecCompanyKpisPaket>> {
  if (memoryFileCache) return memoryFileCache
  try {
    const raw = await fs.readFile(FILE_PATH, 'utf8')
    const parsed = JSON.parse(raw) as {
      version?: number
      byTicker?: Record<string, SecCompanyKpisPaket>
    }
    if (parsed.version === SEC_COMPANY_KPIS_CACHE_VERSION && parsed.byTicker) {
      memoryFileCache = parsed.byTicker
      return memoryFileCache
    }
  } catch {
    // Datei noch nicht vorhanden oder nicht lesbar
  }
  memoryFileCache = {}
  return memoryFileCache
}

async function schreibeDateiCache(byTicker: Record<string, SecCompanyKpisPaket>): Promise<void> {
  memoryFileCache = byTicker
  try {
    await fs.mkdir(path.dirname(FILE_PATH), { recursive: true })
    await fs.writeFile(
      FILE_PATH,
      `${JSON.stringify({ version: SEC_COMPANY_KPIS_CACHE_VERSION, byTicker }, null, 2)}\n`,
      'utf8',
    )
  } catch {
    // Serverless / Read-Only FS — kein Fehler
  }
}

export async function ladeSecCompanyKpisAusCache(
  ticker: string,
): Promise<SecCompanyKpisPaket | null> {
  const sym = tickerNorm(ticker)
  if (!sym) return null

  if (istCloudKonfiguriert()) {
    const admin = createSupabaseAdmin()

    if (primaryTableFehlt !== true) {
      try {
        const { data, error } = await admin
          .from(TABLE_PRIMARY)
          .select('cache_version, paket_json')
          .eq('ticker', sym)
          .maybeSingle()

        if (error) {
          if (istTabelleFehltFehler(error)) {
            primaryTableFehlt = true
          } else {
            console.warn('[sec-company-kpis-cache] primär laden:', sym, error.message)
          }
        } else {
          primaryTableFehlt = false
          if (data) {
            const row = data as { cache_version: number; paket_json: SecCompanyKpisPaket }
            if (row.cache_version === SEC_COMPANY_KPIS_CACHE_VERSION && row.paket_json) {
              return row.paket_json
            }
          }
          return null
        }
      } catch (e) {
        console.warn('[sec-company-kpis-cache] primär laden fehlgeschlagen:', sym, e)
      }
    }

    if (primaryTableFehlt === true) {
      try {
        const { data, error } = await admin
          .from(TABLE_FALLBACK)
          .select('cache_version, paket_json')
          .eq('ticker', `${FALLBACK_PREFIX}${sym}`)
          .maybeSingle()
        if (!error && data) {
          const row = data as { cache_version: number; paket_json: SecCompanyKpisPaket }
          if (row.cache_version === SEC_COMPANY_KPIS_CACHE_VERSION && row.paket_json) {
            return row.paket_json
          }
        }
      } catch (e) {
        console.warn('[sec-company-kpis-cache] fallback laden fehlgeschlagen:', sym, e)
      }
    }
  }

  const datei = await leseDateiCache()
  const hit = datei[sym]
  if (hit && hit.cacheVersion === SEC_COMPANY_KPIS_CACHE_VERSION) {
    return hit
  }
  return null
}

export async function speichereSecCompanyKpisInCache(
  paket: SecCompanyKpisPaket,
): Promise<void> {
  const sym = tickerNorm(paket.ticker)
  if (!sym || !paket.ok) return

  const datei = await leseDateiCache()
  datei[sym] = { ...paket, ticker: sym, ausCache: false }
  await schreibeDateiCache(datei)

  if (!istCloudKonfiguriert()) return
  const admin = createSupabaseAdmin()

  if (primaryTableFehlt !== true) {
    try {
      const { error } = await admin.from(TABLE_PRIMARY).upsert(
        {
          ticker: sym,
          isin: paket.isin,
          cik: paket.cik,
          cache_version: SEC_COMPANY_KPIS_CACHE_VERSION,
          verarbeitete_accessions: paket.verarbeiteteAccessions,
          paket_json: { ...paket, ticker: sym, ausCache: false },
          aktualisiert_am: new Date().toISOString(),
        },
        { onConflict: 'ticker' },
      )
      if (!error) {
        primaryTableFehlt = false
        return
      }
      if (istTabelleFehltFehler(error)) {
        primaryTableFehlt = true
      } else {
        console.warn('[sec-company-kpis-cache] primär speichern:', sym, error.message)
        return
      }
    } catch (e) {
      console.warn('[sec-company-kpis-cache] primär speichern fehlgeschlagen:', sym, e)
      return
    }
  }

  if (primaryTableFehlt === true) {
    try {
      const { error } = await admin.from(TABLE_FALLBACK).upsert(
        {
          ticker: `${FALLBACK_PREFIX}${sym}`,
          cik: paket.cik,
          cache_version: SEC_COMPANY_KPIS_CACHE_VERSION,
          verarbeitete_accessions: paket.verarbeiteteAccessions,
          neueste_accession: paket.verarbeiteteAccessions[0] ?? null,
          neuestes_bericht_jahr: paket.segmenteJahr.at(-1)?.fiskalJahr ?? null,
          roh_json: {},
          paket_json: { ...paket, ticker: sym, ausCache: false },
          aktualisiert_am: new Date().toISOString(),
        },
        { onConflict: 'ticker' },
      )
      if (error) {
        console.warn('[sec-company-kpis-cache] fallback speichern:', sym, error.message)
      }
    } catch (e) {
      console.warn('[sec-company-kpis-cache] fallback speichern fehlgeschlagen:', sym, e)
    }
  }
}
