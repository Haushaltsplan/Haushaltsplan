---
name: youtube-analytics-triage
description: >-
  Wöchentlicher YouTube-Analytics-Sync, deterministisches Abbruch-Gate und
  Human-in-the-Loop-Ticket-Erzeugung für die 3 Video-Formate (Deep Dive, Duel,
  Earnings). Nutzen für Kanal-Reviews, nach Analytics-Syncs oder im wöchentlichen Schedule.
---

# YouTube-Analytics-Triage

Schließt die Schleife von der Messung über ein hartes Abbruch-Gate bis zu prüfbaren Umsetzungstickets — **ohne** blind Code, Prompts oder Live-Videos zu ändern.

## Ablauf (strikt einhalten)

1. **Sync & Analyse ausführen:**
   - `npm run youtube:analytics:sync`
   - `npm run youtube:analytics:analyze`
   - Falls ein Befehl fehlschlägt (z. B. OAuth/Netzwerk), den exakten Fehler melden und **sofort beenden**.

2. **Report lesen:**
   - Die erzeugte Datei `reports/weekly-analytics-YYYY-MM-DD.md` (oder die CLI-Ausgabe) prüfen.

3. **Hartes Abbruch-Gate (Kontingentschutz):**
   - Wenn `qualifiedVideoCount === 0` (`insufficient_data`) **oder** kein Eintrag in `aenderungsvorschlaege` die Priorität `"hoch"` hat:
     - **Sofort beenden.** Keine Quellcode-Dateien öffnen.
     - Nur exakt einen Satz ausgeben:
       `Kein Handlungsbedarf (Datenbasis / keine hochprioritären Muster).`

4. **Ticket-Erzeugung (max. 2 Tickets, read-only / Human-in-the-Loop):**
   - Für maximal die Top-2-Vorschläge mit `prioritaet: "hoch"` je ein Ticket ausgeben:
     - **Ziel & Formate:** `skript_prompt` | `remotion_visual` | `packaging_traffic` + betroffene Formate (`longform` / `duel` / `earnings`)
     - **Zieldateien:** konkrete Pfade im Repo (z. B. `lib/youtube/earnings/earnings-script-server.ts`, `remotion/...`)
     - **Änderung & Zielmetrik:** präzise Beschreibung + messbare Kennzahl aus dem Report
     - **Verifikation:** `npx tsc --noEmit` + relevanter Test/Validator
     - **Ausführungsempfehlung:** `Orchestrator (Neon)` bei 1 Format oder `/swarm` (3 isolierte Worker) bei Änderungen über alle 3 Formate

5. **Harte Grenze:**
   - Niemals Skript-Prompts, Remotion-Templates oder Live-YouTube-Videos ohne explizite Freigabe des Nutzers verändern.
