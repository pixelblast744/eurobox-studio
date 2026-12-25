"use strict";
// Eurobox Studio 7.3.6
// Planung: app.js (Klassik-Skript). 3D: vendor/engine3d.js (Three.js, Quelle src/engine3d.js).
// Preise: vendor/auer-preise.js (aus data/auer_eurobehaelter_einzelpreise_2026-12-18.csv).

const VERSION = "7.3.6";
const $ = (id) => document.getElementById(id),
  catalog = [
    [200, 150, [120]],
    [300, 200, [120, 170]],
    [400, 300, [75, 120, 170, 220, 270, 320]],
    [600, 400, [75, 120, 170, 220, 270, 320, 420]],
    [800, 600, [120, 220, 320, 420, 520]],
  ];

// Neue Felder ab 7.3. Ältere Projekte erhalten diese Werte beim Öffnen.
// woodCur und panelCur (ab 7.3.5): Währung, in der Holz- und Plattenpreis eingegeben wurden.
const DEFAULTS_73 = { eurChf: 0.9324, boxExtra: 0, woodCur: "CHF", panelCur: "CHF" };

// AUER-Eurobehälter: Der Boden ist umlaufend 15 mm eingerückt und steht 10 mm nach unten vor.
// In dieser Nut liegt die Box auf den Leisten P04, der Boden hängt dazwischen.
const NUT = { w: 15, h: 10 };
// Planungswerte: Luft je Seite zwischen Boden und Leiste, kleinste Auflagebreite bei verschobener Box.
const MIN_PLAY = 1,
  MIN_BEARING = 5;
// Ab 7.3.1: Auflage in der Nut. Projekte ohne die Kennung `nut` stammen aus älteren Versionen.
const RAIL_BASE = { rw: 20, rh: 25, side: 6, rl: 45 };

let s = {
  name: "Werkstatt",
  theme: "swiss",
  bays: [
    { g: 3, rot: false, hs: [320, 220, 170, 120, 120] },
    { g: 2, rot: false, hs: [220, 220, 170, 120, 120, 75] },
  ],
  p: 44,
  nut: true,
  rw: 20,
  rh: 25,
  gap: 30,
  side: 6,
  foot: 60,
  flush: true,
  back: 0,
  ply: 12,
  sideply: 12,
  left: false,
  right: false,
  rear: true,
  load: 15,
  sl: 90,
  rl: 45,
  maxW: 2000,
  maxH: 2200,
  maxD: 800,
  woodPrice: 5,
  panelPrice: 35,
  stock: 2400,
  kerf: 3,
  ...DEFAULTS_73,
};
let undo = [],
  redo = [],
  m,
  parts = [],
  view = "iso",
  show = true,
  dims = true,
  pulls = new Set(),
  engine = null;
const clone = (x) => JSON.parse(JSON.stringify(x));
function change(fn) {
  undo.push(clone(s));
  if (undo.length > 100) undo.shift();
  redo = [];
  fn();
  pulls.clear();
  render();
}

/* ---------- AUER Preisliste ---------- */

const PRICE_COLUMNS = [
  "artikelnummer",
  "aussenlaenge_mm",
  "aussenbreite_mm",
  "aussenhoehe_mm",
  "einzelpreis",
  "waehrung",
];
function parseCsv(text) {
  text = String(text).replace(/^\ufeff/, "");
  const first = text.split(/\r?\n/, 1)[0],
    sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
  const rows = [];
  let row = [],
    cell = "",
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') ((cell += '"'), i++);
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) (row.push(cell), (cell = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      ((row = []), (cell = ""));
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}
function parsePrices(text, origin) {
  const [head, ...rows] = parseCsv(text);
  const cols = (head || []).map((h) => h.trim().toLowerCase());
  const missing = PRICE_COLUMNS.filter((c) => !cols.includes(c));
  if (missing.length) throw Error("In der Preisliste fehlen die Spalten: " + missing.join(", "));
  const map = new Map();
  let stand = "",
    source = "",
    conditions = new Set();
  for (const r of rows) {
    const o = Object.fromEntries(cols.map((c, i) => [c, (r[i] ?? "").trim()]));
    const price = Number(o.einzelpreis.replace(",", "."));
    const L = +o.aussenlaenge_mm,
      B = +o.aussenbreite_mm,
      H = +o.aussenhoehe_mm;
    if (!o.artikelnummer || !(price >= 0) || !L || !B || !H) continue;
    const cur = (o.waehrung || "EUR").toUpperCase();
    if (!["EUR", "CHF"].includes(cur)) throw Error("Unbekannte Währung " + cur + " bei " + o.artikelnummer);
    map.set(`${L}x${B}x${H}`, { art: o.artikelnummer, L, B, H, price, cur, group: o.produktgruppe || "" });
    if (o.preisstand && o.preisstand > stand) stand = o.preisstand;
    if (o.quelle) source = o.quelle;
    [o.mwst, o.preisbedingung, o.versand_zoll].filter(Boolean).forEach((x) => conditions.add(x));
  }
  if (!map.size) throw Error("Die Preisliste enthält keine gültigen Zeilen.");
  return { map, stand, source, conditions: [...conditions], origin };
}
let priceList = parsePrices(window.AUER_CSV || PRICE_COLUMNS.join(",") + "\nEG 0,1,1,1,0,EUR", "standard");
try {
  const own = localStorage.getItem("eurobox7-preise");
  if (own) priceList = parsePrices(own, "eigene");
} catch (e) {}

function article(g, h) {
  const [L, B] = catalog[g];
  return priceList.map.get(`${L}x${B}x${h}`) || null;
}
const fmt = (n, d = 2) => n.toLocaleString("de-CH", { minimumFractionDigits: d, maximumFractionDigits: d });
const money = (n, cur) => (cur === "EUR" ? "€ " : "CHF ") + fmt(n);
// Anzeigewährung der Kosten. Gerechnet wird immer in CHF, umgerechnet erst bei der Ausgabe.
// Die Wahl gehört zur Ansicht, nicht zum Projekt: Sie steht weder im JSON noch in der Rückgängig-Liste.
let currency = "CHF";
try {
  if (localStorage.getItem("eurobox7-waehrung") === "EUR") currency = "EUR";
} catch (e) {}
const cash = (n) => money(currency === "EUR" ? n / s.eurChf : n, currency);
const toChf = (n, cur) => (cur === "CHF" ? n : n * s.eurChf);
function fmtDate(iso) {
  const [y, mo, d] = String(iso).split("-");
  return d ? `${+d}.${+mo}.${y}` : iso || "unbekannt";
}

function costs() {
  const cs = cuts(),
    ps = panels(),
    metres = cs.reduce((n, a) => n + a[4] * a[5], 0) / 1000,
    area = ps.reduce((n, a) => n + a[2] * a[3], 0) / 1e6,
    lines = new Map(),
    missing = [];
  s.bays.forEach((b) =>
    b.hs.forEach((h) => {
      const a = article(b.g, h);
      if (!a) return missing.push(catalog[b.g].slice(0, 2).join(" × ") + " × " + h);
      const l = lines.get(a.art) || lines.set(a.art, { ...a, n: 0 }).get(a.art);
      l.n++;
    }),
  );
  const list = [...lines.values()].sort((a, b) => a.L - b.L || a.H - b.H);
  list.forEach((l) => {
    l.sum = l.n * l.price;
    l.chf = toChf(l.sum, l.cur);
  });
  const boxNet = list.reduce((n, l) => n + l.chf, 0),
    boxExtra = (boxNet * s.boxExtra) / 100,
    wood = metres * toChf(s.woodPrice, s.woodCur),
    panel = area * toChf(s.panelPrice, s.panelCur);
  return {
    list,
    missing,
    count: list.reduce((n, l) => n + l.n, 0),
    eur: list.filter((l) => l.cur === "EUR").reduce((n, l) => n + l.sum, 0),
    boxNet,
    boxExtra,
    boxes: boxNet + boxExtra,
    metres,
    area,
    wood,
    panel,
    total: boxNet + boxExtra + wood + panel,
  };
}

/* ---------- Geometrie ---------- */
function calc() {
  let x = s.p;
  let bs = s.bays.map((b) => {
    let [d, w] = catalog[b.g];
    if (b.rot) [d, w] = [w, d];
    let y = Math.max(s.foot, s.p),
      rows = [...b.hs]
        .reverse()
        .map((h) => {
          let a = { h, y, top: y + s.rh };
          // top = Leistenoberkante; die Box ragt nur um Aussenhöhe minus Nuthöhe darüber hinaus.
          y += s.rh + h - NUT.h + s.gap;
          return a;
        })
        .reverse();
    let a = { x, w, d, clear: w + 2 * s.side, rows, H: y + s.p };
    x += a.clear + s.p;
    return a;
  });
  // Die Stützen stehen neben den Boxen, die hinteren Querbalken liegen unter der untersten Leiste und
  // über der obersten Box. Die tiefste Box reicht deshalb bis an die Rückwand (plus einstellbare Luft).
  // Untergrenze nur für sehr kleine Boxen mit dicken Kanthölzern: Platz für die Tiefenverbinder.
  let D = Math.max(Math.max(...bs.map((b) => b.d)) + s.back, 2 * s.p + 20);
  return {
    bs,
    W: x,
    H: Math.max(...bs.map((b) => b.H)),
    D,
    T: D + (s.rear ? s.ply : 0),
    outer: x + (+s.left + +s.right) * s.sideply,
    N: bs.reduce((n, b) => n + b.rows.length, 0),
  };
}
function build() {
  m = calc();
  parts = [];
  let p = s.p,
    add = (id, x, y, z, w, h, d, type = "wood", extra) => {
      if (Math.min(w, h, d) > 0) parts.push({ id, x, y, z, w, h, d, type, ...extra });
    };
  [0, ...m.bs.map((b) => b.x + b.clear)].forEach((x) => {
    [0, m.D - p].forEach((z) => add("P01", x, 0, z, p, m.H, p));
    [0, m.H - p].forEach((y) => add("P03", x, y, p, p, p, m.D - 2 * p));
  });
  m.bs.forEach((b, i) => {
    [0, m.H - p].forEach((y) => [0, m.D - p].forEach((z) => add("P02." + (i + 1), b.x, y, z, b.clear, p, p)));
    b.rows.forEach((t, j) => {
      [b.x, b.x + b.clear - s.rw].forEach((x) => add("P04", x, t.y, 0, s.rw, s.rh, m.D));
      // Boxen werden immer eingeschoben erzeugt; das Ausziehen übernimmt die 3D-Engine.
      let x = b.x + s.side,
        y = t.top,
        z = 0,
        w = b.w,
        d = b.d,
        h = t.h - NUT.h,
        n = NUT.w,
        k = 5,
        box = (part) => ({ key: i + ":" + j, part, boxDepth: d });
      add("BOX", x + n, y - NUT.h, z + n, w - 2 * n, NUT.h, d - 2 * n, "box", box("base"));
      add("BOX", x, y, z, w, 8, d, "box", box("bottom"));
      add("BOX", x, y + 8, z, k, h - 8, d, "box", box("side"));
      add("BOX", x + w - k, y + 8, z, k, h - 8, d, "box", box("side"));
      add("BOX", x + k, y + 8, z, w - 2 * k, h - 8, k, "box", box("front"));
      add("BOX", x + k, y + 8, z + d - k, w - 2 * k, h - 8, k, "box", box("back"));
    });
  });
  if (s.rear) add("P05", 0, 0, m.D, m.W, m.H, s.ply, "panel");
  if (s.left) add("P06", -s.sideply, 0, 0, s.sideply, m.H, m.T, "panel");
  if (s.right) add("P07", m.W, 0, 0, s.sideply, m.H, m.T, "panel");
}
function closedParts() {
  return parts.slice();
}
// Die Box liegt nur mit der Nut auf. Eine breitere Leiste braucht deshalb mehr Seitenspiel, und das Gestell
// wird breiter. War das Spiel knapp auf die Leiste abgestimmt, geht es bei schmaleren Leisten wieder zurück.
// Ein bewusst grösser gewähltes Seitenspiel bleibt, solange die Leiste hineinpasst.
const SIDE_MIN = 2;
const tightSide = (w) => Math.max(SIDE_MIN, w - NUT.w + MIN_PLAY);
const sideFor = (w) => (s.side <= tightSide(s.rw) ? tightSide(w) : Math.max(s.side, tightSide(w)));
function setRailWidth(w) {
  s.side = sideFor(w);
  s.rw = w;
}
function engineering(w = s.rw, h = s.rh, side = s.side) {
  let L = m.D - s.p,
    F = (s.load * 9.81) / 2, // zwei Leisten tragen die Box, je halbe Last in Feldmitte
    I = (w * h ** 3) / 12,
    Z = (w * h * h) / 6,
    stress = (F * L) / 4 / Z,
    def = (F * L ** 3) / (48 * 8000 * I),
    limit = L / 300,
    allow = (16 * 0.6) / 1.3,
    gap = side + NUT.w - w, // Luft zwischen Boden und Leiste, negativ = Kollision
    play = Math.max(0, Math.min(side, gap));
  return {
    L,
    stress,
    def,
    limit,
    allow,
    gap,
    bearing: Math.min(NUT.w, w - side),
    // Box ganz zur Gegenseite verschoben
    bearingMin: Math.min(NUT.w, w - side - play),
    F,
    maxLoad: s.load * Math.min(allow / stress, limit / def),
    // Strenger Vergleich: ganze Boxlast mittig auf einer einzigen Leiste
    maxLoadOne: (s.load * Math.min(allow / stress, limit / def)) / 2,
  };
}
function railIssues(e) {
  const out = [];
  if (e.gap < 0)
    out.push(
      `Die Leiste stösst um ${-e.gap} mm an den Boxboden. Bei ${s.side} mm Seitenspiel darf sie höchstens ${s.side + NUT.w - MIN_PLAY} mm breit sein.`,
    );
  else if (e.gap < MIN_PLAY) out.push("Zwischen Leiste und Boxboden bleibt keine Luft. Leiste schmaler oder Seitenspiel grösser wählen.");
  if (e.bearingMin < MIN_BEARING)
    out.push(
      `Die Auflage in der Nut ist zu schmal: im ungünstigsten Fall ${Math.max(0, e.bearingMin)} mm statt mindestens ${MIN_BEARING} mm.`,
    );
  if (e.stress > e.allow || e.def > e.limit)
    out.push(
      `Tragfähigkeit nicht erfüllt: Zwei Leisten ${s.rw} × ${s.rh} mm tragen bis ${fmt(Math.floor(e.maxLoad * 10) / 10, 1)} kg je Box, eingestellt sind ${s.load} kg. Leiste höher wählen oder Boxgewicht senken.`,
    );
  if (s.rl - s.rw >= s.p) out.push(`Die Leistenschraube tritt aus der Stütze aus (${s.rl - s.rw} mm in ${s.p} mm Kantholz).`);
  else if (s.rl <= s.rw) out.push("Die Leistenschraube ist kürzer als die Leiste breit ist.");
  return out;
}
// Schnitt durch das linke Auflager, massstäblich
function grooveSketch() {
  const end = Math.max(62, s.side + NUT.w + 26),
    post = 16,
    q = (3.2 * 78) / (end + post),
    X = (v) => 62 + (v + post) * q,
    top = 74,
    Y = (v) => top - v * q,
    bh = Math.max(s.rh, NUT.h),
    H = Y(-bh) + 46,
    r = (x, y, w, h, c) =>
      `<rect x="${X(x)}" y="${Y(y + h)}" width="${w * q}" height="${h * q}" ${c}/>`,
    box = 'fill="#aeb8bc" stroke="#4f5a5e"',
    t = (x, y, text, a = "middle") =>
      `<text x="${x}" y="${y}" text-anchor="${a}" font-size="11" fill="currentColor">${text}</text>`,
    dimH = (a, b, y) =>
      `<path d="M${X(a)} ${y - 4}v8M${X(b)} ${y - 4}v8M${X(a)} ${y}H${X(b)}" stroke="currentColor" fill="none"/>`,
    yb = Y(-bh) + 14;
  return `<svg class="groove" viewBox="0 0 330 ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Schnitt: Box liegt mit der Nut auf der Leiste">${r(-post, -bh, post, bh + 14, 'fill="#c5a373" stroke="#7d6540"')}${r(0, -s.rh, s.rw, s.rh, 'fill="#e6cfa2" stroke="#7d6540"')}${r(s.side, 0, 3, 14, box)}${r(s.side, 0, end - s.side, 3, box)}${r(s.side + NUT.w, -NUT.h, end - s.side - NUT.w, NUT.h, box)}${dimH(s.side, s.side + NUT.w, 20)}${t(X(s.side + NUT.w / 2), 13, `Nut ${NUT.w}`)}${dimH(0, s.rw, yb)}${t(X(s.rw / 2), yb + 18, `Leiste ${s.rw}`)}<path d="M${X(end) + 6} ${Y(0)}h8m-4 0V${Y(-NUT.h)}m-4 0h8M52 ${Y(0)}h-8m4 0V${Y(-s.rh)}m-4 0h8" stroke="currentColor" fill="none"/>${t(X(end) + 3, Y(-NUT.h) + 14, `Nut ${NUT.h}`)}${t(40, Y(-s.rh / 2) + 4, s.rh, "end")}${t(X((end + s.side + NUT.w) / 2), Y(-NUT.h / 2) + 4, "Boden")}</svg>`;
}
function cuts() {
  return [
    ["P01", "Stützen", s.p, s.p, 2 * (s.bays.length + 1), m.H],
    ...m.bs.map((b, i) => ["P02." + (i + 1), "Querbalken", s.p, s.p, 4, b.clear]),
    ["P03", "Tiefenverbinder", s.p, s.p, 2 * (s.bays.length + 1), m.D - 2 * s.p],
    ["P04", "Auflageleisten", s.rw, s.rh, 2 * m.N, m.D],
  ];
}
function panels() {
  return [
    ...(s.rear ? [["P05", "Rückwand", m.W, m.H, s.ply]] : []),
    ...(s.left ? [["P06", "Links", m.T, m.H, s.sideply]] : []),
    ...(s.right ? [["P07", "Rechts", m.T, m.H, s.sideply]] : []),
  ];
}
const fields = [
  ["p", "Kantholz", 30, 100, 1, "mm"],
  ["rw", "Leistenbreite", 10, 80, 1, "mm"],
  ["rh", "Leistenhöhe", 10, 80, 1, "mm"],
  ["load", "Boxgewicht", 1, 15, 1, "kg"],
  ["gap", "Freiraum über Box", 10, 150, 1, "mm"],
  ["side", "Seitenspiel", SIDE_MIN, 70, 1, "mm"],
  ["foot", "Bodenabstand", 0, 200, 1, "mm"],
  ["back", "Luft hinter Box", 0, 100, 1, "mm"],
  ["sl", "Rahmenschraube", 40, 200, 1, "mm"],
  ["rl", "Leistenschraube", 20, 150, 1, "mm"],
];
const panelFields = [
    ["ply", "Rückwandstärke", 6, 30, 1, "mm"],
    ["sideply", "Seitenstärke", 6, 30, 1, "mm"],
  ],
  limitFields = [
    ["maxW", "Max. Breite", 100, 10000, 1, "mm"],
    ["maxH", "Max. Höhe", 100, 10000, 1, "mm"],
    ["maxD", "Max. Tiefe", 100, 10000, 1, "mm"],
  ],
  costFields = [
    ["eurChf", "Kurs 1 EUR", 0.5, 2, 0.0001, "CHF"],
    ["boxExtra", "Versand & Zoll", 0, 100, 0.5, "%"],
    ["woodPrice", "Kantholz", 0, 1000, 0.05, "CHF/m"],
    ["panelPrice", "Platten", 0, 1000, 0.05, "CHF/m²"],
    ["stock", "Rohholzlänge", 100, 10000, 1, "mm"],
    ["kerf", "Sägeschnitt", 0, 10, 0.5, "mm"],
  ];
const allFields = [...fields, ...panelFields, ...limitFields, ...costFields];
// Holz- und Plattenpreis erscheinen in der Anzeigewährung. Gespeichert bleibt der eingegebene Betrag mit
// seiner Währung, damit Umschalten nichts rundet und ein neuer Kurs eingegebene Europreise nicht verändert.
const PRICE_CUR = { woodPrice: "woodCur", panelPrice: "panelCur" };
function shownPrice(k) {
  const from = s[PRICE_CUR[k]];
  if (from === currency) return s[k];
  return +(currency === "EUR" ? s[k] / s.eurChf : s[k] * s.eurChf).toFixed(2);
}
function inputs(a) {
  return a
    .map(([k, l, min, max, step, unit]) => [k, l, min, max, step, PRICE_CUR[k] && currency === "EUR" ? unit.replace("CHF", "€") : unit, PRICE_CUR[k] ? shownPrice(k) : s[k]])
    .map(
      ([k, l, min, max, step, unit, value]) =>
        `<label class="field"><span>${l}</span><span class="num"><input type="number" data-key="${k}" min="${min}" max="${max}" step="${step}" value="${value}" inputmode="decimal"><i>${unit}</i></span></label>${["rw", "rh", "side", "load", "p", "back"].includes(k) ? `<input type="range" data-range="${k}" min="${min}" max="${max}" value="${s[k]}" aria-label="${l}">` : ""}`,
    )
    .join("");
}
function esc(x) {
  return String(x).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}
function table(head, rows) {
  return (
    "<table><tr>" +
    head.map((x) => "<th>" + esc(x) + "</th>").join("") +
    "</tr>" +
    rows.map((a) => "<tr>" + a.map((x) => "<td>" + esc(x) + "</td>").join("") + "</tr>").join("") +
    "</table>"
  );
}
function optimize() {
  let groups = {};
  cuts().forEach((a) => {
    let k = a[2] + " x " + a[3];
    (groups[k] ??= []).push(...Array(a[4]).fill(a[5]));
  });
  return Object.entries(groups).flatMap(([k, ls]) => {
    let bins = [];
    ls.sort((a, b) => b - a).forEach((l) => {
      let need = l + s.kerf;
      if (need > s.stock) {
        bins.push({ left: 0, ls: [l], bad: true });
        return;
      }
      let b = bins.find((b) => !b.bad && b.left >= need);
      if (!b) {
        b = { left: s.stock, ls: [] };
        bins.push(b);
      }
      b.left -= need;
      b.ls.push(l);
    });
    return bins.map((b, i) => [k, i + 1, b.ls.join(" + "), b.bad ? "Rohholz zu kurz" : b.left]);
  });
}
function drawing(mode = "front", woodOnly = false) {
  let W = mode === "side" ? m.T : m.outer,
    H = mode === "top" ? m.T : m.H,
    sc = Math.min(460 / W, 300 / H),
    ox = 65,
    oy = 35,
    offset = s.left ? s.sideply : 0;
  let a = closedParts()
    .filter((p) => !woodOnly || p.type !== "box")
    .filter((p) => mode !== "front" || p.id !== "P05");
  if (mode === "front") a.sort((a, b) => b.z - a.z);
  if (mode === "side") a.sort((a, b) => a.x - b.x);
  if (mode === "top") a.sort((a, b) => a.y - b.y);
  let rect = a
    .map((p) => {
      let x = mode === "side" ? p.z : p.x + offset,
        y = mode === "top" ? p.z : m.H - p.y - p.h,
        w = mode === "side" ? p.d : p.w,
        h = mode === "top" ? p.d : p.h;
      return `<rect x="${ox + x * sc}" y="${oy + y * sc}" width="${w * sc}" height="${h * sc}" fill="${p.type === "box" ? "#dce1e4" : "#e7d6ba"}" stroke="#333" stroke-width=".5"/>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 590 390"><rect width="590" height="390" fill="white"/>${rect}<g stroke="#333" fill="none"><path d="M${ox} ${oy + H * sc + 10}v15m${W * sc} -15v15M${ox} ${oy + H * sc + 20}h${W * sc}M45 ${oy}v${H * sc}"/></g><g font-family="Arial" font-size="12" fill="#111"><text x="${ox + (W * sc) / 2}" y="${oy + H * sc + 35}">${W} mm</text><text x="5" y="${oy + (H * sc) / 2}">${H}</text></g></svg>`;
}
function partDrawing(a) {
  let [id, name, w, h, n, L] = a,
    sc = Math.min(390 / L, 65 / h),
    q = Math.min(80 / w, 65 / h);
  return `<h3>${esc(id + " / " + name)} · ${n} Stk.</h3><svg viewBox="0 0 590 185" xmlns="http://www.w3.org/2000/svg"><rect width="590" height="185" fill="white"/><g fill="#eee" stroke="#222"><rect x="55" y="45" width="${L * sc}" height="${h * sc}"/><rect x="475" y="45" width="${w * q}" height="${h * q}"/></g><g stroke="#222" fill="none"><path d="M55 40V22M${55 + L * sc} 40V22M55 26H${55 + L * sc}M45 45V${45 + h * sc}M475 ${50 + h * q}V${65 + h * q}M${475 + w * q} ${50 + h * q}V${65 + h * q}M475 ${60 + h * q}H${475 + w * q}"/></g><g fill="#111" font-size="11"><text x="55" y="19">${L} mm</text><text x="5" y="45">${h}</text><text x="475" y="${75 + h * q}">${w} mm</text><text x="55" y="155">Profil ${w} x ${h} mm / Zuschnitt +/- 1 mm</text><text x="55" y="172">Bohrbild offen / keine Fertigungsfreigabe</text></g></svg>`;
}
let reportSelection = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
function applyReportSelection() {
  document.querySelectorAll("#report .page").forEach((p, i) => (p.hidden = !reportSelection.has(i)));
}
function priceNote() {
  return `Preisstand ${fmtDate(priceList.stand)}${priceList.origin === "eigene" ? " (eigene Preisliste)" : ""}. ${priceList.conditions.join(". ")}. Umrechnung 1 EUR = ${fmt(s.eurChf, 4)} CHF.`;
}
function orderRows(c) {
  return c.list.map((l) => [
    l.art,
    `${l.L} × ${l.B} × ${l.H}`,
    l.n,
    money(l.price, l.cur),
    money(l.sum, l.cur),
    cash(l.chf),
  ]);
}
function report() {
  let e = engineering(),
    cs = cuts(),
    ps = panels(),
    c = costs();
  let sections = [
    [
      "Übersicht",
      `<p>${esc(s.name)}: ${m.outer} × ${m.H} × ${m.T} mm, ${c.count} Boxen, Materialkosten ${cash(c.total)}</p>` +
        ["front", "side", "top"]
          .map((v) => "<h3>" + { front: "Front", side: "Seite", top: "Oben" }[v] + "</h3>" + drawing(v))
          .join("") +
        axon(false),
    ],
    [
      "Fertigungsentwurf",
      drawing("front", true) +
        drawing("side", true) +
        table(
          ["Spalte", "Box von oben", "Lichte Breite", "Leiste UK", "Leiste OK", "Boxboden UK", "Boxhöhe", "Artikel"],
          m.bs.flatMap((b, i) =>
            b.rows.map((t, j) => [i + 1, j + 1, b.clear, t.y, t.top, t.top - NUT.h, t.h, article(s.bays[i].g, t.h)?.art || "–"]),
          ),
        ),
    ],
    [
      "Einzelteile & Material",
      table(["Pos.", "Bauteil", "B", "H", "Stk.", "Länge"], cs) +
        table(["Pos.", "Platte", "Breite", "Höhe", "Stärke"], ps) +
        table(
          ["Kostenart", "Menge", "Betrag"],
          [
            ["AUER Eurobehälter", c.count + " Stk.", cash(c.boxNet)],
            ["Versand & Zoll Zuschlag", fmt(s.boxExtra, 1) + " %", cash(c.boxExtra)],
            ["Kantholz & Leisten", fmt(c.metres) + " m", cash(c.wood)],
            ["Platten", fmt(c.area) + " m²", cash(c.panel)],
            ["Total", "", cash(c.total)],
          ],
        ) +
        `<p>Ohne Schrauben, Verschnitt, Anker und MwSt. ${esc(priceNote())}</p>`,
    ],
    ["Zuschnittoptimierung", table(["Profil", "Stab", "Zuschnitte mm", "Rest mm"], optimize())],
    [
      "Bestellliste",
      table(
        ["Artikel", "Aussenmasse mm", "Stk.", "Einzelpreis", "Summe", "Summe " + currency],
        [...orderRows(c), ["Total", "", c.count, "", c.eur ? money(c.eur, "EUR") : "", cash(c.boxNet)]],
      ) +
        (c.missing.length
          ? `<p class="warn">Kein Preis in der Liste für: ${esc(c.missing.join(", "))}. Diese Boxen fehlen im Total.</p>`
          : "") +
        `<p>${esc(priceNote())}</p><p>Quelle: ${esc(priceList.source ? decodeURI(priceList.source) : "eigene Liste")}</p>`,
    ],
    [
      "Einzelteilzeichnungen",
      cs.map((a) => partDrawing(a)).join("") + ps.map((a) => partDrawing([a[0], a[1], a[2], a[4], 1, a[3]])).join(""),
    ],
    [
      "Prüfprotokoll",
      `<p>Spannweite ${e.L} mm; Biegung ${e.stress.toFixed(2)} / ${e.allow.toFixed(2)} N/mm²; Durchbiegung ${e.def.toFixed(2)} / ${e.limit.toFixed(2)} mm. Zulässig: ${fmt(Math.floor(e.maxLoad * 10) / 10, 1)} kg je Box, eingestellt ${s.load} kg.</p>${railIssues(e)
        .map((x) => `<p class="warn">${x}</p>`)
        .join(
          "",
        )}<p>Auflage in der Nut (${NUT.w} × ${NUT.h} mm): ${e.bearing} mm je Seite, im ungünstigsten Fall ${e.bearingMin} mm; Luft zum Boxboden ${e.gap} mm je Seite.</p><p>Modell: Zwei frei gelagerte Leisten tragen je die halbe Boxlast in Feldmitte, E=8000 N/mm². Strenger Vergleich mit der ganzen Last auf einer Leiste: ${fmt(Math.floor(e.maxLoadOne * 10) / 10, 1)} kg je Box. Keine normative Bemessung. Offene Nachweise: SPAX ETA, Bohrbilder, Rahmen, Rückwand, Betonanker, Kippsicherheit, Boxrand in der Nut und Normprüfung.</p><p>Montage: Zuschnitt ±1 mm; Leisten ab Unterkante markieren; Verbindungen und Aussteifung erst nach fachlicher Freigabe herstellen.</p>`,
    ],
    ...extraPlans(),
  ];
  return sections
    .map(
      ([t, h]) =>
        `<div class="page"><h2>${t}</h2>${h}<p class="stamp">Entwurf, nicht zur Fertigung freigegeben. Eurobox Studio ${VERSION}</p></div>`,
    )
    .join("");
}
function engineeringPanel(e) {
  const meter = (label, v, max, unit) => {
    const pct = Math.min(100, (v / max) * 100),
      ok = v <= max;
    return `<div class="meter-row"><span>${label}</span><strong>${v.toFixed(2)} <i>von ${max.toFixed(2)} ${unit}</i></strong></div><div class="meter ${ok ? "ok" : "over"}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct.toFixed(0)}"><i style="width:${pct}%"></i></div>`;
  };
  return `<div class="engineering"><div class="eng-head"><span>Auflageleiste P04 aus C16</span><b>${s.rw} × ${s.rh} mm</b></div>${grooveSketch()}<p>Auflage in der Nut ${e.bearing} mm je Seite, Luft zum Boden ${e.gap} mm je Seite. Mit der Leistenbreite wächst das Seitenspiel und damit das Gestell, zurzeit ${fmt(m.outer, 0)} mm breit.</p><svg viewBox="0 0 300 150" aria-label="Balkenmodell der Auflageleiste"><rect x="20" y="52" width="22" height="70" class="sv-wood"/><rect x="258" y="52" width="22" height="70" class="sv-wood"/><rect x="20" y="70" width="260" height="${s.rh * 0.5}" class="sv-rail"/><path d="M31 70 Q150 ${70 + Math.min(40, e.def * 10)} 269 70" fill="none" class="sv-bend" stroke-dasharray="4 3"/><path d="M150 23V64m-5 -6 5 6 5 -6M31 132H269M31 128V136M269 128V136" stroke="currentColor" fill="none"/><g fill="currentColor" font-size="11" text-anchor="middle"><text x="150" y="16">${e.F.toFixed(1)} N je Leiste</text><text x="150" y="148">${e.L} mm Spannweite</text></g></svg><p><b>Annahme:</b> Zwei Leisten tragen die Box, je halbe Last in der Mitte. Zulässig bis ${fmt(Math.floor(e.maxLoad * 10) / 10, 1)} kg je Box.</p>${meter("Biegespannung", e.stress, e.allow, "N/mm²")}${meter("Durchbiegung", e.def, e.limit, "mm")}<p><b>Strenger Vergleich:</b> Läge die ganze Last auf einer Leiste, wären es bis ${fmt(Math.floor(e.maxLoadOne * 10) / 10, 1)} kg.</p><p>Gesamtlast ${m.N * s.load} kg, Leistenlänge ${m.D} mm. Schraubenüberstand Rahmen ${s.sl - s.p} mm, Leiste ${s.rl - s.rw} mm (nur Geometrie).</p><p class="fine">C16, E = 8000 N/mm². Eigengewicht, Langzeitverformung und Verbindungsmittel sind nicht nachgewiesen.</p></div>`;
}
/* ---------- Oberfläche ---------- */

function ledger(c) {
  const rows = [
    ["Eurobehälter", `${c.count} Stk.`, c.boxNet],
    ...(s.boxExtra ? [["Versand & Zoll", fmt(s.boxExtra, 1) + " %", c.boxExtra]] : []),
    ["Kantholz & Leisten", fmt(c.metres, 1) + " m", c.wood],
    ["Platten", fmt(c.area, 2) + " m²", c.panel],
  ];
  const share = (v) => (c.total ? (v / c.total) * 100 : 0);
  return `<div class="split" aria-hidden="true">${rows.map((r, i) => `<i class="s${i}" style="width:${share(r[2])}%"></i>`).join("")}</div>
<table class="sum">${rows.map((r, i) => `<tr><th><span class="dot s${i}"></span>${r[0]}</th><td>${r[1]}</td><td>${cash(r[2])}</td></tr>`).join("")}</table>
<div class="total"><span>Materialkosten</span><div class="currency" role="group" aria-label="Währung">${[["CHF", "CHF"], ["EUR", "Euro"]].map(([k, l]) => `<button data-currency="${k}" aria-pressed="${k === currency}">${l}</button>`).join("")}</div><output id="total">${cash(c.total)}</output></div>
<p class="fine">Netto, ohne MwSt., Schrauben, Verschnitt und Anker.${c.eur ? ` Boxen ${money(c.eur, "EUR")} zu ${fmt(s.eurChf, 4)}.` : currency === "EUR" ? ` Umgerechnet zu ${fmt(s.eurChf, 4)}.` : ""}</p>
${c.missing.length ? `<p class="warn">Kein Preis für ${esc(c.missing.join(", "))}. Diese Boxen fehlen im Total.</p>` : ""}
<details class="orders"><summary>Bestellliste AUER, ${c.list.length} Artikel</summary>
<table>${c.list.map((l) => `<tr><th>${esc(l.art)}</th><td>${l.n} ×</td><td>${money(l.price, l.cur)}</td><td>${cash(l.chf)}</td></tr>`).join("")}</table></details>`;
}
function setCurrency(cur) {
  currency = cur;
  try {
    localStorage.setItem("eurobox7-waehrung", cur);
  } catch (e) {}
  const open = document.querySelector("#ledger .orders")?.open;
  $("ledger").innerHTML = ledger(costs());
  document.querySelector("#ledger .orders").open = !!open;
  $("costs").innerHTML = inputs(costFields);
  document.querySelector(`[data-currency="${cur}"]`).focus();
  $("report").innerHTML = report();
  applyReportSelection();
}
function priceInfo() {
  return `<p>Preisstand <b>${fmtDate(priceList.stand)}</b>, ${priceList.map.size} Artikel${priceList.origin === "eigene" ? ", eigene Liste" : ", AUER Packaging"}.</p>`;
}

function live() {
  build();
  let e = engineering(),
    c = costs();
  const fits = !(m.outer > s.maxW || m.H > s.maxH || m.T > s.maxD);
  $("metrics").innerHTML =
    `<span class="dims-big">${[m.outer, m.H, m.T].map((v) => fmt(v, 0)).join("<i>×</i>")}<i>mm</i></span><span class="fitnote ${fits ? "" : "bad"}">${fits ? "Passt in die Stellfläche" : "Grösser als die Stellfläche"}</span>`;
  const issues = railIssues(e);
  $("checks").innerHTML =
    engineeringPanel(e) +
    (issues.length
      ? issues.map((x) => `<p class="verdict bad">${x}</p>`).join("")
      : `<p class="verdict">Vereinfachte Teilprüfung plausibel, keine Freigabe.</p>`);
  $("ledger").innerHTML = ledger(c);
  $("priceinfo").innerHTML = priceInfo();
  $("report").innerHTML = report();
  applyReportSelection();
  if (engine)
    engine.setModel(parts, {
      W: m.W,
      H: m.H,
      T: m.T,
      outer: m.outer,
      left: s.left ? s.sideply : 0,
      right: s.right ? s.sideply : 0,
      boxInfo: (key) => {
        const [i, j] = key.split(":").map(Number),
          a = article(s.bays[i].g, s.bays[i].hs[j]);
        return a ? { art: a.art, price: money(a.price, a.cur) } : { art: "ohne Preis", price: "" };
      },
    });
}

function boxCard(b, i, h, j) {
  const a = article(b.g, h),
    n = b.hs.length;
  return `<li class="boxcard" data-box="${i}:${j}">
<div class="card-label"><b>${a ? esc(a.art) : "Kein Artikel"}</b><span>${a ? money(a.price, a.cur) : "Preis fehlt"}</span></div>
<label class="sr" for="h${i}-${j}">Höhe Box ${j + 1}</label><select id="h${i}-${j}" data-height="${i},${j}">${catalog[b.g][2].map((v) => `<option value="${v}" ${v === h ? "selected" : ""}>${v} mm</option>`).join("")}</select>
<span class="tools"><button data-move="${i},${j},-1" aria-label="Box ${j + 1} nach oben" ${j ? "" : "disabled"}>↑</button><button data-move="${i},${j},1" aria-label="Box ${j + 1} nach unten" ${j < n - 1 ? "" : "disabled"}>↓</button><button data-pull="${i},${j}" aria-label="Box ${j + 1} ausziehen" aria-pressed="${pulls.has(i + ":" + j)}">↔</button><button data-remove="${i},${j}" aria-label="Box ${j + 1} entfernen">×</button></span></li>`;
}
function render() {
  document.body.dataset.theme = s.theme;
  $("theme").value = s.theme;
  $("name").value = s.name;
  $("fields").innerHTML = inputs(fields);
  $("panels").innerHTML =
    `<div class="toggles">${["left", "right", "rear"]
      .map(
        (k, i) =>
          `<label class="check"><input type="checkbox" data-key="${k}" ${s[k] ? "checked" : ""}><span>${["Links", "Rechts", "Rückwand"][i]}</span></label>`,
      )
      .join("")}</div>` + inputs(panelFields);
  $("limits").innerHTML = inputs(limitFields);
  $("costs").innerHTML = inputs(costFields);
  $("bays").innerHTML = s.bays
    .map(
      (b, i) => `<section class="bay" aria-label="Spalte ${i + 1}">
<div class="bay-head"><h3>Spalte ${i + 1}</h3><span class="orientation" role="group" aria-label="Boxenausrichtung Spalte ${i + 1}"><button data-orient="${i},0" aria-pressed="${!b.rot}" class="${!b.rot ? "active" : ""}">Längs</button><button data-orient="${i},1" aria-pressed="${b.rot}" class="${b.rot ? "active" : ""}">Quer</button></span><button class="ghost" data-del="${i}" aria-label="Spalte ${i + 1} entfernen" ${s.bays.length > 1 ? "" : "disabled"}>×</button></div>
<label class="field"><span>Grundmass</span><select data-group="${i}">${catalog.map((a, j) => `<option value="${j}" ${j === b.g ? "selected" : ""}>${a[0]} × ${a[1]} mm</option>`).join("")}</select></label>
<ol class="stack">${b.hs.map((h, j) => boxCard(b, i, h, j)).join("")}</ol>
<button class="add" data-add="${i}">Box hinzufügen</button></section>`,
    )
    .join("");
  if (engine) engine.setInk(getComputedStyle(document.body).getPropertyValue("--ink").trim() || "#1f272b");
  live();
}

/* ---------- 3D ---------- */

const viewNames = [
  ["iso", "Isometrisch"],
  ["persp", "Perspektive"],
  ["front", "Front"],
  ["side", "Seite"],
  ["top", "Oben"],
];
$("views").innerHTML = viewNames
  .map(
    ([v, l]) =>
      `<button data-view="${v}" aria-pressed="${v === view}" class="${v === view ? "active" : ""}">${l}</button>`,
  )
  .join("");
function markView(v) {
  view = v;
  document.querySelectorAll("[data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === v);
    b.setAttribute("aria-pressed", String(b.dataset.view === v));
  });
}
function spin() {
  const on = engine?.autoRotate;
  $("spin").textContent = on ? "Rotation stoppen" : "Rotation starten";
  $("spin").setAttribute("aria-pressed", String(!!on));
}
function camera(v) {
  markView(v);
  engine?.setView(v);
  engine?.setAutoRotate(false);
  spin();
}
function togglePull(key) {
  pulls.has(key) ? pulls.delete(key) : pulls.add(key);
  engine?.setPulled(pulls);
  document
    .querySelectorAll(`[data-pull="${key.replace(":", ",")}"]`)
    .forEach((b) => b.setAttribute("aria-pressed", String(pulls.has(key))));
}
function hoverBox(key, e) {
  const tip = $("tip");
  document.querySelectorAll(".boxcard.hot").forEach((el) => el.classList.remove("hot"));
  if (!key) return (tip.hidden = true);
  document.querySelector(`.boxcard[data-box="${key}"]`)?.classList.add("hot");
  const [i, j] = key.split(":").map(Number),
    b = s.bays[i],
    h = b.hs[j],
    a = article(b.g, h),
    [L, B] = catalog[b.g];
  tip.innerHTML = `<b>${a ? esc(a.art) : "Kein Artikel"}</b><span>Spalte ${i + 1}, Box ${j + 1} von oben</span><span>${L} × ${B} × ${h} mm</span><span>${a ? money(a.price, a.cur) + " netto" : "Preis fehlt"}</span><em>${pulls.has(key) ? "Klicken zum Einschieben" : "Klicken zum Ausziehen"}</em>`;
  if (e) {
    const r = $("viewport").getBoundingClientRect();
    tip.style.left = Math.min(e.clientX - r.left + 14, r.width - 200) + "px";
    tip.style.top = Math.min(e.clientY - r.top + 14, r.height - 110) + "px";
  }
  tip.hidden = false;
}
function startEngine() {
  const host = $("viewport");
  try {
    engine = window.Engine3D?.create(host, {
      pulled: () => pulls,
      onPick: togglePull,
      onHover: hoverBox,
      onView: markView,
      onAutoRotate: spin,
    });
  } catch (e) {
    engine = null;
  }
  if (!engine) {
    host.insertAdjacentHTML(
      "beforeend",
      `<p class="nogl">Die 3D-Ansicht braucht WebGL. Zeichnungen, Kosten und Exporte funktionieren weiter.</p>`,
    );
    return;
  }
  engine.setAutoRotate(true);
}
const quads = [
  [0, 3, 2, 1],
  [1, 2, 6, 5],
  [3, 7, 6, 2],
  [4, 5, 6, 7],
  [0, 4, 7, 3],
  [0, 1, 5, 4],
];
function verts(p) {
  let { x, y, z, w, h, d } = p;
  return [
    [x, y, z],
    [x + w, y, z],
    [x + w, y + h, z],
    [x, y + h, z],
    [x, y, z + d],
    [x + w, y, z + d],
    [x + w, y + h, z + d],
    [x, y + h, z + d],
  ];
}
function dl(data, type, name) {
  let a = document.createElement("a");
  let url = URL.createObjectURL(new Blob([data], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function triangles() {
  return closedParts().flatMap((p) => {
    let v = verts(p);
    return quads.flatMap((q) => [
      [v[q[0]], v[q[1]], v[q[2]]],
      [v[q[0]], v[q[2]], v[q[3]]],
    ]);
  });
}
function stl() {
  dl(
    "solid eurobox\n" +
      triangles()
        .map(
          (t) =>
            "facet normal 0 0 0\n outer loop\n" +
            t.map((v) => "vertex " + v.join(" ")).join("\n") +
            "\n endloop\nendfacet",
        )
        .join("\n") +
      "\nendsolid",
    "model/stl",
    "eurobox.stl",
  );
}
function glb() {
  let vs = triangles()
      .flat()
      .map((v) => v.map((x) => x / 1000)),
    bin = new Float32Array(vs.flat()),
    min = [0, 1, 2].map((i) => Math.min(...vs.map((v) => v[i]))),
    max = [0, 1, 2].map((i) => Math.max(...vs.map((v) => v[i])));
  let j = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [{ buffer: 0, byteLength: bin.byteLength, target: 34962 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: vs.length, type: "VEC3", min, max }],
  };
  let raw = new TextEncoder().encode(JSON.stringify(j)),
    n = (raw.length + 3) & ~3,
    out = new Uint8Array(28 + n + bin.byteLength),
    dv = new DataView(out.buffer);
  [0x46546c67, 2, out.length, n, 0x4e4f534a].forEach((v, i) => dv.setUint32(i * 4, v, true));
  out.fill(32, 20, 20 + n);
  out.set(raw, 20);
  dv.setUint32(20 + n, bin.byteLength, true);
  dv.setUint32(24 + n, 0x004e4942, true);
  out.set(new Uint8Array(bin.buffer), 28 + n);
  dl(out, "model/gltf-binary", "eurobox.glb");
}
/* ---------- Projekt laden & Ereignisse ---------- */

function valid(v) {
  if (!v || typeof v !== "object" || !Array.isArray(v.bays) || !v.bays.length || v.bays.length > 30)
    throw Error("Ungültiges Projekt");
  v = { ...DEFAULTS_73, ...v };
  v.migrated = [];
  const refit = !v.nut && !(v.rw <= v.side + NUT.w - MIN_PLAY && v.rw - v.side >= MIN_BEARING);
  if (refit) {
    Object.assign(v, RAIL_BASE, { side: Math.max(v.side, RAIL_BASE.side) });
    v.migrated.push(MIGRATED_RAIL);
  }
  v.nut = true;
  // Bis 7.3.1 stand hinter der Box immer die Stützentiefe plus Reserve (Vorgabe 10 mm) frei.
  if (!v.flush) {
    if (v.back === 10) v.back = 0;
    v.migrated.push(MIGRATED_DEPTH);
  }
  v.flush = true;
  delete v.boxPrice; // Pauschalpreis bis 7.2, ab 7.3 durch AUER-Preisliste ersetzt
  for (let b of v.bays) {
    if (!catalog[b.g] || !Array.isArray(b.hs) || b.hs.length > 60 || !b.hs.every((h) => catalog[b.g][2].includes(h)))
      throw Error("Ungültige Boxen");
  }
  for (let [k, l, min, max] of allFields)
    if (!Number.isFinite(v[k]) || v[k] < min || v[k] > max) throw Error("Ungültiger Wert: " + l);
  if (
    typeof v.name !== "string" ||
    !["swiss", "dark", "nordic"].includes(v.theme) ||
    !["woodCur", "panelCur"].every((k) => ["CHF", "EUR"].includes(v[k])) ||
    !["left", "right", "rear"].every((k) => typeof v[k] === "boolean") ||
    !v.bays.every((b) => typeof b.rot === "boolean")
  )
    throw Error("Ungültige Projekteinstellungen");
  return v;
}
const MIGRATED_RAIL = `Leisten auf ${RAIL_BASE.rw} × ${RAIL_BASE.rh} mm umgestellt, damit die Boxen in der Nut aufliegen`;
const MIGRATED_DEPTH = "Gestelltiefe gekürzt, die Boxen reichen neu bis an die Rückwand";
function takeMigrated(v) {
  const was = v.migrated.join(". ");
  delete v.migrated;
  return was;
}
function notify(text) {
  const el = $("status");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(notify.t);
  notify.t = setTimeout(() => (el.hidden = true), Math.max(3200, text.length * 70));
}

document.addEventListener("change", (e) => {
  let d = e.target.dataset;
  if (d.key) {
    let v =
      e.target.type === "checkbox"
        ? e.target.checked
        : Math.max(+e.target.min, Math.min(+e.target.max, +e.target.value || 0));
    change(() => {
      if (d.key === "rw") setRailWidth(v);
      else s[d.key] = v;
      if (PRICE_CUR[d.key]) s[PRICE_CUR[d.key]] = currency;
    });
  }
  if (d.group !== undefined)
    change(() => {
      let b = s.bays[+d.group];
      b.g = +e.target.value;
      b.hs = b.hs.map((h) => catalog[b.g][2].reduce((a, v) => (Math.abs(v - h) < Math.abs(a - h) ? v : a)));
    });
  if (d.height)
    change(() => {
      let [i, j] = d.height.split(",").map(Number);
      s.bays[i].hs[j] = +e.target.value;
    });
  if (e.target.id === "name") change(() => (s.name = e.target.value));
  if (e.target.id === "theme") change(() => (s.theme = e.target.value));
  if (d.range) sliding = false;
});
let sliding = false;
document.addEventListener("input", (e) => {
  let k = e.target.dataset.range;
  if (!k) return;
  if (!sliding) {
    undo.push(clone(s));
    redo = [];
    sliding = true;
  }
  if (k === "rw") {
    setRailWidth(+e.target.value);
    document.querySelectorAll("[data-key=side], [data-range=side]").forEach((el) => (el.value = s.side));
  } else s[k] = +e.target.value;
  document.querySelector(`[data-key=${k}]`).value = s[k];
  live();
});

document.addEventListener("click", (e) => {
  let b = e.target.closest("button");
  if (!b || b.disabled) return;
  let d = b.dataset;
  if (d.view) return camera(d.view);
  if (d.orient) {
    let [i, v] = d.orient.split(",").map(Number);
    if (s.bays[i].rot !== Boolean(v)) change(() => (s.bays[i].rot = Boolean(v)));
    return;
  }
  if (d.del !== undefined && s.bays.length > 1) return change(() => s.bays.splice(+d.del, 1));
  if (d.add !== undefined && s.bays[+d.add].hs.length < 60)
    return change(() => s.bays[+d.add].hs.push(catalog[s.bays[+d.add].g][2][0]));
  if (d.remove)
    return change(() => {
      let [i, j] = d.remove.split(",").map(Number);
      s.bays[i].hs.splice(j, 1);
    });
  if (d.move)
    return change(() => {
      let [i, j, k] = d.move.split(",").map(Number),
        a = s.bays[i].hs,
        n = j + k;
      if (n >= 0 && n < a.length) [a[j], a[n]] = [a[n], a[j]];
    });
  if (d.currency) return setCurrency(d.currency);
  if (d.pull) return togglePull(d.pull.replace(",", ":"));
  switch (b.id) {
    case "add":
      if (s.bays.length >= 30) return;
      return change(() => s.bays.push({ g: 2, rot: false, hs: [120] }));
    case "undo":
      if (undo.length) {
        redo.push(clone(s));
        s = undo.pop();
        pulls.clear();
        render();
      }
      break;
    case "redo":
      if (redo.length) {
        undo.push(clone(s));
        s = redo.pop();
        pulls.clear();
        render();
      }
      break;
    case "save":
      try {
        localStorage.setItem("eurobox7", JSON.stringify(s));
        notify("Lokal gespeichert");
      } catch (e) {
        notify("Speichern im Browser nicht möglich. JSON exportieren.");
      }
      break;
    case "json":
      dl(JSON.stringify(s, null, 2), "application/json", "eurobox.json");
      break;
    case "load":
      $("file").click();
      break;
    case "spin":
      engine?.setAutoRotate(!engine.autoRotate);
      spin();
      break;
    case "zoomout":
      engine?.zoom(1 / 1.15);
      break;
    case "zoomin":
      engine?.zoom(1.15);
      break;
    case "full":
      if (document.fullscreenElement) document.exitFullscreen();
      else $("viewport").requestFullscreen?.();
      break;
    case "dims":
      dims = !dims;
      b.setAttribute("aria-pressed", String(dims));
      b.classList.toggle("active", dims);
      engine?.setShowDims(dims);
      break;
    case "reset":
      markView("iso");
      engine?.reset();
      break;
    case "hide":
      show = !show;
      b.textContent = show ? "Boxen ausblenden" : "Boxen anzeigen";
      b.setAttribute("aria-pressed", String(!show));
      engine?.setShowBoxes(show);
      break;
    case "plan":
      $("docs").scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
      break;
    case "pdf":
      if (!reportSelection.size) return notify("Mindestens ein Dokument für das PDF auswählen.");
      window.print();
      break;
    case "svg":
      dl(drawing("front", true), "image/svg+xml", "eurobox-front.svg");
      break;
    case "csv":
      dl(
        "\ufeff" +
          [
            ["Pos", "Bauteil", "Breite", "Hoehe", "Anzahl", "Laenge"],
            ...cuts(),
            ...panels().map((a) => [a[0], a[1], a[2], a[4], 1, a[3]]),
          ]
            .map((a) => a.join(";"))
            .join("\n"),
        "text/csv",
        "eurobox.csv",
      );
      break;
    case "orders": {
      const c = costs();
      dl(
        "\ufeff" +
          [
            [
              "Artikel",
              "Laenge_mm",
              "Breite_mm",
              "Hoehe_mm",
              "Anzahl",
              "Einzelpreis",
              "Waehrung",
              "Summe",
              "Summe_CHF",
            ],
            ...c.list.map((l) => [
              l.art,
              l.L,
              l.B,
              l.H,
              l.n,
              l.price.toFixed(2),
              l.cur,
              l.sum.toFixed(2),
              l.chf.toFixed(2),
            ]),
            ["Total", "", "", "", c.count, "", "", "", c.boxNet.toFixed(2)],
            [],
            ["Preisstand", priceList.stand],
            ["Kurs EUR/CHF", s.eurChf],
          ]
            .map((a) => a.join(";"))
            .join("\n"),
        "text/csv",
        "eurobox-bestellliste.csv",
      );
      break;
    }
    case "stl":
      stl();
      break;
    case "glb":
      glb();
      break;
    case "prices":
      $("pricefile").click();
      break;
    case "pricereset":
      try {
        localStorage.removeItem("eurobox7-preise");
      } catch (e) {}
      priceList = parsePrices(window.AUER_CSV, "standard");
      render();
      notify("AUER-Preisliste vom " + fmtDate(priceList.stand) + " aktiv");
      break;
    case "suggest": {
      let sizes = [20, 24, 30, 35, 40, 45, 50, 60, 70, 80],
        a = sizes
          .flatMap((w) => sizes.map((h) => [w, h]))
          .sort((a, b) => a[0] * a[1] - b[0] * b[1])
          .find(([w, h]) => {
            let q = engineering(w, h, sideFor(w));
            return q.stress <= q.allow && q.def <= q.limit && q.gap >= MIN_PLAY && q.bearingMin >= MIN_BEARING;
          });
      if (a)
        change(() => {
          setRailWidth(a[0]);
          s.rh = a[1];
        });
      else
        notify("Keine passende Leiste gefunden. Boxgewicht senken oder Seitenspiel verkleinern.");
      break;
    }
  }
});
$("file").onchange = async (e) => {
  try {
    let v = valid(JSON.parse(await e.target.files[0].text()));
    const migrated = takeMigrated(v);
    change(() => (s = v));
    notify("Projekt geöffnet" + (migrated ? ". " + migrated : ""));
  } catch (err) {
    notify(err.message);
  }
  $("file").value = "";
};
$("pricefile").onchange = async (e) => {
  try {
    const text = await e.target.files[0].text();
    priceList = parsePrices(text, "eigene");
    try {
      localStorage.setItem("eurobox7-preise", text);
    } catch (err) {}
    render();
    notify("Preisliste geladen: " + priceList.map.size + " Artikel, Stand " + fmtDate(priceList.stand));
  } catch (err) {
    notify(err.message);
  }
  $("pricefile").value = "";
};
try {
  let v = localStorage.getItem("eurobox7");
  if (v) {
    s = valid(JSON.parse(v));
    const migrated = takeMigrated(s);
    if (migrated) notify(migrated);
  }
} catch (e) {}
document.querySelectorAll("[data-report]").forEach(
  (el) =>
    (el.onchange = () => {
      let i = +el.dataset.report;
      el.checked ? reportSelection.add(i) : reportSelection.delete(i);
      applyReportSelection();
    }),
);
startEngine();
render();
spin();
function axon(explode) {
  let ss = closedParts().filter((p) => !explode || p.type !== "box");
  let R = Math.hypot(m.outer, m.H, m.T),
    sc = 290 / R;
  let P = ([x, y, z]) => [
    295 + (x - m.W / 2 - (z - m.T / 2)) * 0.7071 * sc,
    190 - (y - m.H / 2) * 0.8165 * sc + (x - m.W / 2 + z - m.T / 2) * 0.40825 * sc,
    (x - m.W / 2 + z - m.T / 2) * 0.57735 + (y - m.H / 2) * 0.57735,
  ];
  let fs = [];
  ss.forEach((p) => {
    let q = explode
      ? {
          ...p,
          x: p.x + (p.x + p.w / 2 - m.W / 2) * 0.3,
          y: p.y + (p.y + p.h / 2 - m.H / 2) * 0.25,
          z: p.z + (p.z + p.d / 2 - m.T / 2) * 0.35,
        }
      : p;
    let v = verts(q).map(P);
    quads.forEach((a, i) => {
      let pts = a.map((j) => v[j]);
      fs.push({
        pts,
        z: pts.reduce((n, v) => n + v[2], 0),
        fill: p.type === "box" ? "#c5cdd2" : ["#e6d2b4", "#c4a071", "#f1e4ce"][i % 3],
      });
    });
  });
  return `<svg viewBox="0 0 590 380" xmlns="http://www.w3.org/2000/svg"><rect width="590" height="380" fill="white"/>${fs
    .sort((a, b) => b.z - a.z)
    .map(
      (f) =>
        `<polygon points="${f.pts.map((v) => v.slice(0, 2).join(",")).join(" ")}" fill="${f.fill}" stroke="#555" stroke-width=".5"/>`,
    )
    .join("")}</svg>`;
}
function bayPlan(b, i) {
  let sc = Math.min(330 / (b.clear + 2 * s.p), 440 / m.H),
    x = 95,
    y = 35,
    Y = (v) => y + (m.H - v) * sc;
  let rect = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#eee" stroke="#222"/>`;
  let width = (b.clear + 2 * s.p) * sc;
  return `<h3>Spalte ${i + 1} / ${s.bays[i].rot ? "Quer" : "Längs"}</h3><svg viewBox="0 0 590 530" xmlns="http://www.w3.org/2000/svg"><rect width="590" height="530" fill="white"/>${rect(x, y, s.p * sc, m.H * sc)}${rect(x + width - s.p * sc, y, s.p * sc, m.H * sc)}${b.rows.map((t, j) => `${rect(x + s.p * sc, Y(t.top), s.rw * sc, s.rh * sc)}${rect(x + width - (s.p + s.rw) * sc, Y(t.top), s.rw * sc, s.rh * sc)}<path d="M${x + width} ${Y(t.top)}H${x + width + 15}" stroke="#333"/><text x="${x + width + 18}" y="${Y(t.top) + 3}" font-size="9">B${j + 1}</text>`).join("")}<path d="M${x} ${Y(0)}H${x + width}M${x - 15} ${y}V${Y(0)}" stroke="#222"/><text x="10" y="${y + 15}" font-size="10">H ${m.H}</text><text x="${x}" y="${Y(0) + 18}" font-size="10">Nullpunkt 0 / lichte Breite ${b.clear}</text></svg>${table(
    ["Box von oben", "Boxhöhe", "UK Leiste", "OK Leiste", "UK Boxboden", "Länge"],
    b.rows.map((t, j) => [j + 1, t.h, t.y, t.top, t.top - NUT.h, m.D]),
  )}`;
}
function extraPlans() {
  return [
    ["Montagezeichnungen je Spalte", m.bs.map(bayPlan).join("")],
    [
      "Explosionszeichnung",
      axon(true) +
        table(
          ["Position", "Bauteil", "Anzahl"],
          cuts().map((a) => [a[0], a[1], a[4]]),
        ) +
        "<p>Schematische Gruppenansicht; keine Bohrfreigabe.</p>",
    ],
    [
      "Verbindungsdetails und Verkleidung",
      `<h3>Auflage der Box in der Nut</h3><div style="max-width:420px">${grooveSketch()}</div><p>Nut am Boxboden umlaufend ${NUT.w} mm breit und ${NUT.h} mm hoch. Der Boden hängt zwischen den Leisten. Masse in mm, Schnitt am linken Auflager.</p><h3>Stumpfverbindung / SPAX</h3><svg viewBox="0 0 590 160"><rect x="40" y="20" width="65" height="125" fill="#ddd" stroke="#333"/><rect x="105" y="50" width="220" height="65" fill="#eee" stroke="#333"/><path d="M45 82H180" stroke="#333" stroke-dasharray="5 3"/><text x="340" y="80" font-size="12">Achse symbolisch</text></svg><p>Rahmen: ${s.p} × ${s.p} mm; Schraubenlänge ${s.sl} mm; nomineller Überstand ${s.sl - s.p} mm. Leiste: ${s.rw} × ${s.rh} mm; Schraubenlänge ${s.rl} mm. Bohrbild, ETA und Randabstände offen.</p>` +
        table(["Pos.", "Platte", "Breite", "Höhe", "Stärke"], panels()),
    ],
    [
      "Montageanleitung",
      "<ol><li>Offene Nachweise fachlich klären.</li><li>Bauteile nach freigegebenem Zuschnitt kennzeichnen.</li><li>Rahmen rechtwinklig ausrichten.</li><li>Leistenpositionen ab Unterkante anhand der Spaltenpläne markieren.</li><li>Verbindungen, Aussteifung und Betonanker nach freigegebener Bemessung montieren.</li><li>Boxen unbelastet einschieben: Sie liegen links und rechts mit der Nut auf den Leisten, der Boden läuft frei dazwischen.</li></ol>",
    ],
  ];
}
