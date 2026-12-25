import type { AktienSuchTreffer } from '@/lib/portfolio-analyse/aktien-suche-server'
import type { IsinMetadata } from '@/lib/portfolio-analyse/isin-lookup-server'

type ApiAntwortBase = {
  ok?: boolean
  message?: string
  error?: string
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    const raw = await res.text()
    if (!raw.trim()) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function fehlermeldungAusResponse(res: Response, body: ApiAntwortBase | null, fallback: string): string {
  if (res.status === 401 || res.status === 403) {
    return 'Sitzung abgelaufen — bitte Seite neu laden.'
  }
  return body?.message?.trim() || body?.error?.trim() || `${fallback} (HTTP ${res.status}).`
}

export async function sucheAktienClient(query: string): Promise<AktienSuchTreffer[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const res = await fetch('/api/portfolio-analyse/aktien-suche', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: q }),
  })
  const j = await parseJsonSafe<ApiAntwortBase & { treffer?: AktienSuchTreffer[] }>(res)
  if (!res.ok) {
    throw new Error(fehlermeldungAusResponse(res, j, 'Aktiensuche fehlgeschlagen'))
  }
  if (!j?.ok) {
    throw new Error(j?.message?.trim() || 'Aktiensuche fehlgeschlagen.')
  }
  return Array.isArray(j.treffer) ? j.treffer : []
}

export async function loeseAktieAusSucheClient(
  symbol: string,
  name?: string,
): Promise<{ meta: IsinMetadata; isin: string | null } | null> {
  const res = await fetch('/api/portfolio-analyse/aktien-suche', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol: symbol.trim(), name: name?.trim() }),
  })
  const j = await parseJsonSafe<
    ApiAntwortBase & {
      meta?: IsinMetadata
      isin?: string | null
    }
  >(res)
  if (!res.ok) {
    if (res.status === 404) return null
    throw new Error(fehlermeldungAusResponse(res, j, 'Aktie konnte nicht aufgelöst werden'))
  }
  if (!j) {
    throw new Error('Aktie konnte nicht aufgelöst werden (keine JSON-Antwort).')
  }
  if (!j.ok || !j.meta) return null
  return { meta: j.meta, isin: j.isin ?? null }
}
