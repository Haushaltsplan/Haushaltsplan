---
name: nachkauf-radar
description: >-
  Architektur, Ampel-Kalibrierung, Depot-Universum, Key-Trennung und Deployment-Regeln
  für das Nachkauf-Radar. Laden bei Arbeiten in lib/portfolio-analyse/nachkauf-radar/,
  app/api/portfolio-analyse/nachkaeufe/ oder an Nachkauf-Radar-UI/Scoring/Deployment.
---

# Nachkauf-Radar — Projektstatus

## Was ist das?
Emotion-freier Nachkauf-Assistent für das **aktuelle Depot** (Cloud-Sync).
Monatsbudget (Standard 500 €) wird per KI risiko-adjustiert auf Kandidaten verteilt.
Die alte 32er-Whitelist ist nur noch optionale Metadaten (Risikoklasse/KaufTrigger), **kein Universum**.
Die Watchlist ist kein Radar-Universum.

## Universum — nur Depot (Okt 2026)

- `ladeNachkaufKandidaten()` = **nur Live-Depot**. `quelle: 'depot'`, Risiko `moderat`
  (bzw. Whitelist-Metadaten falls ISIN noch dort steht).
- Scan, Rescan, Cron, Quartals-KI und Kaufempfehlung nutzen nur diese Liste.
  Watchlist-Titel werden beim nächsten Scan/Sync aus Scan- und Deep-Research-Zeilen entfernt.
- Fundamental-Batch ist getrennt:
  - Fundamentaldaten-Seite: `?umfang=depot` (Button „Depot aktualisieren“, Umsatzmix Depot)
  - Watchlist-Seite: `?umfang=watchlist` (Button „Watchlist aktualisieren“, Umsatzmix Watchlist)
  - Watchlist-Scrape = `ladeWatchlistScrapeKandidaten()` — Cloud-Watchlist ohne ISINs, die schon im Depot liegen.
- Browser-Watchlist (`pa-watchlist-v1` localStorage) wird weiter nach Supabase gespiegelt:
  Tabelle `nachkauf_radar_watchlist` via `/api/portfolio-analyse/watchlist-sync`
  (GET = Cloud-Stand, POST = Vollabgleich; Client-Helfer in `lib/portfolio-analyse/watchlist-client.ts`).
  Der Sync speist den separaten Watchlist-Scrape, nicht den Radar.
- Gespeicherte Scans, Deep Research, Score-Verlauf und Kaufempfehlungen werden beim
  Öffnen, Sync oder neuen Scan nicht gelöscht. `bereinigeNachkaufRadarAusserhalbKandidaten()`
  löscht bei leerer Kandidatenliste nichts.
- Migration: `supabase/migrations/20260720190000_nachkauf_radar_watchlist.sql`

## Ampel-Kalibrierung (Aug 2026 — geometrisches Kern-Modell)

| Regel | Wert |
|-------|------|
| Kern | √(Q·T) — Q=Mantra/Sell/DR, T=Bewertung×Hist±10%×Struktur |
| Gate G1 | Mantra ≥ **38**/50 — Fail → Score-Cap **45**, max. Gelb |
| Gate G2 | Trigger **oder** Premium≤−10% / Hist-P≤30 / PE≤0,85× — Fail → Cap **60**, keine Nebenpunkte |
| Gate G3 | Premium>0 ∧ DD<12% ∧ kein Trigger → **teuer** |
| Relativ-Grün | Bei ≥4 Kandidaten: Top **10%** ∧ Median+**10**; bei 1–3 Einzelchancen nur Cap |
| Cap Grün | max. **5** (Risk-on: **3**) |
| Momentum-Floor | **0** (kein Geschenk ohne Daten) |

Grün = Quality **und** Titel-Discount (nicht Markt-Regime). ATH-Markt kann 1–3 Einzelchancen haben.

## Qualitäts-Texte → Score (Aug 2026)

Earnings-Call- und SEC-KI-Zusammenfassungen aus dem Cache fließen **in Score + Ampel**
(nicht nur in die Flash-Begründung): `berechneKiBerichtMalus` / `berechneQualitaetsTextMalus`
in `nachkauf-ranking-optimierung.ts`. Scan lädt Caches **vor** `berechneNachkaufScore`;
Texte liegen in `datenSignale.earningsKiZusammenfassung` / `secKiZusammenfassung`.
Stark negativ (≤ −6) blockiert Grün ohne Kauftrigger.

## 3-stufige Architektur

| Stufe | Modell | Trigger | Output |
|-------|--------|---------|--------|
| A – Scan | `gemini-3.8-flash` (**Flex, Billing-Key**) | Manuell / Vercel Cron | Score 0–100, Ampel, KI-Begründung |
| B – Deep Research | `gemini-4-carbon` (**Flex, `thinkingLevel: 'medium'`, Billing**, Fallback `gemini-4-neon` → `gemini-4-argon` → `gemini-3.1-pro-preview`) | Manuell pro Position | Langes Memo (~2000 Wörter) |
| C – Kaufempfehlung | `gemini-4-carbon` (**Flex, `thinkingLevel: 'medium'`, Billing**, Fallback `gemini-4-neon` → `gemini-4-argon` → `gemini-3.1-pro-preview`) | Manuell | Budget-Allokation mit Begründung |

## Verifizierte SEC-KPIs (Dez 2026)

`sec-company-kpis-summary.ts` prüft `sec_company_kpis_cache` deterministisch (Ebene-B-Gate ≥ 75 % verifiziert, Plausibilitätsgrenzen für Margen/YoY/Reclassifications). Kompaktes `secKpiKompakt` fließt in `datenSignale`, Struktur-Aufschlüsselung (`sec_seg_marge`, `sec_kpi_dynamik`), Scan, Deep Research & Kaufempfehlung ein.

## Gemini-Keys — nicht vermischen

| Feature | Key | `geminiForcePaidApiKey` |
|---------|-----|-------------------------|
| **Portfolio-Berater**, Finanz-Coach, News-Fazit | nur `GEMINI_API_KEY_FREE` | **verboten** |
| Nachkauf Scan / Deep Research / Kaufempfehlung | `GEMINI_API_KEY` (Billing) | `true` |
| YouTube Long-Form (Skript/Check/Bilder) | `GEMINI_API_KEY` (Billing) | `true` — siehe Skill `youtube-longform-regeln` |

Niemals den Billing-Flag vom Radar oder Long-Form auf den Portfolio-Berater kopieren.

## Wichtigste Dateien

```
lib/portfolio-analyse/nachkauf-radar/
  nachkauf-radar-whitelist.ts          ← 32 ISINs mit risikoKlasse + KaufTrigger
  nachkauf-radar-types.ts              ← alle TypeScript-Typen
  nachkauf-radar-score.ts              ← regelbasierter Score, berechneSparplanAllokation
  nachkauf-radar-db-server.ts          ← Supabase-Lesen/Schreiben, ladeAlleDeepResearch()
  nachkauf-kaufempfehlung-server.ts    ← generiereKaufempfehlung(ergebnisse, budgetEur)
  nachkauf-deep-research-prompt.ts     ← System-Prompt für Deep Research
  nachkauf-scan-prompt.ts              ← System-Prompt für Scan
  nachkauf-trim-signal.ts              ← Trim/Verkaufs-Signal-Berechnung

app/api/portfolio-analyse/nachkaeufe/
  route.ts                             ← GET/POST Scan-Endpunkt
  deep-research/route.ts               ← POST Deep Research für einen Ticker
  kaufempfehlung/route.ts              ← GET (laden) / POST (generieren+speichern)

components/portfolio-analyse/
  portfolio-nachkaeufe.client.tsx      ← gesamte UI inkl. KiMdText-Renderer, Budget-Input
```

## Supabase-Tabellen (alle mit RLS)

| Tabelle | Inhalt |
|---------|--------|
| `nachkauf_radar_scan` | Scan-Ergebnisse pro Ticker (upsert on ticker) |
| `nachkauf_radar_deep_research` | Deep Research Memos (upsert on ticker) |
| `nachkauf_kaufempfehlung` | KI-Kaufempfehlung pro Monat (unique: owner+monat) |
| `nachkauf_radar_notizen` | Freitext-Notizen pro Ticker |
| `nachkauf_radar_scan_verlauf` | Score-History für Sparklines |
| `nachkauf_radar_kaufhistorie_cache` | Kaufhistorie aus Buchungen |
| `portfolio_analyse_snapshot` | Depot-Marktwerte für Klumpenrisiko |

## Risikoklassen (in Whitelist hinterlegt)

Basis-Caps bei **500 €** Monatsbudget (`risikoCapsFuerBudget` in `nachkauf-radar-whitelist.ts`):

- **konservativ**: max. **350 €** bei 500 € → skaliert linear (`budget/500`)
- **moderat**: max. **200 €** bei 500 €
- **spekulativ**: max. **100 €** bei 500 € (spekulative Depot-Titel)

Beispiel 2000 €: konservativ 1400 / moderat 800 / spekulativ 400. Klumpen-Cap bleibt 20 % des Budgets.

## Kaufempfehlung-Logik (kaufempfehlung/route.ts → POST)

1. `ladeNachkaufScanAusCloud()` — Scan-Ergebnisse laden
2. `ladeAlleDeepResearch()` — Deep Research Memos laden (MAP ticker→memo)
3. `ergaenzeDepotGewichte()` + `ergaenzeKaufhistorieUndNotizen()` — parallel
4. `berechneTrimSignale()` — Trim-Signale berechnen
5. Deep Research in `e.tiefenAnalyse` einhängen (war Bug: fehlte vorher!)
6. `generiereKaufempfehlung(ergebnisse, budgetEur)` — KI-Synthese

## Budget-Feature (UI + Server)

- UI: Buttons 200/300/500/750/1000/2000 € + freies Zahlen-Input → `kaufBudget` State
- POST body: `{ budget: number }` → Route liest `body.budget` (Fallback 500)
- Server: `generiereKaufempfehlung(ergebnisse, budgetEur = 500)`
- Caps: `risikoCapsFuerBudget(budgetEur)` — linear skaliert, auf 10 € gerundet, nie über Budget

## Deployment

- **Produktion:** Vercel-Projekt mit Domain `https://haushaltsplan-blue.vercel.app`
- **Zuverlässiger Weg:** Push auf GitHub `main` (`Haushaltsplan/Haushaltsplan`) → `vercel[bot]` deployed Production
- **Nicht** den alten Deploy-Hook `prj_RkC8…/0Bzbhp…` nutzen — der trifft dieses Projekt nicht zuverlässig (Jobs landen „irgendwo“, nicht sichtbar in Haushaltsplan)
- Nach Deploy: DB-Eintrag ggf. löschen + „Neu generieren“ klicken

## EV-Multiples (Aug 2026)

- Historische `ev_rev` / `ev_ebitda`: `Marktkap (Macrotrends) + Yahoo Total Debt − Cash+STI`
- Yahoo liefert kurzfristige Schulden + Capital Leases (`annualTotalDebt` = Current+LT inkl. Leases)
- Fallback ohne Yahoo: Macrotrends langfristige Schulden
- Nachkauf-Score: Median/Perzentil wie beim KGV; Premium/Discount mittelt KGV + FCF + EV
- Migration: `20260810210000_nachkauf_radar_ev_multiples.sql`

## Bekannte Quirks

- `tiefenAnalyse` ist nach `ladeNachkaufScanAusCloud()` immer `null` → muss manuell per `ladeAlleDeepResearch()` befüllt werden
- `ergaenzeKaufhistorieUndNotizen()` und `berechneTrimSignale()` mutieren in-place (return void)
- Template-Literals im Fallback-Text durch explizite String-Verkettung ersetzt (PowerShell-Bug-Workaround)
- `owner_user_id` in `nachkauf_kaufempfehlung` nutzt `DEFAULT auth.uid()` — Insert via Service Role muss `owner_user_id` explizit setzen oder RLS umgehen

## Entscheidungsdisziplin (Juli 2026)

- **Euro-Allokation ist regelbasiert** (`berechneRegelAllokation`); KI darf nur kürzen/streichen, nicht erhöhen.
- **Struktur-Signale** (Verwässerung, FCF-Conv., NRR/Ro40, Zinsdeckung, GAAP-Lücke, KGV-Perzentil) in `scoreDetail.strukturSignale` + UI.
- Score: KGV-Perzentil **oder** Median-Premium (nicht additiv); Timing ohne Roh-Drawdown-Doppelung; Kombiniert 55 % Qualität / 45 % Timing.
- Depot-Kauf ≥76 + Deep Research. Watchlist ist kein Kauf-Kandidat.
- Performance-Panel immer sichtbar; Tracking speichert regelbasierte Beträge vs. SPY.

## Prompt-Qualität

- Deep Research: Explizit kritisch zu KI-Disruption, Bear-Case, Strukturrisiken (in `nachkauf-deep-research-prompt.ts`)
- Kaufempfehlung: Risiko-Caps im Prompt hardcoded + per Kandidat wiederholt, kein Optimismus-Bias; Euro-Beträge FIX aus Regeln

## Nächste mögliche Erweiterungen

- Valuation-Alerts wenn Kaufzone ausgelöst wird
- Insider-Käufe automatisch per Cron laden
- PDF-Export der Kaufempfehlung
- Skip-Monat explizit in Tracking speichern (Budget = 0)
