#!/usr/bin/env tsx
/**
 * Automatisierte Unit-Tests für die Post-Production YouTube-Thumbnail-Engine.
 * Läuft komplett deterministisch & offline (ohne Live-API-Calls).
 * Aufruf: npm run test:thumbnails
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import {
  badgeTextColor,
  rendereThumbnailBild,
  resolveThumbnailLayout,
  zeilenFarbe,
} from '@/lib/youtube/thumbnails/thumbnail-compositor'
import {
  baueFallbackKonzepte,
  baueSeoTitelPraefix,
  extrahiereThumbnailKontextAusDuelPlan,
  extrahiereThumbnailKontextAusEarningsPlan,
  extrahiereThumbnailKontextAusLongformZustand,
  extrahiereThumbnailKontextAusV2Plan,
  normalisiereSeoYoutubeTitel,
  normalisiereThumbnailHeadline,
  pruefeSeoTitelRegeln,
  pruefeThumbnailTextRegeln,
  wiederholtVideotitel,
} from '@/lib/youtube/thumbnails/thumbnail-context'
import { erzeugePostProductionThumbnails } from '@/lib/youtube/thumbnails/thumbnail-engine-server'
import {
  THUMBNAIL_HEIGHT,
  THUMBNAIL_MAX_BYTES,
  THUMBNAIL_TITEL_MAX_ZEICHEN,
  THUMBNAIL_TITEL_MIN_ZEICHEN,
  THUMBNAIL_WIDTH,
} from '@/lib/youtube/thumbnails/thumbnail-types'
import { DEFAULT_DUEL_PLAN } from '@/remotion/duel/demo-duel-plan'
import { DEFAULT_EARNINGS_PLAN } from '@/remotion/earnings/demo-earnings-plan'
import { DEFAULT_VIDEO_PLAN } from '@/remotion/longform/v2/demo-plan'
import type { LongformProjektZustand } from '@/lib/youtube/longform/longform-types'

let passed = 0
async function test(name: string, fn: () => void | Promise<void>) {
  await fn()
  passed += 1
  process.stdout.write(`  [PASS] ${name}\n`)
}

async function run() {
  process.stdout.write('Starte Thumbnail-Engine Unit-Tests...\n')

  await test('Kontext-Extraktion funktioniert für alle 4 Datenquellen (V2, Longform, Duel, Earnings)', () => {
    const kV2 = extrahiereThumbnailKontextAusV2Plan(DEFAULT_VIDEO_PLAN)
    assert.equal(kV2.modus, 'aktienanalyse')
    assert.equal(kV2.ticker, DEFAULT_VIDEO_PLAN.ticker)
    assert.ok(kV2.centralConflict.length > 10)
    assert.ok(kV2.strongestAnchorMetric.length > 0)
    assert.ok(kV2.verdictSummary.length > 10)

    const kDuel = extrahiereThumbnailKontextAusDuelPlan(DEFAULT_DUEL_PLAN)
    assert.equal(kDuel.modus, 'aktienduell')
    assert.equal(kDuel.ticker, DEFAULT_DUEL_PLAN.tickerA)
    assert.equal(kDuel.tickerB, DEFAULT_DUEL_PLAN.tickerB)
    assert.ok(kDuel.strongestAnchorMetric.includes('VS'))

    const kEarn = extrahiereThumbnailKontextAusEarningsPlan(DEFAULT_EARNINGS_PLAN)
    assert.equal(kEarn.modus, 'quarterly_earnings')
    assert.equal(kEarn.ticker, DEFAULT_EARNINGS_PLAN.ticker)
    assert.equal(kEarn.quarterLabel, DEFAULT_EARNINGS_PLAN.quarterLabel)
    assert.ok(kEarn.strongestAnchorMetric.includes('%'))

    const syntheticZustand = {
      thema: 'AI disruption vs enterprise moat',
      logoUrl: null,
      faktenblatt: {
        ticker: 'NOW',
        firmenname: 'ServiceNow',
        sektor: 'Technology',
        branche: 'Software - Application',
        chart: { drawdown: { hochDatum: '2025-01-01', tiefDatum: '2025-10-01', pct: -49.6 } },
        moat: { score: 7.0, urteil: 'Wide Moat', pfeiler: [], geschaeftsmodell: '', zerstoerung: [] },
        fakten: [
          { id: 'val.fwd_ev_ebitda_abstand', label: 'Fwd EV/EBITDA vs Avg', wert: -18, text: '-18%', einheit: 'pct', stichtag: '2026-12-01', quelle: 'test' },
          { id: 'fazit.urteil', label: 'Fazit', wert: null, text: 'Great business, wait for pullback.', einheit: 'text', stichtag: '2026-12-01', quelle: 'test' },
        ],
      },
      skript: {
        leitfrage: 'Is ServiceNow an AI trap or a generational gift?',
        abschnitte: [
          { id: 'chart10k', titel: '10Y', saetze: [{ id: 's1', text: 'After a 49.6% drop, investors are split.', faktIds: [], visual: { szene: 'chart_linie', fokus: null, betonung: null, bildWunsch: null } }] },
        ],
      },
    } as unknown as LongformProjektZustand

    const kLf = extrahiereThumbnailKontextAusLongformZustand(syntheticZustand, 'ServiceNow Stock Analysis 2026')
    assert.equal(kLf.ticker, 'NOW')
    assert.equal(kLf.strongestAnchorMetric, '-49.6%')
    assert.ok(kLf.centralConflict.includes('AI trap'))
  })

  await test('Headline-Regeln: max. 4 Wörter & kein Wiederholen des Videotitels', () => {
    assert.equal(wiederholtVideotitel('ServiceNow Stock Analysis', 'ServiceNow Stock Analysis 2026'), true)
    assert.equal(wiederholtVideotitel('AI TRAP?', 'ServiceNow Stock Analysis: Strong Business vs AI'), false)

    const trimmed = normalisiereThumbnailHeadline(
      'This headline definitely has too many words here',
      'Completely Different Video Title',
      'FALLBACK?',
    )
    assert.ok(trimmed.split(' ').length <= 4)

    const replaced = normalisiereThumbnailHeadline(
      'ServiceNow Stock Analysis',
      'ServiceNow Stock Analysis 2026',
      'DEAD MONEY?',
    )
    assert.equal(replaced, 'DEAD MONEY?')

    const okCheck = pruefeThumbnailTextRegeln('GIFT OR TRAP?', 'Why ServiceNow Dropped 49%')
    assert.equal(okCheck.ok, true)
    assert.equal(okCheck.wortAnzahl, 3)

    const badCheck = pruefeThumbnailTextRegeln('One Two Three Four Five Six', 'Demo Title')
    assert.equal(badCheck.ok, false)
  })

  await test('Sharp Compositor rendert exakt 1280×720 PNG < 2 MB für A/B/C mit freier Safe Zone unten rechts', async () => {
    const kontext = extrahiereThumbnailKontextAusV2Plan(DEFAULT_VIDEO_PLAN)
    const konzepte = baueFallbackKonzepte(kontext)

    for (const konzept of konzepte) {
      const res = await rendereThumbnailBild({ kontext, konzept, backgroundBuffer: null })
      assert.equal(res.breite, THUMBNAIL_WIDTH)
      assert.equal(res.hoehe, THUMBNAIL_HEIGHT)
      assert.ok(res.bytes > 10_000, `Thumbnail ${konzept.variante} zu klein (${res.bytes} bytes)`)
      assert.ok(res.bytes < THUMBNAIL_MAX_BYTES, `Thumbnail ${konzept.variante} über 2 MB (${res.bytes} bytes)`)

      const meta = await sharp(res.buffer).metadata()
      assert.equal(meta.width, 1280)
      assert.equal(meta.height, 720)

      // Sicherstellen, dass Text & Grafik nicht leer sind (hoher Kontrast im linken Bereich)
      const leftStats = await sharp(res.buffer).extract({ left: 40, top: 200, width: 760, height: 320 }).stats()
      const maxStdev = Math.max(...leftStats.channels.map((c) => c.stdev))
      assert.ok(maxStdev > 25, `Variante ${konzept.variante}: linker Textbereich zu flach (stdev=${maxStdev.toFixed(1)})`)

      // Safe-Zone-Check unten rechts (YouTube-Zeitstempel): dunkel & ruhig
      const safeStats = await sharp(res.buffer).extract({ left: 1020, top: 580, width: 240, height: 120 }).stats()
      const meanLuma = (safeStats.channels[0]!.mean + safeStats.channels[1]!.mean + safeStats.channels[2]!.mean) / 3
      assert.ok(meanLuma < 50, `Variante ${konzept.variante}: Safe Zone unten rechts zu hell (luma=${meanLuma.toFixed(1)})`)
    }
  })

  await test('End-to-End Post-Production Hook schreibt thumbnail_A/B/C.png & thumbnail_recommendation.md', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'omnia-thumbs-'))
    const oldGemini = process.env.GEMINI_API_KEY
    const oldGoogle = process.env.GOOGLE_GENERATIVE_AI_API_KEY
    const oldGoogleAi = process.env.GOOGLE_AI_API_KEY
    delete process.env.GEMINI_API_KEY
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY
    delete process.env.GOOGLE_AI_API_KEY

    try {
      const logs: string[] = []
      const kontext = extrahiereThumbnailKontextAusEarningsPlan(DEFAULT_EARNINGS_PLAN)
      const paket = await erzeugePostProductionThumbnails({
        kontext,
        outputDir: tmpDir,
        skipImageGen: true,
        log: (m) => logs.push(m),
      })

      assert.equal(paket.artefakte.length, 3)
      for (const id of ['A', 'B', 'C'] as const) {
        const f = path.join(tmpDir, `thumbnail_${id}.png`)
        assert.equal(existsSync(f), true, `${f} fehlt`)
        const st = await fs.stat(f)
        assert.ok(st.size < THUMBNAIL_MAX_BYTES)
      }

      const mdPath = path.join(tmpDir, 'thumbnail_recommendation.md')
      assert.equal(existsSync(mdPath), true)
      const md = await fs.readFile(mdPath, 'utf8')
      assert.ok(md.includes('## 1. Titel-Thumbnail-Paare & Bewertung (1–10)'))
      assert.ok(md.includes('## 2. Klare Gewinner-Empfehlung (Gesamtpaket: Titel + Thumbnail)'))
      assert.ok(md.includes('## 3. Empfohlenes Zweit-Paket für YouTube'))
      assert.ok(md.includes('A+A'))
      assert.ok(md.includes('B+B'))
      assert.ok(md.includes('C+C'))
      assert.ok(md.includes('Zeichen'))
      assert.ok(md.includes('Gesamtpaket'))
      assert.notEqual(paket.empfehlung.gewinner, paket.empfehlung.abTestZweitVariante)
      assert.ok(logs.some((l) => l.includes('Gesamtpaket zuerst online')))
    } finally {
      if (oldGemini !== undefined) process.env.GEMINI_API_KEY = oldGemini
      if (oldGoogle !== undefined) process.env.GOOGLE_GENERATIVE_AI_API_KEY = oldGoogle
      if (oldGoogleAi !== undefined) process.env.GOOGLE_AI_API_KEY = oldGoogleAi
      await fs.rm(tmpDir, { recursive: true, force: true })
    }
  })

  await test('Small-Channel SEO-Titel: Pflicht-Präfix, 50–70 Zeichen, A+A/B+B/C+C Paare & kein 1:1-Duplikat', () => {
    const nowKontext = {
      ...extrahiereThumbnailKontextAusV2Plan(DEFAULT_VIDEO_PLAN),
      companyName: 'ServiceNow, Inc.',
      ticker: 'NOW',
      strongestAnchorMetric: '-49.6%',
    }
    assert.equal(baueSeoTitelPraefix(nowKontext), 'ServiceNow Stock Analysis: ')

    const earnKontext = extrahiereThumbnailKontextAusEarningsPlan(DEFAULT_EARNINGS_PLAN)
    assert.equal(baueSeoTitelPraefix(earnKontext), 'ASML Stock Analysis: ')

    for (const k of [nowKontext, earnKontext, extrahiereThumbnailKontextAusV2Plan(DEFAULT_VIDEO_PLAN)]) {
      const konzepte = baueFallbackKonzepte(k)
      const titles = new Set<string>()
      for (const c of konzepte) {
        const chk = pruefeSeoTitelRegeln(c.recommendedTitle, k, c.headline)
        assert.equal(
          chk.ok,
          true,
          `${k.ticker} Variante ${c.variante}: "${c.recommendedTitle}" (${chk.zeichen} Z.) -> ${chk.fehler.join('; ')}`,
        )
        assert.ok(c.recommendedTitle.length >= THUMBNAIL_TITEL_MIN_ZEICHEN)
        assert.ok(c.recommendedTitle.length <= THUMBNAIL_TITEL_MAX_ZEICHEN)
        titles.add(c.recommendedTitle)
      }
      assert.equal(titles.size, 3, `${k.ticker}: Alle 3 SEO-Titel müssen unterschiedlich sein.`)
    }

    // Fehlender Prefix wird ergänzt & überlanger Titel sauber an Wortgrenze <= 70 Zeichen gekürzt
    const clamped = normalisiereSeoYoutubeTitel(
      'This title is missing its required prefix and keeps going way beyond seventy characters easily',
      nowKontext,
      'DEAD MONEY?',
      'The Risk Nobody Talks About Today',
    )
    assert.ok(clamped.startsWith('ServiceNow Stock Analysis: '))
    assert.ok(clamped.length <= THUMBNAIL_TITEL_MAX_ZEICHEN)

    // 1:1-Wiederholung der Headline wird ersetzt
    const dedup = normalisiereSeoYoutubeTitel(
      'ServiceNow Stock Analysis: Dead Money?',
      nowKontext,
      'DEAD MONEY?',
      'The Risk Nobody Talks About Today',
    )
    assert.ok(!dedup.toLowerCase().includes('dead money'))

    // Prüfer erkennt fehlendes Präfix, Überlänge & verbotenen Clickbait
    assert.equal(pruefeSeoTitelRegeln('Random Title Without Anchor', nowKontext, 'TRAP?').ok, false)
    assert.equal(
      pruefeSeoTitelRegeln(`ServiceNow Stock Analysis: ${'word '.repeat(15)}`, nowKontext, 'TRAP?').ok,
      false,
    )
    assert.equal(
      pruefeSeoTitelRegeln('ServiceNow Stock Analysis: The CEO Secret Revealed', nowKontext, 'TRAP?').ok,
      false,
    )
  })

  await test('Pro-Design-Upgrades: 3 Layouts, semantische Warnfarbe, Badge-Kontrast & Anti-Watermark-Edge-Crop', async () => {
    const kontext = extrahiereThumbnailKontextAusV2Plan(DEFAULT_VIDEO_PLAN)
    const [kA, kB, kC] = baueFallbackKonzepte(kontext)

    // 1. Drei echte Layout-Archetypen bei AI-Hintergrund (Fallback bleibt hero_right für Safe-Zone)
    assert.equal(resolveThumbnailLayout(kA, true), 'hero_right')
    assert.equal(resolveThumbnailLayout(kB, true), 'split_vs')
    assert.equal(resolveThumbnailLayout(kC, true), 'bottom_monument')
    assert.equal(resolveThumbnailLayout(kB, false), 'hero_right')

    // 2. Semantische Warnfarbe (TRAP? niemals grün!) & relativer Badge-Kontrast
    assert.equal(zeilenFarbe('TRAP?', 1, 2, '#22C55E'), '#FF3B30')
    assert.equal(zeilenFarbe('GIFT OR', 0, 2, '#22C55E'), '#FFFFFF')
    assert.equal(badgeTextColor('#EF4444'), '#FFFFFF')
    assert.equal(badgeTextColor('#22C55E'), '#05070B')
    assert.equal(badgeTextColor('#FACC15'), '#05070B')

    // 3. Alle 3 Layouts rendern mit echtem Raster-Hintergrund exakt 1280×720 < 2 MB (Edge-Crop aktiv)
    const fakeAiBg = await sharp({
      create: { width: 1408, height: 768, channels: 3, background: { r: 18, g: 48, b: 92 } },
    })
      .png()
      .toBuffer()
    for (const konzept of [kA, kB, kC]) {
      const res = await rendereThumbnailBild({ kontext, konzept, backgroundBuffer: fakeAiBg })
      assert.equal(res.breite, 1280)
      assert.equal(res.hoehe, 720)
      assert.ok(res.bytes < THUMBNAIL_MAX_BYTES)
    }

    // 4. Auto-Verfeinerungs-Loop existiert in der Engine
    const engineRaw = await fs.readFile(
      path.join(process.cwd(), 'lib', 'youtube', 'thumbnails', 'thumbnail-engine-server.ts'),
      'utf8',
    )
    assert.ok(engineRaw.includes('verfeinereSchwacheKonzepte'))
    assert.ok(engineRaw.includes('GIANT 350–390 px'))
  })

  process.stdout.write(`\nAlle ${passed} Thumbnail-Engine-Tests erfolgreich bestanden!\n`)
}

void run().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`)
  process.exit(1)
})
