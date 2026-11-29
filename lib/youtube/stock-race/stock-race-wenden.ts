/** Ein Wendepunkt: der Führungswechsel mit dem größten anschließenden Abstand, sonst der steilste Gap-Sprung. */

export type RennPunkt = { a: number; b: number }

export type Wendepunkt = {
  index: number
  flipped: boolean
  /** Wer nach dem Moment vorn liegt. Bei einem Sprung ohne Wechsel ist das der Endsieger. */
  fuehrer: 'a' | 'b'
}

function seite(p: RennPunkt): 1 | -1 | 0 {
  const basis = Math.max(p.a, p.b, 1)
  const d = (p.a - p.b) / basis
  if (Math.abs(d) < 0.02) return 0
  return d > 0 ? 1 : -1
}

export function findeWendepunkt(punkte: RennPunkt[]): Wendepunkt {
  const n = punkte.length
  if (n < 2) return { index: 0, flipped: false, fuehrer: 'a' }
  const ende = seite(punkte[n - 1]!)
  const endFuehrer: 'a' | 'b' = ende < 0 ? 'b' : 'a'

  let letzte: 1 | -1 | null = null
  const flips: { i: number; score: number; fuehrer: 'a' | 'b' }[] = []
  for (let i = 0; i < n; i++) {
    const s = seite(punkte[i]!)
    if (s === 0) continue
    if (letzte == null) {
      letzte = s
      continue
    }
    if (s === letzte) continue
    let halten = true
    for (let j = i; j <= Math.min(n - 1, i + 2); j++) {
      const sj = seite(punkte[j]!)
      if (sj !== 0 && sj !== s) halten = false
    }
    if (!halten) {
      letzte = s
      continue
    }
    const bis = Math.min(n - 1, i + 12)
    const probe = punkte[bis]!
    const basis = Math.max(probe.a, probe.b, 1)
    let score = Math.abs(probe.a - probe.b) / basis
    if (ende !== 0 && s !== ende) score *= 0.25
    flips.push({ i, score, fuehrer: s > 0 ? 'a' : 'b' })
    letzte = s
  }

  if (flips.length) {
    flips.sort((x, y) => y.score - x.score || y.i - x.i)
    const best = flips[0]!
    return { index: best.i, flipped: true, fuehrer: best.fuehrer }
  }

  const fenster = Math.max(3, Math.round(n * 0.08))
  const startSuche = Math.max(fenster, Math.round(n * 0.15))
  for (let i = startSuche; i < n; i++) {
    const jetzt = punkte[i]!
    const anteil = Math.abs(jetzt.a - jetzt.b) / Math.max(jetzt.a, jetzt.b, 1)
    if (anteil >= 0.33) return { index: i, flipped: false, fuehrer: endFuehrer }
  }
  let bestI = Math.min(n - 1, Math.max(1, Math.round(n * 0.45)))
  let best = -Infinity
  const ziel = n * 0.45
  for (let i = fenster; i < n; i++) {
    const vor = punkte[i - fenster]!
    const jetzt = punkte[i]!
    const vorher = Math.abs(vor.a - vor.b) / Math.max(vor.a, vor.b, 1)
    const nachher = Math.abs(jetzt.a - jetzt.b) / Math.max(jetzt.a, jetzt.b, 1)
    const sprung = nachher - vorher
    if (sprung > best + 0.01 || (Math.abs(sprung - best) <= 0.01 && Math.abs(i - ziel) < Math.abs(bestI - ziel))) {
      best = sprung
      bestI = i
    }
  }
  return { index: bestI, flipped: false, fuehrer: endFuehrer }
}

/** Monat vor dem Wendepunkt, an dem der frühe Führer am klarsten vorn liegt. */
export function indexFrueheFuehrung(punkte: RennPunkt[], eventIndex: number): number {
  const n = punkte.length
  if (n < 2) return 0
  const bisSumme = Math.max(1, Math.min(n, Math.round(n * 0.2)))
  let sa = 0
  let sb = 0
  for (let i = 0; i < bisSumme; i++) {
    sa += punkte[i]!.a
    sb += punkte[i]!.b
  }
  const aFuehrt = sa >= sb
  const fenster = Math.max(1, Math.min(n - 1, bisSumme - 1))
  const bis = Math.max(1, Math.min(fenster, Math.max(0, eventIndex)))
  let best = 1
  let bestLead = -Infinity
  for (let i = 1; i <= bis; i++) {
    const lead = aFuehrt ? punkte[i]!.a - punkte[i]!.b : punkte[i]!.b - punkte[i]!.a
    if (lead > bestLead) {
      bestLead = lead
      best = i
    }
  }
  return best
}

/** Wer in den ersten 20 % der Monate vorn liegt. */
export function frueherFuehrer(punkte: RennPunkt[]): 'a' | 'b' {
  const bis = Math.max(1, Math.min(punkte.length, Math.round(punkte.length * 0.2)))
  let sa = 0
  let sb = 0
  for (let i = 0; i < bis; i++) {
    sa += punkte[i]!.a
    sb += punkte[i]!.b
  }
  return sa >= sb ? 'a' : 'b'
}
