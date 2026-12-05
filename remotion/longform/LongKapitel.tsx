/** Who owns it, Valuation, Risiken, Scorecard, Would I buy. Eine Zahl pro Satz, Besitz als Torte. */
import { AbsoluteFill, Img, Sequence, useCurrentFrame, useVideoConfig } from 'remotion'
import { englischOderLeer } from '../../lib/youtube/longform/longform-en'
import { dollarImText } from '../../lib/youtube/longform/longform-format'
import { bereinigeFirmenname } from '../../lib/youtube/longform/longform-sync'
import { Blende, ein, oeffentlichSrc, satzLaeufe, zaehleText, type SatzLauf, type SzeneProps } from './long-bausteine'
import { feder } from './long-motion'
import { besitzBereit, LongBesitz } from './LongBesitz'
import { LONG_DISPLAY, LONG_GRUEN, LONG_MONO, LONG_MUTED, LONG_RAND_X, LONG_ROT, LONG_SERIF, LONG_SERIF_KURSIV, LONG_TEXT } from './long-look'

function faktDesSatzes(sp: SzeneProps, index: number) {
  const id = sp.p.saetze[index]?.faktIds.find((x) => sp.p.fakten[x])
  return id ? { id, ...sp.p.fakten[id]! } : null
}

function FarbeZahl({ text, wert }: { text: string; wert: number | null }) {
  const farbe = wert != null && wert < 0 ? LONG_ROT : text.includes('%') || text.includes('x') ? (wert != null && wert < 0 ? LONG_ROT : LONG_GRUEN) : LONG_TEXT
  const gruen = wert == null || wert >= 0
  return <span style={{ color: text.trim().startsWith('-') || !gruen ? LONG_ROT : farbe }}>{text}</span>
}

function GrosseZahl({ label, text, wert }: { label: string; text: string; wert: number | null }) {
  const frame = useCurrentFrame()
  const anzeige = dollarImText(text, wert)
  const schrift = anzeige.length > 18 ? 72 : anzeige.length > 12 ? 96 : 128
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingLeft: LONG_RAND_X, paddingRight: LONG_RAND_X }}>
      <div style={{ textAlign: 'center', opacity: ein(frame, 0, 10), maxWidth: 1500 }}>
        <div style={{ fontFamily: LONG_MONO, fontSize: 22, letterSpacing: 4, color: LONG_MUTED }}>{label.toUpperCase()}</div>
        <div style={{ marginTop: 18, fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: schrift, lineHeight: 0.95, color: LONG_TEXT }}>
          <FarbeZahl text={anzeige} wert={wert} />
        </div>
      </div>
    </AbsoluteFill>
  )
}

function Risiko({ text }: { text: string }) {
  const frame = useCurrentFrame()
  return (
    <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: 160, paddingRight: 160 }}>
      <div style={{ fontFamily: LONG_MONO, fontSize: 22, letterSpacing: 4, color: LONG_ROT, opacity: ein(frame, 0, 8) }}>WHAT COULD GO WRONG</div>
      <div style={{ marginTop: 28, maxWidth: 1500, fontFamily: LONG_SERIF, fontSize: 64, lineHeight: 1.2, color: LONG_TEXT, opacity: ein(frame, 4, 12) }}>{text}</div>
    </AbsoluteFill>
  )
}

function risikoIstZahl(text: string, wert: number | null): boolean {
  const woerter = text.trim().split(/\s+/).filter(Boolean)
  return wert != null && Number.isFinite(wert) && woerter.length > 0 && woerter.length <= 4
}

function ersteEnglischeZeile(raw: string | null | undefined, max = 110): string | null {
  const clean = englischOderLeer(raw)?.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  const first = clean.split(/(?<=[.!?])\s+/)[0] ?? clean
  return first.length > max ? `${first.slice(0, max - 1).trim()}…` : first
}

function RisikoTafel({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const frame = useCurrentFrame()
  const jetzt = sp.block.from + lauf.from + frame
  const gesehen = new Set<string>()
  const karten: { id: string; label: string; text: string; wert: number | null; zahl: boolean; ab: number }[] = []
  let aktiv = ''
  for (let i = 0; i < sp.p.saetze.length; i++) {
    const s = sp.p.saetze[i]
    const z = sp.t.saetze[i]
    if (!s || !z || s.abschnittId !== sp.block.abschnittId || s.visual.szene !== 'risiko_karte') continue
    const id = s.faktIds.find((x) => sp.p.fakten[x])
    const fakt = id ? sp.p.fakten[id] : null
    if (!id || !fakt || gesehen.has(id)) continue
    gesehen.add(id)
    const text = dollarImText(fakt.text, fakt.wert)
    karten.push({ id, label: fakt.label, text, wert: fakt.wert, zahl: risikoIstZahl(fakt.text, fakt.wert), ab: z.from })
    if (z.from <= jetzt + 1) aktiv = id
  }
  if (!karten.length) return <Risiko text={sp.p.saetze[lauf.saetze[0]!]?.text ?? ''} />

  // Bull Case deterministisch aus den stärksten Moat-Pfeilern & Scorecard-Säulen (niemals erfunden)
  const bullItems: { title: string; detail: string }[] = []
  const topPillars = [...(sp.p.moat?.pfeiler ?? [])]
    .filter((p) => p.score >= 7)
    .sort((a, b) => b.score - a.score)
  for (const p of topPillars) {
    if (bullItems.length >= 3) break
    const detail = ersteEnglischeZeile(p.begruendung, 108) ?? `Rated ${p.score}/10 competitive strength`
    bullItems.push({ title: `${p.label} · ${p.score}/10`, detail })
  }
  if (bullItems.length < 2) {
    for (const sc of sp.p.scorecard ?? []) {
      if (bullItems.length >= 3) break
      if ((sc.score ?? 0) >= 7) {
        const topBar = sc.balken[0]
        bullItems.push({
          title: `${sc.titel} · ${sc.score}/10`,
          detail: topBar ? `${topBar.label}: ${topBar.wertText}` : 'Strong fundamental quality score',
        })
      }
    }
  }

  const bearCards = karten.slice(0, 3)

  return (
    <AbsoluteFill style={{ padding: '90px 88px 64px', justifyContent: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 28 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3, color: sp.p.varianten.akzent }}>THESIS CHECK</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 4 }}>Bull Case vs. Key Risks</div>
        </div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 2, color: LONG_MUTED }}>{sp.p.ticker}</div>
      </div>

      {/* Split-Screen Bull- vs. Bear-Card (links grüne Checkmarks, rechts rote Warn-Icons) */}
      <div style={{ display: 'grid', gridTemplateColumns: bullItems.length ? '1fr 1fr' : '1fr', gap: 32, alignItems: 'stretch' }}>
        {bullItems.length ? (
          <div
            style={{
              background: 'rgba(20, 22, 21, 0.94)',
              border: '1.5px solid rgba(111, 211, 154, 0.35)',
              borderRadius: 26,
              padding: '30px 32px',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
              opacity: ein(frame, 0, 14),
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: LONG_GRUEN }}>BULL CASE · MOAT &amp; QUALITY</div>
            {bullItems.map((b, k) => (
              <div key={b.title} style={{ display: 'flex', gap: 16, alignItems: 'flex-start', opacity: ein(frame, 6 + k * 6, 12) }}>
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    background: 'rgba(111, 211, 154, 0.16)',
                    border: '1.5px solid rgba(111, 211, 154, 0.6)',
                    color: LONG_GRUEN,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 16,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  ✓
                </div>
                <div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 1.4, color: LONG_GRUEN }}>{b.title.toUpperCase()}</div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 28, lineHeight: 1.28, color: LONG_TEXT, marginTop: 4 }}>{b.detail}</div>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        <div
          style={{
            background: 'rgba(24, 18, 20, 0.94)',
            border: '1.5px solid rgba(239, 106, 90, 0.35)',
            borderRadius: 26,
            padding: '30px 32px',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: LONG_ROT }}>BEAR CASE · WHAT COULD BREAK IT</div>
          {bearCards.map((k) => {
            const gesprochen = k.ab <= jetzt + 1
            const istAktiv = k.id === aktiv
            const reinK = gesprochen ? ein(jetzt - k.ab, 0, 14) : 0
            return (
              <div
                key={k.id}
                style={{
                  display: 'flex',
                  gap: 16,
                  alignItems: 'flex-start',
                  padding: '14px 16px',
                  borderRadius: 16,
                  background: istAktiv ? 'rgba(239, 106, 90, 0.10)' : 'rgba(243, 241, 236, 0.03)',
                  border: istAktiv ? `1.5px solid ${LONG_ROT}` : '1.5px solid transparent',
                  opacity: gesprochen ? 0.55 + 0.45 * reinK : 0.35,
                  transform: `scale(${istAktiv ? 1.01 : 1})`,
                }}
              >
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    background: 'rgba(239, 106, 90, 0.16)',
                    border: '1.5px solid rgba(239, 106, 90, 0.65)',
                    color: LONG_ROT,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 17,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  !
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.3, color: LONG_MUTED }}>{k.label.toUpperCase()}</div>
                  <div style={{ fontFamily: k.zahl ? LONG_DISPLAY : LONG_SERIF, fontWeight: k.zahl ? 900 : 400, fontSize: k.zahl ? 44 : 28, lineHeight: 1.25, color: LONG_TEXT, marginTop: 4 }}>
                    {k.text}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </AbsoluteFill>
  )
}

const SCORE_TITEL: Record<string, string> = {
  'dividend yield': 'dividendenertrag',
  'dividend growth': 'dividendenwachstum',
  'earnings growth': 'gewinnwachstum',
  moat: 'burggraben',
}

const SCORE_REIHE = 1760
const SCORE_LUECKE = 28

function scoreFokus(satz: { visual: { fokus?: string | null }; faktIds: string[] } | undefined): string {
  return (satz?.visual.fokus ?? satz?.faktIds.find((id) => id.startsWith('sc.'))?.slice(3) ?? '').toLowerCase()
}

function scorePasst(titel: string, fokus: string): boolean {
  const t = titel.toLowerCase()
  return Boolean(fokus) && (SCORE_TITEL[t] === fokus || t === fokus)
}

/** Halt in der Reihe, dann heran, am Ende zurück. Kurze Spalten stauchen die Zeiten. */
function scoreTakt(start: number, ende: number) {
  const laenge = Math.max(1, ende - start)
  let halt = Math.min(15, Math.floor(laenge * 0.34))
  let rein = Math.min(12, Math.floor(laenge * 0.28))
  let raus = Math.min(12, Math.floor(laenge * 0.22))
  if (halt + rein + raus > laenge - 4) {
    const frei = Math.max(0, laenge - 4)
    halt = Math.min(15, Math.floor(frei * 0.45))
    rein = Math.min(12, Math.floor(frei * 0.3))
    raus = Math.max(0, frei - halt - rein)
  }
  return { auf: start + halt, reinEnde: start + halt + rein, rausStart: ende - raus, ende }
}

function scoreZoom(frame: number, takt: { auf: number; reinEnde: number; rausStart: number; ende: number }): number {
  if (frame < takt.auf) return 0
  if (frame < takt.reinEnde) return (frame - takt.auf) / Math.max(1, takt.reinEnde - takt.auf)
  if (frame < takt.rausStart) return 1
  if (frame < takt.ende) return 1 - (frame - takt.rausStart) / Math.max(1, takt.ende - takt.rausStart)
  return 0
}

function Scorecard({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const spalten = sp.p.scorecard ?? []
  const satz = sp.p.saetze[lauf.saetze[0]!]
  if (!spalten.length) return <Risiko text={satz?.text ?? ''} />
  const basis = sp.block.from + lauf.from
  const gruppen: { id: string; index: number; start: number; ende: number }[] = []
  for (let i = 0; i < sp.p.saetze.length; i++) {
    const s = sp.p.saetze[i]
    const z = sp.t.saetze[i]
    if (!s || !z || s.abschnittId !== sp.block.abschnittId || s.visual.szene !== 'scorecard_spalten') continue
    const fokus = scoreFokus(s)
    const index = spalten.findIndex((col) => scorePasst(col.titel, fokus))
    if (index < 0) continue
    const id = SCORE_TITEL[spalten[index]!.titel.toLowerCase()] ?? spalten[index]!.titel.toLowerCase()
    const start = z.from - basis
    const ende = start + z.dauer
    const letzte = gruppen[gruppen.length - 1]
    if (letzte && letzte.id === id) letzte.ende = ende
    else gruppen.push({ id, index, start, ende })
  }
  let zoom = 0
  let ziel = -1
  const offen = new Set<string>()
  for (const g of gruppen) {
    const takt = scoreTakt(g.start, g.ende)
    if (frame >= takt.auf) offen.add(g.id)
    const stand = scoreZoom(frame, takt)
    if (stand >= zoom) {
      zoom = stand
      ziel = g.index
    }
  }
  const n = spalten.length
  const breite = (SCORE_REIHE - SCORE_LUECKE * (n - 1)) / n
  const mitte = ziel < 0 ? SCORE_REIHE / 2 : ziel * (breite + SCORE_LUECKE) + breite / 2
  const schub = (SCORE_REIHE / 2 - mitte) * zoom
  const skala = 1 + zoom * 1.12
  const gesamtScore = Math.round(spalten.reduce((s, col) => s + (col.score ?? 0), 0))
  const maxScore = n * 10
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}>
      {zoom < 0.25 ? (
        <>
          <div
            style={{
              position: 'absolute',
              left: LONG_RAND_X,
              top: 84,
              fontFamily: LONG_MONO,
              fontSize: 18,
              letterSpacing: 4,
              color: sp.p.varianten.akzent,
              opacity: (1 - zoom * 4) * ein(frame, 0, 12),
            }}
          >
            QUALITY SCORECARD · {sp.p.ticker}
          </div>
          <div
            style={{
              position: 'absolute',
              right: LONG_RAND_X,
              top: 76,
              padding: '8px 18px',
              borderRadius: 999,
              background: 'rgba(243,241,236,0.06)',
              border: `1.5px solid ${sp.p.varianten.akzent}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 20,
              color: LONG_TEXT,
              opacity: (1 - zoom * 4) * ein(frame, 4, 12),
            }}
          >
            TOTAL {gesamtScore} / {maxScore}
          </div>
        </>
      ) : null}
      <div
        style={{
          display: 'flex',
          gap: SCORE_LUECKE,
          width: SCORE_REIHE,
          transform: `translateX(${schub}px) scale(${skala})`,
          transformOrigin: `${mitte}px 50%`,
        }}
      >
        {spalten.map((s, i) => {
          const id = SCORE_TITEL[s.titel.toLowerCase()] ?? s.titel.toLowerCase()
          const erste = gruppen.find((g) => g.id === id)
          const zahlAuf = erste && offen.has(id) ? feder(frame, fps, scoreTakt(erste.start, erste.ende).auf) : 0
          const weg = i === ziel ? 1 : 1 - zoom
          return (
            <div
              key={s.titel}
              style={{
                width: breite,
                flexShrink: 0,
                padding: 28,
                borderRadius: 24,
                background: 'rgba(243,241,236,0.04)',
                outline: i === ziel && zoom > 0.35 ? `2px solid ${sp.p.varianten.akzent}` : '2px solid transparent',
                opacity: ein(frame, i * 3, 12) * weg,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: LONG_MUTED }}>{s.titel.toUpperCase()}</div>
              <div style={{ marginTop: 12, height: 96, position: 'relative' }}>
                <div style={{ position: 'absolute', inset: 0, fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 84, lineHeight: 1, color: LONG_TEXT, opacity: 1 - zahlAuf }}>?</div>
                <div style={{ position: 'absolute', inset: 0, fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 84, lineHeight: 1, color: LONG_TEXT, opacity: zahlAuf }}>
                  {s.score ?? '–'}
                </div>
              </div>
              {s.balken.slice(0, 4).map((b) => (
                <div key={b.label} style={{ marginTop: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>
                    <span>{b.label}</span>
                    <span>{b.wertText}</span>
                  </div>
                  <div style={{ marginTop: 6, height: 8, borderRadius: 4, background: 'rgba(243,241,236,0.08)' }}>
                    <div style={{ width: `${Math.max(0, Math.min(1, b.position ?? 0)) * 100}%`, height: '100%', borderRadius: 4, background: sp.p.varianten.akzent }} />
                  </div>
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

const FAZIT_LABEL: Record<string, string> = {
  'sc.dividendenertrag': 'Dividend yield',
  'sc.dividendenwachstum': 'Dividend growth',
  'sc.gewinnwachstum': 'Earnings growth',
  'sc.burggraben': 'Moat',
  'val.ev_ebitda_abstand': 'vs 5-year middle',
}

function fazitLabel(id: string, label: string): string {
  return FAZIT_LABEL[id] ?? label.replace(/^Scorecard:\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim()
}

type FazitPunkt = { key: string; label: string; zahl: string; wert: number | null; ab: number }
type FazitZahl = { label: string; zahl: string; wert: number | null; ab: number }
type FazitUrteil = { text: string; ab: number }

/** Scorecard-Punktzahl bleibt in der Reihe. Andere kurze Kennzahlen und das Urteil füllen die Fläche. */
function fazitBeitrag(
  id: string,
  fakt: { text: string; label: string; wert: number | null },
): { art: 'score'; label: string; zahl: string; wert: number | null } | { art: 'zahl'; label: string; zahl: string; wert: number | null } | { art: 'urteil'; text: string } | null {
  if (id === 'fazit.urteil') {
    const text = fakt.text.trim()
    return text ? { art: 'urteil', text } : null
  }
  if (id.startsWith('sc.') && fakt.wert != null && Number.isFinite(fakt.wert)) {
    return { art: 'score', label: fazitLabel(id, fakt.label), zahl: String(Math.round(fakt.wert)), wert: fakt.wert }
  }
  if (id.startsWith('moat.')) return null
  const woerter = fakt.text.trim().split(/\s+/).filter(Boolean)
  if (woerter.length > 4) return null
  const zahl = dollarImText(fakt.text.trim(), fakt.wert)
  if (!zahl) return null
  return { art: 'zahl', label: fazitLabel(id, fakt.label), zahl, wert: fakt.wert }
}

function urteilTon(text: string, akzent: string): { kicker: string; badge: string; farbe: string } {
  if (text.startsWith('Yes,')) return { kicker: 'FINAL VERDICT', badge: 'BUY', farbe: LONG_GRUEN }
  if (text.includes('price no')) return { kicker: 'FINAL VERDICT', badge: 'HOLD – WAIT FOR PULLBACK', farbe: akzent }
  if (text.includes('does not carry')) return { kicker: 'FINAL VERDICT', badge: 'PASS', farbe: LONG_ROT }
  return { kicker: 'FINAL VERDICT', badge: 'VERDICT', farbe: akzent }
}

function Fazit({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const frame = useCurrentFrame()
  const jetzt = sp.block.from + lauf.from + frame
  const start = sp.block.from + lauf.from
  const firma = bereinigeFirmenname(sp.p.firmenname)
  const gesehen = new Set<string>()
  const punkte: FazitPunkt[] = []
  let zahl: FazitZahl | null = null
  let urteil: FazitUrteil | null = null
  for (let i = 0; i < sp.p.saetze.length; i++) {
    const s = sp.p.saetze[i]
    const z = sp.t.saetze[i]
    if (!s || !z || s.visual.szene !== 'fazit_antwort' || z.from > jetzt + 1) continue
    const ab = z.from - start
    for (const id of s.faktIds) {
      if (gesehen.has(id)) continue
      const fakt = sp.p.fakten[id]
      const beitrag = fakt ? fazitBeitrag(id, fakt) : null
      if (!beitrag) continue
      gesehen.add(id)
      if (beitrag.art === 'urteil') urteil = { text: beitrag.text, ab }
      else if (beitrag.art === 'zahl') zahl = { label: beitrag.label, zahl: beitrag.zahl, wert: beitrag.wert, ab }
      else punkte.push({ key: id, label: beitrag.label, zahl: beitrag.zahl, wert: beitrag.wert, ab })
    }
  }
  if (!punkte.length && !zahl && !urteil) {
    let bild: { url: string; credit: string | null } | null = null
    for (let i = 0; i < sp.p.saetze.length; i++) {
      const s = sp.p.saetze[i]
      const z = sp.t.saetze[i]
      if (!s || !z || s.visual.szene !== 'fazit_antwort' || z.from > jetzt + 1) continue
      if (s.bildUrl) bild = { url: s.bildUrl, credit: s.bildCredit }
    }
    return (
      <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ position: 'absolute', left: LONG_RAND_X, top: 68, fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: LONG_MUTED }}>ACTION ZONE &amp; VERDICT</div>
        {bild ? (
          <Img src={oeffentlichSrc(bild.url)} style={{ width: 1100, height: 640, objectFit: 'contain', opacity: ein(frame, 0, 14) }} />
        ) : (
          <div
            style={{
              padding: '16px 34px',
              borderRadius: 18,
              background: 'rgba(243,241,236,0.06)',
              border: '1px solid rgba(243,241,236,0.14)',
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 32,
              letterSpacing: 3,
              color: sp.p.varianten.akzent,
              opacity: ein(frame, 0, 14),
            }}
          >
            {sp.p.ticker}
          </div>
        )}
        <div style={{ marginTop: 28, fontFamily: LONG_SERIF, fontSize: 64, color: LONG_TEXT, opacity: ein(frame, 8, 16) }}>{firma}</div>
        {bild?.credit ? (
          <div style={{ position: 'absolute', right: 36, bottom: 26, fontFamily: LONG_MONO, fontSize: 14, color: 'rgba(243,241,236,0.5)' }}>{bild.credit}</div>
        ) : null}
      </AbsoluteFill>
    )
  }
  const karten = punkte
  const akzent = sp.p.varianten.akzent
  const ton = urteil ? urteilTon(urteil.text, akzent) : null
  const urteilEin = urteil ? ein(frame, urteil.ab, 18) : 0
  const zahlEin = zahl ? ein(frame, zahl.ab, 16) : 0
  const heb = urteil ? urteilEin : zahl ? zahlEin : 0
  const n = Math.max(1, karten.length)
  const luecke = 18
  const breite = Math.min(urteil ? 300 : 390, Math.floor((1680 - luecke * (n - 1)) / n))
  let aktivAb = -1e9
  for (const k of karten) if (k.ab <= frame + 1 && k.ab >= aktivAb) aktivAb = k.ab
  const urteilSchrift = urteil && urteil.text.length > 28 ? 58 : 78

  const gesamtScore = karten.length ? Math.round(karten.reduce((s, c) => s + (c.wert ?? 0), 0)) : null
  const abstandFakt =
    sp.p.fakten['val.ev_ebitda_abstand'] ??
    sp.p.fakten['reihe.ev_ebitda.abstand'] ??
    sp.p.fakten['reihe.kgv.abstand'] ??
    null
  const abstandVal = abstandFakt?.wert != null && Number.isFinite(abstandFakt.wert) ? abstandFakt.wert : null
  const sliderPosPct = abstandVal != null ? ((Math.max(-40, Math.min(40, abstandVal)) + 40) / 80) * 100 : null

  return (
    <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: 96, paddingRight: 96 }}>
      <div style={{ position: 'absolute', left: LONG_RAND_X, top: 68, fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: LONG_MUTED }}>
        SCORECARD &amp; ACCUMULATION ZONE
      </div>
      <div style={{ position: 'absolute', right: LONG_RAND_X, top: 58, display: 'flex', alignItems: 'center', gap: 18 }}>
        {gesamtScore != null ? (
          <span
            style={{
              padding: '6px 16px',
              borderRadius: 999,
              background: 'rgba(243,241,236,0.06)',
              border: `1.5px solid ${akzent}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 18,
              color: LONG_TEXT,
            }}
          >
            TOTAL {gesamtScore} / {karten.length * 10}
          </span>
        ) : null}
        <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 38, color: LONG_TEXT }}>{sp.p.ticker}</div>
      </div>

      <div style={{ transform: `translateY(${(1 - heb) * 30}px)` }}>
        {karten.length ? (
          <div style={{ display: 'flex', gap: luecke, justifyContent: 'center', alignItems: 'stretch' }}>
            {karten.map((k) => {
              const auf = ein(frame, k.ab, 16)
              const aktiv = k.ab === aktivAb && urteilEin < 0.45
              const stufe = Math.round(k.wert ?? 0)
              return (
                <div
                  key={k.key}
                  style={{
                    width: breite,
                    flexShrink: 0,
                    padding: urteil ? '20px 22px 18px' : '32px 28px 28px',
                    borderRadius: 24,
                    boxSizing: 'border-box',
                    background: aktiv ? 'rgba(243,241,236,0.07)' : 'rgba(243,241,236,0.035)',
                    outline: aktiv ? `2px solid ${akzent}` : '1px solid rgba(243,241,236,0.08)',
                    opacity: auf * (aktiv || urteilEin > 0.45 ? 1 : 0.78),
                    transform: `translateY(${(1 - auf) * 22}px)`,
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.5, color: LONG_MUTED }}>{k.label.toUpperCase()}</div>
                  <div style={{ marginTop: 14, display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: urteil ? 58 : 88, lineHeight: 0.9, color: LONG_TEXT }}>
                      {zaehleText(k.zahl, auf)}
                    </div>
                    <div style={{ marginBottom: 6, fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED }}>/10</div>
                  </div>
                  <div style={{ display: 'flex', gap: 4, marginTop: 14 }}>
                    {Array.from({ length: 10 }, (_, i) => (
                      <div
                        key={i}
                        style={{
                          flex: 1,
                          height: 7,
                          borderRadius: 2,
                          background: i < stufe ? akzent : 'rgba(243,241,236,0.12)',
                          opacity: i < stufe ? auf : 1,
                        }}
                      />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        ) : null}

        {/* Visueller Bewertungs-/Kaufzonen-Schieberegler */}
        {sliderPosPct != null && abstandVal != null ? (
          <div style={{ maxWidth: 1120, margin: '34px auto 0', opacity: zahl ? zahlEin : urteilEin || 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.5, marginBottom: 10 }}>
              <span style={{ color: LONG_GRUEN }}>TARGET ACCUMULATION ZONE (DISCOUNT)</span>
              <span style={{ color: LONG_MUTED }}>FAIR VALUE · 10Y AVG</span>
              <span style={{ color: LONG_ROT }}>EXTENDED / PREMIUM</span>
            </div>
            <div style={{ position: 'relative', height: 22, borderRadius: 11, overflow: 'hidden', display: 'flex', border: '1px solid rgba(243,241,236,0.14)' }}>
              <div style={{ width: '40%', height: '100%', background: 'rgba(111, 211, 154, 0.34)' }} />
              <div style={{ width: '20%', height: '100%', background: 'rgba(243, 241, 236, 0.10)' }} />
              <div style={{ width: '40%', height: '100%', background: 'rgba(239, 106, 90, 0.30)' }} />
            </div>
            <div style={{ position: 'relative', height: 42 }}>
              <div
                style={{
                  position: 'absolute',
                  left: `${sliderPosPct}%`,
                  top: -28,
                  transform: 'translateX(-50%)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                }}
              >
                <div style={{ width: 6, height: 34, borderRadius: 3, background: '#FFFFFF', boxShadow: '0 0 14px rgba(255,255,255,0.65)' }} />
                <div
                  style={{
                    marginTop: 6,
                    padding: '4px 12px',
                    borderRadius: 999,
                    background: 'rgba(18,18,22,0.95)',
                    border: `1.5px solid ${abstandVal <= 0 ? LONG_GRUEN : LONG_ROT}`,
                    fontFamily: LONG_MONO,
                    fontWeight: 700,
                    fontSize: 14,
                    color: abstandVal <= 0 ? LONG_GRUEN : LONG_ROT,
                    whiteSpace: 'nowrap',
                  }}
                >
                  CURRENT: {abstandVal > 0 ? '+' : ''}{Math.round(abstandVal)}% vs. AVG
                </div>
              </div>
            </div>
          </div>
        ) : zahl ? (
          <div style={{ marginTop: karten.length ? 34 : 0, textAlign: 'center', opacity: zahlEin * (urteil ? 0.85 : 1) }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3, color: LONG_MUTED }}>{zahl.label.toUpperCase()}</div>
            <div style={{ marginTop: 8, fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: urteil ? 58 : zahl.zahl.length > 8 ? 90 : 112, lineHeight: 0.92 }}>
              <FarbeZahl text={zaehleText(zahl.zahl, zahlEin)} wert={zahl.wert} />
            </div>
          </div>
        ) : null}

        {urteil && ton ? (
          <div style={{ marginTop: 28, textAlign: 'center', opacity: urteilEin, transform: `translateY(${(1 - urteilEin) * 16}px)` }}>
            <div
              style={{
                display: 'inline-block',
                padding: '9px 26px',
                borderRadius: 999,
                background: `${ton.farbe}22`,
                border: `2px solid ${ton.farbe}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 22,
                letterSpacing: 3,
                color: ton.farbe,
              }}
            >
              {ton.badge}
            </div>
            <div style={{ marginTop: 14, fontFamily: LONG_SERIF_KURSIV, fontSize: urteilSchrift, lineHeight: 1.05, color: LONG_TEXT }}>{urteil.text}</div>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  )
}

function Karte({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const szene = lauf.szene
  const fakt = faktDesSatzes(sp, lauf.saetze[0]!)
  if (szene === 'scorecard_spalten') return <Scorecard sp={sp} lauf={lauf} />
  if (szene === 'fazit_antwort') return <Fazit sp={sp} lauf={lauf} />
  if (szene === 'risiko_karte') return <RisikoTafel sp={sp} lauf={lauf} />
  if (!fakt) return null
  return <GrosseZahl label={fakt.label} text={fakt.text} wert={fakt.wert} />
}

export function LongKapitel(sp: SzeneProps) {
  const besitz = sp.block.saetze.length > 0 && sp.block.saetze.every((i) => sp.p.saetze[i]?.visual.szene === 'inhaber_anteile')
  if (besitz && besitzBereit(sp)) return <LongBesitz {...sp} />
  const laeufe = satzLaeufe(sp)
  return (
    <AbsoluteFill>
      {laeufe.map((l, k) => (
        <Blende key={k} von={l.from} bis={l.bis + (k < laeufe.length - 1 ? 0 : 0)}>
          <Sequence from={l.from} layout="none" durationInFrames={Math.max(1, l.bis - l.from)}>
            <Karte sp={sp} lauf={l} />
          </Sequence>
        </Blende>
      ))}
    </AbsoluteFill>
  )
}
