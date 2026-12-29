---
name: youtube-longform-regeln
description: >-
  Verbindliche Regeln für YouTube Long-Form/Duel/Earnings-Skripte, Gemini-Key-Trennung,
  ElevenLabs-v4-Stimme, Remotion-Rendering und Bildquellen. Laden bei Arbeiten an
  lib/youtube/{longform,longform-v2,duel,earnings,agent}/, remotion/ oder YouTube-API-Routen.
---

# YouTube Long-Form Aktienanalyse

> **Single Source of Truth (Modelle & Kosten):** `lib/youtube/gemini-pipeline-config.ts`
> - `MODEL_FAST` Default: `gemini-3.8-flash` (Fallback: `gemini-helium`, `gemini-3.5-flash-lite`, `gemini-3-flash-preview`)
> - `MODEL_DEEP` Default: `gemini-4-carbon` (Flex-fähig, Fallback: `gemini-4-neon`, `gemini-4-argon`, `gemini-3.1-pro-preview`)
> - Opt-in `gemini-decision-2` Vorfilter (alle standardmäßig **AUS**, Fail-Open):
>   - `AGENT_VISION_DECISION_PREFILTER=1` (`lib/youtube/agent/vision-qa-cloud-server.ts`)
>   - `LONGFORM_BILDER_DECISION_PREFILTER=1` (`lib/youtube/longform/longform-bilder-server.ts`)
>   - `AGENT_CRITIC_DECISION_PREFILTER=1` (`lib/youtube/agent/analyst-script-critic-server.ts`)

## Architektur-Trennung: `longform/` vs. `longform-v2/`

| Verzeichnis | Rolle | Haupt-Module & Konsumenten |
|-------------|-------|----------------------------|
| `lib/youtube/longform/` | **App-Integration & Longform-Orchestrierung** | DB/Storage (`longform-db-server.ts`), Faktenblatt/Kurse/Forensik (`longform-fakten.ts`, `longform-kurse-server.ts`), B-Roll (`longform-bilder-server.ts`), Musik, Web-Render, Studio-Routen (`app/api/youtube/longform/*`) |
| `lib/youtube/longform-v2/` | **Geteilter Core-Layer für alle 3 Formate (`longform`, `duel`, `earnings`) & Remotion** | `data-quality-gate.ts`, `tts-formatter.ts`, `tts-sanitizer.ts`, `elevenlabs-cache.ts`, `display-text.ts`, `ui-sfx.ts`, `deep-research.ts`, V2-Szenen (`remotion/longform/v2/`) |

## Einstieg (aktuell)
Kein Foto-Hook. Film startet mit `chart10k` (~90 Sek.). Kapitel `geschaeft` zeichnet Remotion (Geldfluss + Segmente), keine KI-Bilder.
`LONGFORM_AKTIVE_ABSCHNITTE` = alle außer `hook`. Composition: `AktienAnalyse` in `remotion/Root.tsx`.

## Gemini-Keys — nicht vermischen

| Feature | Key | Flag |
|---------|-----|------|
| Long-Form Skript / Faktencheck / Bildprüfung / Chat | `GEMINI_API_KEY` (Billing) | `geminiForcePaidApiKey: true` |
| Moat-Shorts Script | `GEMINI_API_KEY_FREE` | `gemini-3.5-flash-lite` |
| Portfolio-Berater, Finanz-Coach | nur Free | Billing **verboten** |

Niemals den Billing-Flag vom Long-Form auf den Portfolio-Berater kopieren.

## Zahlen & Halluzinationen
- Alle Zahlen kommen aus `baueFaktenblatt` (Code), nicht aus der KI.
- Kurse: 10J Yahoo `adjclose` Aktie + SPY → 10.000-$-Rechnung.
- Scorecard-Spalte Burggraben: `baueScorecard`, nicht aus dem JSON-Objekt.
- Jede Zahl im Skript muss eine `faktIds`-Referenz haben; Code prüft sie.
- Fehlende Daten → weglassen, nie schätzen (z. B. EU ohne `secStruktur`).

## Abwechslung
Fester Abschnitts-Aufbau, wechselnde Hooks/Varianten/Musik/Abo-Text über `longform-abwechslung.ts`
und Verlauf in `youtube_longform_projekt` (letzte 5 Videos).

## Stimme & Render
- ElevenLabs **`eleven_v4`** satzweise (`previous_text` / `next_text`), Takes, Fingerprint.
- v4: nur Stability + Similarity (kein Style/Speed).
- MP4-Export: **Browser-Render** (`longform-render-web.ts` / `@remotion/web-renderer`) — funktioniert lokal und auf der Live-Domain (Chrome/Edge).
- Server-CLI-Render (`/api/youtube/longform/render`) bleibt optional für localhost; auf Vercel 501.
- Storage-Bucket: `youtube-longform`. Migration: `20261121210000_youtube_longform.sql`.
- **Firmenlogos in allen Donuts & Duel-Karten Pflicht:** Jedes Donut-Chart und jede Duel-Szene muss immer das echte Firmenlogo (`logoUrl` + Inline-Brand-SVG für Kern-Ticker wie `NVDA`, `MU`, `MA`, `V`, `MSFT`, `GOOGL`) zentriert im Donut rendern — niemals leere Donuts oder generische Ticker-Rechtecke.

## Bilder
- Automatisch: Wikimedia + Openverse (CC, Credits in Beschreibung).
- Pixabay nur per Studio-Button „+ Pixabay“ wenn `PIXABAY_API_KEY` gesetzt (keine Auto-Requests).
- Keine Google-Bildersuche, keine KI-Bilder echter Produkte/Personen.

## Wichtige Dateien
```
components/youtube/longform/longform-studio.client.tsx
lib/youtube/longform/
lib/youtube/longform-v2/
remotion/longform/
app/api/youtube/longform/
```
