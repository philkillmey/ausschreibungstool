# Ausschreibungstool Fensterbau

Tool für einen Fensterbaubetrieb (Fenster, Haustüren, Rollläden, Montage) im Raum Dresden und Chemnitz: passende Ausschreibungen finden, kalkulieren, Angebots-PDF erstellen. Antworte auf Deutsch, der Nutzer ist Designer und kein Entwickler: Schritte einfach erklären.

## Stand
- `index.html`: die komplette App, ohne Build-Schritt. Im Browser öffnen genügt.
- `filter.js`: Regeln, welche Bekanntmachung passt (Region, CPV-Nummern, Wörter). Gilt für App und Abrufskript.
- `werkzeuge/ausschreibungen-holen.mjs`: holt echte Bekanntmachungen und überschreibt `daten/ausschreibungen.js`. Aufruf: `node werkzeuge/ausschreibungen-holen.mjs 45` (in der Cloud-Umgebung mit `NODE_USE_ENV_PROXY=1` davor).
- `lib/`: jsPDF 2.5.2 und jsPDF-AutoTable 3.8.4 für das PDF (MIT-Lizenz).
- `daten/preisbasis.csv` und `daten/beispiel-lv.csv`: Einfügevorlagen für die Textfelder, werden nicht automatisch gelesen.
- Echt sind nur die Ausschreibungen. Preise, Zeiten und der Beispielauftrag sind erfunden.

## Datenquelle
- API `https://oeffentlichevergabe.de/api/`: Tagespakete `notice-exports?pubDay=JJJJ-MM-TT&format=ocds.zip`, Einzelabruf `notices/{id}?format=eforms`. Ohne Anmeldung.
- Die Abgabefrist fehlt im OCDS-Format. Sie kommt aus dem eForms-XML, bei kleinen nationalen Vergaben aus dem Fließtext (`fristText`, in der App zum Prüfen markiert).
- Kleine nationale Vergaben haben oft keine Verfahrensnummer, keine CPV und nur `DED` als Ort. Der Landkreis wird über die PLZ ermittelt.
- Bei zweistufigen Verfahren zählt zuerst die Frist für den Teilnahmeantrag.
- evergabe.de nicht automatisch auslesen: gewerbliches Portal, vorher Vertrag oder Erlaubnis klären.

## Aufbau des Skripts in index.html
- `P`: Preisbasis (Schlüssel, Beschriftung, Startwert). `LV`: Beispielpositionen.
- `RX` und `read()`: erkennen Maße, Material, Uw, RC 2 und Glas per Textregeln. Korrekturen des Nutzers liegen in `pos.o` und haben Vorrang.
- `calc()`: Preis je Position und Liste offener Punkte (`bad`).
- `drawList()`: Auftragsliste. `pdf()`: Angebots-PDF. `abw()`: Abweichungen vom LV-Text.
- `draw()`: zeichnet alles neu. Zustand `S` liegt im localStorage, je Auftrag unter `S.jobs`.

## Rechenweg
Einheitspreis = Material + Lohn + Material × Zuschlag Material + Lohn × Zuschlag Lohn, auf Cent gerundet.
Lohn = Minuten / 60 × Mittellohn. Gesamtpreis = Einheitspreis × Menge. Danach 19 % MwSt.
Prüfwert mit den Startwerten: 55.752,76 € netto bei 2 offenen Positionen (01.0030 ohne Material, 01.0040 mit zu niedrigem Uw). Position 01.0010: 1.064,81 € Einheitspreis.

## Regeln, die bleiben müssen
- Preise entstehen nur aus festen Formeln, nie aus einer KI-Schätzung. KI darf Texte lesen und zuordnen.
- Fehlende oder unklare Angaben werden als offen markiert, nie geraten.
- Freigabe nur ohne offene Positionen und nur durch einen Menschen. Jede Änderung hebt sie auf. Kein automatischer Versand.
- Beispielwerte und echte Firmenwerte bleiben sichtbar unterscheidbar.
- Kein Code, Design oder Text von Raqid oder anderen Anbietern übernehmen.
- Echte Firmenpreise und Kundendaten nicht in öffentliche Repositories und nicht fest in den Code schreiben.

- Weicht die Kalkulation vom LV-Text ab, steht das in der Freigabe und im PDF.
- Das PDF trägt „ENTWURF, NICHT ABGEBEN“, solange Beispielpreise oder der Beispielauftrag im Spiel sind.
- Keine Ausschreibung verschwindet still: Aussortierte bleiben mit Grund einsehbar.

## Nächste Schritte
1. Abruf täglich automatisch laufen lassen.
2. Mit dem Kalkulator der Firma klären: Stimmt der Rechenweg? Welche Preisfaktoren fehlen (Profil, Beschlag, Farbe, Gerüst)? Welche Software nutzen sie?
3. Preisbasis mit echten Werten füllen und gegen ein altes, bereits kalkuliertes Angebot prüfen.
4. GAEB X83 einlesen, X84 ausgeben. Nur mit echten Beispieldateien entwickeln und die Ausgabe mit einem GAEB-Prüfprogramm testen.
5. Lange LV-Texte per KI auslesen, mit Anzeige der Fundstelle.
6. Formblätter 213 und 221 bis 223, danach Preisanfragen an Lieferanten.
