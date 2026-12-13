/**
 * Best-effort Web-Push-Benachrichtigungen für den autonomen YouTube-Agenten.
 * Nutzt dieselben registrierten Push-Geräte wie die YouTube-Kommentare (`youtube_kommentar_geraet`).
 */
import 'server-only'

import { sendNotification, setVapidDetails } from 'web-push'
import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import type { AgentAuftrag } from '@/lib/youtube/agent/types'

const GERAET_TABELLE = 'youtube_kommentar_geraet'

type GeraetZeile = {
  id: string
  push_json: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null
}

function modellKurzLabel(typ: AgentAuftrag['typ']): string {
  if (typ === 'aktienduell') return 'Aktienduell'
  if (typ === 'quarterly_earnings') return 'Quarterly Earnings'
  return 'Aktienanalyse'
}

export async function sendeAgentWebPush(opts: {
  ownerUserId?: string
  status: 'fertig' | 'qa_warnung' | 'qa_fehler' | 'fehler'
  auftrag: Pick<AgentAuftrag, 'id' | 'typ' | 'ticker' | 'tickerB' | 'youtubeUrl' | 'studioUrl'>
  detail: string
}): Promise<void> {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim()
  const priv = process.env.VAPID_PRIVATE_KEY?.trim()
  if (!pub || !priv) return

  let owner = opts.ownerUserId
  if (!owner) {
    try {
      owner = requireOwnerUserId()
    } catch {
      return
    }
  }

  try {
    const mail = (process.env.APP_ALLOWED_EMAILS || '').split(/[,;\s]+/).find(Boolean)
    setVapidDetails(mail ? `mailto:${mail}` : 'mailto:omnia@localhost', pub, priv)

    const { data, error } = await createSupabaseAdmin()
      .from(GERAET_TABELLE)
      .select('id, push_json')
      .eq('owner_user_id', owner)
      .eq('art', 'web')
      .not('push_json', 'is', null)

    if (error || !data?.length) return

    const motiv =
      opts.auftrag.typ === 'aktienduell' && opts.auftrag.tickerB
        ? `${opts.auftrag.ticker} vs ${opts.auftrag.tickerB}`
        : opts.auftrag.ticker
    const modell = modellKurzLabel(opts.auftrag.typ)

    const title =
      opts.status === 'fertig'
        ? `YouTube-Video bereit: ${motiv}`
        : opts.status === 'qa_warnung'
          ? `Video hochgeladen (Hinweis): ${motiv}`
          : opts.status === 'qa_fehler'
            ? `QA-Stopp (${modell}): ${motiv}`
            : `Agent-Fehler (${modell}): ${motiv}`

    const payload = JSON.stringify({
      title,
      body: opts.detail.slice(0, 220),
      url: '/youtube?modus=wochenplan',
      tag: `yt-agent-${opts.auftrag.id}`,
    })

    for (const zeile of data as GeraetZeile[]) {
      const sub = zeile.push_json
      if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) continue
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
          payload,
        )
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          await createSupabaseAdmin().from(GERAET_TABELLE).update({ push_json: null }).eq('id', zeile.id)
        }
      }
    }
  } catch (e) {
    console.warn('[youtube-agent] Web-Push fehlgeschlagen:', e)
  }
}
