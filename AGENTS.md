<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Ordner-Landkarte
- `app/` — Next.js App-Router-Seiten & API-Routen
- `components/` — UI-Komponenten (u. a. `portfolio-analyse/`, `youtube/`)
- `lib/youtube/{longform,longform-v2,duel,earnings,agent,analytics}/` — Video-Pipelines, Agent & Analytics
- `remotion/` — Remotion-4-Kompositionen (Lambda & Web-Renderer)
- `lib/portfolio-analyse/` — Fundamentaldaten, SEC-EDGAR & Nachkauf-Radar
- `lib/ki/` — Gemeinsame KI-Helfer (AI SDK, Decisions API)
- `scripts/` — CLI-, Sync-, Audit- & Test-Skripte

## Verifikation
- `npx tsc --noEmit` — TypeScript-Prüfung über das gesamte Repo
- `npm run audit:portfolio -- --fix-hints` — Portfolio-Analyse-Qualitäts-Audit
- `npm run test:youtube-analytics` — Tests für YouTube-Analytics-Aggregation
- `node scripts/run-with-server-only-stub.cjs scripts/test-vision-decision-prefilter.ts` — Tests für den Decision-2-Vorfilter
- `npm run youtube:analytics:sync` — YouTube-Analytics-Daten synchronisieren
- `npm run youtube:analytics:analyze` — Kanalübergreifenden Analytics-Report erstellen

## Antigravity Modell-Routing
- `Gemini Neon (High)` nur für Planung, Architektur & komplexe Bugs
- Umsetzung über `Orchestrator (Neon)` oder `Gemini Neon (Medium)`
- Änderungen über alle 3 YouTube-Formate parallel via `/swarm` (1 isolierter Worker je Template)
- Nach abgeschlossenem Ticket `/compact` ausführen oder neuen Chat starten

## Harte Sicherheitsregeln
- `GEMINI_API_KEY` (Billing) und `GEMINI_API_KEY_FREE` niemals vermischen (`geminiForcePaidApiKey: true` verboten für Portfolio-Berater, Finanz-Coach, News-Fazit).
- Niemals Finanz- oder Analytics-Kennzahlen vom LLM rechnen lassen (immer deterministischer Code).
- Beispiel-Aktien (Hermès, TMO, ASML, …) immer für die gesamte betroffene Klasse generalisieren.
- Keine DB-Migrationen, `git commit` oder Deployments ohne explizite Freigabe.

## Modulare Skills (on-demand unter `.agents/skills/`)
- `youtube-analytics-triage` — Wöchentlicher Analytics-Sync, Abbruch-Gate & Ticket-Erzeugung
- `youtube-longform-regeln` — Keys, Modelle, `longform/` vs. `longform-v2/`, ElevenLabs v4 & Render
- `nachkauf-radar` — Architektur, Ampel-Kalibrierung, Depot-Universum & Modell-Tiering
- `portfolio-analyse-audit` — Qualitäts-Audit & Fehlerklassen-Check (`beispiel-gilt-fuer-klasse`)
- `etsy-ki-agent` — Etsy-SEO-Batch, Concurrency-1, Fingerprint-Cache & Crons
- `sec-edgar-parser` — SEC-EDGAR-Extraktion, Free→Paid Cooldown-Router & EU-Fallbacks
- `omnia-android-whoop` — Capacitor Android & Whoop-BLE Build-/Sync-Workflows
