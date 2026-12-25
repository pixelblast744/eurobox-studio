"use strict";
// Leistenbelastung: Zwei Leisten tragen die Box, je halbe Last in der Mitte. Dieselbe Rechnung wie engineering() in studio/app.js, mit Reglern und kurzem Ablauf.
// Werte des Beispielregals: Kantholz 44 mm, Tiefe 600 mm, Nut 15 mm, Box 400 mm breit, Holz C16.
(() => {
  const root = document.getElementById("leiste");
  if (!root) return;
  const $ = (n) => root.querySelector(`[data-l="${n}"]`);
  const E = 8000, L = 600 - 44, ZUL = (16 * 0.6) / 1.3, GRENZE = L / 300;
  const f = (n, d = 1) => n.toFixed(d);
  const rechne = (kg, b, h) => {
    const F = (kg / 2) * 9.81, Z = (b * h * h) / 6, I = (b * h ** 3) / 12;
    const sigma = (F * L) / 4 / Z, w = (F * L ** 3) / (48 * E * I);
    return { F, Z, I, sigma, w, max: kg * Math.min(ZUL / sigma, GRENZE / w) };
  };
  window.LEISTE_RECHNE = rechne;

  const kilo = (n) => f(n).replace(/\.0$/, "") + "\u00a0kg";
  let lauf = null;
  const start = { kg: 15, b: 20, h: 25 };
  const v = { ...start };
  const regler = { kg: $("kg"), b: $("b"), h: $("h") };

  function zeichne() {
    const r = rechne(v.kg, v.b, v.h);
    // Biegelinie bei Einzellast in der Mitte. Die Anzeige ist überzeichnet und gegen oben begrenzt.
    const tief = 78 * Math.tanh((r.w * 11) / 78);
    const y = (x) => {
      const t = Math.min(x, L - x) / L;
      return t < 0 ? 3 * t * tief : tief * (3 * t - 4 * t ** 3);
    };
    const xs = Array.from({ length: 41 }, (_, i) => -22 + (i * (L + 44)) / 40);
    const oben = xs.map((x) => `${f(x)} ${f(y(x))}`), unten = xs.map((x) => `${f(x)} ${f(y(x) + v.h)}`).reverse();
    $("balken").setAttribute("d", `M${oben.join("L")}L${unten.join("L")}Z`);
    const gut = r.sigma <= ZUL && r.w <= GRENZE;
    root.classList.toggle("zuviel", !gut);
    // Gewicht: Fläche wächst mit der Last
    const g = 34 + 13 * Math.sqrt(v.kg / 2);
    $("gewicht").setAttribute("d", `M${-g * 0.36} ${-g}H${g * 0.36}L${g / 2} 0H${-g / 2}Z`);
    $("last").setAttribute("transform", `translate(${L / 2} ${f(tief)})`);
    $("griff").setAttribute("cy", f(-g - 7));
    $("lasttext").textContent = kilo(v.kg / 2);
    $("lasttext").setAttribute("x", f(g / 2 + 12));
    $("lasttext").setAttribute("y", f(-g / 2 + 8));
    // Ansicht von vorne: zwei Leisten, doppelt so gross wie in der Seitenansicht
    // Die Box liegt nur mit der Nut auf: Das Seitenspiel wächst mit der Leiste, das Gestell wird breiter.
    const spiel = Math.max(2, v.b - 14), aussen = 89 + 2 * spiel;
    $("stl").setAttribute("x", f(-aussen - 16));
    $("str").setAttribute("x", f(aussen));
    for (const [n, x] of [["ql", -aussen], ["qr", aussen - v.b * 2]])
      for (const [k, val] of [["x", x], ["y", 0], ["width", v.b * 2], ["height", v.h * 2]]) $(n).setAttribute(k, f(val));
    $("mass").textContent = `${Math.round(v.b)} × ${Math.round(v.h)}`;
    $("licht").textContent = `Öffnung ${Math.round(400 + 2 * spiel)}\u00a0mm`;
    $("ganz").textContent = kilo(v.kg);
    for (const [k, el] of Object.entries(regler)) {
      el.value = v[k];
      $(k + "-wert").textContent = Math.round(v[k]) + (k === "kg" ? " kg" : " mm");
    }
    $("f1").textContent = `${kilo(v.kg)} ÷ 2 × 9.81 = ${f(r.F, 0)} N`;
    $("f2").textContent = `${f(r.sigma, 2)} N/mm²`;
    $("f3").textContent = `${f(r.w, 2)} mm`;
    const balken = (n, wert, grenze) => {
      const m = $(n);
      m.style.setProperty("--p", Math.min(1, wert / grenze / 1.5)); // Grenze liegt bei zwei Dritteln
      m.classList.toggle("over", wert > grenze);
    };
    balken("m2", r.sigma, ZUL);
    balken("m3", r.w, GRENZE);
    $("urteil").textContent = gut ? `Hält: Zwei solche Leisten tragen bis ${f(Math.floor(r.max * 10) / 10)}\u00a0kg.` : `Zu viel: Zwei solche Leisten tragen nur ${f(Math.floor(r.max * 10) / 10)}\u00a0kg.`;
    $("streng").textContent = `Läge die ganze Box auf einer einzigen Leiste, wären es ${f(Math.floor(r.max * 5) / 10)}\u00a0kg.`;
  }

  /* Ablauf: [Dauer in ms, Ziel, Text] */
  const film = [
    [1000, { kg: 5, b: 20, h: 25 }, "Eine Box mit 5 kg. Jede der beiden Leisten übernimmt die Hälfte und biegt sich kaum."],
    [2000, null],
    [3000, { kg: 15 }, "Die Box wird schwerer. Biegung und Spannung wachsen im gleichen Verhältnis."],
    [2400, null, "Auch mit 15 kg bleibt die Leiste von 20 × 25 mm unter beiden Grenzen."],
    [2600, { h: 18 }, "Jetzt wird die Leiste gut ein Viertel niedriger. Das Gewicht bleibt gleich."],
    [2400, null, "Mit 18 mm Höhe sind beide Grenzen überschritten."],
    [1800, { h: 25 }, "Zurück auf 25 mm Höhe."],
    [2600, { b: 14 }, "Nun wird sie dafür gut ein Viertel schmaler. Diesmal hält sie knapp."],
    [2200, null],
    [2800, { b: 28 }, "Eine breitere Leiste trägt mehr, aber das Gestell wird breiter: Die Box liegt nur mit ihrer Nut auf."],
    [2200, null],
    [2000, { b: 20 }, "Die Höhe zählt also mehr als die Breite. Probier es mit den Reglern aus."],
  ];
  const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const knopf = $("abspielen"), text = $("text");
  function halt(msg) {
    cancelAnimationFrame(lauf);
    lauf = null;
    knopf.textContent = "Ablauf abspielen";
    if (msg) text.textContent = msg;
  }
  function spiele() {
    // Ausgangslage sofort zeigen, damit Text und Zahlen von Anfang an zusammenpassen
    Object.assign(v, film[0][1]);
    zeichne();
    let i = 0, t0 = null, von = { ...v };
    text.textContent = film[0][2];
    knopf.textContent = "Anhalten";
    const schritt = (t) => {
      t0 ??= t;
      const [dauer, ziel] = film[i], p = Math.min(1, (t - t0) / dauer), s = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
      if (ziel) {
        for (const k in ziel) v[k] = p === 1 ? ziel[k] : von[k] + (ziel[k] - von[k]) * s;
        zeichne();
      }
      if (p === 1) {
        if (++i === film.length) return halt();
        von = { ...v };
        t0 = t;
        if (film[i][2]) text.textContent = film[i][2];
      }
      lauf = requestAnimationFrame(schritt);
    };
    lauf = requestAnimationFrame(schritt);
  }
  for (const [k, el] of Object.entries(regler))
    el.addEventListener("input", () => {
      if (lauf) for (const n in v) v[n] = Math.round(v[n]);
      halt("Verschiebe die Regler und beobachte, wie sich die Leiste verhält.");
      $("urteil").setAttribute("aria-live", "polite");
      v[k] = +el.value;
      zeichne();
    });
  knopf.addEventListener("click", () => {
    if (!lauf) return spiele();
    for (const n in v) v[n] = Math.round(v[n]);
    halt("Angehalten. Verschiebe die Regler oder spiele den Ablauf nochmals ab.");
    zeichne();
  });
  zeichne();
  root.querySelector(".lab").hidden = false;
  if (!ruhig)
    new IntersectionObserver(([e], io) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      if (!lauf) spiele();
    }, { threshold: 0.6 }).observe($("bild"));
})();
