import type { InvestmentHuerdeModell } from '@/lib/portfolio-analyse/investmenthuerde'
import type { InvestmentHuerdeKiAntwort } from '@/lib/portfolio-analyse/investmenthuerde-ki-types'

const LS_KEY = 'pa-investmenthuerde-ki-v1'
const MAX_LOCAL_ENTRIES = 120
const TTL_MS = 14 * 24 * 60 * 60 * 1000

type LocalStore = {
  version: 1
  entries: Record<string, InvestmentHuerdeKiAntwort>
}

function key(ticker: string, fingerprint: string): string {
  return `${ticker.trim().toUpperCase()}::${fingerprint.trim()}`
}

function leseStore(): LocalStore {
  if (typeof window === 'undefined') return { version: 1, entries: {} }
  try {
    const raw = window.localStorage.getItem(LS_KEY)
    if (!raw) return { version: 1, entries: {} }
    const parsed = JSON.parse(raw) as LocalStore
    if (parsed?.version === 1 && parsed.entries && typeof parsed.entries === 'object') {
      return parsed
    }
  } catch {
    /* ignorieren */
  }
  return { version: 1, entries: {} }
}

function speichereLocal(antwort: InvestmentHuerdeKiAntwort): void {
  if (typeof window === 'undefined') return
  try {
    const store = leseStore()
    store.entries[key(antwort.ticker, antwort.fingerprint)] = antwort
    const keys = Object.keys(store.entries)
    if (keys.length > MAX_LOCAL_ENTRIES) {
      keys
        .sort((a, b) => Date.parse(store.entries[a]?.stand ?? '') - Date.parse(store.entries[b]?.stand ?? ''))
        .slice(0, keys.length - MAX_LOCAL_ENTRIES)
        .forEach((k) => {
          delete store.entries[k]
        })
    }
    window.localStorage.setItem(LS_KEY, JSON.stringify(store))
  } catch {
    /* Quota ignorieren */
  }
}

export function ladeInvestmenthuerdeKiAusLocalCache(
  ticker: string,
  fingerprint: string,
): InvestmentHuerdeKiAntwort | null {
  const store = leseStore()
  const hit = store.entries[key(ticker, fingerprint)]
  if (!hit) return null
  const age = Date.now() - Date.parse(hit.stand)
  if (!Number.isFinite(age) || age > TTL_MS) return null
  return hit
}

export async function ladeInvestmenthuerdeKiServerCache(
  ticker: string,
  fingerprint: string,
  signal?: AbortSignal,
): Promise<InvestmentHuerdeKiAntwort | null> {
  const t = ticker.trim().toUpperCase()
  if (!t || !fingerprint) return null
  try {
    const res = await fetch(
      `/api/portfolio-analyse/investmenthuerde?ticker=${encodeURIComponent(t)}&fingerprint=${encodeURIComponent(fingerprint)}`,
      { signal },
    )
    if (!res.ok) return null
    const j = (await res.json()) as { ok?: boolean; bewertung?: InvestmentHuerdeKiAntwort | null }
    if (!j.ok || !j.bewertung) return null
    speichereLocal(j.bewertung)
    return j.bewertung
  } catch {
    return null
  }
}

export async function generiereInvestmenthuerdeKiClient(opts: {
  basis: InvestmentHuerdeModell
  beschreibung?: string | null
  erzwingen?: boolean
  signal?: AbortSignal
}): Promise<{ ok: true; bewertung: InvestmentHuerdeKiAntwort } | { ok: false; fehler: string }> {
  try {
    const res = await fetch('/api/portfolio-analyse/investmenthuerde', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: opts.signal,
      body: JSON.stringify({
        ticker: opts.basis.ticker,
        fingerprint: opts.basis.datenFingerprint,
        basis: opts.basis,
        beschreibung: opts.beschreibung ? opts.beschreibung.slice(0, 1200) : null,
        erzwingen: opts.erzwingen === true,
      }),
    })
    let j: { ok?: boolean; bewertung?: InvestmentHuerdeKiAntwort; fehler?: string; error?: string }
    try {
      j = (await res.json()) as typeof j
    } catch {
      return { ok: false, fehler: `Investmenthürde-KI: ungültige Antwort (HTTP ${res.status})` }
    }
    if (!res.ok || !j.ok || !j.bewertung) {
      return {
        ok: false,
        fehler: j.fehler || j.error || `Investmenthürde-KI fehlgeschlagen (HTTP ${res.status})`,
      }
    }
    speichereLocal(j.bewertung)
    return { ok: true, bewertung: j.bewertung }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      return { ok: false, fehler: 'aborted' }
    }
    return { ok: false, fehler: e instanceof Error ? e.message : 'Netzwerkfehler bei Investmenthürde-KI' }
  }
}
