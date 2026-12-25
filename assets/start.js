"use strict";
// Startseite: 3D-Regal und Behälterübersicht.
// Engine und Preisliste kommen aus dem Ordner studio/. Ein App-Update aktualisiert sie also mit.
(() => {
  // Preisliste der App lesen: Aussenmasse -> { art, preis }
  const rows = (window.AUER_CSV || "").replace(/^\ufeff/, "").trim().split(/\r?\n/)
    .map((line) => (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "")));
  const head = rows.shift() || [];
  const items = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))).filter((o) => o.artikelnummer);
  const price = (o) => (o.waehrung === "CHF" ? "CHF " : "€ ") + Number(o.einzelpreis).toFixed(2);
  const find = (l, b, h) => items.find((o) => +o.aussenlaenge_mm === l && +o.aussenbreite_mm === b && +o.aussenhoehe_mm === h);

  /* Behälter, gestapelt nach Grundmass */
  const towers = document.getElementById("towers");
  if (towers && items.length) {
    const groups = new Map();
    for (const o of items) {
      const k = o.aussenlaenge_mm + " × " + o.aussenbreite_mm;
      groups.set(k, [...(groups.get(k) || []), o]);
    }
    const sorted = [...groups].sort((a, b) => a[1][0].aussenlaenge_mm - b[1][0].aussenlaenge_mm);
    for (const [size, list] of sorted) {
      const ul = document.createElement("ul");
      ul.className = "tower";
      ul.style.setProperty("--w", list[0].aussenbreite_mm);
      ul.setAttribute("aria-label", "Grundmass " + size + " mm");
      for (const o of list.sort((a, b) => a.aussenhoehe_mm - b.aussenhoehe_mm)) {
        const li = document.createElement("li"), tag = document.createElement("span"), b = document.createElement("b"), p = document.createElement("span");
        li.style.setProperty("--h", o.aussenhoehe_mm);
        li.title = size + " × " + o.aussenhoehe_mm + " mm";
        tag.className = "tag";
        b.textContent = o.artikelnummer;
        p.textContent = price(o);
        tag.append(b, p);
        li.append(tag);
        ul.append(li);
      }
      towers.append(ul);
      const s = document.createElement("span");
      s.style.setProperty("--w", list[0].aussenbreite_mm);
      s.textContent = size;
      document.getElementById("sizes").append(s);
    }
    const [y, m, d] = (items[0].preisstand || "").split("-");
    if (d) document.getElementById("stand").textContent = `${+d}.${+m}.${y}`;
    document.getElementById("anzahl").textContent = items.length;
  }

  /* 3D-Regal: Standardprojekt der App, Boxen lassen sich anklicken */
  const host = document.getElementById("regal"), info = document.getElementById("info"), all = document.getElementById("alle");
  const R = window.REGAL;
  if (!host || !R || !window.Engine3D) return;

  // Ausserhalb des Sichtfelds ruht das 3D-Regal, das spart Akku. Angehalten wird nur, was die Engine
  // selbst anfordert. Andere Animationen der Seite laufen weiter.
  const raf = window.requestAnimationFrame.bind(window);
  let visible = true, inEngine = false, waiting = [];
  const asEngine = (fn) => (...args) => {
    inEngine = true;
    try {
      return fn(...args);
    } finally {
      inEngine = false;
    }
  };
  window.requestAnimationFrame = (cb) => {
    if (!inEngine) return raf(cb);
    const run = asEngine(cb);
    return visible ? raf(run) : (waiting.push(run), 0);
  };
  new IntersectionObserver((list) => {
    visible = list.at(-1).isIntersecting;
    if (visible) waiting.splice(0).forEach((cb) => raf(cb));
  }).observe(host);

  // Mausrad und Wischen sollen die Seite scrollen, nicht das Modell zoomen.
  host.addEventListener("wheel", (e) => e.stopImmediatePropagation(), { capture: true });

  const pulled = new Set();
  const dataOf = (key) => {
    const [i, j] = key.split(":").map(Number), [l, b, hs] = R.spalten[i];
    return { l, b, h: hs[j], o: find(l, b, hs[j]) };
  };
  const hint = info.textContent;
  let engine;
  const sync = () => {
    engine.setPulled(pulled);
    all.textContent = pulled.size ? "Boxen einschieben" : "Alle Boxen ausziehen";
  };
  try {
    engine = asEngine(window.Engine3D.create)(host, {
      pulled: () => pulled,
      onPick(key) {
        pulled.has(key) ? pulled.delete(key) : pulled.add(key);
        sync();
      },
      onHover(key) {
        if (!key) return (info.textContent = hint);
        const d = dataOf(key);
        info.textContent = `${d.o ? d.o.artikelnummer + ", " : ""}${d.l} × ${d.b} × ${d.h} mm${d.o ? ", " + price(d.o) + " netto" : ""}`;
      },
    });
  } catch (err) {}
  if (!engine) return; // ohne WebGL bleibt das Standbild stehen

  const names = ["id", "x", "y", "z", "w", "h", "d", "type", "key", "part", "boxDepth"];
  const parts = R.teile.map((t) => Object.fromEntries(t.map((v, i) => [names[i], v])));
  const show = () => {
    engine.setModel(parts, {
      ...R.masse,
      boxInfo: (key) => {
        const { o } = dataOf(key);
        return { art: o ? o.artikelnummer : "", price: o ? price(o) : "" };
      },
    });
    host.classList.add("live");
    all.hidden = false;
  };
  // Erst nach dem Laden der Schrift, damit die Etiketten richtig beschriftet sind.
  (document.fonts ? document.fonts.load("700 38px Archivo").catch(() => {}) : Promise.resolve()).then(() => {
    show();
    setTimeout(() => {
      if (pulled.size) return;
      pulled.add("0:1");
      sync();
    }, 900);
  });
  all.addEventListener("click", () => {
    if (pulled.size) pulled.clear();
    else R.spalten.forEach(([, , hs], i) => hs.forEach((_, j) => pulled.add(i + ":" + j)));
    sync();
  });
})();
