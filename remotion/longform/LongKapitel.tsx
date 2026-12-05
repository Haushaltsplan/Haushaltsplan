/** Who owns it, Valuation, Risiken, Scorecard, Would I buy. Eine Zahl pro Satz, Besitz als Torte. */
import { AbsoluteFill, Img, Sequence, useCurrentFrame, useVideoConfig } from 'remotion'
import { englischOderLeer } from '../../lib/youtube/longform/longform-en'
import { dollarImText } from '../../lib/youtube/longform/longform-format'
import {
  bereinigeFirmenname,
  ermittleFazitBewertung,
  ermittleScorecardReveals,
  moatStatusTitelAusScore,
} from '../../lib/youtube/longform/longform-sync'
import { Blende, ein, oeffentlichSrc, satzLaeufe, type SatzLauf, type SzeneProps } from './long-bausteine'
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

function englischeSaetze(raw: string | null | undefined, maxSaetze = 2): string | null {
  const clean = englischOderLeer(raw)?.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  const saetze = clean.split(/(?<=[.!?])\s+/).filter(Boolean)
  if (!saetze.length) return clean
  const gewaehlt = saetze.slice(0, maxSaetze).join(' ')
  if (gewaehlt.length > 235 && saetze.length > 1) return saetze[0]!
  return gewaehlt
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
    const detail = englischeSaetze(p.begruendung, 2) ?? `Rated ${p.score}/10 competitive strength`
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
      <div style={{ display: 'grid', gridTemplateColumns: bullItems.length ? '1fr 1fr' : '1fr', gap: 28, alignItems: 'stretch' }}>
        {bullItems.length ? (
          <div
            style={{
              background: 'rgba(20, 22, 21, 0.94)',
              border: '1.5px solid rgba(111, 211, 154, 0.35)',
              borderRadius: 26,
              padding: '24px 28px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              opacity: ein(frame, 0, 14),
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_GRUEN }}>BULL CASE · MOAT &amp; QUALITY</div>
            {bullItems.map((b, k) => (
              <div key={b.title} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', opacity: ein(frame, 6 + k * 6, 12) }}>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    background: 'rgba(111, 211, 154, 0.16)',
                    border: '1.5px solid rgba(111, 211, 154, 0.6)',
                    color: LONG_GRUEN,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 15,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  ✓
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.4, color: LONG_GRUEN }}>{b.title.toUpperCase()}</div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 22, lineHeight: 1.32, color: LONG_TEXT, marginTop: 4 }}>{b.detail}</div>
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
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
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

const SCORE_REIHE = 1760
const SCORE_LUECKE = 26

function Scorecard({ sp, lauf }: { sp: SzeneProps; lauf: SatzLauf }) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const spalten = sp.p.scorecard ?? []
  const satz = sp.p.saetze[lauf.saetze[0]!]
  if (!spalten.length) return <Risiko text={satz?.text ?? ''} />
  const basis = sp.block.from + lauf.from
  const reveals = ermittleScorecardReveals({
    spalten,
    saetze: sp.p.saetze,
    satzZeiten: sp.t.saetze,
    laufSaetze: lauf.saetze,
    basisFrame: basis,
    frame,
  })
  const n = spalten.length
  const breite = (SCORE_REIHE - SCORE_LUECKE * (n - 1)) / n
  const gesamtScore = Math.round(spalten.reduce((s, col) => s + (col.score ?? 0), 0))
  const maxScore = n * 10
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: LONG_RAND_X,
          top: 84,
          fontFamily: LONG_MONO,
          fontSize: 18,
          letterSpacing: 4,
          color: sp.p.varianten.akzent,
          opacity: ein(frame, 0, 12),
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
          opacity: ein(frame, 4, 12),
        }}
      >
        TOTAL {gesamtScore} / {maxScore}
      </div>
      <div style={{ display: 'flex', gap: SCORE_LUECKE, width: SCORE_REIHE, alignItems: 'stretch' }}>
        {spalten.map((s, i) => {
          const istOffen = reveals.offen[i] ?? false
          const istAktiv = i === reveals.aktivIndex
          const revealRel = reveals.revealRelFrames[i] ?? 0
          const zahlAuf = istOffen ? feder(frame, fps, revealRel) : 0
          const moatKarte = s.titel.toLowerCase() === 'moat'
          return (
            <div
              key={s.titel}
              style={{
                width: breite,
                flexShrink: 0,
                padding: '26px 24px',
                borderRadius: 24,
                background: istAktiv ? 'rgba(243,241,236,0.075)' : 'rgba(243,241,236,0.04)',
                outline: istAktiv ? `2px solid ${sp.p.varianten.akzent}` : '1px solid rgba(243,241,236,0.08)',
                opacity: ein(frame, i * 3, 12),
                transform: `translateY(${istAktiv ? -6 * zahlAuf : 0}px) scale(${istAktiv ? 1 + 0.02 * zahlAuf : 1})`,
                boxSizing: 'border-box',
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: istAktiv ? sp.p.varianten.akzent : LONG_MUTED }}>
                {s.titel.toUpperCase()}
              </div>
              <div style={{ marginTop: 12, height: 92, position: 'relative' }}>
                <div style={{ position: 'absolute', inset: 0, fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 82, lineHeight: 1, color: LONG_MUTED, opacity: 1 - zahlAuf }}>?</div>
                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'baseline', gap: 10, opacity: zahlAuf }}>
                  <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 82, lineHeight: 1, color: LONG_TEXT }}>
                    {s.score ?? '–'}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 22, color: LONG_MUTED }}>/ 10</span>
                </div>
              </div>
              {s.balken.slice(0, 4).map((b) => {
                const istMoatStatus =
                  moatKarte && (b.label.toLowerCase().includes('moat status') || /^(warning|achtung)$/i.test(b.wertText.trim()))
                const wertAnzeige = istMoatStatus && s.score != null ? moatStatusTitelAusScore(s.score, b.wertText) : b.wertText
                return (
                  <div key={b.label} style={{ marginTop: 15 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, fontFamily: LONG_MONO, fontSize: 13, lineHeight: 1.25 }}>
                      <span style={{ color: LONG_MUTED, minWidth: 0 }}>{b.label}</span>
                      <span style={{ color: istMoatStatus && (s.score ?? 0) >= 7 ? LONG_GRUEN : LONG_TEXT, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {wertAnzeige}
                      </span>
                    </div>
                    <div style={{ marginTop: 6, height: 8, borderRadius: 4, background: 'rgba(243,241,236,0.08)' }}>
                      <div style={{ width: `${Math.max(0, Math.min(1, b.position ?? 0)) * 100}%`, height: '100%', borderRadius: 4, background: sp.p.varianten.akzent }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}

type FazitUrteil = { text: string; ab: number }

function urteilAusSatz(id: string, fakt: { text: string }): string | null {
  if (id !== 'fazit.urteil') return null
  const text = fakt.text.trim()
  return text || null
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
  const fazitFaktIds: string[] = []
  let urteil: FazitUrteil | null = null
  for (let i = 0; i < sp.p.saetze.length; i++) {
    const s = sp.p.saetze[i]
    const z = sp.t.saetze[i]
    if (!s || !z || s.abschnittId !== sp.block.abschnittId || s.visual.szene !== 'fazit_antwort') continue
    for (const id of s.faktIds) fazitFaktIds.push(id)
    if (z.from > jetzt + 1) continue
    const ab = z.from - start
    for (const id of s.faktIds) {
      if (gesehen.has(id)) continue
      const fakt = sp.p.fakten[id]
      const urteilText = fakt ? urteilAusSatz(id, fakt) : null
      if (!urteilText) continue
      gesehen.add(id)
      urteil = { text: urteilText, ab }
    }
  }
  const bewertung = ermittleFazitBewertung({
    fakten: sp.p.fakten,
    reihen: sp.p.reihen,
    fazitFaktIds,
  })
  const scoreCols = sp.p.scorecard ?? []
  const gesamtScore = scoreCols.length ? Math.round(scoreCols.reduce((sum, col) => sum + (col.score ?? 0), 0)) : null
  const maxScore = scoreCols.length * 10

  if (!bewertung && !urteil && !scoreCols.length) {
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

  const akzent = sp.p.varianten.akzent
  const ton = urteil ? urteilTon(urteil.text, akzent) : null
  const urteilEin = urteil ? ein(frame, urteil.ab, 18) : 0
  const rein = ein(frame, 0, 14)
  const urteilSchrift = urteil && urteil.text.length > 28 ? 58 : 78

  return (
    <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: 96, paddingRight: 96, opacity: rein }}>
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
            TOTAL {gesamtScore} / {maxScore}
          </span>
        ) : null}
        <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 38, color: LONG_TEXT }}>{sp.p.ticker}</div>
      </div>

      <div>
        {/* Saubere Valuation-Callout-Card passend zum gesprochenen Multiple & Zeitfenster */}
        {bewertung ? (
          <div
            style={{
              maxWidth: 760,
              margin: '0 auto',
              padding: '28px 36px',
              borderRadius: 24,
              background: 'rgba(243,241,236,0.04)',
              border: `1.5px solid ${bewertung.istGuenstiger ? 'rgba(111, 211, 154, 0.45)' : 'rgba(239, 106, 90, 0.45)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
            }}
          >
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.4, color: LONG_MUTED }}>{bewertung.calloutTitle}</div>
              <div
                style={{
                  marginTop: 10,
                  display: 'inline-block',
                  padding: '5px 12px',
                  borderRadius: 999,
                  background: bewertung.istGuenstiger ? 'rgba(111, 211, 154, 0.14)' : 'rgba(239, 106, 90, 0.14)',
                  fontFamily: LONG_MONO,
                  fontWeight: 700,
                  fontSize: 13,
                  letterSpacing: 1.4,
                  color: bewertung.istGuenstiger ? LONG_GRUEN : LONG_ROT,
                }}
              >
                {bewertung.istGuenstiger ? `DISCOUNT TO ${bewertung.avgLabel}` : `PREMIUM TO ${bewertung.avgLabel}`}
              </div>
            </div>
            <div
              style={{
                fontFamily: LONG_DISPLAY,
                fontWeight: 900,
                fontSize: 78,
                lineHeight: 0.95,
                letterSpacing: -1.5,
                color: bewertung.istGuenstiger ? LONG_GRUEN : LONG_ROT,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {bewertung.text}
            </div>
          </div>
        ) : null}

        {/* Visueller Bewertungs-/Kaufzonen-Schieberegler */}
        {bewertung ? (
          <div style={{ maxWidth: 1120, margin: '40px auto 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.5, marginBottom: 10 }}>
              <span style={{ color: LONG_GRUEN }}>TARGET ACCUMULATION ZONE (DISCOUNT)</span>
              <span style={{ color: LONG_MUTED }}>FAIR VALUE · {bewertung.avgLabel}</span>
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
                  left: `${bewertung.sliderPosPct}%`,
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
                    padding: '4px 14px',
                    borderRadius: 999,
                    background: 'rgba(18,18,22,0.95)',
                    border: `1.5px solid ${bewertung.istGuenstiger ? LONG_GRUEN : LONG_ROT}`,
                    fontFamily: LONG_MONO,
                    fontWeight: 700,
                    fontSize: 14,
                    color: bewertung.istGuenstiger ? LONG_GRUEN : LONG_ROT,
                    whiteSpace: 'nowrap',
                  }}
                >
                  CURRENT: {bewertung.text} vs. {bewertung.avgLabel}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {urteil && ton ? (
          <div style={{ marginTop: 32, textAlign: 'center', opacity: urteilEin, transform: `translateY(${(1 - urteilEin) * 16}px)` }}>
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
