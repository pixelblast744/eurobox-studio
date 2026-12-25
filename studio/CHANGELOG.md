# 7.1
- Live dimension lines with toggle and camera reset.
- Linked rail sizing diagram, stress/deflection meters, extra sliders for post and rear clearance.
- Selectable print sections and dimensioned individual part sketches.
- Project import validation and editing limits; rotation control fixes.
- Chromium smoke test passed using injected local HTML/CSS/JS (navigation blocked by environment policy).
- Open: complete fabrication drawings, verified catalogue and structural design, browser/device matrix, direct PDF generation, full deployment testing.

## 7.2
- Boxenliste ist verbindlich von oben nach unten; Montagekoordinaten und 3D verwenden dieselbe Reihenfolge. Pfeile korrigiert.
- Ausrichtung als Laengs/Quer-Segmentwahl; bestehende JSON-Struktur bleibt kompatibel. Alte Projekte folgen jetzt der sichtbaren Listenreihenfolge.
- Fertigungsmappe um Spaltenplaene, Isometrie, schematische Explosion, Verbindungsdetails und Montageanleitung erweitert; elf separat waehlbare Kategorien.
- Zeichnungen und 3D-Dateiexporte verwenden eingeschobene Boxen.
- Chromium-Smoke-Test um Reihenfolge, Verschieben, Orientierung und Dokumentkategorien erweitert.
- Offen: normgerechte Bohrbilder, Statik, exakte Herstellergeometrie, professionelle CAD-Engine, direkter PDF-Export.

## 7.3
- Neue 3D-Engine auf Three.js r187 ersetzt die eigene Canvas-Projektion: echte Tiefensortierung, Licht und Schatten, Holzmaserung, orthografische und perspektivische Kamera, gedämpfte Orbit-Steuerung mit Touch, Massketten als Overlays, WebGL-Hinweis falls nicht verfügbar.
- Boxen in 3D anklickbar: Ausziehen und Einschieben mit Animation (bei reduzierter Bewegung sofort), Hover zeigt Artikel, Masse und Preis und markiert die Box in der Liste. Jede Box trägt ihre AUER-Etikette.
- AUER-Einzelpreise (Stand 18.12.2026, 21 Artikel) ersetzen den Pauschalpreis pro Box. Zuordnung über Aussenmasse; Kurs EUR/CHF und Zuschlag für Versand und Zoll einstellbar; eigene Preislisten als CSV ladbar.
- Neue Kostenspalte mit Aufteilung, Total und Bestellliste; Bericht «Einzelteile & Material» mit Kostentabelle; Bestellliste mit Artikelnummern, Einzel- und Summenpreisen; neuer Export «Bestellliste CSV».
- Oberfläche neu gestaltet: Dreispalten-Arbeitsplatz, Boxen als Etiketten mit Artikel und Preis, Schrift Archivo lokal eingebunden, drei überarbeitete Darstellungen, Hinweise statt Browser-Dialogen, bessere Tastaturbedienung.
- Projekte aus 7.2 öffnen weiter; der alte Pauschalpreis wird ignoriert, Kurs und Zuschlag erhalten Vorgaben.
- Smoke-Test über file:// mit Chrome (SwiftShader-WebGL) auf Desktop- und Mobilgrösse bestanden.
- Offen: direkter PDF-Export und erweiterte CAD-Exporte (7.4), Browser-, Geräte- und Regressionstests (7.5).
- Nachtrag: `npm run build` erzeugt den Auslieferungsordner `dist/`; `netlify.toml` beigelegt, damit Git-Deploys auf Netlify funktionieren.

## 7.3.1
- Boxen liegen mit der Nut am Boden (umlaufend 15 mm breit, 10 mm hoch) auf den Leisten, der Boden hängt dazwischen. Gilt für 3D, Zeichnungen, Höhenberechnung und STL/GLB.
- Leisten neu ab 10 mm frei einstellbar, Vorgabe 20 × 25 mm statt 47 × 58 mm. Seitenspiel 6 statt 4 mm, Leistenschraube 45 statt 70 mm (70 mm träte aus der Stütze aus).
- Prüfung auf Kollision mit dem Boxboden, Auflagebreite, Schraubenlänge und zulässiges Boxgewicht; massstäblicher Schnitt des Auflagers in App und Fertigungsmappe.
- Extremfall bleibt massgebend; der Regelfall mit verteilter Last wird zum Vergleich ausgewiesen.
- Ältere Projekte, deren Leisten nicht in die Nut passen, werden beim Öffnen mit Hinweis auf 20 × 25 mm umgestellt.

## 7.3.2
- Boxen reichen bündig bis an die Rückwand. Das Gestell ist nur noch so tief wie die tiefste Box; bisher kamen Stützentiefe und 10 mm Reserve dazu (Standardprojekt 612 statt 666 mm).
- «Reserve hinten» heisst neu «Luft hinter Box», Vorgabe 0 mm.
- Kürzere Spannweite der Leisten: 20 × 25 mm trägt im Extremfall bis 10.9 statt 9.1 kg je Box.
- Ältere Projekte werden beim Öffnen mit Hinweis übernommen; eine Reserve von 10 mm (alte Vorgabe) wird auf 0 gesetzt, andere Werte bleiben.

## 7.3.3
- Umschalter CHF/Euro im Kostenfeld. Kostenspalte und Fertigungsmappe zeigen die gewählte Währung, umgerechnet mit dem eingestellten Kurs. Die Wahl bleibt im Browser gespeichert und ändert das Projekt nicht.

## 7.3.4
- Tragfähigkeit der Auflageleisten: Massgebend sind neu zwei Leisten, die je die halbe Boxlast in Feldmitte tragen. Bisher lag die ganze Last rechnerisch auf einer Leiste. Dieser Fall bleibt als strenger Vergleich sichtbar.
- 20 × 25 mm ist damit im Standardprojekt bis 21.9 kg je Box zulässig (streng 10.9 kg) und erfüllt die eingestellten 15 kg.

## 7.3.5
- «Preise & Annahmen» folgt der gewählten Währung: Kantholz und Platten lassen sich in CHF oder Euro anzeigen und eingeben. Das Projekt speichert den Betrag in der Währung der Eingabe. Umschalten ändert keinen Preis, ein neuer Kurs lässt Europreise in Euro unverändert. Ältere Projekte gelten als CHF.

## 7.3.6
- Das Gestell wächst mit der Leistenbreite: Da die Box nur mit ihrer 15 mm breiten Nut aufliegt, passt die App das Seitenspiel automatisch an (Leistenbreite minus 14 mm, mindestens 2 mm). Bei schmaleren Leisten wird das Gestell wieder schmaler. Bewusst grösser gewähltes Seitenspiel bleibt erhalten.
- Seitenspiel bis 70 mm einstellbar. Die automatische Leistenwahl berücksichtigt auch breitere Leisten.
