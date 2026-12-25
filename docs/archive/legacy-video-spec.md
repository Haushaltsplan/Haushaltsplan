# MASTER-SPEZIFIKATION: HIGH-END AKTIENANALYSE-PIPELINE (`GEMINI.md`)

## 1. Kernziele & Allgemeine Regeln
- **Allgemeingültiges Template:** Alle Skript-Prompts und Remotion-Komponenten müssen 100 % dynamisch und schablonenfähig für jede beliebige Aktie (S&P 500 / Nasdaq 100) gebaut werden – keine Hardcodings auf ein einzelnes Unternehmen.
- **Ziel-Laufzeit:** 14 bis 15 Minuten (ca. 2.100 bis 2.300 gesprochene Wörter bei ruhigem, autoritärem Tempo).
- **Kein separates Intro / Kein künstlicher Hook:** Das Video startet bei `00:00` unmittelbar mit Kapitel 1.
- **Kein Unterbrechen des Flows:** Der "Like & Subscribe"-Hinweis darf NICHT vorgelesen werden (erscheint nur als stumme, dezente Bauchbinde bei ca. `06:30`). Keine doppelten Fazits am Ende.
- **Zahlen-Disziplin & ElevenLabs-Sanity-Check:** Das Sprachmodell darf niemals selbst rechnen – alle Kennzahlen kommen hart berechnet aus dem `edgartools`-JSON. Vor der ElevenLabs-Übergabe müssen alle Zahlen und Einheiten sauber ausgeschrieben formatiert werden (z. B. `906 million` statt `906M`, `minus 2.1 percent` statt `-2.1%`), damit beim Vorlesen nichts verschluckt wird.
- **Clean Dark High-End Design:** Minimalistischer, edler dunkler Look (keine bunten KI-Videoclips), gestochen scharfe Typografie, hohe Kontraste.
- **Anti-Monotonie-Regel (Visuelles Pacing):** Es dürfen niemals zwei identische Chart-Typen direkt hintereinander folgen. Spätestens alle 8–12 Sekunden muss eine visuelle Bewegung oder ein Fokus-Wechsel stattfinden (z. B. Zoom auf einen Balken, Einblendung einer Vergleichslinie, Highlight-Badge, Dimmen der übrigen Daten auf 30 % Deckkraft).

## 2. Die 7-Kapitel-Struktur (Skript & Remotion-Visuals)

### Kapitel 1: Der 10-Jahres-Realitätscheck & Die Kernfrage (`00:00 – 01:15` | ~180 Wörter)
- **Inhalt:** Einstieg direkt mit: *"Imagine investing $10,000 into [Company] exactly 10 years ago..."* Zeige die Entwicklung inkl. reinvestierter Dividenden, die jährliche Rendite (CAGR), den direkten Vergleich zum S&P 500 sowie den größten historischen Rücksetzer (Drawdown) als Realitätscheck. Beende das Kapitel zwingend mit EINER offenen Bewertungsfrage (Open Loop) als Übergang.
- **Remotion-Visuals:** Split-Race-Animation (Aktie vs. S&P 500 wachsen synchron), live mitlaufender Portfolio-Zähler oben links (`$10,000 -> $XX,XXX`), kurze 0,5s Pause + rote Markierung beim größten historischen Drawdown.

### Kapitel 2: Geschäftsmodell & Wachstumsmotoren (`01:15 – 03:00` | ~260 Wörter)
- **Inhalt:** Bildhafte Erklärung der echten Wertschöpfung (ohne Management-Floskeln). Klare Trennung zwischen Kerngeschäft (Basis-Motor) und den margenstärksten Wachstumstreibern/Segmenten. Kurzer Kontext zur geografischen Umsatzverteilung.
- **Remotion-Visuals:** Animiertes Wertschöpfungs-Flussdiagramm (Geld-/Warenfluss vom Kunden über das Unternehmen zum Ergebnis inkl. Margen-Anteil) + sauberer horizontaler Stacked-Bar-Chart für Segmente und Regionen.

### Kapitel 3: Der 4-Säulen-Burggraben / Economic Moat (`03:00 – 05:00` | ~300 Wörter)
- **Inhalt:** Bewertung der 4 Säulen von 1 bis 10: (1) Pricing Power, (2) Barriers to Replication, (3) Switching Costs, (4) Market Control / Network Effects. Wichtig für die Glaubwürdigkeit: Nicht inflationär überall `10/10` vergeben – bei der schwächsten Säule ehrlich begründen, warum dort z. B. `7/10` oder `8/10` steht (Regulierung, Wettbewerb, Tech-Wandel). Direktes Moat-Fazit (Wide / Narrow / None).
- **Remotion-Visuals:** Animiertes 4-Achsen-Radar-Chart (Spinnennetz) kombiniert mit 4 vertikalen Score-Säulen, die sich nacheinander aufbauen.

### Kapitel 4: Fundamentale Qualität & Cash-Maschine (`05:00 – 08:30` | ~520 Wörter)
- **Inhalt:** NICHT jedes einzelne Jahr von 2007 bis 2027 vorlesen! Fokus auf 10-Jahres-Trend (CAGR), aktuelle TTM-Werte und 2-Jahres-Schätzungen in 3 logischen Blöcken:
  1. Wachstum & Cash-Umwandlung (Umsatz + Free Cashflow + FCF-Conversion-Rate)
  2. Profitabilität (Operating Margin & Net Margin im Zeitverlauf)
  3. Kapitaleffizienz (ROIC vs. WACC = Value Spread, kombiniert mit CapEx-Bedarf)
- **Remotion-Visuals:** Kombinierte Multi-Charts statt monotoner Einzelbalken:
  - *Chart A:* Umsatz-Balken + FCF-Linie (Schätzjahre gestrichelt/halbtransparent).
  - *Chart B:* Dual-Line-Chart für Operating Margin & Net Margin.
  - *Chart C:* Value-Spread-Flächendiagramm (WACC als rote Basislinie, Fläche darüber bis zur ROIC-Kurve leuchtend grün ausgefüllt).

### Kapitel 5: Kapitalallokation, Bilanz & Eigentümer (`08:30 – 10:30` | ~300 Wörter)
- **Inhalt:** Was macht das Management mit dem Free Cashflow? Entwicklung der Aktienanzahl (Share Count: Rückkäufe vs. Stock-Based Compensation Verwässerung), Bilanzstabilität (Net Debt / EBITDA & Zinsdeckung) und ein 2-Satz-Faktencheck zur Eigentümerstruktur (Institutionelle vs. Insider).
- **Remotion-Visuals:** Share-Count-Flächendiagramm mit großem Callout-Badge (`-X.X% / yr` in Grün oder `+X.X% / yr` in Rot) + kompakte Balance-Sheet-Pill (Total Debt vs. Cash & Net Debt / EBITDA Ampel).

### Kapitel 6: Bewertung & Historischer Fair-Value-Korridor (`10:30 – 12:45` | ~330 Wörter)
- **Inhalt:** Analyse der 3 aussagekräftigsten Multiples (Standard: Forward P/E, EV/EBITDA, Free Cashflow Yield – EV/Sales nur bei unprofitablen Wachstumsfirmen) im direkten Vergleich zum eigenen 10-Jahres-Durchschnitt des Unternehmens. FCF Yield verständlich für Zuschauer einordnen.
- **Remotion-Visuals:** Bewertungs-Korridor-Chart (10-Jahres-Durchschnitt als gestrichelte Mittellinie, Bereich darunter leicht grün hinterlegt, Bereich darüber leicht rot, aktueller Punkt pulsiert mit Tag z. B. `-17% vs. 10Y Avg`).

### Kapitel 7: Risiken, Quality Scorecard & Konkrete Kaufzone (`12:45 – 15:00` | ~330 Wörter)
- **Inhalt:**
  1. Kontrast der 3 größten Risiken vs. 3 stärksten Bullen-Argumente.
  2. Quality Scorecard (einmalig, ohne Wiederholung!): Dividend Yield, Dividend Growth, Earnings Growth, Competitive Moat + Gesamtscore (`XX/40`).
  3. Konkrete Kaufzonen-Logik auf Basis historischer Multiples (z. B. bei welchem Multiple / Kursniveau das Chance-Risiko-Verhältnis attraktiv wird).
  4. Klares Fazit (`BUY` / `HOLD – WAIT FOR PULLBACK` / `PASS`) und Offenlegung eigener Positionen.
- **Remotion-Visuals:** Split-Screen Bull- vs. Bear-Card (grüne Checkmarks links, rote Warn-Icons rechts) + Final Scorecard & Action-Zone-Card mit visuellem Bewertungs-/Preis-Schieberegler (*Current Price* vs. *Target Accumulation Zone*).

## 3. Automatisierungs- & Workflow-Vorgaben
- **Zentrale Projektdatei (`video-plan.json`):** Speichert alle Kapiteltexte, Chart-Daten, Audio-Pfade und Text-Hashes pro Ticker.
- **Hash-Caching für ElevenLabs:** Beim erneuten Rendern nach manuellen Korrekturen werden nur geänderte Kapitel neu über ElevenLabs vertont; unveränderte MP3s werden wiederverwendet.
- **Modi:** `--draft` (generiert `video-plan.json` zur Kontrolle vor ElevenLabs/Render) und `--auto` (kompletter Durchlauf inkl. Berechnung der Kapitel-Timestamps für die Beschreibung und privatem Upload über die YouTube Data API v3).
