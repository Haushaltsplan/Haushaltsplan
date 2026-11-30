/** Burggraben: Geschäft, Pfeiler (Karten oder Balken), Scorecard-Spalte, Umsatzmix. Nur Zahlen und Labels, kein KI-Fließtext. */
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion'
import { englischOderLeer } from '../../lib/youtube/longform/longform-en'
import { dollarImText, pct } from '../../lib/youtube/longform/longform-format'
import { Logo, aktiverSatz, ein, satzLaeufe, zaehleText, type SatzLauf, type SzeneProps } from './long-bausteine'
import { feder } from './long-motion'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_RAND_X,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from './long-look'

const SATZ_WEITER = /^(?:allowing|and|or|which)\b/i

function ganzeSaetze(text: string): string[] {
  const roh = text
    .split(/(?<=[.!?])\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
  const saetze: string[] = []
  for (const teil of roh) {
    const letzter = saetze.length > 0 ? saetze[saetze.length - 1] : null
    if (letzter && (SATZ_WEITER.test(teil) || /^[a-z]/.test(teil))) {
      saetze[saetze.length - 1] = `${letzter} ${teil}`
    } else {
      saetze.push(teil)
    }
  }
  return saetze
}

function stichpunkte(begruendung: string, risiko: string): string[] {
  const grund = englischOderLeer(begruendung)
  const risikoText = englischOderLeer(risiko)
  const ausGrund = grund ? ganzeSaetze(grund) : []
  const ausRisiko = risikoText ? ganzeSaetze(risikoText) : []
  return [...ausGrund, ...ausRisiko].slice(0, 3)
}

function istKuerzel(name: string): boolean {
  return /^[A-Z][A-Z0-9]{1,7}$/.test(name.trim())
}

function beifuegung(name: string, satz: string): string | null {
  if (!istKuerzel(name)) return null
  const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b\\s*,\\s*([^.]{8,90})`, 'i')
  const m = satz.match(re)
  const g = m?.[1]?.trim().replace(/[.,;]+$/g, '')
  if (!g || /\d/.test(g)) return null
  return g.length > 64 ? `${g.slice(0, 61).trim()}…` : g
}

function glossAusSkript(sp: SzeneProps, name: string): string | null {
  for (const s of sp.p.saetze) {
    const g = beifuegung(name, s.text)
    if (g) return g
  }
  return null
}

function farbeFuerScore(score: number, akzent: string): string {
  if (score >= 7) return LONG_GRUEN
  if (score <= 4) return LONG_ROT
  return akzent
}

function Ueberschrift({ titel, unter, frame }: { titel: string; unter?: string | null; frame: number }) {
  return (
    <div style={{ position: 'absolute', left: LONG_RAND_X, top: 92 }}>
      <div style={{ fontFamily: LONG_SERIF, fontSize: 76, color: LONG_TEXT, opacity: ein(frame, 0, 16) }}>{titel}</div>
      {unter ? <div style={{ fontFamily: LONG_MONO, fontSize: 24, letterSpacing: 1, color: LONG_MUTED, marginTop: 10, opacity: ein(frame, 6, 16) }}>{unter}</div> : null}
    </div>
  )
}

/** 2–3 Rollen-Chips aus dem Cold-Open-Satz — volle Wörter, kein Ellipsis mitten in der Phrase. */
function kundenRollen(sp: SzeneProps, satzIndex: number): string[] {
  const text = (sp.p.saetze[satzIndex]?.text ?? '').replace(/\s+/g, ' ').trim()
  if (!text) {
    const b = sp.p.branche?.split('·')[0]?.trim()
    return b ? [b] : ['Who pays']
  }
  const kern = text
    .replace(/^[^.]*?\b(when|as|if|once)\b/i, '')
    .replace(/\b(pay|pays|paying|buy|buys|license|licenses|use|uses|hire|hires)\b.*$/i, '')
    .replace(/^[^a-zA-Z]+/, '')
    .trim()
  const teile = (kern || text)
    .split(/\s*(?:,|;|\band\b|\bor\b)\s*/i)
    .map((t) => t.replace(/[.,;:]+$/g, '').trim())
    .filter((t) => t.length >= 3 && t.length <= 48 && !/^\d/.test(t))
  const chips = teile.slice(0, 3)
  if (chips.length) return chips
  const satz = ganzeSaetze(text)[0] ?? text
  return [satz.length > 56 ? `${satz.slice(0, 53).trim()}` : satz]
}

/** Produktchips = Top-Segmente aus JSON. */
function produktChips(sp: SzeneProps): string[] {
  const segs = sp.p.segmente?.eintraege ?? []
  if (segs.length) {
    return segs
      .filter((e) => e.name.toLowerCase() !== 'other')
      .slice(0, 4)
      .map((e) => e.name)
  }
  return sp.p.branche ? [sp.p.branche.split('·').pop()?.trim() || 'Products'] : ['What they sell']
}

/** Drei Vollbild-Beats: WHO PAYS → Logo → FOR. Keine Pfeile durch Text, keine vorab ausgegrauten Chips. */
function Geschaeft({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const local = useCurrentFrame()
  const frame = local + lauf.from
  const { p } = sp
  const i = aktiverSatz(sp, frame)
  const z = sp.t.saetze[i]
  const satzStart = z ? z.from - sp.block.from : 0
  const beton = z ? (z.betonungFrame ?? z.from + 8) - sp.block.from : 10
  const geschaeftSaetze = sp.block.saetze.filter((k) => sp.p.saetze[k]?.visual.szene === 'moat_geschaeft')
  const schritt = Math.max(0, geschaeftSaetze.indexOf(i))
  // Beat 0 = who pays (Satz 1), Beat 1 = logo kurz am Ende von Satz 1, Beat 2 = FOR (Satz 2+)
  const phase: 0 | 1 | 2 =
    geschaeftSaetze.length <= 1
      ? frame - satzStart < 40
        ? 0
        : frame - satzStart < 70
          ? 1
          : 2
      : schritt <= 0
        ? frame - satzStart < Math.max(24, ((z?.dauer ?? 40) as number) * 0.55)
          ? 0
          : 1
        : 2
  const akzent = p.varianten.akzent
  const rollen = kundenRollen(sp, geschaeftSaetze[0] ?? i)
  const chips = produktChips(sp)
  const unter = p.branche && !/[äöüÄÖÜß]/.test(p.branche) ? p.branche.toUpperCase() : null

  const whoEin = phase === 0 ? ein(frame, satzStart, 14) : 0
  const logoEin = phase === 1 ? ein(frame, satzStart, 12) : 0
  const forEin = phase === 2 ? ein(frame, beton, 14) : 0

  return (
    <AbsoluteFill>
      <Ueberschrift titel="How they get paid" unter={unter} frame={frame} />

      {phase === 0 ? (
        <div
          style={{
            position: 'absolute',
            left: LONG_RAND_X,
            right: LONG_RAND_X,
            top: 280,
            opacity: whoEin,
            transform: `translateY(${(1 - whoEin) * 24}px)`,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 24, letterSpacing: 5, color: LONG_MUTED }}>WHO PAYS</div>
          <div style={{ marginTop: 36, display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 1100 }}>
            {rollen.map((r, k) => (
              <div
                key={`${r}-${k}`}
                style={{
                  padding: '22px 32px',
                  borderRadius: 18,
                  background: LONG_PANEL,
                  border: `1px solid ${mitAlpha(akzent, 0.4)}`,
                  fontFamily: LONG_SERIF,
                  fontSize: rollen.length > 2 ? 48 : 58,
                  lineHeight: 1.15,
                  color: LONG_TEXT,
                  opacity: ein(frame, satzStart + 6 + k * 5, 12),
                }}
              >
                {r}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {phase === 1 ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: logoEin,
            transform: `scale(${0.92 + 0.08 * logoEin})`,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 20, letterSpacing: 4, color: LONG_MUTED, marginBottom: 28 }}>
            WHO PAYS <span style={{ color: akzent }}>→</span> {p.ticker}
          </div>
          <Logo url={p.logoUrl} groesse={168} ticker={p.ticker} />
          <div style={{ marginTop: 28, fontFamily: LONG_SERIF, fontSize: 64, color: LONG_TEXT, textAlign: 'center' }}>{p.firmenname}</div>
        </div>
      ) : null}

      {phase === 2 ? (
        <div
          style={{
            position: 'absolute',
            left: LONG_RAND_X,
            right: LONG_RAND_X,
            top: 260,
            opacity: forEin,
            transform: `translateY(${(1 - forEin) * 20}px)`,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 24, letterSpacing: 5, color: LONG_MUTED }}>
            {p.ticker} <span style={{ color: akzent }}>→</span> FOR
          </div>
          <div style={{ marginTop: 36, display: 'flex', flexWrap: 'wrap', gap: 16, maxWidth: 1400 }}>
            {chips.map((name, k) => (
              <div
                key={name}
                style={{
                  padding: '20px 28px',
                  borderRadius: 18,
                  background: LONG_PANEL,
                  border: `1px solid ${mitAlpha(akzent, 0.45)}`,
                  fontFamily: LONG_SANS,
                  fontWeight: 700,
                  fontSize: chips.length > 3 ? 32 : 40,
                  color: LONG_TEXT,
                  opacity: ein(frame, beton + k * 4, 12),
                }}
              >
                {name}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  )
}

function Pfeiler({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const frame = useCurrentFrame()
  const m = sp.p.moat
  if (!m) return null
  const akzent = sp.p.varianten.akzent
  const fokus = sp.p.saetze[aktiverSatz(sp, frame + lauf.from)]!.visual.fokus ?? null
  const nur = fokus != null ? m.pfeiler.find((x) => x.id === fokus) : null
  if (nur) {
    const farbe = farbeFuerScore(nur.score, akzent)
    const f = ein(frame, 8, 18)
    const punkte = stichpunkte(nur.begruendung, nur.risiko)
    return (
      <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: LONG_RAND_X, paddingRight: LONG_RAND_X }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 80 }}>
          <div style={{ flex: '0 0 820px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 22, letterSpacing: 4, color: LONG_MUTED, opacity: ein(frame, 0, 12) }}>THE MOAT</div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 84, color: LONG_TEXT, marginTop: 12, opacity: ein(frame, 4, 14) }}>{nur.label}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 24 }}>
              <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 160, color: LONG_TEXT, lineHeight: 0.9 }}>{nur.score}</span>
              <span style={{ fontFamily: LONG_MONO, fontSize: 36, color: LONG_MUTED }}>/ 10</span>
            </div>
            <div style={{ marginTop: 32, height: 10, width: 640, borderRadius: 5, background: 'rgba(243,241,236,0.08)' }}>
              <div style={{ width: `${nur.score * 10 * f}%`, height: '100%', borderRadius: 5, background: farbe }} />
            </div>
          </div>
          {punkte.length ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 28, opacity: ein(frame, 14, 16) }}>
              {punkte.map((zeile) => (
                <div key={zeile} style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
                  <div style={{ width: 10, height: 10, borderRadius: 5, background: farbe, marginTop: 14, flexShrink: 0 }} />
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 36, lineHeight: 1.25, color: LONG_TEXT }}>{zeile}</div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </AbsoluteFill>
    )
  }
  const hatFokus = fokus != null && m.pfeiler.some((x) => x.id === fokus)

  if (sp.p.varianten.moatLayout === 'balken') {
    return (
      <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: LONG_RAND_X, paddingRight: LONG_RAND_X }}>
        <div style={{ marginBottom: 48 }}>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 72, color: LONG_TEXT, opacity: ein(frame, 0, 16) }}>The moat, pillar by pillar</div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 24, letterSpacing: 1, color: LONG_MUTED, marginTop: 10, opacity: ein(frame, 6, 16) }}>
            {`OVERALL ${m.score} / 10${englischOderLeer(m.urteil) ? ` · ${englischOderLeer(m.urteil)!.toUpperCase()}` : ''}`}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 34 }}>
          {m.pfeiler.map((x, k) => {
            const f = ein(frame, 14 + k * 9, 22)
            const dim = hatFokus && x.id !== fokus ? 0.35 : 1
            return (
              <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 36, opacity: ein(frame, 10 + k * 9, 12) * dim }}>
                <div style={{ width: 420, fontFamily: LONG_SANS, fontWeight: 700, fontSize: 34, color: LONG_TEXT }}>{x.label}</div>
                <div style={{ flex: 1, height: 22, borderRadius: 11, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
                  <div style={{ width: `${(x.score / 10) * 100 * f}%`, height: '100%', borderRadius: 11, background: farbeFuerScore(x.score, akzent) }} />
                </div>
                <div style={{ width: 110, textAlign: 'right', fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 46, color: LONG_TEXT }}>{x.score}</div>
              </div>
            )
          })}
        </div>
      </AbsoluteFill>
    )
  }

  const spalten = m.pfeiler.length > 4 ? 3 : 2
  return (
    <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: LONG_RAND_X, paddingRight: LONG_RAND_X }}>
      <div style={{ marginBottom: 40 }}>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 72, color: LONG_TEXT, opacity: ein(frame, 0, 16) }}>Where the moat comes from</div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 24, letterSpacing: 1, color: LONG_MUTED, marginTop: 10, opacity: ein(frame, 6, 16) }}>
          {`OVERALL ${m.score} / 10${englischOderLeer(m.urteil) ? ` · ${englischOderLeer(m.urteil)!.toUpperCase()}` : ''}`}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${spalten}, 1fr)`, gap: 28 }}>
        {m.pfeiler.map((x, k) => {
          const o = ein(frame, 12 + k * 7, 14)
          const aktiv = hatFokus && x.id === fokus
          const dim = hatFokus && !aktiv ? 0.38 : 1
          const farbe = farbeFuerScore(x.score, akzent)
          return (
            <div
              key={x.id}
              style={{
                background: LONG_PANEL,
                borderRadius: 18,
                padding: '28px 32px',
                border: `2px solid ${aktiv ? farbe : LONG_LINIE}`,
                opacity: o * dim,
                transform: `translateY(${(1 - o) * 18}px)`,
                boxShadow: aktiv ? `0 0 0 1px ${farbe}, 0 18px 40px rgba(0,0,0,0.35)` : 'none',
              }}
            >
              <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 30, color: LONG_MUTED }}>{x.label}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 14 }}>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 92, color: LONG_TEXT, lineHeight: 1 }}>{x.score}</span>
                <span style={{ fontFamily: LONG_MONO, fontSize: 28, color: LONG_MUTED }}>/ 10</span>
              </div>
              <div style={{ height: 8, borderRadius: 4, background: 'rgba(243,241,236,0.07)', marginTop: 20 }}>
                <div style={{ width: `${x.score * 10 * ein(frame, 20 + k * 7, 20)}%`, height: '100%', borderRadius: 4, background: farbe }} />
              </div>
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

/** Dieselben vier Pfeiler wie die Einzelkarte, Note von 10. Keine Rohkennzahl daneben. */
function Scorecard({ sp }: { sp: SzeneProps }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const m = sp.p.moat
  if (!m?.pfeiler.length) return null
  const akzent = sp.p.varianten.akzent
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 1080, background: LONG_PANEL, borderRadius: 28, padding: '44px 56px', border: `1px solid ${LONG_LINIE}`, opacity: ein(frame, 0, 16), transform: `scale(${0.96 + 0.04 * ein(frame, 0, 18)})` }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 36 }}>
          <div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 64, color: LONG_TEXT }}>Moat</div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 22, color: LONG_MUTED, letterSpacing: 1 }}>PILLARS OUT OF 10</div>
          </div>
          <div
            style={{
              width: 132,
              height: 132,
              borderRadius: 66,
              border: `5px solid ${farbeFuerScore(m.score, akzent)}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: 64,
              color: LONG_TEXT,
            }}
          >
            {m.score}
          </div>
        </div>
        {m.pfeiler.map((p, k) => {
          const f = feder(frame, fps, 8 + k * 3)
          return (
            <div key={p.id} style={{ marginBottom: 26, opacity: ein(frame, 6 + k * 6, 10) }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_SANS, fontWeight: 600, fontSize: 28, color: LONG_TEXT, marginBottom: 10 }}>
                <span>{p.label}</span>
                <span style={{ fontFamily: LONG_MONO, color: LONG_MUTED }}>{p.score} / 10</span>
              </div>
              <div style={{ height: 12, borderRadius: 6, background: 'rgba(243,241,236,0.08)' }}>
                <div style={{ width: `${p.score * 10 * f}%`, height: '100%', borderRadius: 6, background: farbeFuerScore(p.score, akzent) }} />
              </div>
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

function Finanzen({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const local = useCurrentFrame()
  const { fps } = useVideoConfig()
  const frame = local + lauf.from
  const i = aktiverSatz(sp, frame)
  const satz = sp.p.saetze[i]!
  const id = satz.faktIds.find((x) => x.startsWith('km.'))
  const fakt = id ? sp.p.fakten[id] : null
  const z = sp.t.saetze[i]!
  const start = z.from - sp.block.from
  const fort = feder(frame, fps, start)
  const bisher = lauf.saetze
    .filter((k) => sp.t.saetze[k]!.from - sp.block.from <= frame)
    .flatMap((k) => {
      const fid = sp.p.saetze[k]!.faktIds.find((x) => x.startsWith('km.'))
      const f = fid ? sp.p.fakten[fid] : null
      return fid && f && fid !== id ? [{ id: fid, ...f }] : []
    })
  if (!fakt) return null
  const anzeige = dollarImText(fakt.text, fakt.wert)
  const schrift = anzeige.length > 16 ? 88 : anzeige.length > 10 ? 120 : 168
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', paddingLeft: LONG_RAND_X, paddingRight: LONG_RAND_X }}>
      <div style={{ width: 1400, textAlign: 'center' }}>
        <div style={{ fontFamily: LONG_MONO, fontSize: 22, letterSpacing: 4, color: LONG_MUTED }}>{fakt.label.toUpperCase()}</div>
        <div style={{ marginTop: 18, fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: schrift, lineHeight: 0.9, color: LONG_TEXT, fontVariantNumeric: 'tabular-nums' }}>
          {zaehleText(anzeige, fort)}
        </div>
        {bisher.length ? (
          <div style={{ marginTop: 64, display: 'flex', justifyContent: 'center', gap: 48, flexWrap: 'wrap' }}>
            {bisher.map((f) => (
              <div key={f.id} style={{ minWidth: 180 }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: LONG_MUTED }}>{f.label.toUpperCase()}</div>
                <div style={{ marginTop: 8, fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 36, color: LONG_TEXT }}>{dollarImText(f.text, f.wert)}</div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  )
}

function SegmentKarte({
  eintrag,
  gloss,
  beispiel,
  menge,
  modus,
  fort,
  akzent,
  nurBeispiel,
}: {
  eintrag: { name: string; anteilPct: number; margePct: number | null; wachstumPct: number | null }
  gloss: string | null
  beispiel: string | null
  menge: number
  modus: 'share' | 'marge' | 'wachstum'
  fort: number
  akzent: string
  /** Beispielsatz ohne Share — Zahl noch nicht betonen. */
  nurBeispiel?: boolean
}) {
  if (menge <= 0.02) return null
  const zeile = beispiel || gloss
  return (
    <div
      style={{
        position: 'absolute',
        right: LONG_RAND_X,
        top: 220,
        width: 620,
        padding: '36px 40px',
        borderRadius: 24,
        background: 'rgba(20,20,23,0.96)',
        border: `1px solid ${mitAlpha(akzent, 0.45)}`,
        opacity: menge,
        transform: `translateX(${(1 - menge) * -340}px) scale(${0.7 + 0.3 * menge})`,
        transformOrigin: 'left center',
      }}
    >
      <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 3, color: LONG_MUTED }}>{eintrag.name.toUpperCase()}</div>
      {zeile ? (
        <div style={{ marginTop: 14, fontFamily: LONG_SERIF, fontSize: 30, lineHeight: 1.3, color: LONG_TEXT }}>{zeile}</div>
      ) : null}
      {!nurBeispiel ? (
        <SegmentZeile label="Share" text={pct(eintrag.anteilPct)} breite={eintrag.anteilPct} laut={modus === 'share'} fort={fort} akzent={akzent} />
      ) : (
        <div style={{ marginTop: 28, fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 2, color: LONG_MUTED }}>EXAMPLE</div>
      )}
      {!nurBeispiel && eintrag.margePct != null ? (
        <SegmentZeile
          label="Operating margin"
          text={pct(eintrag.margePct)}
          breite={Math.min(100, (eintrag.margePct / Math.max(40, eintrag.margePct)) * 100)}
          laut={modus === 'marge'}
          fort={fort}
          akzent={eintrag.margePct >= 15 ? LONG_GRUEN : akzent}
        />
      ) : null}
      {!nurBeispiel && eintrag.wachstumPct != null ? (
        <div style={{ marginTop: 22, opacity: modus === 'wachstum' ? 1 : 0.55 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: LONG_MUTED }}>REVENUE VS LAST YEAR</div>
          <div
            style={{
              marginTop: 6,
              fontFamily: LONG_DISPLAY,
              fontWeight: 800,
              fontSize: modus === 'wachstum' ? 64 : 28,
              color: eintrag.wachstumPct >= 0 ? LONG_GRUEN : LONG_ROT,
            }}
          >
            {eintrag.wachstumPct >= 0 ? '▲ ' : '▼ '}
            {modus === 'wachstum' ? zaehleText(pct(eintrag.wachstumPct, { vorzeichen: true }), fort) : pct(eintrag.wachstumPct, { vorzeichen: true })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function istSegmentBeispielSatz(sp: SzeneProps, satzIndex: number): boolean {
  const s = sp.p.saetze[satzIndex]!
  if (s.visual.szene !== 'moat_segmente') return false
  return !s.faktIds.some((id) => id === 'seg.other' || /^seg\.\d+/.test(id))
}

function segmentBeispielText(sp: SzeneProps, satzIndex: number): string | null {
  if (istSegmentBeispielSatz(sp, satzIndex)) {
    const t = sp.p.saetze[satzIndex]!.text.trim()
    return t.length > 120 ? `${t.slice(0, 117).trim()}…` : t
  }
  const pos = sp.block.saetze.indexOf(satzIndex)
  if (pos > 0) {
    const vor = sp.block.saetze[pos - 1]!
    if (istSegmentBeispielSatz(sp, vor)) {
      const t = sp.p.saetze[vor]!.text.trim()
      return t.length > 120 ? `${t.slice(0, 117).trim()}…` : t
    }
  }
  return null
}

function segmentIndexMitBeispiel(sp: SzeneProps, satzIndex: number, namen: string[]): number | null {
  const direkt = segmentIndex(sp, satzIndex, namen)
  if (direkt != null) return direkt
  if (!istSegmentBeispielSatz(sp, satzIndex)) return null
  const pos = sp.block.saetze.indexOf(satzIndex)
  const next = pos >= 0 ? sp.block.saetze[pos + 1] : undefined
  if (next == null) return null
  return segmentIndex(sp, next, namen)
}

function segmentIndex(sp: SzeneProps, satzIndex: number, namen: string[]): number | null {
  const s = sp.p.saetze[satzIndex]!
  for (const id of s.faktIds) {
    if (id === 'seg.other' || id.startsWith('seg.other.')) {
      const o = namen.findIndex((n) => n.toLowerCase() === 'other')
      if (o >= 0) return o
    }
    const m = /^seg\.(\d+)/.exec(id)
    if (m) return Number(m[1])
  }
  const fokus = s.visual.fokus?.trim().toLowerCase()
  if (!fokus) return null
  const alsId = /^seg\.(\d+)/.exec(fokus)
  if (alsId) return Number(alsId[1])
  if (/^\d+$/.test(fokus)) return Number(fokus)
  const name = namen.findIndex((n) => n.toLowerCase() === fokus)
  return name >= 0 ? name : null
}

function Segmente({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const local = useCurrentFrame()
  const { fps } = useVideoConfig()
  const frame = local + lauf.from
  const seg = sp.p.segmente
  if (!seg) return null
  const akzent = sp.p.varianten.akzent
  const stufen = [1, 0.7, 0.5, 0.36, 0.26, 0.18, 0.12]
  const i = aktiverSatz(sp, frame)
  const namen = seg.eintraege.map((e) => e.name)
  const idx = segmentIndexMitBeispiel(sp, i, namen)
  const aktiv = idx != null ? seg.eintraege[idx] : null
  const beispielSatz = istSegmentBeispielSatz(sp, i)
  const beispiel = segmentBeispielText(sp, i)
  const z = sp.t.saetze[i]!
  const beton = (z.betonungFrame ?? z.from + 8) - sp.block.from
  const fokusId = sp.p.saetze[i]!.visual.fokus ?? ''
  const gesprochen = sp.p.saetze[i]!.faktIds.find((id) => id.startsWith('seg.')) ?? (fokusId.startsWith('seg.') ? fokusId : '')
  const modus: 'share' | 'marge' | 'wachstum' | null = gesprochen.endsWith('.marge')
    ? 'marge'
    : gesprochen.endsWith('.wachstum')
      ? 'wachstum'
      : aktiv
        ? 'share'
        : null
  const fort = !beispielSatz && frame >= beton ? feder(frame, fps, beton) : 0
  const satzStart = z.from - sp.block.from
  const flug = ein(frame - satzStart, 0, 16)
  const vorgaenger = (() => {
    const pos = sp.block.saetze.indexOf(i)
    if (pos <= 0) return null
    const vor = sp.block.saetze[pos - 1]!
    if (sp.p.saetze[vor]!.visual.szene !== 'moat_segmente') return null
    const alt = segmentIndexMitBeispiel(sp, vor, namen)
    return alt != null && alt !== idx ? alt : null
  })()
  const gewachsen = ein(local, 8, 20)
  return (
    <AbsoluteFill>
      <Ueberschrift
        titel={seg.art === 'geo' ? 'Where the revenue comes from' : 'What they actually sell'}
        unter={`REVENUE MIX${seg.jahr ? ` · FISCAL ${seg.jahr}` : ''}`}
        frame={frame}
      />
      <div style={{ position: 'absolute', left: LONG_RAND_X, right: aktiv ? 700 : LONG_RAND_X, top: 280, height: 96, borderRadius: 18, overflow: 'hidden', display: 'flex', background: 'rgba(243,241,236,0.05)' }}>
        {seg.eintraege.map((s, k) => {
          const w = s.anteilPct * gewachsen
          const draus = k === idx ? flug : k === vorgaenger ? 1 - flug : 0
          const hell = !aktiv || k === idx ? 1 - draus * 0.25 : 0.55
          return (
            <div
              key={s.name}
              style={{
                width: `${w}%`,
                height: '100%',
                background: mitAlpha(akzent, (stufen[k] ?? 0.1) * hell),
                borderRight: '2px solid #0C0C0E',
                transform: k === idx ? `scaleY(${1 + 0.08 * fort})` : undefined,
                transformOrigin: 'center bottom',
              }}
            />
          )
        })}
      </div>
      <div style={{ position: 'absolute', left: LONG_RAND_X, right: aktiv ? 720 : LONG_RAND_X, top: 410, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {seg.eintraege.map((s, k) => {
          const an = aktiv != null && k === idx
          return (
            <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 16, opacity: aktiv && !an ? 0.55 : ein(frame, 10 + k * 3, 10) }}>
              <div style={{ width: 14, height: 14, borderRadius: 4, background: mitAlpha(akzent, stufen[k] ?? 0.1), boxShadow: an ? `0 0 0 2px ${akzent}` : undefined }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: LONG_SANS, fontWeight: an ? 800 : 600, fontSize: an ? 36 : 24, color: LONG_TEXT }}>{s.name}</div>
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: an ? 40 : 22, color: LONG_TEXT }}>{pct(s.anteilPct)}</div>
            </div>
          )
        })}
      </div>
      {vorgaenger != null && seg.eintraege[vorgaenger] ? (
        <SegmentKarte
          eintrag={seg.eintraege[vorgaenger]!}
          gloss={glossAusSkript(sp, seg.eintraege[vorgaenger]!.name)}
          beispiel={null}
          menge={1 - flug}
          modus="share"
          fort={1}
          akzent={akzent}
        />
      ) : null}
      {aktiv && modus ? (
        <SegmentKarte
          eintrag={aktiv}
          gloss={glossAusSkript(sp, aktiv.name)}
          beispiel={beispiel}
          menge={flug}
          modus={modus}
          fort={fort}
          akzent={akzent}
          nurBeispiel={beispielSatz}
        />
      ) : null}
    </AbsoluteFill>
  )
}

function SegmentZeile({
  label,
  text,
  breite,
  laut,
  fort,
  akzent,
}: {
  label: string
  text: string
  breite: number
  laut: boolean
  fort: number
  akzent: string
}) {
  return (
    <div style={{ marginTop: 18, opacity: laut ? 1 : 0.55 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: LONG_MUTED }}>
        <span>{label.toUpperCase()}</span>
        <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: laut ? 88 : 28, color: LONG_TEXT, letterSpacing: 0 }}>
          {laut ? zaehleText(text, fort) : text}
        </span>
      </div>
      <div style={{ marginTop: 8, height: laut ? 12 : 6, borderRadius: 6, background: 'rgba(243,241,236,0.08)' }}>
        <div style={{ width: `${Math.max(0, Math.min(100, breite)) * (laut ? fort : 1)}%`, height: '100%', borderRadius: 6, background: akzent }} />
      </div>
    </div>
  )
}

export function LongMoat(sp: SzeneProps) {
  const frame = useCurrentFrame()
  const laeufe = satzLaeufe(sp)
  let lauf = laeufe[0]
  for (const l of laeufe) if (frame >= l.from) lauf = l
  if (!lauf) return null
  const idx = aktiverSatz(sp, frame)
  const satz = sp.p.saetze[idx]
  const zahl = satz?.faktIds.some((id) => id.startsWith('km.')) === true
  const szene = zahl ? 'moat_finanzen' : lauf.szene
  const satzFrom = sp.t.saetze[idx] ? sp.t.saetze[idx].from - sp.block.from : lauf.from
  const gezeigt: SatzLauf = szene === lauf.szene ? lauf : { szene, from: satzFrom, bis: lauf.bis, saetze: [idx] }
  return (
    <Sequence from={gezeigt.from} layout="none" durationInFrames={Math.max(1, gezeigt.bis - gezeigt.from)}>
      {szene === 'moat_pfeiler' ? (
        <Pfeiler sp={sp} lauf={gezeigt} />
      ) : szene === 'moat_scorecard' ? (
        <Scorecard sp={sp} />
      ) : szene === 'moat_finanzen' ? (
        <Finanzen sp={sp} lauf={gezeigt} />
      ) : szene === 'moat_segmente' ? (
        <Segmente sp={sp} lauf={gezeigt} />
      ) : (
        <Geschaeft sp={sp} lauf={gezeigt} />
      )}
    </Sequence>
  )
}
