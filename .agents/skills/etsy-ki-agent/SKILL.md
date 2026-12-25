---
name: etsy-ki-agent
description: >-
  Architektur, Free-Tier-Rate-Limit-Regeln, Fingerprint-Caching und Crons für den
  Etsy-KI-Agenten. Laden bei Arbeiten an app/api/etsy/, lib/etsy/ oder Etsy-SEO/Cockpit-UI.
---

# Etsy-KI-Agent

## Architektur & wichtigste Dateien
- API-Routen: `app/api/etsy/` (Cockpit, Listings, Batch-Audit, Konkurrenz, Keywords, Strategie, 3 Crons)
- Logik: `lib/etsy/` (`etsy-seo-audit-engine.ts`, `etsy-seo-batch.ts`, `etsy-seo-audit-cache.ts`, `etsy-seo-diff.ts`, `etsy-scraping.ts`)
- UI: `app/etsy-ki-agent/`

## Harte Betriebsregeln
- **Concurrency 1 im Batch-Audit** (`etsy-seo-batch.ts`): nutzt Gemini Free + Queue — höhere Parallelität triggert Rate-Limits.
- **`listingFingerprint`-Cache respektieren:** unveränderte Listings nicht ohne `force: true` neu auditieren.
- **Circuit Breaker:** bei Scraping-Fehlern `syncEtsyHtmlCircuitFromDb` in `etsy-scraping.ts` beachten.
- **Cron-Auth:** alle 3 Crons (`seo-cron`, `tages-cron`, `wochen-cron`) laufen über `istCronAutorisiert` (`lib/server/cron-auth.ts`, fail-closed in Production).

## Crons (`vercel.json`)
- `tages-cron` — täglich `04:00 UTC` (Statistiken, Bestellungen, Fees, Konkurrenz, Keywords; kein Gemini)
- `wochen-cron` — sonntags `07:00 UTC` (CEO-Briefing)
- `seo-cron?reaudit=1` — montags `08:00 UTC` (max. 5 Re-Audits als Diff-Vorschlag, 230s Zeitbudget)

## Verifikation
- `npm run test:etsy` — Tests für Etsy-Geld-Statistik
- `npx tsc --noEmit` — TypeScript-Prüfung
