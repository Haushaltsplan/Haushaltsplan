/**
 * Prüfung ohne KI: Jede Zahl im Skript muss aus dem Faktenblatt kommen.
 * Dazu Floskel-Sperrliste und Wiederholungscheck gegen frühere Videos.
 */
import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/tts-sanitizer'
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { zahlenImText } from '@/lib/youtube/longform/longform-format'
import { baueDeterministischeGuardrails, forensicZahlenTexte, zahlenImTextBelegt } from '@/lib/youtube/longform/longform-forensic-logik'
import type { LongformFakt, LongformFaktenblatt, LongformPruefHinweis, LongformSatz, LongformSkript } from '@/lib/youtube/longform/longform-types'

/** Zahlen, die in Eigennamen stecken und keine Behauptung sind. */
const EIGENNAMEN_ZAHLEN = [
  /S&P\s*500/gi,
  /Nasdaq[-\s]*100/gi,
  /Dow\s*30/gi,
  /Fortune\s*500/gi,
  /\b(?:Rule\s+)?10b5-1\b/gi,
  /\b(?:Office|Microsoft|Dynamics)\s+365\b/gi,
  /\b(?:19|20)\d{2}\b/g,
]

export const FLOSKELN: RegExp[] = [
  /\blet'?s dive (?:in|into)\b/i,
  /\bdive deep\b/i,
  /\bin today'?s video\b/i,
  /\bwithout further ado\b/i,
  /\bgame[-\s]?changer\b/i,
  /\bbuckle up\b/i,
  /\bat the end of the day\b/i,
  /\bit'?s worth noting\b/i,
  /\bin conclusion\b/i,
  /\bnavigat(?:e|ing) the (?:landscape|complexities)\b/i,
  /\bunlock(?:ing)? (?:the )?(?:potential|value)\b/i,
  /\bdelve\b/i,
  /\btestament to\b/i,
  /\bsmash (?:that|the) like\b/i,
  /\bhit the notification bell\b/i,
  /\bring the bell\b/i,
  /\bdon'?t forget to (?:like|subscribe)\b/i,
  /\bif you(?:'ve| have)? (?:liked|enjoyed) (?:this|the) video so far\b/i,
  /\bplease (?:like and subscribe|subscribe to (?:my|the|our) channel)\b/i,
  /\bcomment below\b/i,
  /\bwelcome back to (?:the|my) channel\b/i,
  /\bhey guys\b/i,
  /\bstay tuned\b/i,
  /\bto the moon\b/i,
  /\bno[- ]brainer\b/i,
  /\bnow let'?s (?:look at|turn to|move on to)\b/i,
  /\bmoving on to (?:the next|our next)\b/i,
  /\bthis (?:analysis|breakdown|video) is for educational purposes only and is not financial advice\b/i,
]

function istNahe(a: number, b: number): boolean {
  const x = Math.abs(a)
  const y = Math.abs(b)
  if (x === y) return true
  if (y === 0) return x < 0.05
  const rel = Math.abs(x - y) / y
  // Gerundete Sprechweise: „about 58 thousand“ für 58,240, „45%“ für 45.3%.
  return rel <= 0.02 || Math.abs(x - y) <= 0.6
}

function erlaubteWerte(f: LongformFakt): number[] {
  const out: number[] = []
  if (f.wert != null) out.push(f.wert)
  for (const z of zahlenImText(f.text)) out.push(z.wert)
  return out
}

function textOhneEigennamen(text: string): string {
  let t = text
  for (const re of EIGENNAMEN_ZAHLEN) t = t.replace(re, ' ')
  return t
}

function ngramme(text: string, n: number): Set<string> {
  const w = text.toLowerCase().replace(/[^a-z0-9$% ]+/g, ' ').split(/\s+/).filter(Boolean)
  const out = new Set<string>()
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' '))
  return out
}

export type PruefKontext = {
  faktenblatt: LongformFaktenblatt
  /** Sätze und Kernphrasen der letzten Videos. */
  frueher: string[]
}

/** Prüft einen Satz, ergänzt fehlende Fakt-Verweise, die eindeutig passen. */
export function pruefeSatz(satz: LongformSatz, ctx: PruefKontext): LongformSatz {
  const cleanText = bereinigeDisplayText(satz.displayText ?? satz.text) || satz.text
  const byId = new Map(ctx.faktenblatt.fakten.map((f) => [f.id, f]))
  const hinweise: LongformPruefHinweis[] = []
  const faktIds = satz.faktIds.filter((id) => {
    if (byId.has(id)) return true
    hinweise.push({ art: 'fakt_unbekannt', text: `Unbekannte Fakt-Kennung „${id}“ entfernt.` })
    return false
  })

  const guardrailBasis = ctx.faktenblatt.forensicInsights?.thesisGuardrails
    ? ''
    : (() => {
        const g = baueDeterministischeGuardrails(ctx.faktenblatt)
        return [...g.holdsIf, ...g.exitIf, g.holdsVoiceover, g.exitVoiceover].join('\n')
      })()
  const forensicBasis = [forensicZahlenTexte(ctx.faktenblatt.forensicInsights).join('\n'), guardrailBasis]
    .filter(Boolean)
    .join('\n')

  for (const z of zahlenImText(textOhneEigennamen(cleanText))) {
    const referenziert = faktIds.map((id) => byId.get(id)!).some((f) => erlaubteWerte(f).some((v) => istNahe(z.wert, v)))
    if (referenziert) continue
    const passend = ctx.faktenblatt.fakten.find((f) => {
      if (f.einheit === 'score' && z.einheit !== 'zahl') return false
      return erlaubteWerte(f).some((v) => istNahe(z.wert, v))
    })
    if (passend) {
      faktIds.push(passend.id)
      continue
    }
    if (forensicBasis && zahlenImTextBelegt(z.roh, forensicBasis)) {
      continue
    }
    hinweise.push({ art: 'zahl_ohne_fakt', text: `„${z.roh}“ steht in keinem Fakt. Satz umschreiben oder Zahl streichen.` })
  }

  for (const re of FLOSKELN) {
    const m = cleanText.match(re)
    if (m) hinweise.push({ art: 'floskel', text: `Floskel „${m[0]}“ — klingt nach Fließband.` })
  }

  if (klingtNachDeutsch(cleanText)) {
    hinweise.push({ art: 'sprache', text: 'Satz klingt deutsch — Video ist Englisch only. Umschreiben.' })
  }

  const eigene = ngramme(cleanText, 5)
  if (eigene.size) {
    for (const alt of ctx.frueher) {
      const treffer = [...ngramme(alt, 5)].find((g) => eigene.has(g))
      if (treffer) {
        hinweise.push({ art: 'wiederholung', text: `„${treffer}“ kam schon in einem früheren Video vor.` })
        break
      }
    }
  }

  return { ...satz, faktIds: [...new Set(faktIds)], hinweise: [...hinweise, ...(satz.hinweise ?? []).filter((h) => h.art === 'behauptung')] }
}

export function pruefeSkript(skript: LongformSkript, ctx: PruefKontext): LongformSkript {
  return {
    ...skript,
    abschnitte: skript.abschnitte.map((a) => ({ ...a, saetze: a.saetze.map((s) => pruefeSatz(s, ctx)) })),
  }
}

export function anzahlKritisch(skript: LongformSkript): number {
  return skript.abschnitte.reduce(
    (n, a) =>
      n +
      a.saetze.reduce(
        (m, s) => m + (s.hinweise?.filter((h) => h.art === 'zahl_ohne_fakt' || h.art === 'behauptung' || h.art === 'sprache').length ?? 0),
        0,
      ),
    0,
  )
}

/**
 * Deterministisches Pacing- & Hook-Gate für Deep Dives:
 * Erkennt zu lange Kapitel-1-Hooks (>105 Wörter), fehlende Konflikt-Eröffnung sowie
 * aufgeblähte Mittelteil-Kapitel (`zahlen` > 240, `inhaber` > 195), die Desktop-Zuschauer kosten.
 */
export function pruefeLongformPacing(skript: LongformSkript): { kapitelId: string; hinweis: string }[] {
  const issues: { kapitelId: string; hinweis: string }[] = []
  const countWords = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

  const ch1 = skript.abschnitte.find((a) => a.id === 'chart10k')
  if (ch1?.saetze.length) {
    const full = ch1.saetze.map((s) => bereinigeDisplayText(s.displayText ?? s.text)).join(' ')
    const wc = countWords(full)
    if (wc > 105) {
      issues.push({
        kapitelId: 'chart10k',
        hinweis: `Hook zu lang (${wc} Wörter, Ziel 70–90 / max. 105 für 30–35s Cold Open).`,
      })
    }
    const first = (ch1.saetze[0]?.displayText ?? ch1.saetze[0]?.text ?? '').trim()
    if (/^(?:imagine investing|welcome|hello|hey guys|in today'?s video|let'?s dive)/i.test(first)) {
      issues.push({
        kapitelId: 'chart10k',
        hinweis: `Hook-Einstieg startet mit verbotener Floskel ("${first.slice(0, 48)}…") statt direktem Konflikt.`,
      })
    }
  }

  const zahlen = skript.abschnitte.find((a) => a.id === 'zahlen')
  if (zahlen?.saetze.length) {
    const wc = countWords(zahlen.saetze.map((s) => bereinigeDisplayText(s.displayText ?? s.text)).join(' '))
    if (wc > 240) {
      issues.push({
        kapitelId: 'zahlen',
        hinweis: `Mittelteil 'zahlen' zu lang (${wc} Wörter, Ziel 185–215 / max. 240 gegen Desktop-Retention-Loch).`,
      })
    }
  }

  const inhaber = skript.abschnitte.find((a) => a.id === 'inhaber')
  if (inhaber?.saetze.length) {
    const wc = countWords(inhaber.saetze.map((s) => bereinigeDisplayText(s.displayText ?? s.text)).join(' '))
    if (wc > 195) {
      issues.push({
        kapitelId: 'inhaber',
        hinweis: `Mittelteil 'inhaber' zu lang (${wc} Wörter, Ziel 140–170 / max. 195 gegen Desktop-Retention-Loch).`,
      })
    }
  }

  return issues
}

/**
 * Deterministisches Struktur-Gate für Kapitel 7 (`fazit`):
 * Verhindert, dass Agent oder Critic ein Skript ohne Risiko-Tafel oder Step-by-Step Scorecard freigeben.
 */
export function pruefeFazitStruktur(skript: LongformSkript, fb: LongformFaktenblatt): string[] {
  const fazit = skript.abschnitte.find((a) => a.id === 'fazit')
  if (!fazit) return []
  const fehler: string[] = []
  if ((fb.scorecard?.length ?? 0) > 0 && !fazit.saetze.some((s) => s.visual.szene === 'scorecard_spalten')) {
    fehler.push('Kapitel fazit fehlt die Pflichtszene scorecard_spalten (Quality Scorecard step-by-step).')
  }
  if (fb.fakten.some((f) => f.id.startsWith('risk.')) && !fazit.saetze.some((s) => s.visual.szene === 'risiko_karte')) {
    fehler.push('Kapitel fazit fehlt die Pflichtszene risiko_karte (Bull Case vs. Key Risks).')
  }
  return fehler
}
