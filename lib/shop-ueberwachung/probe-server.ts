/** Serverseitige Erreichbarkeitsprüfung für Online-Shops inkl. Bot-Schutz-Erkennung & Retry. */
import 'server-only'

import type { ShopProbeErgebnis } from '@/lib/shop-ueberwachung/types'

const PROBE_TIMEOUT_MS = 12_000
const RETRY_PAUSE_MS = 1_200
const MAX_SNIPPET_BYTES = 16_384

const PROBE_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'de-DE,de;q=0.9,en;q=0.8',
  'Cache-Control': 'no-cache',
}

const WARTUNGS_TITLE_RE =
  /<title[^>]*>[^<]*(wartungsarbeiten|wartungsmodus|under maintenance|maintenance mode|shop offline|vorübergehend nicht erreichbar)[^<]*<\/title>/i

const CLOUDFLARE_FEHLER: Record<number, string> = {
  520: 'Cloudflare Unbekannter Origin-Fehler (HTTP 520)',
  521: 'Origin-Server nicht erreichbar (HTTP 521)',
  522: 'Cloudflare Verbindungs-Timeout zum Origin (HTTP 522)',
  523: 'Origin nicht erreichbar (HTTP 523)',
  524: 'Cloudflare Timeout beim Warten auf Antwort (HTTP 524)',
  525: 'SSL-Handshake mit Origin fehlgeschlagen (HTTP 525)',
  526: 'Ungültiges SSL-Zertifikat am Origin (HTTP 526)',
}

/** Reine Klassifikationsfunktion für HTTP-Antworten (auch für Unit-Tests exportiert). */
export function klassifiziereHttpAntwort(
  status: number,
  headers: Headers,
  bodySnippet: string,
  antwortzeitMs = 0,
): ShopProbeErgebnis {
  if (status >= 200 && status < 400) {
    if (WARTUNGS_TITLE_RE.test(bodySnippet)) {
      return {
        status: 'offline',
        httpStatus: status,
        antwortzeitMs,
        botSchutz: false,
        hinweis: null,
        fehler: `Wartungsseite erkannt (HTTP ${status})`,
      }
    }
    return {
      status: 'online',
      httpStatus: status,
      antwortzeitMs,
      botSchutz: false,
      hinweis: null,
      fehler: null,
    }
  }

  // Viele E-Commerce-Shops blockieren Datacenter-IPs (Cloudflare, Akamai, DataDome) mit 403/406/429.
  // Der Server antwortet hier aktiv – das ist keine Downtime, sondern Bot-Schutz.
  if (status === 403 || status === 406 || status === 429) {
    const serverHeader = headers.get('server') || headers.get('cf-ray') || ''
    const anbieter = /cloudflare/i.test(serverHeader) || headers.has('cf-ray') ? 'Cloudflare' : 'Bot-Schutz'
    return {
      status: 'online',
      httpStatus: status,
      antwortzeitMs,
      botSchutz: true,
      hinweis: `${anbieter} (HTTP ${status}) — Server erreichbar`,
      fehler: null,
    }
  }

  if (CLOUDFLARE_FEHLER[status]) {
    return {
      status: 'offline',
      httpStatus: status,
      antwortzeitMs,
      botSchutz: false,
      hinweis: null,
      fehler: CLOUDFLARE_FEHLER[status],
    }
  }

  if (status >= 500) {
    const kurz: Record<number, string> = {
      500: 'Internal Server Error',
      502: 'Bad Gateway',
      503: 'Service Unavailable',
      504: 'Gateway Timeout',
    }
    const zusatz = kurz[status] ? ` ${kurz[status]}` : ''
    return {
      status: 'offline',
      httpStatus: status,
      antwortzeitMs,
      botSchutz: false,
      hinweis: null,
      fehler: `HTTP ${status}${zusatz}`,
    }
  }

  return {
    status: 'offline',
    httpStatus: status,
    antwortzeitMs,
    botSchutz: false,
    hinweis: null,
    fehler: `Unerwarteter HTTP-Status ${status}`,
  }
}

function beschreibeNetzwerkFehler(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'AbortError' || /aborted|timeout/i.test(err.message)) {
      return `Timeout nach ${Math.round(PROBE_TIMEOUT_MS / 1000)} Sek.`
    }
    const cause = (err as Error & { cause?: { code?: string; message?: string } }).cause
    const code = cause?.code || ''
    const detail = `${err.message} ${cause?.message || ''} ${code}`.toLowerCase()
    if (/enotfound|eai_again|dns|getaddrinfo/.test(detail)) return 'DNS-Auflösung fehlgeschlagen'
    if (/econnrefused/.test(detail)) return 'Verbindung abgelehnt (ECONNREFUSED)'
    if (/econnreset|etimedout|socket hang up|und_err_connect_timeout/.test(detail)) {
      return 'Verbindung unterbrochen oder Timeout'
    }
    if (/cert|ssl|tls|unable_to_verify/.test(detail)) return 'TLS-/Zertifikatsfehler'
    return err.message.slice(0, 180) || 'Netzwerkfehler'
  }
  return 'Netzwerkfehler'
}

async function leseBodySnippet(res: Response): Promise<string> {
  if (!res.body) return ''
  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: false })
  let gesamt = 0
  let text = ''
  try {
    while (gesamt < MAX_SNIPPET_BYTES) {
      const { done, value } = await reader.read()
      if (done || !value) break
      const rest = MAX_SNIPPET_BYTES - gesamt
      const chunk = value.byteLength > rest ? value.subarray(0, rest) : value
      text += decoder.decode(chunk, { stream: true })
      gesamt += chunk.byteLength
      if (gesamt >= MAX_SNIPPET_BYTES) break
    }
    text += decoder.decode()
    return text
  } catch {
    return text
  } finally {
    try {
      await reader.cancel()
    } catch {
      /* ignore */
    }
  }
}

async function fuehreEinzelProbeAus(url: string): Promise<ShopProbeErgebnis> {
  const start = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: PROBE_HEADERS,
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal,
    })
    const antwortzeitMs = Math.max(1, Date.now() - start)
    const snippet = res.status >= 200 && res.status < 400 ? await leseBodySnippet(res) : ''
    if (res.status >= 400 && res.body) {
      try {
        await res.body.cancel()
      } catch {
        /* ignore */
      }
    }
    return klassifiziereHttpAntwort(res.status, res.headers, snippet, antwortzeitMs)
  } catch (err) {
    const antwortzeitMs = Math.max(1, Date.now() - start)
    return {
      status: 'offline',
      httpStatus: null,
      antwortzeitMs,
      botSchutz: false,
      hinweis: null,
      fehler: beschreibeNetzwerkFehler(err),
    }
  } finally {
    clearTimeout(timer)
  }
}

/** Prüft eine Shop-URL. Bei erstem Fehlschlag wird nach kurzer Pause einmal wiederholt (Fehlalarm-Schutz). */
export async function pruefeShopUrl(url: string): Promise<ShopProbeErgebnis> {
  const erster = await fuehreEinzelProbeAus(url)
  if (erster.status === 'online') return erster

  await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS))
  return fuehreEinzelProbeAus(url)
}
