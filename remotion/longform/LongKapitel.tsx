/** Who owns it, Valuation, Risiken, Scorecard, Would I buy. Eine Zahl pro Satz, Besitz als Torte. */
import { AbsoluteFill, Img, Sequence, useCurrentFrame, useVideoConfig } from 'remotion'
import { englischOderLeer } from '../../lib/youtube/longform/longform-en'
import { dollarImText } from '../../lib/youtube/longform/longform-format'
import { ermittleForensicTriggerFrame } from '../../lib/youtube/longform/longform-forensic-logik'
import {
  bereinigeFirmenname,
  bewertungsFazitAusForward,
  ermittleFazitBewertung,
  ermittlePullbackHighlightFrame,
  ermittleScorecardReveals,
  moatStatusTitelAusScore,
} from '../../lib/youtube/longform/longform-sync'
import { Blende, ein, oeffentlichSrc, satzLaeufe, type SatzLauf, type SzeneProps } from './long-bausteine'
import { LongCompanyLogo } from './LongCompanyLogo'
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

  // Bull Case: verifizierter Filing-/Call-Insight zuerst + stärkste Moat-/Scorecard-Säulen (niemals erfunden)
  const blockSaetze = sp.block.saetze.map((si) => {
    const st = sp.p.saetze[si]!
    const tz = sp.t.saetze[si]!
    return { from: tz.from, text: st.text, woerter: tz.woerter }
  })

  const bullInsight = sp.p.forensicInsights?.bullInsight ?? null
  const bullInsightTrigger = bullInsight
    ? ermittleForensicTriggerFrame({
        saetze: blockSaetze,
        keywords: bullInsight.headlineMetric
          .split(/[^a-zA-Z0-9]+/)
          .map((w) => w.toLowerCase())
          .filter((w) => w.length >= 4),
        fallbackFrame: karten[0]?.ab ?? sp.block.from,
      })
    : null

  const bullItems: { title: string; detail: string; alpha: number }[] = []
  if (bullInsight) {
    const a = bullInsightTrigger != null && jetzt >= bullInsightTrigger ? ein(jetzt - bullInsightTrigger, 0, 12) : 0
    bullItems.push({ title: bullInsight.headlineMetric, detail: bullInsight.detailText, alpha: a })
  }
  const topPillars = [...(sp.p.moat?.pfeiler ?? [])]
    .filter((p) => p.score >= 7)
    .sort((a, b) => b.score - a.score)
  for (const p of topPillars) {
    if (bullItems.length >= 3) break
    const detail = englischeSaetze(p.begruendung, 2) ?? `Rated ${p.score}/10 competitive strength`
    bullItems.push({ title: `${p.label} · ${p.score}/10`, detail, alpha: ein(frame, 6 + bullItems.length * 6, 12) })
  }
  if (bullItems.length < 2) {
    for (const sc of sp.p.scorecard ?? []) {
      if (bullItems.length >= 3) break
      if ((sc.score ?? 0) >= 7) {
        const topBar = sc.balken[0]
        bullItems.push({
          title: `${sc.titel} · ${sc.score}/10`,
          detail: topBar ? `${topBar.label}: ${topBar.wertText}` : 'Strong fundamental quality score',
          alpha: ein(frame, 6 + bullItems.length * 6, 12),
        })
      }
    }
  }

  const riskInsight = sp.p.forensicInsights?.riskInsight ?? null
  const riskInsightTrigger = riskInsight
    ? ermittleForensicTriggerFrame({
        saetze: blockSaetze,
        keywords: riskInsight.headlineMetric
          .split(/[^a-zA-Z0-9]+/)
          .map((w) => w.toLowerCase())
          .filter((w) => w.length >= 4),
        fallbackFrame: karten[0]?.ab ?? sp.block.from,
      })
    : null
  const bearCards = karten.slice(0, riskInsight ? 2 : 3)

  return (
    <AbsoluteFill style={{ padding: '90px 88px 64px', justifyContent: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 28 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3, color: sp.p.varianten.akzent }}>THESIS CHECK</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 4 }}>Bull Case vs. Key Risks</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={sp.p.varianten.akzent} size={38} variant="badge" />
          <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 2, color: LONG_MUTED }}>{sp.p.ticker}</div>
        </div>
      </div>

      {/* Split-Screen Bull- vs. Bear-Card mit Wall-Street-Bullen, Bären & VS-Medallion */}
      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: bullItems.length ? '1fr 1fr' : '1fr', gap: 36, alignItems: 'stretch' }}>
        {bullItems.length ? (
          <div
            style={{
              position: 'relative',
              overflow: 'hidden',
              background: 'radial-gradient(circle at 12% 10%, rgba(111, 211, 154, 0.13), rgba(18, 22, 20, 0.96) 56%)',
              border: '1.5px solid rgba(111, 211, 154, 0.38)',
              borderRadius: 26,
              padding: '26px 28px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
              opacity: ein(frame, 0, 14),
            }}
          >
            {/* Dezentes Bullen-Wasserzeichen */}
            <Img
              src={oeffentlichSrc('/youtube-longform/bull-emblem.jpg')}
              style={{
                position: 'absolute',
                right: -18,
                bottom: -22,
                width: 240,
                height: 240,
                objectFit: 'contain',
                opacity: 0.16,
                mixBlendMode: 'screen',
                pointerEvents: 'none',
              }}
            />

            {/* Header mit Bullen-Emblem */}
            <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 16, paddingBottom: 14, borderBottom: '1px solid rgba(111, 211, 154, 0.18)' }}>
              <Img
                src={oeffentlichSrc('/youtube-longform/bull-emblem.jpg')}
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: 34,
                  objectFit: 'cover',
                  border: '2px solid rgba(111, 211, 154, 0.72)',
                  boxShadow: '0 0 24px rgba(111, 211, 154, 0.24)',
                  flexShrink: 0,
                }}
              />
              <div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, letterSpacing: 1.5, color: LONG_GRUEN, lineHeight: 1.05 }}>
                  BULL CASE
                </div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2.2, color: LONG_MUTED, marginTop: 4 }}>
                  MOAT &amp; QUALITY
                </div>
              </div>
            </div>

            {bullItems.map((b) => (
              <div key={b.title} style={{ position: 'relative', zIndex: 2, display: 'flex', gap: 14, alignItems: 'flex-start', opacity: b.alpha }}>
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
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.3, color: LONG_GRUEN }}>{b.title.toUpperCase()}</div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 21, lineHeight: 1.32, color: LONG_TEXT, marginTop: 4 }}>{b.detail}</div>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {bullItems.length ? (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: 32,
              transform: 'translateX(-50%)',
              width: 56,
              height: 56,
              borderRadius: 28,
              background: '#0C0C0E',
              border: `1.5px solid rgba(243, 241, 236, 0.24)`,
              boxShadow: '0 8px 28px rgba(0, 0, 0, 0.72)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: 18,
              letterSpacing: 1.5,
              color: sp.p.varianten.akzent,
              zIndex: 5,
              opacity: ein(frame, 6, 12),
            }}
          >
            VS
          </div>
        ) : null}

        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            background: 'radial-gradient(circle at 88% 10%, rgba(239, 106, 90, 0.13), rgba(24, 17, 19, 0.96) 56%)',
            border: '1.5px solid rgba(239, 106, 90, 0.38)',
            borderRadius: 26,
            padding: '26px 28px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {/* Dezentes Bären-Wasserzeichen */}
          <Img
            src={oeffentlichSrc('/youtube-longform/bear-emblem.jpg')}
            style={{
              position: 'absolute',
              right: -18,
              bottom: -22,
              width: 240,
              height: 240,
              objectFit: 'contain',
              opacity: 0.16,
              mixBlendMode: 'screen',
              pointerEvents: 'none',
            }}
          />

          {/* Header mit Bären-Emblem */}
          <div style={{ position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 16, paddingBottom: 14, borderBottom: '1px solid rgba(239, 106, 90, 0.18)' }}>
            <Img
              src={oeffentlichSrc('/youtube-longform/bear-emblem.jpg')}
              style={{
                width: 68,
                height: 68,
                borderRadius: 34,
                objectFit: 'cover',
                border: '2px solid rgba(239, 106, 90, 0.72)',
                boxShadow: '0 0 24px rgba(239, 106, 90, 0.24)',
                flexShrink: 0,
              }}
            />
            <div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, letterSpacing: 1.5, color: LONG_ROT, lineHeight: 1.05 }}>
                BEAR CASE
              </div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2.2, color: LONG_MUTED, marginTop: 4 }}>
                WHAT COULD BREAK IT
              </div>
            </div>
          </div>
          {riskInsight ? (
            <div
              style={{
                position: 'relative',
                zIndex: 2,
                display: 'flex',
                gap: 16,
                alignItems: 'flex-start',
                padding: '14px 16px',
                borderRadius: 16,
                background: 'rgba(239, 106, 90, 0.08)',
                border: '1px solid rgba(239, 106, 90, 0.35)',
                opacity: riskInsightTrigger != null && jetzt >= riskInsightTrigger ? ein(jetzt - riskInsightTrigger, 0, 12) : 0,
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
                <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 1.3, color: LONG_ROT }}>
                  {riskInsight.headlineMetric.toUpperCase()}
                </div>
                <div style={{ fontFamily: LONG_SERIF, fontSize: 21, lineHeight: 1.32, color: LONG_TEXT, marginTop: 4 }}>
                  {riskInsight.detailText}
                </div>
              </div>
            </div>
          ) : null}
          {bearCards.map((k) => {
            const gesprochen = k.ab <= jetzt + 1
            const istAktiv = k.id === aktiv
            const reinK = gesprochen ? ein(jetzt - k.ab, 0, 14) : 0
            return (
              <div
                key={k.id}
                style={{
                  position: 'relative',
                  zIndex: 2,
                  display: 'flex',
                  gap: 16,
                  alignItems: 'flex-start',
                  padding: '14px 16px',
                  borderRadius: 16,
                  background: istAktiv ? 'rgba(239, 106, 90, 0.10)' : 'rgba(243, 241, 236, 0.03)',
                  border: istAktiv ? `1.5px solid ${LONG_ROT}` : '1.5px solid transparent',
                  boxShadow: istAktiv ? '0 0 22px rgba(239, 106, 90, 0.22)' : 'none',
                  opacity: gesprochen ? 0.55 + 0.45 * reinK : 0.35,
                  transform: `scale(${istAktiv ? 1.015 : 1})`,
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
  const maxScore = n * 10
  const bump = reveals.letzterRevealRel >= 0 ? 1 + 0.06 * (1 - ein(frame, reveals.letzterRevealRel, 10)) : 1
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: LONG_RAND_X,
          top: 76,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          fontFamily: LONG_MONO,
          fontSize: 18,
          letterSpacing: 4,
          color: sp.p.varianten.akzent,
          opacity: ein(frame, 0, 12),
        }}
      >
        <LongCompanyLogo ticker={sp.p.ticker} companyName={sp.p.firmenname} logoUrl={sp.p.logoUrl} color={sp.p.varianten.akzent} size={36} variant="badge" />
        <span>QUALITY SCORECARD · {sp.p.ticker}</span>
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
          fontVariantNumeric: 'tabular-nums',
          opacity: ein(frame, 4, 12),
          transform: `scale(${bump})`,
        }}
      >
        TOTAL {reveals.laufenderGesamtScore} / {maxScore}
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
                  <div key={b.label} style={{ marginTop: 15, opacity: istOffen ? 0.35 + 0.65 * zahlAuf : 0.28 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, fontFamily: LONG_MONO, fontSize: 13, lineHeight: 1.25 }}>
                      <span style={{ color: LONG_MUTED, minWidth: 0 }}>{b.label}</span>
                      <span style={{ color: istMoatStatus && (s.score ?? 0) >= 7 ? LONG_GRUEN : LONG_TEXT, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>
                        {wertAnzeige}
                      </span>
                    </div>
                    <div style={{ marginTop: 6, height: 8, borderRadius: 4, background: 'rgba(243,241,236,0.08)' }}>
                      <div style={{ width: `${Math.max(0, Math.min(1, b.position ?? 0)) * zahlAuf * 100}%`, height: '100%', borderRadius: 4, background: sp.p.varianten.akzent }} />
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
  const fazitSaetze: { from: number; text: string; woerter?: typeof sp.t.saetze[number]['woerter']; fokus: string | null }[] = []
  let urteil: FazitUrteil | null = null
  for (let i = 0; i < sp.p.saetze.length; i++) {
    const s = sp.p.saetze[i]
    const z = sp.t.saetze[i]
    if (!s || !z || s.abschnittId !== sp.block.abschnittId || s.visual.szene !== 'fazit_antwort') continue
    fazitSaetze.push({ from: z.from, text: s.text, woerter: z.woerter, fokus: s.visual.fokus ?? null })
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
  const moatScoreSync = sp.p.moat?.score != null && Number.isFinite(sp.p.moat.score) ? sp.p.moat.score : null
  const scoreCols = (sp.p.scorecard ?? []).map((col) =>
    col.titel.toLowerCase() === 'moat' && moatScoreSync != null
      ? { ...col, score: moatScoreSync }
      : col,
  )
  const gesamtScore = scoreCols.length
    ? Math.round(scoreCols.reduce((sum, col) => sum + (col.score ?? 0), 0) * 10) / 10
    : null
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
  const moatScore =
    sp.p.moat?.score ??
    scoreCols.find((s) => s.titel.toLowerCase() === 'moat')?.score ??
    sp.p.fakten['moat.score']?.wert ??
    null
  const forwardFazit = urteil && bewertung ? bewertungsFazitAusForward(moatScore, bewertung.wert) : null
  const ton = forwardFazit
    ? {
        badge: forwardFazit.badge,
        farbe: forwardFazit.ton === 'gruen' ? LONG_GRUEN : forwardFazit.ton === 'rot' ? LONG_ROT : akzent,
      }
    : urteil
      ? urteilTon(urteil.text, akzent)
      : null
  const anzeigeUrteilText =
    urteil && forwardFazit && bewertung != null && bewertung.wert <= 0 && /price[\s,]+no/i.test(urteil.text)
      ? forwardFazit.text
      : (urteil?.text ?? '')
  const urteilEin = urteil ? ein(frame, urteil.ab, 18) : 0
  const rein = ein(frame, 0, 14)
  const urteilSchrift = anzeigeUrteilText.length > 48 ? 44 : anzeigeUrteilText.length > 28 ? 54 : 74

  const pullbackAbs = ermittlePullbackHighlightFrame({
    saetze: sp.p.saetze,
    satzZeiten: sp.t.saetze,
    laufSaetze: lauf.saetze,
  })
  const buyZoneAktiv = pullbackAbs != null && jetzt >= pullbackAbs
  const buyZoneEin = buyZoneAktiv ? ein(jetzt - pullbackAbs!, 0, 16) : 0
  const buyZonePulse = buyZoneAktiv ? 0.5 + 0.5 * Math.sin((jetzt - pullbackAbs!) * 0.14) : 0

  const mainFarbe = bewertung
    ? bewertung.wert <= 0
      ? LONG_GRUEN
      : bewertung.istForward && bewertung.wert <= 15
        ? akzent
        : LONG_ROT
    : akzent
  const hatDualBridge =
    bewertung != null &&
    bewertung.trailingSliderPosPct != null &&
    Math.abs(bewertung.trailingSliderPosPct - bewertung.sliderPosPct) > 2
  const bridgeLeft = hatDualBridge ? Math.min(bewertung!.sliderPosPct, bewertung!.trailingSliderPosPct!) : 0
  const bridgeWidth = hatDualBridge ? Math.abs(bewertung!.trailingSliderPosPct! - bewertung!.sliderPosPct) : 0
  const zeigeBuyZoneMarker = buyZoneAktiv && (bewertung?.sliderPosPct ?? 50) >= 38

  const renditeSpanne = sp.p.renditeSpanne5J ?? null
  const cagr5yTriggerAbs = renditeSpanne
    ? ermittleForensicTriggerFrame({
        saetze: fazitSaetze,
        keywords: ['base case', 'bull case', 'five-year', '5-year', 'per year', 'cagr', 'return'],
        fallbackFrame: fazitSaetze[0]?.from != null ? fazitSaetze[0].from + 10 : start + 10,
      })
    : null
  const cagr5yAlpha = cagr5yTriggerAbs != null && jetzt >= cagr5yTriggerAbs ? ein(jetzt - cagr5yTriggerAbs, 0, 12) : 0

  const guardrails = sp.p.thesisGuardrails ?? sp.p.forensicInsights?.thesisGuardrails ?? null
  const holdSatz = fazitSaetze.find((fs) => fs.fokus === 'guardrails_hold')
  const holdsTriggerAbs = guardrails
    ? (holdSatz?.from ??
      ermittleForensicTriggerFrame({
        saetze: fazitSaetze,
        keywords: ['thesis', 'intact', 'holds', 'stays above', 'compound'],
        fallbackFrame: urteil ? start + urteil.ab + 18 : start + 30,
      }))
    : null
  const exitSatz = fazitSaetze.find((fs) => fs.fokus === 'guardrails_exit')
  const exitTriggerAbs = guardrails
    ? (exitSatz?.from ??
      ermittleForensicTriggerFrame({
        saetze: fazitSaetze,
        keywords: ['exit', 'trigger', 'revisit', 'warning', 'falls below', 'contracts'],
        fallbackFrame: (holdsTriggerAbs ?? start + 30) + 38,
      }))
    : null
  const holdsAlpha = holdsTriggerAbs != null && jetzt >= holdsTriggerAbs ? ein(jetzt - holdsTriggerAbs, 0, 12) : 0
  const exitAlpha = exitTriggerAbs != null && jetzt >= exitTriggerAbs ? ein(jetzt - exitTriggerAbs, 0, 12) : 0

  return (
    <AbsoluteFill style={{ justifyContent: 'center', paddingLeft: 96, paddingRight: 96, opacity: rein }}>
      <div style={{ position: 'absolute', left: LONG_RAND_X, top: 68, fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: LONG_MUTED }}>
        VALUATION &amp; ACCUMULATION ZONE
      </div>
      <div style={{ position: 'absolute', right: LONG_RAND_X, top: 58, display: 'flex', alignItems: 'center', gap: 16 }}>
        {urteil && ton ? (
          <span
            style={{
              padding: '6px 16px',
              borderRadius: 999,
              background: `${ton.farbe}22`,
              border: `1.5px solid ${ton.farbe}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 16,
              letterSpacing: 2,
              color: ton.farbe,
              opacity: urteilEin,
            }}
          >
            {ton.badge}
          </span>
        ) : null}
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
        <LongCompanyLogo ticker={sp.p.ticker} companyName={firma} logoUrl={sp.p.logoUrl} color={akzent} size={40} variant="badge" />
        <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 38, color: LONG_TEXT }}>{sp.p.ticker}</div>
      </div>

      <div>
        {scoreCols.length > 0 ? (
          <div
            style={{
              maxWidth: 1320,
              margin: '0 auto 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            {scoreCols.map((col, idx) => (
              <div
                key={`${col.titel}-${idx}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 14px',
                  borderRadius: 12,
                  background: 'rgba(20,20,24,0.88)',
                  border: '1px solid rgba(243,241,236,0.12)',
                }}
              >
                <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: LONG_MUTED }}>
                  {col.titel.toUpperCase()}
                </span>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 14,
                    color: (col.score ?? 0) >= 7 ? LONG_GRUEN : akzent,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {col.score ?? '–'}/10
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {/* Saubere Forward-Valuation-Callout-Card mit Trailing-Referenz */}
        {bewertung ? (
          <div
            style={{
              maxWidth: 1320,
              margin: '0 auto',
              padding: '22px 34px',
              borderRadius: 24,
              background: 'rgba(243,241,236,0.04)',
              border: `1.5px solid ${mainFarbe}66`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 24,
            }}
          >
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.4, color: LONG_MUTED }}>{bewertung.calloutTitle}</div>
              {bewertung.forwardMultipleText ? (
                <div style={{ marginTop: 8, fontFamily: LONG_MONO, fontSize: 16, fontWeight: 700, color: LONG_TEXT }}>
                  {bewertung.forwardLabel}: <span style={{ color: mainFarbe }}>{bewertung.forwardMultipleText}</span>
                  {bewertung.avgWertText ? <span style={{ color: LONG_MUTED }}> · {bewertung.avgLabel}: {bewertung.avgWertText}</span> : null}
                </div>
              ) : null}
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '5px 12px',
                    borderRadius: 999,
                    background: `${mainFarbe}22`,
                    fontFamily: LONG_MONO,
                    fontWeight: 700,
                    fontSize: 13,
                    letterSpacing: 1.4,
                    color: mainFarbe,
                  }}
                >
                  {bewertung.wert <= 0
                    ? `ATTRACTIVE DISCOUNT TO ${bewertung.avgLabel}`
                    : bewertung.istForward && bewertung.wert <= 15
                      ? `NEAR FAIR VALUE · ${bewertung.avgLabel}`
                      : `PREMIUM TO ${bewertung.avgLabel}`}
                </span>
                {bewertung.trailingMultipleText && bewertung.trailingLabel ? (
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
                    {bewertung.trailingLabel}: {bewertung.trailingMultipleText} ({bewertung.trailingText})
                  </span>
                ) : null}
              </div>
            </div>
            <div
              style={{
                fontFamily: LONG_DISPLAY,
                fontWeight: 900,
                fontSize: 76,
                lineHeight: 0.95,
                letterSpacing: -1.5,
                color: mainFarbe,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {bewertung.text}
            </div>
          </div>
        ) : null}

        {/* Dual-Marker Bewertungs-/Kaufzonen-Schieberegler + Deterministische 5-Jahres-Renditespanne */}
        {bewertung || renditeSpanne ? (
          <div
            style={{
              maxWidth: 1320,
              margin: '28px auto 0',
              display: 'flex',
              alignItems: 'center',
              gap: 32,
            }}
          >
            {bewertung ? (
              <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.5, marginBottom: bewertung.trailingSliderPosPct != null ? 44 : 12 }}>
                  <span style={{ color: LONG_GRUEN, fontWeight: buyZoneAktiv ? 800 : 600 }}>
                    TARGET ACCUMULATION ZONE · &lt; AVG{buyZoneAktiv ? ' ★' : ''}
                  </span>
                  <span style={{ color: LONG_MUTED }}>
                    FAIR VALUE · {bewertung.avgLabel}
                    {bewertung.avgWertText ? ` (${bewertung.avgWertText})` : ''}
                  </span>
                  <span style={{ color: LONG_ROT }}>EXTENDED / PREMIUM</span>
                </div>
                <div style={{ position: 'relative' }}>
                  {/* Grauer Referenz-Marker (FY25 Trailing) oberhalb des Sliders */}
                  {bewertung.trailingSliderPosPct != null && bewertung.trailingLabel ? (
                    <div
                      style={{
                        position: 'absolute',
                        left: `${bewertung.trailingSliderPosPct}%`,
                        top: -36,
                        transform: 'translateX(-50%)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        zIndex: 2,
                      }}
                    >
                      <div
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          background: 'rgba(24,24,28,0.92)',
                          border: '1px solid rgba(243,241,236,0.24)',
                          fontFamily: LONG_MONO,
                          fontSize: 12,
                          color: LONG_MUTED,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {bewertung.trailingLabel}
                        {bewertung.trailingMultipleText ? ` · ${bewertung.trailingMultipleText}` : ''}
                      </div>
                      <div style={{ width: 2, height: 14, background: 'rgba(243,241,236,0.35)' }} />
                    </div>
                  ) : null}

                  <div
                    style={{
                      position: 'relative',
                      height: 22,
                      borderRadius: 11,
                      overflow: 'hidden',
                      display: 'flex',
                      border: '1px solid rgba(243,241,236,0.14)',
                    }}
                  >
                    <div
                      style={{
                        width: '40%',
                        height: '100%',
                        background: buyZoneAktiv
                          ? `rgba(111, 211, 154, ${(0.34 + 0.24 * buyZoneEin + 0.14 * buyZonePulse).toFixed(2)})`
                          : 'rgba(111, 211, 154, 0.34)',
                        boxShadow: buyZoneAktiv ? `inset 0 0 18px rgba(111, 211, 154, ${(0.55 * buyZoneEin).toFixed(2)})` : 'none',
                      }}
                    />
                    <div style={{ width: '20%', height: '100%', background: 'rgba(243, 241, 236, 0.10)' }} />
                    <div style={{ width: '40%', height: '100%', background: 'rgba(239, 106, 90, 0.30)' }} />
                    {hatDualBridge ? (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${bridgeLeft}%`,
                          width: `${bridgeWidth}%`,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          borderTop: '2.5px dashed rgba(255,255,255,0.6)',
                        }}
                      />
                    ) : null}
                  </div>

                  <div style={{ position: 'relative', height: 48 }}>
                    {/* Animierter Ziel-Marker in der grünen Accumulation Zone sobald Rücksetzer erwähnt werden */}
                    {zeigeBuyZoneMarker ? (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${24 + (1 - buyZoneEin) * 10}%`,
                          top: -28,
                          transform: 'translateX(-50%)',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          opacity: buyZoneEin,
                        }}
                      >
                        <div
                          style={{
                            width: 6,
                            height: 34,
                            borderRadius: 3,
                            background: LONG_GRUEN,
                            boxShadow: `0 0 ${10 + 10 * buyZonePulse}px ${LONG_GRUEN}`,
                          }}
                        />
                        <div
                          style={{
                            marginTop: 6,
                            padding: '4px 12px',
                            borderRadius: 999,
                            background: 'rgba(14, 24, 18, 0.96)',
                            border: `1.5px solid ${LONG_GRUEN}`,
                            fontFamily: LONG_MONO,
                            fontWeight: 700,
                            fontSize: 13,
                            color: LONG_GRUEN,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          BUY ZONE · &lt; {bewertung.avgWertText ?? bewertung.avgLabel}
                        </div>
                      </div>
                    ) : null}

                    {/* Leuchtender Haupt-Marker (FY26e Forward) */}
                    <div
                      style={{
                        position: 'absolute',
                        left: `${bewertung.sliderPosPct}%`,
                        top: -28,
                        transform: 'translateX(-50%)',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        zIndex: 3,
                      }}
                    >
                      <div style={{ width: 6, height: 34, borderRadius: 3, background: '#FFFFFF', boxShadow: '0 0 14px rgba(255,255,255,0.7)' }} />
                      <div
                        style={{
                          marginTop: 6,
                          padding: '4px 14px',
                          borderRadius: 999,
                          background: 'rgba(18,18,22,0.96)',
                          border: `1.5px solid ${mainFarbe}`,
                          fontFamily: LONG_MONO,
                          fontWeight: 700,
                          fontSize: 14,
                          color: mainFarbe,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {bewertung.forwardLabel ?? 'CURRENT'}:{' '}
                        {bewertung.forwardMultipleText ? `${bewertung.forwardMultipleText} (${bewertung.text})` : `${bewertung.text} vs. ${bewertung.avgLabel}`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {renditeSpanne ? (
              <div style={{ flex: bewertung ? '0 0 390px' : '0 0 460px', margin: bewertung ? undefined : '0 auto', opacity: cagr5yAlpha }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 2, color: LONG_MUTED, marginBottom: 8 }}>
                  IMPLIED 5Y RETURN
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div
                    style={{
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      borderRadius: 14,
                      padding: '12px 14px',
                    }}
                  >
                    <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: LONG_MUTED }}>BASE CASE</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_TEXT, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                      ~{Math.round(renditeSpanne.baseCagrPct)}% / YR
                    </div>
                  </div>
                  <div
                    style={{
                      background: 'rgba(34, 197, 94, 0.08)',
                      border: '1px solid rgba(34, 197, 94, 0.35)',
                      borderRadius: 14,
                      padding: '12px 14px',
                    }}
                  >
                    <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: LONG_GRUEN }}>BULL CASE</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_GRUEN, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                      ~{Math.round(renditeSpanne.bullCagrPct)}% / YR
                    </div>
                  </div>
                </div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, marginTop: 8 }}>
                  {renditeSpanne.multipleRangeText}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {guardrails ? (
          <div style={{ maxWidth: 1320, margin: '26px auto 0', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 22 }}>
            <div
              style={{
                background: 'rgba(34, 197, 94, 0.05)',
                border: '1px solid rgba(34, 197, 94, 0.35)',
                borderRadius: 18,
                padding: '18px 22px',
                opacity: holdsAlpha,
                transform: `translateY(${(1 - holdsAlpha) * 10}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    background: 'rgba(34, 197, 94, 0.16)',
                    border: '1px solid rgba(34, 197, 94, 0.5)',
                    color: LONG_GRUEN,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 13,
                  }}
                >
                  ✓
                </span>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 700, letterSpacing: 2, color: LONG_GRUEN }}>
                  THESIS HOLDS IF
                </span>
              </div>
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {guardrails.holdsIf.map((cond, idx) => (
                  <div key={idx} style={{ fontFamily: LONG_MONO, fontSize: 16, lineHeight: 1.35, color: LONG_TEXT }}>
                    · {cond}
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                background: 'rgba(239, 68, 68, 0.05)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: 18,
                padding: '18px 22px',
                opacity: exitAlpha,
                transform: `translateY(${(1 - exitAlpha) * 10}px)`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    background: 'rgba(239, 68, 68, 0.16)',
                    border: '1px solid rgba(239, 68, 68, 0.5)',
                    color: LONG_ROT,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 14,
                  }}
                >
                  !
                </span>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 700, letterSpacing: 2, color: LONG_ROT }}>
                  EXIT TRIGGER IF
                </span>
              </div>
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {guardrails.exitIf.map((cond, idx) => (
                  <div key={idx} style={{ fontFamily: LONG_MONO, fontSize: 16, lineHeight: 1.35, color: LONG_TEXT }}>
                    · {cond}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : urteil && ton ? (
          <div style={{ marginTop: 28, textAlign: 'center', opacity: urteilEin, transform: `translateY(${(1 - urteilEin) * 16}px)` }}>
            <div style={{ fontFamily: LONG_SERIF_KURSIV, fontSize: urteilSchrift, lineHeight: 1.05, color: LONG_TEXT }}>{anzeigeUrteilText}</div>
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
