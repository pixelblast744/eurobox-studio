# Eurobox Studio 7.3.6

index.html im Browser öffnen oder alle Dateien gemeinsam auf einen statischen Webserver laden. Kein Build-Schritt, keine Internetverbindung nötig: Three.js, Schrift und Preisliste liegen im Paket.

## Dateien
- `index.html`, `style.css`, `app.js`: Anwendung.
- `vendor/engine3d.js`: 3D-Engine auf Basis von Three.js r187 (gebündelt). Quelle: `src/engine3d.js`.
- `vendor/auer-preise.js`: eingebettete AUER-Preisliste, erzeugt aus `data/auer_eurobehaelter_einzelpreise_2026-12-18.csv`.
- `fonts/`: Archivo (SIL Open Font License, siehe `fonts/OFL.txt`).
- `build.mjs`, `package.json`: nur für Entwicklung (`npm install && npm run build`) nach Änderungen an `src/` oder an der CSV.
- `netlify.toml`: Netlify-Einstellungen. `npm run build` erzeugt `dist/` mit nur den Laufzeitdateien, Netlify veröffentlicht diesen Ordner.
- `smoke_test.py`: optionaler Chromium-Test (`pip install playwright`, dann `python3 smoke_test.py /pfad/zu/chrome`).

## Bedienung 3D
Ziehen dreht, Mausrad oder Zwei-Finger-Geste zoomt, rechte Maustaste verschiebt. Ein Klick auf eine Box zieht sie aus oder schiebt sie ein; beim Überfahren zeigt die Box Artikel, Masse und Einzelpreis. Ansichten: Isometrisch, Perspektive, Front, Seite, Oben.

## Auflage in der Nut
Die Boxen liegen mit der umlaufenden Nut am Boden (15 mm breit, 10 mm hoch) auf den Leisten P04, der Boden hängt dazwischen. Leistenbreite, Leistenhöhe und Seitenspiel sind frei einstellbar, Vorgabe 20 × 25 mm bei 6 mm Seitenspiel. Die Leiste darf höchstens Seitenspiel + 14 mm breit sein, damit 1 mm Luft zum Boden bleibt. Änderst du die Leistenbreite, passt die App das Seitenspiel und damit die Gestellbreite selbst an; ein bewusst grösseres Seitenspiel bleibt erhalten. Die App meldet Kollisionen und zu schmale Auflage.

Die Teilprüfung rechnet mit zwei Leisten, die je die halbe Boxlast in Feldmitte tragen. Zum Vergleich nennt sie den strengen Fall mit der ganzen Last auf einer Leiste. 20 × 25 mm trägt im Standardprojekt bis rund 21.9 kg je Box (streng 10.9 kg).

## Tiefe des Gestells
Die tiefste Box lässt sich bündig bis an die Rückwand schieben: Die Tiefe des Gestells entspricht der Boxtiefe, dazu kommt die Rückwandstärke. Mit «Luft hinter Box» lässt sich Abstand zugeben. Ohne Rückwand fehlt der hintere Anschlag.

## Kosten
Jede Box wird über ihre Aussenmasse (Länge × Breite × Höhe) dem AUER-Artikel zugeordnet und mit dessen Einzelpreis gerechnet (Preisstand 18.12.2026, EUR, exkl. MwSt., Einzelabnahme ab 1 Stück, zzgl. Versand, ohne Zoll). Umrechnung in CHF mit einstellbarem Kurs (Vorgabe 0.9324, EZB-Referenzkurs vom 10.12.2026) und optionalem Zuschlag für Versand und Zoll. Holz und Platten wie bisher nach Laufmeter und Fläche.

Im Kostenfeld lässt sich die Anzeige zwischen CHF und Euro umschalten. Sie gilt für die Kostenspalte, die Eingabe von Holz- und Plattenpreis und die Fertigungsmappe. Ein in Euro eingegebener Preis bleibt in Euro gespeichert und wird mit dem Kurs umgerechnet; die CSV-Bestellliste enthält wie bisher Listenpreise und CHF.

Neue Preise: unter Kosten «Preisliste laden» eine CSV mit mindestens den Spalten `artikelnummer, aussenlaenge_mm, aussenbreite_mm, aussenhoehe_mm, einzelpreis, waehrung` wählen (Komma oder Semikolon, EUR oder CHF; `preisstand` optional). Die Liste bleibt im Browser gespeichert; «AUER-Standard» stellt die mitgelieferte Liste wieder her. Boxen ohne passenden Artikel werden markiert und fehlen im Total.

## Grenzen
Die Griff-, Boden- und Farbvariante der Boxen ist in der Preisliste nicht eindeutig ausgewiesen; Preise sind Planungswerte ohne Gewähr. Boxgeometrie in 3D und Exporten ist vereinfacht. Zeichnungen sind Fertigungsentwürfe ohne Freigabe; Statik ist eine vereinfachte Teilprüfung. Nicht allein auf Basis dieser Pläne bauen oder belasten.

Frühere Versionen: siehe CHANGELOG.md.
