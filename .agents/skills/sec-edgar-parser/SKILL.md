---
name: sec-edgar-parser
description: >-
  Architektur, Free→Paid Cooldown-Router, EU-URD-Fallbacks und Qualitätstests für
  SEC-EDGAR-Extraktion und Fundamentaldaten. Laden bei Arbeiten an lib/portfolio-analyse/sec-*,
  fundamentaldaten-* oder EU/CH/UK-Bewertungs-Parsing.
---

# SEC-EDGAR & Fundamentaldaten-Parser

## Architektur & wichtigste Dateien
- `lib/portfolio-analyse/sec-edgar-segment-extraktion.ts` — Segment- & Geo-Parsing aus 10-K/10-Q
- `lib/portfolio-analyse/sec-edgar-segment-historie-server.ts` — Mehrjahres-Historie & Normalisierung
- `lib/portfolio-analyse/sec-company-kpis-ki-router-server.ts` — Free→Paid Cooldown-Router (`gemini-3.5-flash-lite` / `gemini-3.8-flash`)
- `lib/portfolio-analyse/fundamentaldaten-key-metrics.ts` — deterministische Kennzahlenberechnung

## Verbindliche Regeln
- **Beispiel ≠ Sonderlocke:** Fixes an einem Ticker (z. B. Hermès, TMO, ASML) immer für die gesamte betroffene Klasse generalisieren (`istEuIsin` / `brauchtEuGuVFallback` / `analyseTickerFuerPosition`).
- **Keine Zahlen vom LLM rechnen lassen:** Extraktion liefert Rohwerte; Skalierung, Summen, CAGR und TTM berechnet ausschließlich TypeScript.
- **Key-Router respektieren:** `runKpiGeminiJsonCall` prüft Free-Key zuerst, wechselt bei 429/503 mit Cooldown automatisch auf Paid Flash-Lite (`thinkingMinimal: false` bei Standard-Extraktion spart Token).
- **Vor größeren Edits beachten:** `sec-edgar-segment-extraktion.ts` hat > 2.500 Zeilen — gezielt nur den betroffenen Helper-Block lesen/bearbeiten.

## Verifikation
- `npm run test:sec-kpis` — Offline-Tests für Cooldown-Router, Einheiten-Skalierung & Tabellen-Extraktion
- `npm run audit:portfolio -- --fix-hints` — Fehlerklassen-Audit (Exit 0 Pflicht)
