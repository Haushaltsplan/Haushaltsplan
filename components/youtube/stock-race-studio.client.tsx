'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import toast from 'react-hot-toast'
import { spokenAus, usdKurz, zaehleWoerter } from '@/lib/youtube/stock-race/stock-race-format'
import { tempoFuerStimme } from '@/lib/youtube/stock-race/stock-race-stimme'
import { rendereStockRaceImBrowser } from '@/lib/youtube/stock-race/stock-race-render-web'
import { berechneStockRaceTimeline } from '@/remotion/stock-race-timeline'
import type { StockRaceProps, StockRaceVoiceWort } from '@/remotion/stock-race-types'

const Vorschau = dynamic(() => import('@/components/youtube/stock-race-preview.client'), {
  ssr: false,
  loading: () => <div className="aspect-[9/16] w-full animate-pulse rounded-[18px] bg-[var(--app-surface-muted)]" />,
})

const feld =
  'w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2 text-sm text-[var(--app-text)] focus:outline-none focus:ring-2 focus:ring-red-500/40'

type Zeitraum = '10y' | 'common_ipo'

function mitSkript(p: StockRaceProps, teil: Partial<Pick<StockRaceProps, 'start' | 'turn' | 'finish'>>): StockRaceProps {
  const start = teil.start ?? p.start
  const turn = teil.turn ?? p.turn
  const finish = teil.finish ?? p.finish
  return { ...p, start, turn, finish, spoken: spokenAus(start, turn, finish), voiceSrc: null, voiceAlignment: null, stimmeTempo: 1 }
}

export function StockRaceStudio() {
  const [tickerA, setTickerA] = useState('MSFT')
  const [tickerB, setTickerB] = useState('GOOGL')
  const [zeitraum, setZeitraum] = useState<Zeitraum>('10y')
  const [props, setProps] = useState<StockRaceProps | null>(null)
  const [warnungen, setWarnungen] = useState<string[]>([])
  const [laedt, setLaedt] = useState(false)
  const [stimme, setStimme] = useState(false)
  const [musik, setMusik] = useState(false)
  const [rendert, setRendert] = useState(false)
  const [prozent, setProzent] = useState(0)

  const worte = props ? zaehleWoerter(props.spoken) : 0
  const sekunden = props ? berechneStockRaceTimeline(props).durationInFrames / 60 : 0

  async function berechnen() {
    setLaedt(true)
    setWarnungen([])
    try {
      const res = await fetch('/api/youtube/stock-race', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tickerA, tickerB, zeitraum }),
      })
      const j = (await res.json()) as { ok?: boolean; fehler?: string; error?: string; props?: StockRaceProps; warnungen?: string[] }
      if (res.status === 401) throw new Error('Anmeldung erforderlich.')
      if (!res.ok || !j.ok || !j.props) throw new Error(j.fehler || j.error || 'Rennen fehlgeschlagen')
      setProps(j.props)
      setWarnungen(j.warnungen ?? [])
      toast.success(`${j.props.tickerA} vs ${j.props.tickerB} steht.`)
      void musikHolen(j.props)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Rennen fehlgeschlagen')
    } finally {
      setLaedt(false)
    }
  }

  async function musikHolen(basis: StockRaceProps) {
    setMusik(true)
    try {
      const res = await fetch('/api/youtube/stock-race/musik', { method: 'POST' })
      const j = (await res.json()) as { ok?: boolean; fehler?: string; error?: string; src?: string | null; audioBase64?: string | null; cached?: boolean }
      if (res.status === 401) throw new Error('Anmeldung erforderlich.')
      if (!res.ok || !j.ok) throw new Error(j.fehler || j.error || 'Musik fehlgeschlagen')
      const src = j.src || (j.audioBase64 ? `data:audio/mpeg;base64,${j.audioBase64}` : null)
      if (!src) throw new Error('Keine Musikdatei.')
      setProps((aktuell) => {
        if (!aktuell || aktuell.tickerA !== basis.tickerA || aktuell.tickerB !== basis.tickerB) return aktuell
        return { ...aktuell, musicSrc: src }
      })
      toast.success(j.cached ? 'Musik aus dem Cache.' : 'Musik erzeugt und gecacht.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Musik fehlgeschlagen')
    } finally {
      setMusik(false)
    }
  }

  async function stimmeHolen() {
    if (!props) return
    setStimme(true)
    try {
      const res = await fetch('/api/youtube/stock-race/stimme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: props.spoken }),
      })
      const j = (await res.json()) as { ok?: boolean; fehler?: string; error?: string; audioBase64?: string; woerter?: StockRaceVoiceWort[] }
      if (res.status === 401) throw new Error('Anmeldung erforderlich.')
      if (!res.ok || !j.ok || !j.audioBase64 || !j.woerter) throw new Error(j.fehler || j.error || 'Stimme fehlgeschlagen')
      const ms = j.woerter[j.woerter.length - 1]?.endMs ?? 0
      const tempo = tempoFuerStimme(ms)
      const gespielt = ms / tempo
      setProps((aktuell) =>
        aktuell ? { ...aktuell, voiceSrc: `data:audio/mpeg;base64,${j.audioBase64}`, voiceAlignment: j.woerter ?? null, stimmeTempo: tempo } : aktuell,
      )
      if (gespielt > 20_500) toast.error(`Stimme ist ${(gespielt / 1000).toFixed(1)}s bei ${tempo.toFixed(2)}×. Das Video kappt bei 22s.`)
      else toast.success(`Stimme ${(gespielt / 1000).toFixed(1)}s bei ${tempo.toFixed(2)}×.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Stimme fehlgeschlagen')
    } finally {
      setStimme(false)
    }
  }

  async function exportieren() {
    if (!props) return
    setRendert(true)
    setProzent(0)
    try {
      const blob = await rendereStockRaceImBrowser(props, (p) => setProzent(Math.round(p * 100)))
      const name = `${props.tickerA}-vs-${props.tickerB}-race.mp4`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      URL.revokeObjectURL(url)
      toast.success(`${name} heruntergeladen.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Render fehlgeschlagen')
    } finally {
      setRendert(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <section className="app-section-shell">
          <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">1 · Zwei Ticker</h2>
          </div>
          <div className="space-y-3 px-4 py-3 sm:px-5 sm:py-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm text-[var(--app-text-muted)]">
                Aktie A · Gold
                <input className={`${feld} mt-1 uppercase`} value={tickerA} onChange={(e) => setTickerA(e.target.value.toUpperCase())} spellCheck={false} />
              </label>
              <label className="block text-sm text-[var(--app-text-muted)]">
                Aktie B · Grün
                <input className={`${feld} mt-1 uppercase`} value={tickerB} onChange={(e) => setTickerB(e.target.value.toUpperCase())} spellCheck={false} />
              </label>
            </div>
            <label className="block text-sm text-[var(--app-text-muted)]">
              Zeitraum
              <select className={`${feld} mt-1`} value={zeitraum} onChange={(e) => setZeitraum(e.target.value === 'common_ipo' ? 'common_ipo' : '10y')}>
                <option value="10y">10 Jahre</option>
                <option value="common_ipo">Ab dem Börsengang der jüngeren Aktie</option>
              </select>
            </label>
            <button
              type="button"
              disabled={laedt}
              onClick={() => void berechnen()}
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
            >
              {laedt ? 'Kurse und Skript…' : 'Rennen berechnen'}
            </button>
            <p className="text-xs text-[var(--app-text-muted)]">
              $10.000 je Aktie, monatliche adjclose-Kurse. Ein Wendepunkt. Die Stimme läuft mindestens 1,25× schneller, Tonhöhe bleibt.
            </p>
          </div>
        </section>

        {props ? (
          <section className="app-section-shell">
            <div className="app-surface-card-header px-4 py-2.5 sm:px-5">
              <h2 className="text-base font-semibold tracking-tight text-[var(--app-text)]">2 · Skript, Stimme, Musik</h2>
            </div>
            <div className="space-y-3 px-4 py-3 sm:px-5 sm:py-4">
              <p className="text-sm text-[var(--app-text)]">
                {props.nameA} {usdKurz(props.endA)} ({props.pctA >= 0 ? '+' : ''}
                {Math.round(props.pctA)}%) · {props.nameB} {usdKurz(props.endB)} ({props.pctB >= 0 ? '+' : ''}
                {Math.round(props.pctB)}%) · {props.eventLabel}
              </p>
              <p className={`text-sm ${worte >= 45 && worte <= 55 ? 'text-[var(--app-text-muted)]' : 'text-red-500'}`}>
                {worte} Wörter · Video {sekunden.toFixed(1)}s
                {props.stimmeTempo > 1 ? ` · Stimme ${props.stimmeTempo.toFixed(2)}×` : ''} · Ziel 45–55 Wörter und maximal 22s
              </p>
              {warnungen.map((w) => (
                <p key={w} className="text-sm text-amber-600">
                  {w}
                </p>
              ))}
              <label className="block text-sm text-[var(--app-text-muted)]">
                Start
                <textarea className={`${feld} mt-1`} rows={2} value={props.start} onChange={(e) => setProps((p) => (p ? mitSkript(p, { start: e.target.value }) : p))} />
              </label>
              <label className="block text-sm text-[var(--app-text-muted)]">
                Rennen
                <textarea className={`${feld} mt-1`} rows={3} value={props.turn} onChange={(e) => setProps((p) => (p ? mitSkript(p, { turn: e.target.value }) : p))} />
              </label>
              <label className="block text-sm text-[var(--app-text-muted)]">
                Zieleinlauf
                <textarea className={`${feld} mt-1`} rows={3} value={props.finish} onChange={(e) => setProps((p) => (p ? mitSkript(p, { finish: e.target.value }) : p))} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={stimme}
                  onClick={() => void stimmeHolen()}
                  className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {stimme ? 'Stimme…' : props.voiceSrc ? 'Stimme neu' : 'Stimme erzeugen'}
                </button>
                <button
                  type="button"
                  disabled={musik}
                  onClick={() => void musikHolen(props)}
                  className="rounded-xl border border-[var(--app-border)] px-4 py-2 text-sm text-[var(--app-text)] hover:bg-[var(--app-surface-muted)] disabled:opacity-50"
                >
                  {musik ? 'Musik…' : props.musicSrc ? 'Musik liegt bereit' : 'Musik erzeugen'}
                </button>
                <button
                  type="button"
                  disabled={rendert}
                  onClick={() => void exportieren()}
                  className="rounded-xl border border-[var(--app-border)] px-4 py-2 text-sm text-[var(--app-text)] hover:bg-[var(--app-surface-muted)] disabled:opacity-50"
                >
                  {rendert ? `MP4 ${prozent}%` : 'MP4 exportieren'}
                </button>
              </div>
              <p className="text-xs text-[var(--app-text-muted)]">
                Musikpegel {props.musicGain.toFixed(2)} mit 0,5s Einblendung und 1s Ausblendung. Der Track wird lokal gecacht.
              </p>
            </div>
          </section>
        ) : null}
      </div>
      <div className="lg:sticky lg:top-4 lg:self-start">{props ? <Vorschau props={props} /> : null}</div>
    </div>
  )
}
