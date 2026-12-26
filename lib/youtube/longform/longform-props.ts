/** Projektzustand → Props der Composition „AktienAnalyse“. Läuft im Studio (Vorschau) und im Render. */
import type { AktienAnalyseProps, LongSatzProps } from '@/remotion/longform/long-types'
import { LONGFORM_KANAL_LOGO, LONGFORM_KANAL_NAME } from '@/lib/youtube/longform/longform-kanal'
import { industrieZeileEnglisch } from '@/lib/youtube/longform/longform-en'
import type { LongformMusikTrack } from '@/lib/youtube/longform/longform-musik'
import { bereinigeFirmenname, korrigiereFazitSzenen, moatStatusTitelAusScore } from '@/lib/youtube/longform/longform-sync'
import { scorecardTextEnglisch } from '@/lib/youtube/longform/longform-format'
import { baueDeterministischeGuardrails, berechneRenditeSpanne5J } from '@/lib/youtube/longform/longform-forensic-logik'
import {
  LONGFORM_ABSCHNITT_TITEL,
  type LongformChart10k,
  type LongformProjektZustand,
  type LongformVisual,
} from '@/lib/youtube/longform/longform-types'

/** Alte Projekte ohne Sektor-/Price-only-Felder bleiben renderbar. */
function normalisiereChart(c: LongformChart10k | null): LongformChart10k | null {
  if (!c) return null
  return {
    ...c,
    endwertSektor: c.endwertSektor ?? null,
    sektorEtf: c.sektorEtf ?? null,
    punkte: c.punkte.map((p) => ({
      ...p,
      kursOhneDiv: p.kursOhneDiv ?? null,
      sektor: p.sektor ?? null,
    })),
  }
}

/** Automatisches Logo bleibt. Ein Upload füllt nur den Namen, den die Suche nicht getroffen hat. */
function logosMitNachreichung(visual: LongformVisual, manuell: LongformProjektZustand['konkurrentLogos']): LongformVisual['konkurrentLogos'] {
  const auto = new Map((visual.konkurrentLogos ?? []).filter((l) => l.url).map((l) => [l.name.toLowerCase(), l]))
  const namen = visual.konkurrenten?.length ? visual.konkurrenten : [...auto.values()].map((l) => l.name)
  const out: { name: string; url: string }[] = []
  const gesehen = new Set<string>()
  for (const name of namen) {
    const key = name.toLowerCase()
    if (gesehen.has(key)) continue
    gesehen.add(key)
    const gefunden = auto.get(key)
    if (gefunden?.url) {
      out.push({ name: gefunden.name, url: gefunden.url })
      continue
    }
    const upload = manuell?.[key]
    if (upload?.url) out.push({ name, url: upload.url })
  }
  return out
}

import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/display-text'

/** Bereits mit `atempo` vorab beschleunigte Takes nicht doppelt skalieren; nur 1.0x Takes auf `tempo` skalieren. */
function mitTempo<
  T extends { dauerMs: number; tempoApplied?: number; woerter: { text: string; startMs: number; endMs: number }[] },
>(saetze: T[], tempo: number): T[] {
  if (tempo === 1) return saetze
  return saetze.map((s) => {
    if (s.tempoApplied && s.tempoApplied > 1) return s
    return {
      ...s,
      dauerMs: Math.max(1, Math.round(s.dauerMs / tempo)),
      woerter: s.woerter.map((w) => ({
        ...w,
        startMs: Math.round(w.startMs / tempo),
        endMs: Math.round(w.endMs / tempo),
      })),
    }
  })
}

export function baueAnalyseProps(z: LongformProjektZustand, _katalog: LongformMusikTrack[] = [], opts?: { sfx?: boolean }): AktienAnalyseProps | null {
  const fb = z.faktenblatt
  const skript = z.skript
  if (!skript) return null
  const tempo: 1 | 1.1 | 1.12 = z.wiedergabeTempo === 1.12 ? 1.12 : z.wiedergabeTempo === 1.1 ? 1.1 : 1

  const saetzeRoh: LongSatzProps[] = skript.abschnitte.flatMap((a) => {
    const abschnittSaetze = a.id === 'fazit' ? korrigiereFazitSzenen(a.saetze) : a.saetze
    return abschnittSaetze.map((s) => {
      const st = z.stimme.saetze[s.id]
      const takes = st?.takes ?? []
      const take = takes.find((t) => t.id === st?.aktiv) ?? takes[takes.length - 1] ?? null
      const bild = z.bilder[s.id] ?? null
      return {
        id: s.id,
        abschnittId: a.id,
        text: bereinigeDisplayText(s.displayText ?? s.text) || s.text,
        visual: { ...s.visual, konkurrentLogos: [] },
        faktIds: s.faktIds,
        audioUrl: take?.url ?? null,
        dauerMs: take?.dauerMs ?? 0,
        tempoApplied: take?.tempoApplied,
        woerter: take?.woerter ?? [],
        bildUrl: bild?.url ?? null,
        bildArt: bild?.art ?? null,
        bildCredit: bild?.credit ?? null,
      }
    })
  })
  const saetze = mitTempo(saetzeRoh, tempo)

  const fakten: AktienAnalyseProps['fakten'] = {}
  for (const f of fb.fakten) {
    if (f.id.startsWith('hook.')) continue
    fakten[f.id] = { text: f.text, label: f.label, wert: f.wert, logoUrl: null }
  }

  const moatScoreSync = fb.moat?.score != null && Number.isFinite(fb.moat.score) ? fb.moat.score : null
  const scorecard = (fb.scorecard ?? []).map((sp) => {
    const istMoat = sp.titel.toLowerCase() === 'moat'
    const score = istMoat && moatScoreSync != null ? moatScoreSync : sp.score
    const balken = sp.balken.map((b) => {
      const label = scorecardTextEnglisch(b.label)
      const istMoatStatus = istMoat && label.toLowerCase().includes('moat status')
      const wertText = istMoatStatus && score != null ? moatStatusTitelAusScore(score, scorecardTextEnglisch(b.wertText)) : scorecardTextEnglisch(b.wertText)
      const position = istMoatStatus && score != null ? Math.max(0, Math.min(1, score / 10)) : b.position
      return { ...b, label, wertText, position }
    })
    return { ...sp, score, balken }
  })

  return {
    ticker: fb.ticker,
    firmenname: bereinigeFirmenname(fb.firmenname),
    logoUrl: fb.logoUrl ?? null,
    waehrung: fb.waehrung || 'USD',
    branche: industrieZeileEnglisch(fb.sektor, fb.branche),
    leitfrage: skript.leitfrage,
    varianten: z.varianten,
    chart: normalisiereChart(fb.chart),
    moat: fb.moat,
    burggraben: fb.burggraben,
    scorecard,
    segmente: fb.segmente
      ? {
          ...fb.segmente,
          eintraege: fb.segmente.eintraege.map((e) => ({
            ...e,
            margePct: e.margePct ?? null,
            wachstumPct: e.wachstumPct ?? null,
          })),
        }
      : null,
    geografien: fb.geografien
      ? {
          ...fb.geografien,
          eintraege: fb.geografien.eintraege.map((e) => ({
            ...e,
            margePct: e.margePct ?? null,
            wachstumPct: e.wachstumPct ?? null,
          })),
        }
      : null,
    reihen: fb.reihen ?? [],
    fakten,
    saetze,
    musik: {
      aktiv: false,
      pegel: 0,
      tracks: [],
    },
    sfx: opts?.sfx === true,
    abschnittTitel: LONGFORM_ABSCHNITT_TITEL,
    kanalName: LONGFORM_KANAL_NAME,
    kanalLogoUrl: LONGFORM_KANAL_LOGO,
    investiert: z.investiert ?? null,
    hookKarten: fb.hookKarten ?? [],
    hookBasis: fb.hookBasis ?? { marketCap: null, wkn: null, isin: fb.isin },
    wiedergabeTempo: tempo,
    forensicInsights: fb.forensicInsights ?? null,
    renditeSpanne5J: fb.renditeSpanne5J ?? berechneRenditeSpanne5J(fb),
    thesisGuardrails: fb.forensicInsights?.thesisGuardrails ?? baueDeterministischeGuardrails(fb),
  }
}

/** Credits aller verwendeten Fremdbilder, für die Videobeschreibung. */
export function bildCredits(z: LongformProjektZustand): string[] {
  const out = new Set<string>()
  for (const b of Object.values(z.bilder)) if (b?.credit) out.add(b.credit)
  return [...out]
}
