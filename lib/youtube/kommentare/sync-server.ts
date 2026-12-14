/** Feed prüfen: erster Lauf nur als gesehen, danach Transkript + Gemini für neue Videos. */
import 'server-only'

import { analysiereVideo, geminiFreeKeyVorhanden } from '@/lib/youtube/kommentare/analyse-server'
import { waehleEmpfohlenenEntwurf } from '@/lib/youtube/kommentare/entwurf'
import { channelIdAusHandle, playlistIdAusChannelId } from '@/lib/youtube/kommentare/kanal-resolver'
import {
  bekannteVideoIds,
  ladeWiederholungen,
  ladeZuletztGeposteteVarianten,
  markiereInitialSync,
  speichereAnalyse,
  speichereGesehen,
  speichereKanalAufloesung,
  speichereKanalFehler,
  stelleKanaeleSicher,
  type GespeicherterKanal,
} from '@/lib/youtube/kommentare/db-server'
import { beendeLauf, beansprucheLauf, merkeHinweise } from '@/lib/youtube/kommentare/hinweis-server'
import { ladeLongformFeed, type RssVideo } from '@/lib/youtube/kommentare/rss'
import { textFuerVideo } from '@/lib/youtube/kommentare/transkript'
import type { SyncBericht } from '@/lib/youtube/kommentare/types'

const MAX_ANALYSEN = 6
const LAUF_BUDGET_MS = 240_000

type Auftrag = {
  kanalId: string | null
  kanalName: string
  videoId: string
  titel: string
  beschreibung: string
  veroeffentlichtAm: string | null
  versuche: number
}

export async function pruefeYoutubeKommentare(): Promise<SyncBericht> {
  if (!(await beansprucheLauf())) {
    return { ok: true, gesehen: 0, analysiert: 0, fehlgeschlagen: 0, uebrig: 0, hinweise: [], neue: [] }
  }
  const start = Date.now()
  const bericht: SyncBericht = { ok: true, gesehen: 0, analysiert: 0, fehlgeschlagen: 0, uebrig: 0, hinweise: [], neue: [] }
  try {
    return await pruefeGesperrt(start, bericht)
  } finally {
    try {
      if (bericht.neue.length) await merkeHinweise(bericht.neue)
    } catch (e) {
      merke(bericht, e instanceof Error ? e.message : 'Hinweis fehlgeschlagen')
    }
    try {
      await beendeLauf()
    } catch {
      /* nächster Lauf nach der Sperrfrist */
    }
  }
}

async function pruefeGesperrt(start: number, bericht: SyncBericht): Promise<SyncBericht> {
  const kanaele = await stelleKanaeleSicher()
  const auftraege: Auftrag[] = []

  for (const kanal of kanaele) {
    const bereit = await kanalBereit(kanal, bericht)
    if (!bereit) continue
    let feed
    try {
      feed = await ladeLongformFeed(bereit.playlistId)
    } catch (e) {
      const meldung = e instanceof Error ? e.message : 'Feed nicht lesbar'
      await speichereKanalFehler(kanal.id, meldung)
      merke(bericht, `${kanal.handle}: ${meldung}`)
      continue
    }
    const name = feed.kanalName || kanal.kanalName
    if (!kanal.initialSyncAm) {
      await speichereGesehen(kanal.id, name, feed.videos)
      await markiereInitialSync(kanal.id, name)
      bericht.gesehen += feed.videos.length
      continue
    }
    if (name && name !== kanal.kanalName) await speichereKanalAufloesung(kanal.id, {
      channelId: bereit.channelId,
      playlistId: bereit.playlistId,
      kanalName: name,
    })
    const bekannt = await bekannteVideoIds(feed.videos.map((v) => v.videoId))
    for (const video of feed.videos) {
      if (bekannt.has(video.videoId)) continue
      auftraege.push(ausRss(kanal.id, name, video))
    }
  }

  const wiederholungen = await ladeWiederholungen()
  const warteschlange: Auftrag[] = [
    ...wiederholungen.map((v) => ({
      kanalId: v.kanalId,
      kanalName: v.kanalName || 'Kanal',
      videoId: v.videoId,
      titel: v.titel,
      beschreibung: v.beschreibung,
      veroeffentlichtAm: v.veroeffentlichtAm,
      versuche: v.versuche,
    })),
    ...auftraege,
  ]

  if (!warteschlange.length) return bericht
  if (!geminiFreeKeyVorhanden()) {
    bericht.uebrig = warteschlange.length
    merke(bericht, 'GEMINI_API_KEY_FREE fehlt — neue Videos wurden nicht analysiert.')
    return bericht
  }

  const zuletztGenutzt = await ladeZuletztGeposteteVarianten(6)
  let letzterAufruf = 0
  let index = 0
  for (const auftrag of warteschlange) {
    const budgetKnapp = Date.now() - start > LAUF_BUDGET_MS - 50_000
    if (bericht.analysiert + bericht.fehlgeschlagen >= MAX_ANALYSEN || budgetKnapp) break
    index += 1
    try {
      const text = await textFuerVideo(auftrag)
      if (!text.text.trim()) {
        await speichereAnalyse({ ...analyseBasis(auftrag), quelle: null, entwuerfe: null, modell: null, fehler: 'Kein Text für die Analyse.', versuche: auftrag.versuche + 1 })
        bericht.fehlgeschlagen += 1
        continue
      }
      const lauf = await analysiereVideo({
        kanal: auftrag.kanalName,
        titel: auftrag.titel,
        quelle: text.quelle,
        text: text.text,
        letzterAufruf,
        zuletztGenutzt,
      })
      letzterAufruf = lauf.letzterAufruf
      if (!lauf.ergebnis.ok && lauf.ergebnis.keyFehlt) {
        bericht.uebrig += warteschlange.length - index + 1
        merke(bericht, lauf.ergebnis.fehler)
        return bericht
      }
      if (lauf.ergebnis.ok) {
        const recommendedKey = waehleEmpfohlenenEntwurf(lauf.ergebnis.entwuerfe, zuletztGenutzt)
        const finaleEntwuerfe = {
          ...lauf.ergebnis.entwuerfe,
          recommended_key: recommendedKey,
        }
        await speichereAnalyse({
          ...analyseBasis(auftrag),
          quelle: text.quelle,
          entwuerfe: finaleEntwuerfe,
          modell: lauf.ergebnis.modell,
          fehler: null,
          versuche: auftrag.versuche + 1,
        })
        zuletztGenutzt.unshift(recommendedKey)
        bericht.analysiert += 1
        bericht.neue.push({
          videoId: auftrag.videoId,
          titel: auftrag.titel,
          kanalName: auftrag.kanalName,
        })
      } else {
        await speichereAnalyse({
          ...analyseBasis(auftrag),
          quelle: text.quelle,
          entwuerfe: null,
          modell: null,
          fehler: lauf.ergebnis.fehler,
          versuche: auftrag.versuche + 1,
        })
        bericht.fehlgeschlagen += 1
        merke(bericht, `${auftrag.titel}: ${lauf.ergebnis.fehler}`)
      }
    } catch (e) {
      const meldung = e instanceof Error ? e.message : 'Analyse fehlgeschlagen'
      bericht.fehlgeschlagen += 1
      merke(bericht, `${auftrag.titel}: ${meldung}`)
    }
  }
  bericht.uebrig += warteschlange.length - index
  return bericht
}

function analyseBasis(auftrag: Auftrag) {
  return {
    kanalId: auftrag.kanalId,
    videoId: auftrag.videoId,
    kanalName: auftrag.kanalName,
    titel: auftrag.titel,
    beschreibung: auftrag.beschreibung,
    veroeffentlichtAm: auftrag.veroeffentlichtAm,
  }
}

function ausRss(kanalId: string, kanalName: string | null, video: RssVideo): Auftrag {
  return {
    kanalId,
    kanalName: kanalName || 'Kanal',
    videoId: video.videoId,
    titel: video.titel,
    beschreibung: video.beschreibung,
    veroeffentlichtAm: video.veroeffentlichtAm,
    versuche: 0,
  }
}

async function kanalBereit(
  kanal: GespeicherterKanal,
  bericht: SyncBericht,
): Promise<{ channelId: string; playlistId: string } | null> {
  if (kanal.channelId && kanal.playlistId) return { channelId: kanal.channelId, playlistId: kanal.playlistId }
  try {
    const channelId = await channelIdAusHandle(kanal.handle)
    const playlistId = playlistIdAusChannelId(channelId)
    await speichereKanalAufloesung(kanal.id, { channelId, playlistId, kanalName: kanal.kanalName })
    return { channelId, playlistId }
  } catch (e) {
    const meldung = e instanceof Error ? e.message : 'Handle nicht auflösbar'
    await speichereKanalFehler(kanal.id, meldung)
    merke(bericht, meldung)
    return null
  }
}

function merke(bericht: SyncBericht, text: string) {
  if (bericht.hinweise.length >= 6) return
  bericht.hinweise.push(text.slice(0, 220))
}
