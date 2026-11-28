/** YouTube-Innertube ohne API-Key. WEB für Handles, ANDROID für Untertitel. */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

type YtClient = { clientName: string; clientVersion: string }

export async function ytJson<T>(pfad: string, body: Record<string, unknown>, client: YtClient): Promise<T> {
  const res = await fetch(`https://www.youtube.com/youtubei/v1/${pfad}?prettyPrint=false`, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
    headers: {
      'content-type': 'application/json',
      'user-agent': UA,
      'accept-language': 'en-US,en;q=0.9',
    },
    body: JSON.stringify({
      context: { client: { ...client, hl: 'en', gl: 'US' } },
      ...body,
    }),
  })
  if (!res.ok) throw new Error(`YouTube ${pfad} antwortete mit ${res.status}.`)
  return (await res.json()) as T
}

export async function ytText(url: string): Promise<string> {
  const res = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
    headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9' },
  })
  if (!res.ok) throw new Error(`YouTube antwortete mit ${res.status}.`)
  return res.text()
}
