'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import type { LongformMusikTrack } from '@/lib/youtube/longform/longform-musik'
import { pruefeDatenQualitaetFaktenblatt } from '@/lib/youtube/longform-v2/data-quality-gate'
import { baueAnalyseProps } from '@/lib/youtube/longform/longform-props'
import { rendereAktienAnalyseImBrowser } from '@/lib/youtube/longform/longform-render-web'
import {
  LONGFORM_AKTIVE_ABSCHNITTE,
  LONGFORM_ABSCHNITT_TITEL,
  type LongformAbschnitt,
  type LongformAbschnittId,
  type LongformFakt,
  type LongformProjekt,
  type LongformProjektKurz,
  type LongformProjektZustand,
  type LongformSatz,
} from '@/lib/youtube/longform/longform-types'
import { berechneLongTimeline } from '@/remotion/longform/long-timeline'
import { LONG_FPS } from '@/remotion/longform/long-types'
import { LF_FELD, LF_KNOPF, LF_KNOPF_PRIMAER, lfApi, type ZustandAntwort } from './longform-api'
import { HalterLogos, LongformSatzEditor, StimmRegler } from './longform-satz.client'
import { LongformYoutubeUpload } from './longform-youtube-upload.client'

const LongformVorschau = dynamic(() => import('./longform-vorschau.client'), { ssr: false })

type Schritt = 'start' | 'fakten' | 'skript' | 'stimme' | 'vorschau'

const SCHRITTE: { id: Schritt; label: string }[] = [
  { id: 'start', label: '1 · Export' },
  { id: 'fakten', label: '2 · Fakten' },
  { id: 'skript', label: '3 · Skript' },
  { id: 'stimme', label: '4 · Stimme' },
  { id: 'vorschau', label: '5 · Video' },
]

const SCHLUSS_SZENEN = new Set(['abo_karte', 'disclaimer', 'schluss'])

/** Disclaimer und Cheers nur am Fazit. Der Like-Satz am Ende vom Moat bleibt. */
function ohneSchlussVorFazit(z: LongformProjektZustand): LongformProjektZustand {
  if (!z.skript) return z
  let weg = false
  const abschnitte = z.skript.abschnitte.map((a) => {
    if (a.id === 'fazit') return a
    const saetze = a.saetze.filter(
      (s) => (a.id === 'burggraben' && s.visual.szene === 'abo_karte') || (s.visual.fokus !== 'abo' && !SCHLUSS_SZENEN.has(s.visual.szene)),
    )
    if (saetze.length === a.saetze.length) return a
    weg = true
    return { ...a, saetze }
  })
  if (!weg) return z
  const ids = new Set(abschnitte.flatMap((a) => a.saetze.map((s) => s.id)))
  return {
    ...z,
    skript: { ...z.skript, abschnitte },
    stimme: { ...z.stimme, saetze: Object.fromEntries(Object.entries(z.stimme.saetze).filter(([k]) => ids.has(k))) },
    bilder: Object.fromEntries(Object.entries(z.bilder).filter(([k]) => ids.has(k))),
  }
}

function videoDauerMs(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.onloadedmetadata = () => {
      const ms = Math.round(v.duration * 1000)
      URL.revokeObjectURL(url)
      if (!Number.isFinite(ms) || ms < 500) reject(new Error('Länge der Datei nicht lesbar.'))
      else resolve(ms)
    }
    v.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Die Datei ist kein abspielbares Video.'))
    }
    v.src = url
  })
}

/** Frames im fertigen Film vor diesem Kapitel. Hochgeladene Datei zählt, sonst die Länge, die der Export hätte. */
function filmStartFuerKapitel(zustand: LongformProjektZustand, abschnittId: LongformAbschnittId, katalog: LongformMusikTrack[]): number | null {
  const skript = zustand.skript
  if (!skript) return null
  let frames = 0
  for (const id of LONGFORM_AKTIVE_ABSCHNITTE) {
    if (id === abschnittId) return frames
    const datei = zustand.kapitelDateien?.[id]
    if (datei?.dauerMs) {
      frames += Math.round((datei.dauerMs / 1000) * LONG_FPS)
      continue
    }
    const abschnitt = skript.abschnitte.find((a) => a.id === id)
    if (!abschnitt?.saetze.length) return null
    const props = baueAnalyseProps({ ...zustand, skript: { ...skript, abschnitte: [abschnitt] } }, katalog)
    if (!props) return null
    frames += berechneLongTimeline(props).durationInFrames
  }
  return frames
}

function kapitelStimmenFertig(zustand: LongformProjektZustand): boolean {
  const skript = zustand.skript
  if (!skript) return false
  return LONGFORM_AKTIVE_ABSCHNITTE.every((id) => {
    const abschnitt = skript.abschnitte.find((a) => a.id === id)
    return !!abschnitt?.saetze.length && abschnitt.saetze.every((s) => zustand.stimme.saetze[s.id]?.aktiv)
  })
}

function formatDauer(ms: number): string {
  const gesamt = Math.round(ms / 1000)
  return `${Math.floor(gesamt / 60)}:${String(gesamt % 60).padStart(2, '0')}`
}

function faktenNachGruppe(fakten: LongformFakt[]): { titel: string; items: LongformFakt[] }[] {
  const gruppen: { titel: string; prefix: string }[] = [
    { titel: '10.000 $', prefix: 'k10.' },
    { titel: 'Burggraben', prefix: 'moat.' },
    { titel: 'Scorecard', prefix: 'score.' },
    { titel: 'Unternehmen', prefix: 'firma.' },
  ]
  const rest: LongformFakt[] = []
  const out = gruppen.map((g) => {
    const items = fakten.filter((f) => f.id.startsWith(g.prefix))
    return { titel: g.titel, items }
  })
  for (const f of fakten) {
    if (!gruppen.some((g) => f.id.startsWith(g.prefix))) rest.push(f)
  }
  if (rest.length) out.push({ titel: 'Weitere', items: rest })
  return out.filter((g) => g.items.length)
}

export function LongformStudio() {
  const [projekte, setProjekte] = useState<LongformProjektKurz[]>([])
  const [projekt, setProjekt] = useState<LongformProjekt | null>(null)
  const [schritt, setSchritt] = useState<Schritt>('start')
  const [rohText, setRohText] = useState('')
  const [laeuft, setLaeuft] = useState<string | null>(null)
  const [pixabay, setPixabay] = useState(false)
  const [katalog, setKatalog] = useState<LongformMusikTrack[]>([])
  const [abschnittChat, setAbschnittChat] = useState<Record<string, string>>({})
  const [renderProzent, setRenderProzent] = useState<number | null>(null)
  const [renderId, setRenderId] = useState<LongformAbschnittId | null>(null)
  const [dirty, setDirty] = useState(false)
  const [musikLaeuft, setMusikLaeuft] = useState(false)
  const [musikFehler, setMusikFehler] = useState<string | null>(null)
  const [musikLauf, setMusikLauf] = useState(0)
  const [filmBlob, setFilmBlob] = useState<{ projektId: string; blob: Blob; dateiname: string } | null>(null)
  const uploadZiel = useRef<LongformAbschnittId | null>(null)
  const dateiEingabe = useRef<HTMLInputElement>(null)

  const z = projekt?.zustand ?? null

  useEffect(() => {
    if (!projekt) return
    const neu = ohneSchlussVorFazit(projekt.zustand)
    if (neu === projekt.zustand) return
    const id = projekt.id
    setProjekt({ ...projekt, zustand: neu })
    setDirty(false)
    void lfApi('/api/youtube/longform', { method: 'PATCH', json: { id, zustand: neu } }).catch(() => undefined)
  }, [projekt])
  const aktivesKapitel: LongformAbschnittId | null = (() => {
    if (!z) return null
    const gewaehlt = z.aktivesKapitel
    if (gewaehlt && (LONGFORM_AKTIVE_ABSCHNITTE as readonly string[]).includes(gewaehlt)) return gewaehlt
    return LONGFORM_AKTIVE_ABSCHNITTE.find((id) => !(z.freigegeben ?? []).includes(id)) ?? LONGFORM_AKTIVE_ABSCHNITTE[0] ?? null
  })()
  const alleFrei =
    z != null && LONGFORM_AKTIVE_ABSCHNITTE.every((id) => (z.freigegeben ?? []).includes(id))
  const sichtZustand = useMemo(() => {
    if (!z?.skript || !aktivesKapitel) return z
    return {
      ...z,
      skript: { ...z.skript, abschnitte: z.skript.abschnitte.filter((a) => a.id === aktivesKapitel) },
    }
  }, [z, aktivesKapitel])

  const ladeListe = useCallback(async () => {
    try {
      const r = await lfApi<{ projekte: LongformProjektKurz[] }>('/api/youtube/longform')
      setProjekte(r.projekte)
    } catch {
      /* Liste ist optional beim ersten Besuch */
    }
  }, [])

  useEffect(() => {
    void ladeListe()
    const sp = new URLSearchParams(window.location.search)
    const projektParam = sp.get('projekt')?.trim()
    if (projektParam) {
      const next = new URL(window.location.href)
      next.searchParams.delete('projekt')
      window.history.replaceState({}, '', next.pathname + next.search)
      void aktion('laden', async () => {
        const r = await lfApi<{ projekt: LongformProjekt }>(`/api/youtube/longform?id=${encodeURIComponent(projektParam)}`)
        setProjekt(r.projekt)
        setDirty(false)
        setSchritt(r.projekt.zustand.skript?.leitfrage ? 'skript' : 'fakten')
        toast.success(`${r.projekt.ticker} aus Fundamentaldaten übernommen.`)
      })
    }
    void fetch('/api/youtube/longform/bilder', { method: 'GET', cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return
        const j = (await res.json()) as { pixabay?: boolean }
        if (typeof j.pixabay === 'boolean') setPixabay(j.pixabay)
      })
      .catch(() => undefined)
    void lfApi<{ katalog: LongformMusikTrack[] }>('/api/youtube/longform/render', { method: 'GET' })
      .then((r) => setKatalog(r.katalog ?? []))
      .catch(() => undefined)
  }, [ladeListe])

  const musikSignatur = useMemo(() => {
    if (!z?.skript) return ''
    return z.skript.abschnitte
      .map((a) => {
        const zeilen = a.saetze.map((s) => {
          const st = z.stimme.saetze[s.id]
          const take = st?.takes.find((t) => t.id === st.aktiv) ?? st?.takes[st.takes.length - 1]
          return `${s.id}:${take?.dauerMs ?? 0}:${s.text.trim()}`
        })
        return `${a.id}\n${zeilen.join('\n')}`
      })
      .join('\n\n')
  }, [z?.skript, z?.stimme.saetze])

  const sichereElevenMusik = useCallback(
    async (projektId: string, abschnittId?: LongformAbschnittId): Promise<LongformProjektZustand | null> => {
      setMusikLaeuft(true)
      setMusikFehler(null)
      let aktuellZustand: LongformProjektZustand | null = null
      try {
        if (abschnittId) {
          const r = await lfApi<ZustandAntwort & { offen: number; erzeugtFuer?: LongformAbschnittId | null }>(
            '/api/youtube/longform/musik',
            { json: { id: projektId, abschnittId, forceAktiv: true } },
          )
          aktuellZustand = r.zustand
          setProjekt((aktuell) => {
            if (!aktuell || aktuell.id !== projektId) return aktuell
            return {
              ...aktuell,
              zustand: {
                ...aktuell.zustand,
                musik: { ...aktuell.zustand.musik, aktiv: true },
                musikStuecke: r.zustand.musikStuecke,
              },
            }
          })
          return aktuellZustand
        }
        let offen = 1
        let runden = 0
        while (offen > 0 && runden < 14) {
          runden += 1
          const vorherOffen = offen
          const r = await lfApi<ZustandAntwort & { offen: number; erzeugtFuer?: LongformAbschnittId | null }>(
            '/api/youtube/longform/musik',
            { json: { id: projektId, forceAktiv: true } },
          )
          aktuellZustand = r.zustand
          setProjekt((aktuell) => {
            if (!aktuell || aktuell.id !== projektId) return aktuell
            return {
              ...aktuell,
              zustand: {
                ...aktuell.zustand,
                musik: { ...aktuell.zustand.musik, aktiv: true },
                musikStuecke: r.zustand.musikStuecke,
              },
            }
          })
          offen = r.offen
          if (!r.erzeugtFuer && offen >= vorherOffen) break
        }
        return aktuellZustand
      } finally {
        setMusikLaeuft(false)
      }
    },
    [],
  )

  useEffect(() => {
    const id = projekt?.id
    if (!id || !musikSignatur || !z?.musik.aktiv) return
    let stop = false
    setMusikLaeuft(true)
    setMusikFehler(null)
    void (async () => {
      try {
        let offen = 1
        let runden = 0
        while (offen > 0 && !stop && runden < 14) {
          runden += 1
          const vorherOffen = offen
          const r = await lfApi<ZustandAntwort & { offen: number; erzeugtFuer?: LongformAbschnittId | null }>(
            '/api/youtube/longform/musik',
            { json: { id, forceAktiv: true } },
          )
          if (stop) return
          offen = r.offen
          setProjekt((aktuell) => {
            if (!aktuell || aktuell.id !== id) return aktuell
            return {
              ...aktuell,
              zustand: {
                ...aktuell.zustand,
                musik: { ...aktuell.zustand.musik, aktiv: true },
                musikStuecke: r.zustand.musikStuecke,
              },
            }
          })
          if (!r.erzeugtFuer && offen >= vorherOffen) break
        }
      } catch (e) {
        if (!stop) {
          const msg = e instanceof Error ? e.message : 'Musik fehlgeschlagen'
          setMusikFehler(msg)
          toast.error(msg)
        }
      } finally {
        if (!stop) setMusikLaeuft(false)
      }
    })()
    return () => {
      stop = true
    }
  }, [projekt?.id, musikSignatur, z?.musik.aktiv, musikLauf])

  async function aktion<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
    setLaeuft(name)
    try {
      return await fn()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Fehlgeschlagen')
      return null
    } finally {
      setLaeuft(null)
    }
  }

  async function speichereLokal(): Promise<void> {
    if (!projekt || !dirty) return
    await lfApi('/api/youtube/longform', { method: 'PATCH', json: { id: projekt.id, zustand: projekt.zustand } })
    setDirty(false)
  }

  const oeffne = (id: string) =>
    aktion('laden', async () => {
      const r = await lfApi<{ projekt: LongformProjekt }>(`/api/youtube/longform?id=${encodeURIComponent(id)}`)
      setProjekt(r.projekt)
      setDirty(false)
      setSchritt(r.projekt.zustand.skript?.leitfrage ? 'skript' : 'fakten')
    })

  const anlegen = () =>
    aktion('anlegen', async () => {
      let exportJson: unknown
      try {
        exportJson = JSON.parse(rohText)
      } catch {
        throw new Error('Kein gültiges JSON. Bitte Fundamentaldaten → Export JSON einfügen.')
      }
      const r = await lfApi<{ projekt: LongformProjekt }>('/api/youtube/longform', {
        json: { export: exportJson, thema: '' },
      })
      setProjekt(r.projekt)
      setDirty(false)
      setSchritt('fakten')
      await ladeListe()
      toast.success(`${r.projekt.ticker} geladen.`)
    })

  const jsonErsetzen = (datei: File | undefined) => {
    if (!projekt || !datei) return
    void aktion('json', async () => {
      let exportJson: unknown
      try {
        exportJson = JSON.parse(await datei.text())
      } catch {
        throw new Error('Kein gültiges JSON. Bitte Fundamentaldaten → Export JSON hochladen.')
      }
      const r = await lfApi<{ projekt: LongformProjekt }>('/api/youtube/longform', {
        json: { id: projekt.id, export: exportJson },
      })
      setProjekt(r.projekt)
      setDirty(false)
      toast.success('JSON übernommen. Die Charts nutzen die neuen Jahre.')
    })
  }

  const quelleHochladen = (datei: File | undefined) => {
    if (!projekt || !datei) return
    void aktion('quelle', async () => {
      const form = new FormData()
      form.set('id', projekt.id)
      form.set('datei', datei)
      const r = await lfApi<{ quellen: LongformProjektZustand['quellen'] }>('/api/youtube/longform/quelle', {
        method: 'POST',
        body: form,
      })
      setProjekt({ ...projekt, zustand: { ...projekt.zustand, quellen: r.quellen } })
      toast.success(`${datei.name} hinzugefügt.`)
    })
  }

  const leitfrageErzeugen = () =>
    aktion('leitfrage', async () => {
      await speichereLokal()
      const r = await lfApi<ZustandAntwort>('/api/youtube/longform/skript', {
        json: { id: projekt!.id, aktion: 'leitfrage', thema: z!.thema ?? '', hookHinweis: z!.hookHinweis ?? '', denkstufe: z!.denkstufe },
      })
      setProjekt({ ...projekt!, zustand: r.zustand })
      setDirty(false)
      setSchritt('skript')
      toast.success('Leitfrage gesetzt. Als Nächstes das Chart-Kapitel schreiben.')
    })

  const brollLaden = async (projektId: string) => {
    const r = await lfApi<ZustandAntwort & { gefuellt?: number }>('/api/youtube/longform/bilder', {
      json: { id: projektId, aktion: 'auto' },
    })
    setProjekt((p) => (p ? { ...p, zustand: r.zustand } : p))
    setDirty(false)
    return r.gefuellt ?? 0
  }

  const brollAuto = () =>
    aktion('broll', async () => {
      if (!projekt) return
      const n = await brollLaden(projekt.id)
      toast.success(n ? `${n} B-Roll-Bilder geladen.` : 'Keine offenen B-Roll-Sätze.')
    })

  const abschnittUmschreiben = (abschnittId: string) =>
    aktion(`chat-${abschnittId}`, async () => {
      const anweisung = (abschnittChat[abschnittId] ?? '').trim()
      if (anweisung.length < 3) throw new Error('Anweisung fehlt.')
      await speichereLokal()
      const r = await lfApi<ZustandAntwort>('/api/youtube/longform/skript', {
        json: { id: projekt!.id, aktion: 'chat', abschnittId, anweisung, denkstufe: z!.denkstufe },
      })
      setProjekt({ ...projekt!, zustand: r.zustand })
      setAbschnittChat((m) => ({ ...m, [abschnittId]: '' }))
      setDirty(false)
    })

  const erneutPruefen = () =>
    aktion('pruefen', async () => {
      await speichereLokal()
      const r = await lfApi<ZustandAntwort>('/api/youtube/longform/skript', {
        json: { id: projekt!.id, aktion: 'pruefen', denkstufe: z!.denkstufe },
      })
      setProjekt({ ...projekt!, zustand: r.zustand })
      setDirty(false)
      toast.success('Prüfung aktualisiert.')
    })

  const alleSprechen = async () => {
    if (!projekt) return
    const id = projekt.id
    const satzIds = (sichtZustand?.skript?.abschnitte ?? []).flatMap((a) => a.saetze.map((s) => s.id))
    await speichereLokal()
    let offen = 1
    while (offen > 0) {
      const r = await aktion('stimme-all', async () =>
        lfApi<ZustandAntwort & { offen?: number }>('/api/youtube/longform/stimme', {
          json: { id, aktion: 'sprechen', satzIds },
        }),
      )
      if (!r) break
      setProjekt((p) => (p ? { ...p, zustand: r.zustand } : p))
      setDirty(false)
      offen = r.offen ?? 0
      if (offen > 0) toast(`${offen} Sätze noch offen…`)
    }
    toast.success('Stimme fertig.')
  }

  const setzeZustand = (zustand: LongformProjektZustand) => {
    if (!projekt) return
    setProjekt({ ...projekt, zustand })
    setDirty(false)
  }

  const setzeSatzLokal = (abschnittId: string, satzId: string, satz: LongformSatz) => {
    if (!projekt?.zustand.skript) return
    const abschnitte = projekt.zustand.skript.abschnitte.map((a) =>
      a.id !== abschnittId ? a : { ...a, saetze: a.saetze.map((s) => (s.id === satzId ? satz : s)) },
    )
    setProjekt({
      ...projekt,
      zustand: { ...projekt.zustand, skript: { ...projekt.zustand.skript, abschnitte } },
    })
    setDirty(true)
  }

  const speichereDatei = (blob: Blob, dateiname: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = dateiname
    a.click()
    URL.revokeObjectURL(url)
  }

  /** Nur dieses Kapitel. Stimme und Bilder bleiben, es wird nichts neu geschrieben. */
  const ladeKapitelHerunter = (abschnittId: LongformAbschnittId) =>
    aktion('render', async () => {
      await speichereLokal()
      if (!projekt) throw new Error('Kein Projekt.')
      if (abschnittId === 'fazit' && projekt.zustand.investiert == null) {
        throw new Error('Vor dem Fazit die Disclosure wählen. Sie wird in diese Datei gesprochen.')
      }
      const frisch = await lfApi<{ projekt: LongformProjekt }>(`/api/youtube/longform?id=${encodeURIComponent(projekt.id)}`)
      let arbeitsZustand = frisch.projekt.zustand
      if (arbeitsZustand.musik.aktiv) {
        try {
          const mitMusik = await sichereElevenMusik(projekt.id, abschnittId)
          if (mitMusik) {
            arbeitsZustand = {
              ...arbeitsZustand,
              musik: { ...arbeitsZustand.musik, aktiv: true },
              musikStuecke: mitMusik.musikStuecke,
            }
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'ElevenLabs-Musik fehlgeschlagen.'
          setMusikFehler(msg)
          toast.error(`${msg} — Export nutzt Ambient-Fallback.`)
        }
      }
      setProjekt({ ...frisch.projekt, zustand: arbeitsZustand })
      const skript = arbeitsZustand.skript
      const abschnitt = skript?.abschnitte.find((a) => a.id === abschnittId)
      if (!abschnitt?.saetze.length || !skript) throw new Error('Dieses Kapitel hat noch kein Skript.')
      if (abschnitt.saetze.some((s) => !arbeitsZustand.stimme.saetze[s.id]?.aktiv)) {
        throw new Error('Erst alle Sätze dieses Kapitels sprechen.')
      }
      const roh = baueAnalyseProps({ ...arbeitsZustand, skript: { ...skript, abschnitte: [abschnitt] } }, katalog)
      if (!roh) throw new Error('Kapitel lässt sich nicht bauen.')
      const start = filmStartFuerKapitel(arbeitsZustand, abschnittId, katalog)
      const props = { ...roh, filmStartFrame: start ?? -1 }
      const hatAbo = berechneLongTimeline(props).abos.length > 0
      const ticker = frisch.projekt.ticker.replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'LF'
      const dateiname = `${ticker}-${abschnittId}.mp4`
      setRenderId(abschnittId)
      setRenderProzent(0)
      try {
        const blob = await rendereAktienAnalyseImBrowser(props, (p) => {
          if (Number.isFinite(p)) setRenderProzent(Math.max(0, Math.min(100, Math.round(p * 100))))
        })
        speichereDatei(blob, dateiname)
        setRenderProzent(100)
        toast.success(
          hatAbo
            ? `${dateiname} heruntergeladen. Die Like-und-Abo-Animation steckt in dieser Datei.`
            : start == null
              ? `${dateiname} heruntergeladen. Die Abo-Animation fehlt, weil ein früheres Kapitel noch keine Länge hat.`
              : `${dateiname} heruntergeladen. Prüf die Datei, dann lad sie hier hoch.`,
        )
      } finally {
        setRenderId(null)
      }
    })

  const ladeKapitelHoch = (abschnittId: LongformAbschnittId, file: File) =>
    aktion('hochladen', async () => {
      await speichereLokal()
      if (!projekt) return
      if (file.size > 180 * 1024 * 1024) throw new Error('Die Datei ist größer als 180 MB.')
      if (file.type && !file.type.includes('mp4')) throw new Error('Nur MP4.')
      const dauerMs = await videoDauerMs(file)
      const link = await lfApi<{ signedUrl: string }>('/api/youtube/longform/kapitel-datei', {
        json: { id: projekt.id, aktion: 'link', abschnittId },
      })
      const body = new FormData()
      body.append('cacheControl', '3600')
      body.append('', file)
      const put = await fetch(link.signedUrl, { method: 'PUT', body, headers: { 'x-upsert': 'true' } })
      if (!put.ok) throw new Error(`Upload abgelehnt (${put.status}).`)
      const r = await lfApi<ZustandAntwort>('/api/youtube/longform/kapitel-datei', {
        json: { id: projekt.id, aktion: 'merken', abschnittId, dauerMs },
      })
      setProjekt({ ...projekt, zustand: r.zustand })
      setDirty(false)
      toast.success(`${LONGFORM_ABSCHNITT_TITEL[abschnittId]} liegt bereit.`)
    })

  const entferneKapitelDatei = (abschnittId: LongformAbschnittId) =>
    aktion('hochladen', async () => {
      await speichereLokal()
      if (!projekt) return
      const r = await lfApi<ZustandAntwort>('/api/youtube/longform/kapitel-datei', {
        json: { id: projekt.id, aktion: 'entfernen', abschnittId },
      })
      setProjekt({ ...projekt, zustand: r.zustand })
      setDirty(false)
    })

  /** Ein MP4 aus Skript, Stimme und Bildern in der Cloud. Keine Kapitel-MP4 nötig. */
  const setzeFilmZusammen = () =>
    aktion('film', async () => {
      await speichereLokal()
      if (!projekt) throw new Error('Kein Projekt.')
      const frisch = await lfApi<{ projekt: LongformProjekt }>(`/api/youtube/longform?id=${encodeURIComponent(projekt.id)}`)
      let stand = frisch.projekt.zustand
      if (!stand.skript) throw new Error('Noch kein Skript.')
      if (!kapitelStimmenFertig(stand)) throw new Error('Erst alle Sätze in allen Kapiteln sprechen.')
      if (stand.investiert == null) throw new Error('Vor dem ganzen Video die Disclosure wählen.')
      if (stand.musik.aktiv) {
        try {
          const mitMusik = await sichereElevenMusik(projekt.id)
          if (mitMusik) {
            stand = {
              ...stand,
              musik: { ...stand.musik, aktiv: true },
              musikStuecke: mitMusik.musikStuecke,
            }
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'ElevenLabs-Musik fehlgeschlagen.'
          setMusikFehler(msg)
          toast.error(`${msg} — Export nutzt Ambient-Fallback.`)
        }
      }
      const props = baueAnalyseProps(stand, katalog)
      if (!props) throw new Error('Film lässt sich nicht bauen.')
      const ohneStimme = props.saetze.filter((s) => !s.audioUrl).length
      if (ohneStimme > 0) {
        throw new Error(
          `Stimme fehlt bei ${ohneStimme} von ${props.saetze.length} Sätzen. Die Audiodateien sind gespeichert, aber die Links kamen nicht an. Es wird kein stummes Video geschrieben.`,
        )
      }
      setProjekt({ ...frisch.projekt, zustand: stand })
      const ticker = frisch.projekt.ticker.replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'LF'
      const dateiname = `${ticker}-LF.mp4`
      setRenderProzent(0)

      const startRes = await fetch('/api/youtube/longform/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: projekt.id }),
      })

      if (startRes.status !== 501) {
        const startJson = (await startRes.json().catch(() => ({}))) as {
          ok?: boolean
          dateiname?: string
          fehler?: string
        }
        if (!startRes.ok || !startJson.ok || !startJson.dateiname) {
          throw new Error(startJson.fehler || 'Cloud-/Server-Render konnte nicht gestartet werden.')
        }
        const renderToken = startJson.dateiname
        for (;;) {
          const stRes = await fetch(`/api/youtube/render?datei=${encodeURIComponent(renderToken)}`, {
            cache: 'no-store',
          })
          const st = (await stRes.json().catch(() => ({}))) as {
            status?: 'laeuft' | 'fertig' | 'fehler'
            prozent?: number
            fehler?: string
          }
          if (st.status === 'fehler') {
            throw new Error(st.fehler || 'Cloud-/Server-Render fehlgeschlagen.')
          }
          if (typeof st.prozent === 'number' && Number.isFinite(st.prozent)) {
            setRenderProzent(Math.max(0, Math.min(99, Math.round(st.prozent))))
          }
          if (st.status === 'fertig') break
          await new Promise((r) => setTimeout(r, 2500))
        }

        const dlUrl = `/api/youtube/render?datei=${encodeURIComponent(renderToken)}&download=1`
        try {
          const dlRes = await fetch(dlUrl)
          if (!dlRes.ok) throw new Error(`Download fehlgeschlagen (HTTP ${dlRes.status}).`)
          const blob = await dlRes.blob()
          speichereDatei(blob, dateiname)
          setFilmBlob({ projektId: projekt.id, blob, dateiname })
          setRenderProzent(100)
          toast.success(`${dateiname} heruntergeladen — bereit für den direkten YouTube-Upload.`)
        } catch {
          const a = document.createElement('a')
          a.href = dlUrl
          a.download = dateiname
          a.target = '_blank'
          a.rel = 'noreferrer'
          a.click()
          setRenderProzent(100)
          toast.success(`${dateiname} wird heruntergeladen.`)
        }
        return
      }

      const blob = await rendereAktienAnalyseImBrowser({ ...props, filmStartFrame: null }, (p) => {
        if (Number.isFinite(p)) setRenderProzent(Math.max(0, Math.min(100, Math.round(p * 100))))
      })
      speichereDatei(blob, dateiname)
      setFilmBlob({ projektId: projekt.id, blob, dateiname })
      setRenderProzent(100)
      toast.success(`${dateiname} heruntergeladen — bereit für den direkten YouTube-Upload.`)
    })

  const loeschen = () =>
    aktion('loeschen', async () => {
      if (!projekt) return
      if (!window.confirm(`${projekt.ticker} wirklich löschen?`)) return
      await lfApi(`/api/youtube/longform?id=${encodeURIComponent(projekt.id)}`, { method: 'DELETE' })
      setProjekt(null)
      setSchritt('start')
      await ladeListe()
    })

  const loescheAusListe = (p: LongformProjektKurz) =>
    aktion(`loeschen-${p.id}`, async () => {
      if (!window.confirm(`${p.ticker} · ${p.firmenname} wirklich dauerhaft entfernen?`)) return
      await lfApi(`/api/youtube/longform?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' })
      if (projekt?.id === p.id) {
        setProjekt(null)
        setSchritt('start')
      }
      await ladeListe()
      toast.success(`${p.ticker} entfernt.`)
    })

  const vorschauProps = useMemo(() => {
    if (!z?.skript || !aktivesKapitel) return null
    const abschnitt = z.skript.abschnitte.find((a) => a.id === aktivesKapitel)
    if (!abschnitt?.saetze.length) return null
    const props = baueAnalyseProps({ ...z, skript: { ...z.skript, abschnitte: [abschnitt] } }, katalog)
    if (!props) return null
    const start = filmStartFuerKapitel(z, aktivesKapitel, katalog)
    return { ...props, filmStartFrame: start ?? -1 }
  }, [z, aktivesKapitel, katalog])

  const chart10kNeu = () => {
    if (!projekt) return
    if (!window.confirm('Der 10-Jahres-Chart wird mit den aktuellen Kursen neu gerechnet. Das Skript und die MP4 von „10 years, $10,000“ werden gelöscht. Die anderen Kapitel bleiben. Danach oben auf Kapitel schreiben.')) return
    void aktion('chart10k', async () => {
      const r = await lfApi<ZustandAntwort>('/api/youtube/longform/skript', {
        json: { id: projekt.id, aktion: 'chart10k-neu' },
      })
      setProjekt({ ...projekt, zustand: r.zustand })
      setDirty(false)
      const endwert = r.zustand.faktenblatt.fakten.find((f) => f.id === 'k10.endwert')?.text
      toast.success(endwert ? `10.000 $ sind jetzt ${endwert}. Oben auf Kapitel schreiben.` : 'Chart aktualisiert. Oben auf Kapitel schreiben.')
    })
  }

  const speichereZustand = (zustand: LongformProjektZustand) =>
    aktion('speichern', async () => {
      if (!projekt) return
      await lfApi('/api/youtube/longform', { method: 'PATCH', json: { id: projekt.id, zustand } })
      setProjekt({ ...projekt, zustand })
      setDirty(false)
    })

  const waehleKapitel = (id: LongformAbschnittId) => {
    if (!projekt || !z) return
    void speichereZustand({ ...z, aktivesKapitel: id })
  }

  const kapitelSchreiben = () =>
    aktion('kapitel', async () => {
      if (!projekt || !aktivesKapitel) return
      await speichereLokal()
      const r = await lfApi<ZustandAntwort>('/api/youtube/longform/skript', {
        json: { id: projekt.id, aktion: 'kapitel', abschnittId: aktivesKapitel, denkstufe: z?.denkstufe },
      })
      setProjekt({ ...projekt, zustand: { ...r.zustand, aktivesKapitel } })
      setDirty(false)
      toast.success('Kapitel geschrieben.')
    })

  const gibFrei = () => {
    if (!projekt || !z || !aktivesKapitel) return
    const da = z.skript?.abschnitte.some((a) => a.id === aktivesKapitel && a.saetze.length)
    if (!da) return
    const frei = new Set(z.freigegeben ?? [])
    frei.add(aktivesKapitel)
    void speichereZustand({ ...z, freigegeben: [...frei], aktivesKapitel })
  }

  const verwerfeSkript = () => {
    if (!projekt || !z?.skript || !aktivesKapitel) return
    const abschnitt = z.skript.abschnitte.find((a) => a.id === aktivesKapitel)
    if (!abschnitt?.saetze.length) return
    const titel = LONGFORM_ABSCHNITT_TITEL[aktivesKapitel]
    if (!window.confirm(`Das Skript von „${titel}“ wird gelöscht. Die anderen Kapitel bleiben. Danach kannst du es neu schreiben lassen.`)) return
    const weg = new Set(abschnitt.saetze.map((s) => s.id))
    const saetze = { ...z.stimme.saetze }
    const bilder = { ...z.bilder }
    for (const id of weg) {
      delete saetze[id]
      delete bilder[id]
    }
    const frei = (z.freigegeben ?? []).filter((id) => id !== aktivesKapitel)
    void speichereZustand({
      ...z,
      freigegeben: frei,
      aktivesKapitel,
      skript: { ...z.skript, abschnitte: z.skript.abschnitte.filter((a) => a.id !== aktivesKapitel) },
      stimme: { ...z.stimme, saetze },
      bilder,
    })
  }

  const nimmZurueck = () => {
    if (!projekt || !z || !aktivesKapitel) return
    if (!(z.freigegeben ?? []).includes(aktivesKapitel)) return
    void speichereZustand({
      ...z,
      freigegeben: (z.freigegeben ?? []).filter((id) => id !== aktivesKapitel),
      aktivesKapitel,
    })
  }

  const satzAnzahl = z?.skript?.abschnitte.reduce((n, a) => n + a.saetze.length, 0) ?? 0
  const stimmeFertig =
    z?.skript?.abschnitte.every((a) => a.saetze.every((s) => z.stimme.saetze[s.id]?.aktiv)) ?? false

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {SCHRITTE.map((s) => (
          <button
            key={s.id}
            type="button"
            disabled={!projekt && s.id !== 'start'}
            onClick={() => setSchritt(s.id)}
            className={`rounded-xl px-3 py-1.5 text-sm ${
              schritt === s.id
                ? 'bg-red-600 text-white'
                : 'border border-[var(--app-border)] text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)] disabled:opacity-40'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {schritt === 'start' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Export</h2>
          </div>
          <div className="space-y-3 px-4 py-3 sm:px-5 sm:py-4">
            <p className="text-sm text-[var(--app-text-muted)]">
              Einstieg ist der 10-Jahres-Chart (~90 Sek.). Danach Geschäft (gezeichnet), Burggraben und die weiteren Kapitel.
            </p>
            <textarea
              value={rohText}
              onChange={(e) => setRohText(e.target.value)}
              placeholder="JSON aus Fundamentaldaten → Export JSON hier einfügen"
              rows={7}
              spellCheck={false}
              className={`${LF_FELD} font-mono text-xs`}
            />
            <div className="flex flex-wrap items-center gap-3">
              <label className={`${LF_KNOPF} cursor-pointer`}>
                JSON-Datei wählen
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    void f.text().then(setRohText)
                  }}
                />
              </label>
            </div>
            <button type="button" className={LF_KNOPF_PRIMAER} disabled={!rohText.trim() || laeuft != null} onClick={() => void anlegen()}>
              {laeuft === 'anlegen' ? 'Lädt Kurse + Fakten…' : 'Projekt anlegen'}
            </button>

            {projekte.length ? (
              <div className="border-t border-[var(--app-border)] pt-3">
                <h3 className="mb-2 text-sm font-medium text-[var(--app-text)]">Letzte Projekte</h3>
                <ul className="space-y-1.5">
                  {projekte.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-1 hover:bg-[var(--app-surface-muted)]/60">
                      <button type="button" className="text-left text-sm text-red-400 hover:underline" onClick={() => void oeffne(p.id)}>
                        {p.ticker} · {p.firmenname}
                        <span className="ml-2 text-[var(--app-text-muted)]">{new Date(p.aktualisiertAm).toLocaleString('de-DE')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={laeuft != null}
                        onClick={() => void loescheAusListe(p)}
                        className="shrink-0 rounded-md border border-[var(--app-border)] px-2 py-0.5 text-xs text-[var(--app-text-muted)] transition hover:border-red-500/60 hover:bg-red-500/10 hover:text-red-300 disabled:opacity-40"
                        title="Projekt inkl. Dateien dauerhaft löschen"
                      >
                        {laeuft === `loeschen-${p.id}` ? 'Löscht…' : 'Entfernen'}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {projekt && z && schritt !== 'start' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--app-border)] px-4 py-2 text-sm">
          <span className="font-semibold text-[var(--app-text)]">
            {projekt.ticker} · {projekt.firmenname}
          </span>
          <button type="button" className={LF_KNOPF} disabled={laeuft != null} onClick={chart10kNeu}>
            {laeuft === 'chart10k' ? 'Rechnet Kurse…' : '10 years neu'}
          </button>
          <label className={`${LF_KNOPF} cursor-pointer`}>
            {laeuft === 'json' ? 'Liest JSON…' : 'Neue JSON'}
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              disabled={laeuft != null}
              onChange={(e) => {
                const datei = e.target.files?.[0]
                e.target.value = ''
                jsonErsetzen(datei)
              }}
            />
          </label>
          <span className="text-[var(--app-text-muted)]">{alleFrei ? 'Alle Kapitel frei' : 'Kapitelwahl frei'}</span>
          <div className="flex flex-wrap gap-1.5">
            {LONGFORM_AKTIVE_ABSCHNITTE.map((id) => {
              const hat = z.skript?.abschnitte.some((a) => a.id === id && a.saetze.length > 0)
              const frei = (z.freigegeben ?? []).includes(id)
              const dran = id === aktivesKapitel
              return (
                <button
                  key={id}
                  type="button"
                  disabled={laeuft != null}
                  onClick={() => waehleKapitel(id)}
                  title={frei ? 'freigegeben' : hat ? 'Skript da' : 'noch offen'}
                  className={`rounded-lg px-2.5 py-1 text-xs ${
                    dran
                      ? 'bg-red-600 text-white'
                      : frei
                        ? 'border border-emerald-600/50 bg-emerald-500/10 text-emerald-200'
                        : hat
                          ? 'border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text)]'
                          : 'border border-dashed border-[var(--app-border)] text-[var(--app-text-muted)]'
                  }`}
                >
                  {LONGFORM_ABSCHNITT_TITEL[id]}
                </button>
              )
            })}
          </div>
          <button
            type="button"
            className={LF_KNOPF_PRIMAER}
            disabled={laeuft != null || !kapitelStimmenFertig(z) || z.investiert == null}
            onClick={() => void setzeFilmZusammen()}
          >
            {laeuft === 'film' ? `Ganzes Video… ${renderProzent ?? 0}%` : 'Ganzes Video laden'}
          </button>
          {aktivesKapitel && !z.skript?.abschnitte.some((a) => a.id === aktivesKapitel && a.saetze.length) ? (
            <button type="button" className={LF_KNOPF_PRIMAER} disabled={laeuft != null || z.gewaehlterHook == null} onClick={() => void kapitelSchreiben()}>
              {laeuft === 'kapitel' ? 'Schreibt…' : `${LONGFORM_ABSCHNITT_TITEL[aktivesKapitel]} schreiben`}
            </button>
          ) : aktivesKapitel ? (
            <>
              {(z.freigegeben ?? []).includes(aktivesKapitel) ? (
                <button type="button" className={LF_KNOPF} disabled={laeuft != null} onClick={nimmZurueck}>
                  Freigabe zurück
                </button>
              ) : (
                <button type="button" className={LF_KNOPF_PRIMAER} disabled={laeuft != null} onClick={gibFrei}>
                  Kapitel freigeben
                </button>
              )}
              <button type="button" className={LF_KNOPF} disabled={laeuft != null} onClick={verwerfeSkript}>
                Skript entfernen
              </button>
            </>
          ) : null}
          <label className="flex items-center gap-2 text-[var(--app-text-muted)]">
            Export
            <select
              value={z.wiedergabeTempo === 1.1 ? '1.1' : '1'}
              onChange={(e) => {
                const wiedergabeTempo = e.target.value === '1.1' ? (1.1 as const) : (1 as const)
                setProjekt({ ...projekt, zustand: { ...z, wiedergabeTempo } })
                setDirty(true)
              }}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
              title="Nur beim Rendern. Takes bleiben bei 1,0."
            >
              <option value="1">1,0×</option>
              <option value="1.1">1,1×</option>
            </select>
          </label>
          <label className="ml-auto flex items-center gap-2 text-[var(--app-text-muted)]">
            Denkstufe
            <select
              value={z.denkstufe}
              onChange={(e) => {
                const denkstufe = e.target.value as LongformProjektZustand['denkstufe']
                setProjekt({ ...projekt, zustand: { ...z, denkstufe } })
                setDirty(true)
              }}
              className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
            >
              <option value="low">low (günstig)</option>
              <option value="medium">medium</option>
              <option value="high">high (teurer)</option>
            </select>
          </label>
          <button type="button" className={LF_KNOPF} disabled={!dirty || laeuft != null} onClick={() => void aktion('speichern', speichereLokal)}>
            {dirty ? 'Speichern' : 'Gespeichert'}
          </button>
          <button type="button" className={LF_KNOPF} disabled={laeuft != null} onClick={() => void loeschen()}>
            Löschen
          </button>
        </div>
      ) : null}

      {projekt && z && schritt === 'fakten' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex items-center justify-between px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Faktenblatt</h2>
            <button type="button" className={LF_KNOPF_PRIMAER} disabled={laeuft != null} onClick={() => void leitfrageErzeugen()}>
              {laeuft === 'leitfrage' ? 'Schreibt Leitfrage…' : 'Leitfrage erzeugen → Skript'}
            </button>
          </div>
          <div className="space-y-4 px-4 py-3 sm:px-5 sm:py-4">
            {(() => {
              const dq = z.faktenblatt.datenQualitaet ?? pruefeDatenQualitaetFaktenblatt(z.faktenblatt)
              const tone =
                dq.status === 'pass'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
                  : dq.status === 'block'
                    ? 'border-red-500/40 bg-red-500/10 text-red-100'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
              const badge = dq.status === 'pass' ? 'GEPRÜFT' : dq.status === 'block' ? 'FEHLER' : 'HINWEISE'
              return (
                <div className={`rounded-lg border px-3 py-2.5 text-xs ${tone}`}>
                  <div className="mb-1.5 flex items-center justify-between font-semibold">
                    <span>Datenqualitäts-Gate: {badge}</span>
                    <span>{dq.score}%</span>
                  </div>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {dq.checks.map((c) => (
                      <div key={c.id} className="flex items-center gap-1.5">
                        <span>{c.severity === 'error' ? '✕' : c.ok ? '✓' : '⚠'}</span>
                        <span className="font-medium">{c.label}:</span>
                        <span className="opacity-85">{c.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}
            {z.faktenblatt.hinweise.length ? (
              <ul className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
                {z.faktenblatt.hinweise.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <Meta label="Export" wert={z.faktenblatt.exportDatum.slice(0, 10)} />
              <Meta label="Kursdatum" wert={z.faktenblatt.kursDatum?.slice(0, 10) ?? '—'} />
              <Meta label="Im Depot" wert={z.faktenblatt.imDepot == null ? 'unbekannt' : z.faktenblatt.imDepot ? 'ja' : 'nein'} />
            </div>
            {z.faktenblatt.chart ? (
              <p className="text-sm text-[var(--app-text)]">
                10.000 $ → <strong>{z.faktenblatt.chart.endwertGesamt.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}</strong>
                {z.faktenblatt.chart.endwertSpy != null ? (
                  <>
                    {' '}
                    · S&P 500 → {z.faktenblatt.chart.endwertSpy.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}
                  </>
                ) : null}
              </p>
            ) : null}
            {faktenNachGruppe(z.faktenblatt.fakten).map((g) => (
              <div key={g.titel}>
                <h3 className="mb-1 text-sm font-medium text-[var(--app-text)]">{g.titel}</h3>
                <div className="overflow-x-auto rounded-lg border border-[var(--app-border)]">
                  <table className="w-full text-left text-xs">
                    <tbody>
                      {g.items.map((f) => (
                        <tr key={f.id} className="border-t border-[var(--app-border)] first:border-0">
                          <td className="px-2 py-1.5 font-mono text-[var(--app-text-muted)]">{f.id}</td>
                          <td className="px-2 py-1.5 text-[var(--app-text)]">{f.label}</td>
                          <td className="px-2 py-1.5 font-medium text-[var(--app-text)]">{f.text}</td>
                          <td className="px-2 py-1.5 text-[var(--app-text-muted)]">{f.stichtag.slice(0, 10)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            <div>
              <h3 className="mb-2 text-sm font-medium text-[var(--app-text)]">Zusatzquellen</h3>
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${LF_KNOPF} cursor-pointer`}>
                  PDF / Bild / Text hochladen
                  <input
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp,text/plain,.md"
                    className="hidden"
                    onChange={(e) => quelleHochladen(e.target.files?.[0])}
                  />
                </label>
                {z.quellen.map((q) => (
                  <span key={q.id} className="rounded-lg border border-[var(--app-border)] px-2 py-1 text-xs text-[var(--app-text-muted)]">
                    {q.name}
                  </span>
                ))}
              </div>
            </div>
            <HookHinweisFeld
              wert={z.hookHinweis ?? ''}
              onChange={(hookHinweis) => {
                setProjekt({ ...projekt, zustand: { ...z, hookHinweis } })
                setDirty(true)
              }}
            />
          </div>
        </section>
      ) : null}

      {projekt && z?.skript && schritt === 'skript' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Skript</h2>
            <span className="text-xs text-[var(--app-text-muted)]">
              {satzAnzahl} Sätze · Leitfrage: {z.skript.leitfrage}
            </span>
            <button type="button" className={`${LF_KNOPF} ml-auto`} disabled={laeuft != null} onClick={() => void erneutPruefen()}>
              {laeuft === 'pruefen' ? 'Prüft…' : 'Erneut prüfen'}
            </button>
            <button type="button" className={LF_KNOPF} disabled={laeuft != null} onClick={() => void brollAuto()}>
              {laeuft === 'broll' ? 'Vorschläge…' : 'B-Roll-Vorschläge'}
            </button>
            <button type="button" className={LF_KNOPF_PRIMAER} onClick={() => setSchritt('stimme')}>
              Weiter zur Stimme
            </button>
          </div>
          <div className="space-y-6 px-4 py-3 sm:px-5 sm:py-4">
            {aktivesKapitel && !(sichtZustand?.skript?.abschnitte.length) ? (
              <p className="text-sm text-[var(--app-text-muted)]">
                Für {LONGFORM_ABSCHNITT_TITEL[aktivesKapitel]} liegt kein Skript. Oben „{LONGFORM_ABSCHNITT_TITEL[aktivesKapitel]} schreiben“ — oder ein anderes Kapitel wählen.
              </p>
            ) : null}
            {(sichtZustand?.skript?.abschnitte ?? []).map((a) => (
              <AbschnittBlock
                key={a.id}
                abschnitt={a}
                projektId={projekt.id}
                zustand={z}
                pixabay={pixabay}
                chat={abschnittChat[a.id] ?? ''}
                onChat={(t) => setAbschnittChat((m) => ({ ...m, [a.id]: t }))}
                onChatLos={() => void abschnittUmschreiben(a.id)}
                chatBusy={laeuft === `chat-${a.id}`}
                onLokal={(satzId, satz) => setzeSatzLokal(a.id, satzId, satz)}
                onZustand={setzeZustand}
                vorAktion={speichereLokal}
              />
            ))}
          </div>
        </section>
      ) : null}

      {projekt && z?.skript && schritt === 'stimme' ? (
        <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Stimme</h2>
            <span className="text-xs text-[var(--app-text-muted)]">{stimmeFertig ? 'Alle Sätze vertont' : 'Einzelne Sätze können neu gesprochen werden'}</span>
            <button
              type="button"
              className={`${LF_KNOPF_PRIMAER} ml-auto`}
              disabled={laeuft != null}
              onClick={() =>
                void aktion('stimme-settings', async () => {
                  await lfApi('/api/youtube/longform/stimme', {
                    json: { id: projekt.id, aktion: 'einstellungen', einstellungen: z.stimme.global },
                  })
                  await alleSprechen()
                  setSchritt('vorschau')
                })
              }
            >
              {laeuft?.startsWith('stimme') ? 'Spricht…' : 'Alle fehlenden sprechen'}
            </button>
          </div>
          <div className="space-y-4 px-4 py-3 sm:px-5 sm:py-4">
            <StimmRegler
              wert={z.stimme.global}
              onChange={(global) => {
                setProjekt({ ...projekt, zustand: { ...z, stimme: { ...z.stimme, global } } })
                setDirty(true)
              }}
            />
            {(sichtZustand?.skript?.abschnitte ?? []).map((a) => (
              <div key={a.id} className="space-y-2">
                <h3 className="text-sm font-medium text-[var(--app-text)]">{a.titel}</h3>
                {a.saetze.map((s) => (
                  <LongformSatzEditor
                    key={s.id}
                    projektId={projekt.id}
                    abschnittId={a.id}
                    satz={s}
                    zustand={z}
                    pixabay={pixabay}
                    onLokal={(ns) => setzeSatzLokal(a.id, s.id, ns)}
                    onZustand={setzeZustand}
                    vorAktion={speichereLokal}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {projekt && z?.skript && schritt === 'vorschau' ? (
        <>
          <section className="app-section-shell">
          <div className="app-surface-card-header flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">Vorschau & Render</h2>
            <label className="ml-auto flex items-center gap-2 text-xs text-[var(--app-text-muted)]">
              Disclosure
              <select
                value={z.investiert === true ? 'ja' : z.investiert === false ? 'nein' : ''}
                onChange={(e) => {
                  const investiert = e.target.value === 'ja' ? true : e.target.value === 'nein' ? false : null
                  setProjekt({ ...projekt, zustand: { ...z, investiert } })
                  setDirty(true)
                }}
                className="rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-2 py-1 text-[var(--app-text)]"
              >
                <option value="">Noch nicht gewählt</option>
                <option value="ja">Ich bin investiert</option>
                <option value="nein">Ich bin nicht investiert</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--app-text-muted)]">
              <input
                type="checkbox"
                checked={z.musik.aktiv}
                onChange={(e) => {
                  const aktiv = e.target.checked
                  setMusikFehler(null)
                  setProjekt({ ...projekt, zustand: { ...z, musik: { ...z.musik, aktiv } } })
                  setDirty(true)
                  if (aktiv) setMusikLauf((n) => n + 1)
                }}
              />
              Musik an
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--app-text-muted)]">
              Pegel
              <input
                type="range"
                min={0}
                max={100}
                value={z.musik.pegel > 0 && z.musik.pegel <= 2 ? Math.round(z.musik.pegel * 100) : Math.round(z.musik.pegel)}
                onChange={(e) => {
                  setProjekt({ ...projekt, zustand: { ...z, musik: { ...z.musik, pegel: Number(e.target.value) } } })
                  setDirty(true)
                }}
              />
            </label>
            {z.musik.aktiv && z.skript?.abschnitte.length ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[var(--app-text-muted)]">
                  {musikLaeuft
                    ? `ElevenLabs-Bibliothek wird zugewiesen… (${Object.keys(z.musikStuecke ?? {}).length}/${z.skript.abschnitte.length})`
                    : `Musik: ${Object.keys(z.musikStuecke ?? {}).length}/${z.skript.abschnitte.length} Eleven-Bibliothek (Spar-Modus)${
                        Object.keys(z.musikStuecke ?? {}).length < z.skript.abschnitte.length ? ' (Rest: Ambient-Fallback)' : ''
                      }`}
                </span>
                <button
                  type="button"
                  className={LF_KNOPF}
                  disabled={laeuft != null || musikLaeuft || !z.skript.abschnitte.some((a) => a.saetze.length > 0)}
                  onClick={() => {
                    void (async () => {
                      try {
                        await speichereLokal()
                        await sichereElevenMusik(projekt.id)
                        toast.success('ElevenLabs-Musikbetten sind aktuell.')
                      } catch (e) {
                        const msg = e instanceof Error ? e.message : 'ElevenLabs-Musik fehlgeschlagen.'
                        setMusikFehler(msg)
                        toast.error(msg)
                      }
                    })()
                  }}
                >
                  {musikLaeuft ? 'Musik wird erzeugt…' : 'ElevenLabs-Musik erzeugen'}
                </button>
                {musikFehler ? <span className="text-xs text-red-400">{musikFehler}</span> : null}
              </div>
            ) : null}
            <button
              type="button"
              className={LF_KNOPF_PRIMAER}
              disabled={laeuft != null || !kapitelStimmenFertig(z) || z.investiert == null}
              onClick={() => void setzeFilmZusammen()}
            >
              {laeuft === 'film' ? `Ganzes Video… ${renderProzent ?? 0}%` : 'Ganzes Video laden'}
            </button>
          </div>
          <div className="space-y-3 px-4 py-3 sm:px-5 sm:py-4">
            <p className="text-sm text-[var(--app-text-muted)]">
              Ganzes Video laden nimmt Skript, Stimme und Bilder aus der Cloud und schreibt eine Datei. Fehlt eine Stimme, bricht es sofort ab, statt einen stummen Film zu speichern. Die Kapitel musst du vorher nicht herunterladen oder wieder hochladen. Der Film ist ein Stück, der Abspann-Halt liegt nur am Schluss.
            </p>
            <p className="text-sm text-[var(--app-text-muted)]">
              Musik und Disclosure stecken in der Kapiteldatei. Stell sie ein, bevor du das Kapitel lädst. Das Fazit erst laden, wenn die Disclosure gewählt ist.
            </p>
            <input
              ref={dateiEingabe}
              type="file"
              accept="video/mp4"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                const ziel = uploadZiel.current
                e.target.value = ''
                if (file && ziel) void ladeKapitelHoch(ziel, file)
              }}
            />
            <div className="space-y-2">
              {LONGFORM_AKTIVE_ABSCHNITTE.map((id) => {
                const abschnitt = z.skript?.abschnitte.find((a) => a.id === id)
                const stimmeDa = !!abschnitt?.saetze.length && abschnitt.saetze.every((s) => z.stimme.saetze[s.id]?.aktiv)
                const datei = z.kapitelDateien?.[id]
                const dran = id === aktivesKapitel
                const frei = (z.freigegeben ?? []).includes(id)
                return (
                  <div
                    key={id}
                    className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 ${dran ? 'border-red-600' : 'border-[var(--app-border)]'}`}
                  >
                    <button
                      type="button"
                      className="min-w-40 text-left text-sm text-[var(--app-text)]"
                      disabled={laeuft != null}
                      onClick={() => waehleKapitel(id)}
                    >
                      {LONGFORM_ABSCHNITT_TITEL[id]}
                      {dran ? <span className="ml-2 text-xs text-red-400">dran</span> : null}
                      {frei ? <span className="ml-2 text-xs text-emerald-400">frei</span> : null}
                    </button>
                    <div className="text-xs text-[var(--app-text-muted)]">
                      {datei ? `hochgeladen · ${formatDauer(datei.dauerMs)}` : stimmeDa ? 'bereit zum Laden' : 'noch keine Stimme'}
                    </div>
                    <button
                      type="button"
                      className={`${LF_KNOPF} ml-auto`}
                      disabled={laeuft != null || !stimmeDa || (id === 'fazit' && z.investiert == null)}
                      onClick={() => void ladeKapitelHerunter(id)}
                    >
                      {laeuft === 'render' && renderId === id ? `Lädt… ${renderProzent ?? 0}%` : 'MP4 laden'}
                    </button>
                    <button
                      type="button"
                      className={LF_KNOPF}
                      disabled={laeuft != null}
                      onClick={() => {
                        uploadZiel.current = id
                        dateiEingabe.current?.click()
                      }}
                    >
                      Hochladen
                    </button>
                    {datei ? (
                      <button type="button" className={LF_KNOPF} disabled={laeuft != null} onClick={() => void entferneKapitelDatei(id)}>
                        Entfernen
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
            {(laeuft === 'render' || laeuft === 'film') && renderProzent != null ? (
              <div className="h-2 overflow-hidden rounded-full bg-[var(--app-surface-muted)]">
                <div className="h-full bg-red-600 transition-[width]" style={{ width: `${renderProzent}%` }} />
              </div>
            ) : null}
            {vorschauProps ? <LongformVorschau props={vorschauProps} /> : null}
          </div>
        </section>
          <LongformYoutubeUpload
            projektId={projekt.id}
            zustand={z}
            katalog={katalog}
            gerendertesBlob={
              filmBlob?.projektId === projekt.id ? { blob: filmBlob.blob, dateiname: filmBlob.dateiname } : null
            }
            disabled={laeuft != null}
          />
        </>
      ) : null}
    </div>
  )
}

function HookHinweisFeld({ wert, onChange }: { wert: string; onChange: (wert: string) => void }) {
  return (
    <label className="block text-sm text-[var(--app-text-muted)]">
      Winkel für die Leitfrage (optional)
      <textarea
        value={wert}
        onChange={(e) => onChange(e.target.value.slice(0, 2000))}
        rows={3}
        maxLength={2000}
        placeholder="z. B. Fokus auf Preismacht und ob der AI-Boom schon eingepreist ist."
        className={`${LF_FELD} mt-1`}
      />
    </label>
  )
}

function Meta({ label, wert }: { label: string; wert: string }) {
  return (
    <div className="rounded-lg border border-[var(--app-border)] px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-[var(--app-text-muted)]">{label}</div>
      <div className="text-sm text-[var(--app-text)]">{wert}</div>
    </div>
  )
}

function AbschnittBlock({
  abschnitt,
  projektId,
  zustand,
  pixabay,
  chat,
  onChat,
  onChatLos,
  chatBusy,
  onLokal,
  onZustand,
  vorAktion,
}: {
  abschnitt: LongformAbschnitt
  projektId: string
  zustand: LongformProjektZustand
  pixabay: boolean
  chat: string
  onChat: (t: string) => void
  onChatLos: () => void
  chatBusy: boolean
  onLokal: (satzId: string, satz: LongformSatz) => void
  onZustand: (z: LongformProjektZustand) => void
  vorAktion: () => Promise<void>
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <h3 className="text-sm font-semibold text-[var(--app-text)]">{abschnitt.titel}</h3>
        <input
          value={chat}
          onChange={(e) => onChat(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && chat.trim() && onChatLos()}
          placeholder="Abschnitt per Chat ändern…"
          className={`${LF_FELD} max-w-md`}
        />
        <button type="button" className={LF_KNOPF} disabled={chatBusy || chat.trim().length < 3} onClick={onChatLos}>
          {chatBusy ? '…' : 'Umschreiben'}
        </button>
      </div>
      {abschnitt.id === 'inhaber' ? (
        <HalterLogos projektId={projektId} zustand={zustand} onZustand={onZustand} vorAktion={vorAktion} />
      ) : null}
      {abschnitt.saetze.map((s) => (
        <LongformSatzEditor
          key={s.id}
          projektId={projektId}
          abschnittId={abschnitt.id}
          satz={s}
          zustand={zustand}
          pixabay={pixabay}
          onLokal={(ns) => onLokal(s.id, ns)}
          onZustand={onZustand}
          vorAktion={vorAktion}
        />
      ))}
    </div>
  )
}
