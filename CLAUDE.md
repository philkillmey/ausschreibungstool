# Ausschreibungstool Fensterbau

Tool für einen Fensterbaubetrieb (Fenster, Haustüren, Rollläden, Montage) im Raum Dresden und Chemnitz: passende Ausschreibungen finden, kalkulieren, Angebots-PDF erstellen. Antworte auf Deutsch, der Nutzer ist Designer und kein Entwickler: Schritte einfach erklären.

## Stand
- `Start Mac.command` / `Start Windows.bat`: starten `server.mjs` per Doppelklick und öffnen das Tool im Browser. Braucht Node.js ab Version 20.
- `server.mjs`: läuft nur lokal (127.0.0.1), prüft beim Start und alle 6 Stunden alle Quellen, speichert in `daten/lokal/` (nicht im Repository).
- `werkzeuge/webseite-pruefen.mjs`: liest vom Nutzer eingetragene Webseiten, RSS-Feeds und PDFs. Beachtet robots.txt und gibt sich nicht als Browser aus. Lehnt eine Seite ab (Chemnitz: 403), wird das angezeigt und nicht umgangen.
- `werkzeuge/unterlagen-holen.mjs`: lädt bei sachsen-vergabe.de (Staatsbetrieb SIB) die Vergabeunterlagen, neueste Version, und reicht das LV an die App. Erlaubt laut Teilnahmebedingungen Stand 01/2022 (geprüft 25.12.2026), keine robots.txt. Nur mit Starter, das ganze Archiv landet in `daten/lokal/unterlagen/`. Andere Plattformen erst nach Prüfung ihrer Bedingungen.
- `leistung()` in `lesen.js`: ordnet jede Position nach dem Kurztext ein. Unbekanntes wird „Sonstiges“ mit Begründung, nie der nächstbeste Preis. An echten X83-Dateien vom SIB geprüft.
- `lesen.js`: Fristen, Vergabenummern, Positionen aus Text, GAEB XML und PDF. Gilt für App, Abruf und Webseiten-Prüfung.
- `tests/lesen.test.mjs`: Aufruf `node --test tests/lesen.test.mjs`.
- `index.html`: die komplette App, ohne Build-Schritt. Lässt sich auch direkt öffnen, dann ohne Webseiten-Prüfung.
- `filter.js`: Regeln, welche Bekanntmachung passt (Region, CPV-Nummern, Wörter). Gilt für App und Abrufskript. Braucht vorher `orte.js`.
- `orte.js`: 400 Landkreise mit NUTS-Code und PLZ-Umkreissuche (`umkreis(plz, km)`), erzeugt aus offenen Daten, nicht von Hand ändern. Ein Kreis zählt, wenn mindestens die Hälfte seiner PLZ im Umkreis liegt.
- Region: `daten/ausschreibungen.js` enthält ganz Deutschland, gefiltert wird in der App (`S.reg` Codes, `S.ro` Beschriftung). Eine neue Region wirkt deshalb sofort, ohne neuen Abruf.
- `preise.js`: Preisvorschläge für Positionen ohne Preis. Reihenfolge: eigener Artikel, eingelesene Preisdatenbank (`S.db`), eingebaute Marktwerte mit Quelle. Gilt erst nach Klick (`p.o.kat`, `p.o.ep` mit `p.o.qu`, `p.o.db`). sirAdos und BKI sind kostenpflichtig, nichts daraus fest einbauen.
- Lücken in Positionen (`luecken()`, `ausFirma()`, `vergleich()`): Knöpfe „Aus Firmendaten eintragen“ und „Vergleichswerte anzeigen“, je Position und für alle. Fehlt etwas in den Firmendaten, steht das dort als Fehlermeldung. Artikel haben dafür ein Standardmaß (`mass`). Vergleichswerte mit Quelle stehen in `Preise.ANGABEN` und `Preise.DB`, werden nur auf Klick gesetzt, in `p.vgl` gemerkt, in Freigabe und PDF genannt und halten das PDF im Entwurf. Menge und Feuerschutzklasse bekommen nie einen Vergleichswert.
- „Alles zurücksetzen“ (unten in den Firmendaten): löscht alle eigenen Eingaben, auch in `firma.json`, und lädt die Testdaten. Webseiten und geladene Unterlagen bleiben. Rückgängig geht bis zum Neuladen. Neue Eingabebereiche in `fresh()` aufnehmen, sonst bleiben sie stehen.
- Herkunft einer Leistung: Voreinstellung je Leistung in den Firmendaten (`S.her`: selbst, zukauf, partner, nein), je Position änderbar (`p.o.her`, `p.o.von`). Partner: Komplettpreis `p.o.pp` plus `z_partner`, ohne eigenen Lohn. „nein“ hält die Position offen, bis ein Mensch entscheidet. Bestehen alle erkannten Positionen aus „nein“, rutscht die Ausschreibung in die letzte Gruppe, sie verschwindet nie. Wer Partner ist, steht nur in Tool und Freigabe, nicht im Angebots-PDF.
- `formblatt.js`: Formblätter 221 und 223. Füllt die Originale aus den Unterlagen (221 PDF, 223 RTF), sonst entsteht in der App ein Blatt zum Übertragen. Die Allgemeinen Geschäftskosten ergeben sich als Rest aus den Zuschlägen, die Summen müssen auf den Cent zum Angebot passen.
- Lieferantenanfrage (`anfrage()`): erstellt Liste (CSV, PDF) und E-Mail-Entwurf, verschickt nie selbst. Antworten werden über die Positionsnummer eingelesen (`p.o.lp`, ersetzt den Materialpreis).
- Testdaten (`testAn()`): erfundene Artikel, Firma und Lieferant mit „Test:“, beim ersten Start ohne eigene Daten aktiv. Das PDF bleibt damit ein Entwurf.
- `werkzeuge/ausschreibungen-holen.mjs`: holt echte Bekanntmachungen und überschreibt `daten/ausschreibungen.js`. Aufruf: `node werkzeuge/ausschreibungen-holen.mjs 45` (in der Cloud-Umgebung mit `NODE_USE_ENV_PROXY=1` davor).
- Geteilte Vorschau auf claude.ai: https://claude.ai/artifact/2byrm23M5jagtx5MMVxa5P. Enthält `index.html`, `orte.js`, `filter.js`, `lesen.js`, `preise.js`, `formblatt.js`, `lib/` und einen festen Datenstand. `GETEILT` in `index.html` schaltet dort auf PDF-Vorschau statt Download um. Keine Firmendaten hineinschreiben.
- `lib/`: fremde Bausteine, siehe `lib/LIZENZEN.md`.
- Firmendaten: `S.kat` (eigene Artikel), `S.p`/`S.own` (Standardpreise), `S.fi` (Firma). Mit Starter zusätzlich in `daten/lokal/firma.json`, der neuere Stand gewinnt. `artikel()` wählt den ersten passenden Artikel, sonst gilt der Standardpreis. Art „eigen“ ist ein fertiger Preis ohne Zuschläge und wird nie automatisch gewählt.
- „Angebot erstellen“ (`weiter()`): bereitet Positionen aus der Bekanntmachung vor (`vorschlag()`, `umfang()` in `lesen.js`, Kennzeichen `kurz`), führt durch offene Positionen und öffnet am Ende die Freigabe. Solange `kurz` gilt, bleibt das PDF ein Entwurf.
- `daten/preisbasis.csv` und `daten/beispiel-lv.csv`: Einfügevorlagen für die Textfelder, werden nicht automatisch gelesen.
- Echt sind nur die Ausschreibungen. Der Beispielauftrag ist erfunden. Startpreise sind am 25.12.2026 recherchierte Marktwerte aus Suchauszügen, `ANNAHME` listet Werte ohne Quelle. Herleitung und Gegenprobe stehen in der App unter „Firmendaten“. Bei neuen Startwerten `PV` hochzählen: Firmenwerte bleiben, Freigaben fallen weg.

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
- `drawList()`: Tabelle mit Ablagen (offen, PDF erstellt, Papierkorb, aussortiert) und Filter nach Art. `wert()`: Auftragswert. `angebot()`: Freigabe-Fenster. `infoblatt()`: Übersichts-PDF, kein Angebot. `pdf()`: Angebots-PDF. `abw()`: Abweichungen vom LV-Text.
- `draw()`: zeichnet alles neu. Zustand `S` liegt im localStorage, je Auftrag unter `S.jobs`.

## Rechenweg
Einheitspreis = Material + Lohn + Material × Zuschlag Material + Lohn × Zuschlag Lohn, auf Cent gerundet.
Lohn = Minuten / 60 × Mittellohn. Partnerleistung: Einheitspreis = Partnerpreis + Zuschlag Partnerleistung. Gesamtpreis = Einheitspreis × Menge. Danach 19 % MwSt.
Prüfwert mit den Startwerten, ohne Testdaten (mit Testdaten 69.409,50 € bei 1 offenen Position): 62.938,66 € netto bei 2 offenen Positionen (01.0030 ohne Material, 01.0040 mit zu niedrigem Uw). Position 01.0010: 940,46 € Einheitspreis.

## Regeln, die bleiben müssen
- Preise entstehen nur aus festen Formeln, nie aus einer KI-Schätzung. KI darf Texte lesen und zuordnen.
- Fehlende oder unklare Angaben werden als offen markiert, nie geraten.
- Freigabe nur ohne offene Positionen und nur durch einen Menschen. Jede Änderung hebt sie auf. Kein automatischer Versand.
- Beispielwerte und echte Firmenwerte bleiben sichtbar unterscheidbar.
- Kein Code, Design oder Text von Raqid oder anderen Anbietern übernehmen.
- Echte Firmenpreise und Kundendaten nicht in öffentliche Repositories und nicht fest in den Code schreiben.

- Weicht die Kalkulation vom LV-Text ab, steht das in der Freigabe und im PDF.
- Das PDF trägt „ENTWURF, NICHT ABGEBEN“, solange Beispielpreise oder der Beispielauftrag im Spiel sind.
- Der Auftragswert „grob“ ist Stückzahl mal Richtpreis. Richtpreise und Gewinnanteil dienen nur der Übersicht und fließen nie in ein Angebot.
- Gestaltung: ruhig und schlicht in Richtung Apple, ohne fremde Logos oder Schriften. Ein Stilblock oben in `index.html`, Farben nur über die Variablen, Abstände im 4er-Raster, ein Hauptknopf je Ansicht (`.go`), Nebenaktionen als `.still`, Hinweise als `.warn`. Klickflächen mindestens 44 px, Schrift in Feldern 16 px, hell und dunkel und bei 390 px prüfen.
- Handy (bis 600 px): Menü unten, in Kalkulation und Angebot stattdessen der Hauptknopf unten (`.fuss`). Neue Hauptknöpfe dieser Ansichten dort hineinsetzen. Auch bei 320 px und mit Tippen prüfen.
- Keine Ausschreibung verschwindet still: Aussortierte bleiben mit Grund einsehbar.

## Nächste Schritte
1. Leistungen mit der Webseite des Betriebs abgleichen und `ARTEN` in `filter.js` anpassen.
2. Mit dem Kalkulator der Firma klären: Stimmt der Rechenweg? Welche Preisfaktoren fehlen (Profil, Beschlag, Farbe, Gerüst)? Welche Software nutzen sie?
3. Preisbasis mit echten Werten füllen und gegen ein altes, bereits kalkuliertes Angebot prüfen.
4. GAEB: X83 ist mit vier echten Dateien vom SIB getestet, X81 noch nicht. X84-Ausgabe nur mit echten Beispieldateien entwickeln und mit einem GAEB-Prüfprogramm testen.
5. Lange LV-Texte per KI auslesen, mit Anzeige der Fundstelle.
6. Formblatt 213 (Angebotsschreiben). 221 und 223 sind mit je einem Original vom SIB getestet, Zeitansätze für Festpreise fehlen noch. 222 entfällt, wenn 221 abgegeben wird.
