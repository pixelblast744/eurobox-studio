"use strict";
// Umschalter CHF / Euro im Kostenbeispiel. Beide Beträge stehen im HTML als data-chf und data-eur.
(() => {
  const group = document.querySelector("#summe .cur");
  if (!group) return;
  const buttons = group.querySelectorAll("button");
  group.hidden = false;
  group.addEventListener("click", (e) => {
    const cur = e.target.closest("button")?.dataset.cur;
    if (!cur) return;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cur === cur)));
    document.querySelectorAll("[data-chf][data-eur]").forEach((el) => (el.textContent = el.dataset[cur]));
  });
})();
