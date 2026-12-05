/** Who owns it: eine Torte, der gerade gesprochene Anteil rückt heraus. */
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { pct } from '../../lib/youtube/longform/longform-format'
import { ermittleBesitzFokus } from '../../lib/youtube/longform/longform-sync'
import { aktiverSatz, ein, type SzeneProps } from './long-bausteine'
import { LONG_DISPLAY, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT } from './long-look'

type Scheibe = {
  id: string
  label: string
  anteil: number
  text: string
  logoUrl: string | null
  gruppe: 'halter' | 'institutionen' | 'insider' | 'rest'
  farbe: string
}

const FARBE: Record<string, string> = {
  'own.inst1': '#E8C36A',
  'own.inst2': '#8EB6F2',
  'own.inst3': '#D7B4F5',
  'own.institutionen.andere': '#7DDCB0',
  'own.insider': '#F0A48A',
  'own.rest': '#4A4A52',
}

function rund(n: number): number {
  return Math.round(n * 10) / 10
}

function scheibenAus(sp: SzeneProps): Scheibe[] {
  const f = sp.p.fakten
  const halter = ['own.inst1', 'own.inst2', 'own.inst3']
    .map((id) => ({ id, fakt: f[id] }))
    .filter((x): x is { id: string; fakt: NonNullable<(typeof f)[string]> } => x.fakt != null && x.fakt.wert != null && x.fakt.wert > 0)
  const summeHalter = halter.reduce((a, x) => a + (x.fakt.wert ?? 0), 0)
  const inst = f['own.institutionen']?.wert
  const insider = f['own.insider']?.wert
  const andere = inst != null ? rund(Math.max(0, inst - summeHalter)) : 0
  const insiderWert = insider != null && insider > 0 ? rund(insider) : 0
  const basis = inst != null ? inst + insiderWert : summeHalter + insiderWert
  const rest = rund(Math.max(0, 100 - basis))
  const out: Scheibe[] = halter.map((x) => ({
    id: x.id,
    label: x.fakt.label,
    anteil: rund(x.fakt.wert ?? 0),
    text: x.fakt.text,
    logoUrl: x.fakt.logoUrl ?? null,
    gruppe: 'halter',
    farbe: FARBE[x.id] ?? '#E8C36A',
  }))
  if (andere >= 0.3) {
    out.push({
      id: 'own.institutionen.andere',
      label: 'Other institutions',
      anteil: andere,
      text: pct(andere),
      logoUrl: null,
      gruppe: 'institutionen',
      farbe: FARBE['own.institutionen.andere']!,
    })
  }
  if (insiderWert > 0) {
    out.push({
      id: 'own.insider',
      label: f['own.insider']?.label ?? 'Insiders',
      anteil: insiderWert,
      text: f['own.insider']?.text ?? pct(insiderWert),
      logoUrl: null,
      gruppe: 'insider',
      farbe: FARBE['own.insider']!,
    })
  }
  if (rest >= 0.3) {
    out.push({
      id: 'own.rest',
      label: 'Everyone else',
      anteil: rest,
      text: pct(rest),
      logoUrl: null,
      gruppe: 'rest',
      farbe: FARBE['own.rest']!,
    })
  }
  return out
}

// Sequenzielle Besitz-Fokus-Logik lebt zentral in ermittleBesitzFokus (lib/youtube/longform/longform-sync.ts)

function punkt(cx: number, cy: number, r: number, winkel: number) {
  return { x: cx + Math.cos(winkel) * r, y: cy + Math.sin(winkel) * r }
}

function ring(cx: number, cy: number, aussen: number, innen: number, a0: number, a1: number): string {
  const g = punkt(cx, cy, aussen, a0)
  const h = punkt(cx, cy, aussen, a1)
  const i = punkt(cx, cy, innen, a1)
  const j = punkt(cx, cy, innen, a0)
  const gross = a1 - a0 > Math.PI ? 1 : 0
  return `M ${g.x} ${g.y} A ${aussen} ${aussen} 0 ${gross} 1 ${h.x} ${h.y} L ${i.x} ${i.y} A ${innen} ${innen} 0 ${gross} 0 ${j.x} ${j.y} Z`
}

function kuerzel(name: string): string {
  const teile = name
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !['inc', 'corp', 'llc', 'the', 'group', 'co'].includes(w.toLowerCase()))
  const buchstaben = teile.slice(0, 2).map((w) => w[0]!.toUpperCase())
  return buchstaben.join('') || name.slice(0, 2).toUpperCase()
}

function Marke({ farbe, name, groesse }: { url?: string | null; farbe: string; name: string; groesse: number }) {
  return (
    <div
      style={{
        width: groesse,
        height: groesse,
        borderRadius: groesse * 0.24,
        background: farbe,
        color: '#141417',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: LONG_DISPLAY,
        fontWeight: 800,
        fontSize: groesse * 0.34,
        flexShrink: 0,
      }}
    >
      {kuerzel(name)}
    </div>
  )
}

export function besitzBereit(sp: SzeneProps): boolean {
  return scheibenAus(sp).length >= 2
}

export function LongBesitz(sp: SzeneProps) {
  const frame = useCurrentFrame()
  const liste = scheibenAus(sp)
  const index = aktiverSatz(sp, frame)
  const fokus = ermittleBesitzFokus(
    sp.p.saetze,
    sp.t.saetze,
    sp.block.from,
    frame,
    index,
    liste,
    sp.p.fakten['own.insider_netto']?.text,
  )
  const aktiv = fokus.aktivIds
  const lokal = Math.max(0, frame - fokus.lokalStartFrame)
  const heraus = ein(lokal, 0, 12)
  const rein = ein(frame, 0, 16)
  const eine = fokus.eineId ? (liste.find((s) => s.id === fokus.eineId) ?? null) : null
  const institutionen = fokus.modus === 'institutionen'
  const netto = fokus.zeigeInsiderNetto
  const instFakt = sp.p.fakten['own.institutionen']
  const mitteLabel = eine?.label ?? (institutionen ? (instFakt?.label ?? 'Institutions') : 'Who owns it')
  const mitteZahl = eine?.text ?? (institutionen ? (instFakt?.text ?? '') : '')
  const mitteLogo = eine ? eine.logoUrl ?? 'badge' : null

  if (liste.length < 2) return null

  const summe = liste.reduce((a, s) => a + s.anteil, 0) || 1
  const cx = 320
  const cy = 320
  const aussen = 268
  const innen = 168
  let winkel = -Math.PI / 2

  return (
    <AbsoluteFill style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 96, paddingRight: 96, opacity: rein, transform: `scale(${0.96 + rein * 0.04})` }}>
      <div style={{ position: 'relative', width: 640, height: 640, flexShrink: 0 }}>
        <svg width={640} height={640} viewBox="0 0 640 640">
          {liste.map((s) => {
            const breite = (s.anteil / summe) * Math.PI * 2
            const spalt = breite > 0.09 ? 0.015 : 0
            const a0 = winkel + spalt
            const a1 = winkel + breite - spalt
            winkel += breite
            const an = aktiv.has(s.id)
            const mitte = (a0 + a1) / 2
            const schub = eine && s.id === eine.id ? 28 * heraus : institutionen && an ? 10 * heraus : 0
            const ox = Math.cos(mitte) * schub
            const oy = Math.sin(mitte) * schub
            const gedimmt = aktiv.size > 0 && !an
            return (
              <path
                key={s.id}
                d={ring(cx + ox, cy + oy, aussen, innen, a0, Math.max(a0 + 0.001, a1))}
                fill={s.farbe}
                opacity={gedimmt ? 0.28 : 1}
                stroke={eine && s.id === eine.id ? 'rgba(243,241,236,0.9)' : an ? 'rgba(243,241,236,0.45)' : 'transparent'}
                strokeWidth={eine && s.id === eine.id ? 3 : an ? 1.5 : 0}
              />
            )
          })}
        </svg>
        <div
          style={{
            position: 'absolute',
            left: cx - innen + 16,
            top: cy - innen + 16,
            width: (innen - 16) * 2,
            height: (innen - 16) * 2,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            opacity: ein(lokal, 0, 10),
          }}
        >
          {mitteLogo ? <Marke url={mitteLogo} farbe={eine?.farbe ?? '#E8C36A'} name={mitteLabel} groesse={78} /> : null}
          {mitteZahl ? (
            <div style={{ marginTop: mitteLogo ? 10 : 0, fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 64, lineHeight: 0.95, color: LONG_TEXT }}>{mitteZahl}</div>
          ) : null}
          <div style={{ marginTop: 8, maxWidth: 240, fontFamily: LONG_SANS, fontWeight: 600, fontSize: 18, lineHeight: 1.25, color: LONG_MUTED }}>{mitteLabel}</div>
        </div>
      </div>
      <div style={{ flex: 1, paddingLeft: 36 }}>
        <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 4, color: LONG_MUTED, opacity: ein(frame, 0, 8) }}>WHO OWNS IT</div>
        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 42, color: LONG_TEXT }}>{sp.p.firmenname}</div>
          {instFakt ? (
            <div
              style={{
                padding: '6px 14px',
                borderRadius: 999,
                border: `1.5px solid ${institutionen ? 'rgba(232,195,106,0.8)' : 'rgba(243,241,236,0.14)'}`,
                background: institutionen ? 'rgba(232,195,106,0.12)' : 'rgba(243,241,236,0.03)',
                fontFamily: LONG_MONO,
                fontSize: 15,
                letterSpacing: 1.5,
                color: institutionen ? '#E8C36A' : LONG_MUTED,
                whiteSpace: 'nowrap',
              }}
            >
              INSTITUTIONS · {instFakt.text}
            </div>
          ) : null}
        </div>
        <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {liste.map((s, i) => {
            const einzelAktiv = eine?.id === s.id
            const gruppeAktiv = institutionen && aktiv.has(s.id)
            const gedimmt = aktiv.size > 0 && !einzelAktiv && !gruppeAktiv
            return (
              <div
                key={s.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                  padding: '10px 16px',
                  borderRadius: 18,
                  background: einzelAktiv ? 'rgba(243,241,236,0.08)' : gruppeAktiv ? 'rgba(243,241,236,0.04)' : 'transparent',
                  outline: einzelAktiv ? `2px solid ${s.farbe}` : '2px solid transparent',
                  opacity: ein(frame, 4 + i * 2, 12) * (gedimmt ? 0.35 : 1),
                  transform: `translateX(${einzelAktiv ? 10 * heraus : 0}px)`,
                }}
              >
                <Marke url={s.logoUrl} farbe={s.farbe} name={s.label} groesse={48} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 26, color: LONG_TEXT }}>{s.label}</div>
                  {s.id === 'own.insider' && netto && sp.p.fakten['own.insider_netto'] ? (
                    <div style={{ marginTop: 2, fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 0.4, color: s.farbe, opacity: ein(lokal, 0, 10) }}>
                      {sp.p.fakten['own.insider_netto'].text}
                    </div>
                  ) : null}
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: einzelAktiv ? 36 : 28, color: einzelAktiv ? s.farbe : LONG_TEXT }}>{s.text}</div>
              </div>
            )
          })}
        </div>
      </div>
    </AbsoluteFill>
  )
}
