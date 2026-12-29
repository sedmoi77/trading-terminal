// favourites and the TradFi list in the left panel
document.head.insertAdjacentHTML("beforeend", `<style>
  #sideTabs { display: flex; gap: 4px; } #sideTabs button { flex: 1; padding: 6px 2px; } #sideTabs button.on { background: #4c6fffcc; }
  #watch, #catalog { flex: 1; min-height: 0; overflow: auto; }
  #catalog h4 { padding: 10px 8px 4px; font-size: 11px; opacity: .7; }
  #catalog div { display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; border-radius: 10px; cursor: pointer; }
  #catalog div.active { background: #ffffff24; }
  #catalog i, #star { font-style: normal; color: #ffd60a; cursor: pointer; }
  #catalog i { padding: 0 4px; font-size: 16px; } #star { padding: 2px 10px; font-size: 18px; }
</style>`);
$("watch").insertAdjacentHTML("beforebegin", '<div id="sideTabs"><button class="on" data-tab="watch">\u2605 \u0418\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435</button><button data-tab="catalog">TradFi</button></div>');
$("watch").insertAdjacentHTML("afterend", '<div id="catalog" class="hidden"></div>');
$("title").insertAdjacentHTML("afterend", '<button id="star" title="\u0418\u0437\u0431\u0440\u0430\u043d\u043d\u043e\u0435"></button>');

let favs = new Set(), catalog = [], favSession = -1, sideKey = "";
const KINDS = { commodity: "\u0421\u044b\u0440\u044c\u0451", stock: "\u0410\u043a\u0446\u0438\u0438", etf: "ETF", forex: "\u0424\u043e\u0440\u0435\u043a\u0441" };

function drawSide() {
  const text = $("find").value.trim().toUpperCase();
  const key = [symbol, text, catalog.length, ...favs].join();
  if (key === sideKey) return;
  sideKey = key;
  $("star").textContent = favs.has(symbol) ? "\u2605" : "\u2606";
  $("catalog").innerHTML = Object.entries(KINDS).map(([kind, title]) => {
    const rows = catalog.filter(s => s.kind === kind && s.name.includes(text));
    return rows.length ? `<h4>${title} (${rows.length})</h4>` + rows.map(s =>
      `<div data-c="${esc(s.name)}" class="${s.name === symbol ? "active" : ""}"><b>${esc(s.name)}</b><i>${favs.has(s.name) ? "\u2605" : "\u2606"}</i></div>`).join("") : "";
  }).join("");
}

function star(name) {
  favs.has(name) ? favs.delete(name) : favs.add(name);
  if (favs.has(name) && !symbols.includes(name)) symbols.push(name);
  if (!favs.has(name) && name !== symbol) symbols = symbols.filter(s => s !== name);
  pywebview.api.set_favorites([...favs]);
}

$("star").onclick = () => { star(symbol); drawSide(); };
$("sideTabs").onclick = e => {
  const tab = e.target.dataset.tab;
  if (!tab) return;
  for (const b of $("sideTabs").children) b.classList.toggle("on", b.dataset.tab === tab);
  $("watch").classList.toggle("hidden", tab !== "watch");
  $("catalog").classList.toggle("hidden", tab !== "catalog");
};
$("catalog").onclick = e => {
  const row = e.target.closest("[data-c]");
  if (!row) return;
  const name = row.dataset.c;
  if (e.target.tagName === "I") star(name);
  else if (name !== symbol) {
    symbols = symbols.filter(s => favs.has(s));  // drop the previous one that was only viewed
    if (!symbols.includes(name)) symbols.push(name);
    symbol = name;
    $("title").textContent = name;
    $("sl").value = $("tp").value = $("price").value = "";
  }
  drawSide();
};

setInterval(async () => {
  if ($("app").classList.contains("hidden")) return;
  if (favSession !== session) {
    favSession = session;
    favs = new Set(await pywebview.api.favorites());
    catalog = await pywebview.api.catalog();
    sideKey = "";
  }
  drawSide();
}, 300);

// the favourites tab lists only starred instruments, even the one on the chart
function hideOthers() {
  if (favSession !== session) return;
  for (const row of $("watch").querySelectorAll("[data-s]")) row.style.display = favs.has(row.dataset.s) ? "" : "none";
}
new MutationObserver(hideOthers).observe($("watch"), { childList: true });
for (const id of ["star", "catalog"]) $(id).addEventListener("click", hideOthers);
