# Setup-Guide: YouTube Analytics Pipeline & KI-Musteranalyse

Diese Pipeline ruft Video-Metadaten, Reichweiten-Kontext (Traffic-Quellen & Gerätetypen) sowie komplette Zuschauerbindungs-Kurven (Retention) über die offiziellen Google-APIs ab, speichert Snapshots in Supabase und erzeugt kanalübergreifende KI-Reports (Human-in-the-Loop).

---

## 1. Google Cloud Console: APIs aktivieren

1. Öffne die [Google Cloud Console](https://console.cloud.google.com/) und wähle das Projekt aus, in dem auch `YOUTUBE_CLIENT_ID` liegt.
2. Navigiere zu **APIs & Dienste → Bibliothek** und aktiviere **beide** APIs:
   - **YouTube Data API v3** (Video-Metadaten, Titel, Länge, Tags, Veröffentlichungsdatum)
   - **YouTube Analytics API** (Performance-Metriken, Traffic-Quellen, Gerätetypen, Retention-Kurve)

---

## 2. OAuth-Zustimmungsbildschirm & Scopes

1. Navigiere zu **APIs & Dienste → OAuth-Zustimmungsbildschirm** (bzw. *Google Auth Platform → Zielgruppe / Datenzugriff*).
2. Stelle sicher, dass dein Google-Konto unter **Testnutzer** eingetragen ist (solange die App im Status „Testen“ ist).
3. Füge folgende **Scopes** hinzu:
   - `https://www.googleapis.com/auth/youtube.readonly`
   - `https://www.googleapis.com/auth/yt-analytics.readonly`
   - `https://www.googleapis.com/auth/youtube.upload` *(bereits für den bestehenden Video-Upload)*

---

## 3. OAuth-Client Redirect-URIs

Öffne **APIs & Dienste → Anmeldedaten → OAuth 2.0-Client-IDs → [dein Web-Client]** und prüfe die **autorisierten Weiterleitungs-URIs**:

- **Web-App (lokal):** `http://localhost:3000/api/youtube/auth/callback`
- **Web-App (Produktion):** `https://DEINE-DOMAIN/api/youtube/auth/callback`
- **CLI-Auth-Helfer (optional):** `http://localhost:3849/oauth2callback`

---

## 4. Umgebungsvariablen (`.env.local`)

Stelle sicher, dass in `.env.local` (und auf Vercel für die Web-App) gesetzt ist:

```env
# Pflicht (bestehender Google OAuth Client)
YOUTUBE_CLIENT_ID=...
YOUTUBE_CLIENT_SECRET=...

# Optional: Nur für lokalen CLI-Fallback ohne Supabase-OAuth-Lookup
# YOUTUBE_REFRESH_TOKEN=...

# Optionale statistische Leitplanken (Standardwerte)
YT_ANALYTICS_MIN_AGE_HOURS=72
YT_ANALYTICS_MIN_VIEWS=150
YT_ANALYTICS_DROP_THRESHOLD_PCT=4.0
YT_ANALYTICS_SPIKE_THRESHOLD_PCT=2.5
```

> **Sicherheit:** `YOUTUBE_REFRESH_TOKEN` und Client-Secrets dürfen **niemals** im Quellcode oder Git-Repository landen (`.env.local` ist über `.gitignore` ausgeschlossen).

---

## 5. Datenbank-Migration ausführen

Einmalig die 4 Tabellen in Supabase anlegen (`youtube_analytics_videos`, `youtube_analytics_snapshots`, `youtube_analytics_channel_snapshots`, `youtube_analytics_reports`):

```bash
npm run db:youtube-analytics
```

Falls kein `DATABASE_URL` in `.env.local` gesetzt ist, kopiert das Skript das SQL automatisch in die Zwischenablage und zeigt den Link zum Supabase SQL-Editor.

---

## 6. Erster OAuth-Flow

### Option A: Direkt in der Web-App (empfohlen)
1. Öffne `/youtube` in der App.
2. Falls der Kanal schon früher verbunden wurde (ohne Analytics-Scopes): einmal **Trennen** und danach **YouTube verbinden** klicken.
3. Im Google-Consent-Dialog alle Berechtigungen bestätigen (`youtube.readonly`, `yt-analytics.readonly`, `youtube.upload`).
4. Das Refresh-Token wird sicher in Supabase (`youtube_oauth_tokens`) gespeichert und automatisch erneuert.

### Option B: Separates CLI-Refresh-Token für `.env.local`
```bash
npm run youtube:analytics:auth
```
Öffne die angezeigte URL im Browser, bestätige den Zugriff und trage die ausgegebene Zeile `YOUTUBE_REFRESH_TOKEN=...` in `.env.local` ein.

---

## 7. Pipeline ausführen (Web-UI & CLI)

### In der Web-App
Öffne `/youtube?modus=analytics` (neuer Tab **YouTube Analytics** direkt neben **Quarterly Earnings**):
- **Daten synchronisieren:** Holt Kanal- und Video-Daten + Retention-Kurven inkl. Drop-/Spike-Erkennung.
- **Template-Versionierung:** Pro Video `video_type`, `template_version`, `prompt_version` und `has_midroll_cta` pflegen.
- **Studio-CTR CSV importieren:** Da die YouTube Analytics API für reguläre Kanäle keine Impressionen/CTR ausliefert, kann die Tabellen-CSV aus *YouTube Studio → Analytics → Tabelle* direkt importiert werden.
- **KI-Analyse starten:** Wertet alle **qualifizierten** Videos getrennt nach Format (`Deep Dive`, `Duel`, `Earnings`) aus.

### Per CLI
```bash
# 1. Daten synchronisieren (Snapshots anlegen)
npm run youtube:analytics:sync

# 2. Optional mit Video-Limit
npm run youtube:analytics:sync -- --max=50

# 3. KI-Analyse starten (schreibt auch /reports/weekly-analytics-YYYY-MM-DD.md)
npm run youtube:analytics:analyze

# 4. Format- oder Schwellenwert-Filter
npm run youtube:analytics:analyze -- --type=deep_dive --min-views=200 --min-age=72
```

### Automatisierter Wochen-Cron (Vercel)
In `vercel.json` ist ein wöchentlicher Job registriert (`30 7 * * 1`, montags 07:30 UTC), der `/api/youtube/analytics/cron` mit `CRON_SECRET` aufruft, automatisch synchronisiert und den Wochenreport speichert.

---

## 8. Statistische Leitplanken & Human-in-the-Loop

- Videos mit weniger als **72 Stunden** Alter **oder** weniger als **150 Aufrufen / Engaged Views** werden zwar als Snapshot gespeichert, aber hart als `insufficient_data` markiert und **nicht** in die Mustererkennung aufgenommen.
- Sind 0 Videos qualifiziert, wird das KI-Modell bewusst **nicht** aufgerufen.
- Der Agent ändert **niemals** selbstständig Skript-Prompts, Remotion-Templates oder Live-Videos. Alle Vorschläge erscheinen prüfbar in der UI und als Markdown-Report.
