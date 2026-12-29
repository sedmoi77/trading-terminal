// icons and names in the left panel, sharper text
document.head.insertAdjacentHTML("beforeend", `<style>
  #app { grid-template: 56px 1fr 150px / 250px 1fr 210px; }
  body { text-rendering: geometricPrecision; }
  header, #side, #trade, #positions, #tf { text-shadow: none !important; }
  #watch [data-s], #catalog [data-c] { display: flex; align-items: center; justify-content: flex-start; gap: 10px; padding: 7px 8px; }
  .ico { flex: none; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 800; font-size: 14px; color: #fff; }
  .ico svg { width: 22px; height: 22px; }
  .nm { flex: 1; min-width: 0; font-style: normal; line-height: 1.25; }
  .nm b { display: block; font-size: 14px; font-weight: 700; }
  .nm small { display: block; font-size: 12px; font-weight: 500; color: #d5d9ea; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #watch [data-s] > span { font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
</style>`);
const NAMES = { XAU: "Золото", XAG: "Серебро", CL: "Нефть WTI", BZ: "Нефть Brent", NATGAS: "Природный газ",
  BTC: "Bitcoin", ETH: "Ethereum", SOL: "Solana", TSLA: "Tesla", TSM: "TSMC", INTC: "Intel", NVDA: "Nvidia",
  AAPL: "Apple", AMZN: "Amazon", MSFT: "Microsoft", GOOGL: "Alphabet", META: "Meta" };
const TYPES = { stock: "Акция", etf: "Фонд ETF", commodity: "Сырьё", forex: "Форекс" };
const glyph = (d, fill) => `<svg viewBox="0 0 24 24" fill="${fill}"><path d="${d}"/></svg>`;
const BARS3 = "M8 5h8l2 6H6zM2 13h8l2 6H0zM14 13h8l2 6H12z", DROP = "M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z";
const ICONS = {
  XAU: ["#d99a00", glyph(BARS3, "#fff")], XAG: ["#9a9aa6", glyph(BARS3, "#fff")],
  CL: ["#fff", glyph(DROP, "#111")], BZ: ["#fff", glyph(DROP, "#7a3b00")], NATGAS: ["#0a84ff", glyph(DROP, "#fff")],
  BTC: ["#f7931a", "\u20bf"], ETH: ["#627eea", glyph("M12 2l6 10-6 4-6-4zM6 14l6 4 6-4-6 8z", "#fff")],
};
function decorate(box) {
  for (const row of box.querySelectorAll("[data-s], [data-c]")) {
    if (row.querySelector(".ico")) continue;
    const symbolName = row.dataset.s || row.dataset.c, base = symbolName.replace(/USDT$/, "");
    const kind = (catalog.find(s => s.name === symbolName) || {}).kind;
    const hue = [...base].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
    const [color, picture] = ICONS[base] || [`hsl(${hue} 60% 45%)`, esc(base.slice(0, 2))];
    const label = document.createElement("var");
    label.className = "nm";
    label.innerHTML = `<b></b><small>${esc(NAMES[base] || TYPES[kind] || "Крипто")}</small>`;
    label.firstChild.textContent = symbolName;
    row.querySelector("b").replaceWith(label);
    label.insertAdjacentHTML("beforebegin", `<em class="ico" style="background:${color}">${picture}</em>`);
  }
}
for (const id of ["watch", "catalog"]) {
  new MutationObserver(() => decorate($(id))).observe($(id), { childList: true });
  decorate($(id));
}
