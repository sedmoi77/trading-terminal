// icons in the bottom table, click a row to open its chart
document.head.insertAdjacentHTML("beforeend", `<style>
  #rows tr[data-go] { cursor: pointer; } #rows tr[data-go]:hover { background: #ffffff14; }
  #rows td:first-child .wrap { display: flex; align-items: center; gap: 8px; }
  #rows .ico { width: 28px; height: 28px; font-size: 12px; } #rows .ico svg { width: 18px; height: 18px; }
</style>`);
function decorateRows() {
  for (const row of $("rows").rows) {
    const cell = row.cells[0];
    if (row.cells.length < 2 || cell.querySelector(".ico")) continue;
    const name = cell.textContent.trim(), base = name.replace(/USDT$/, "");
    const [color, picture] = ICONS[base] || ["#5e5ce6", esc(base.slice(0, 2))];
    row.dataset.go = name;
    cell.innerHTML = `<div class="wrap"><em class="ico" style="background:${color}">${picture}</em><var class="nm"><b>${esc(name)}</b><small>${esc(NAMES[base] || "")}</small></var></div>`;
  }
}
new MutationObserver(decorateRows).observe($("rows"), { childList: true });
$("rows").addEventListener("pointerdown", e => {
  const row = e.target.closest("tr[data-go]");
  if (!row || e.target.closest("button") || row.dataset.go === symbol) return;
  symbol = row.dataset.go;
  if (!symbols.includes(symbol)) symbols.push(symbol);
  $("title").textContent = symbol;
  $("sl").value = $("tp").value = $("price").value = "";
});

// after login open the instrument of the position with the largest volume
let openedSession = -1;
setInterval(() => {
  if (openedSession === session || !loaded || $("app").classList.contains("hidden")) return;
  openedSession = session;
  const top = [...openPositions].sort((a, b) => b.volume - a.volume)[0];
  if (!top || top.symbol === symbol) return;
  symbol = top.symbol;
  if (!symbols.includes(symbol)) symbols.push(symbol);
  $("title").textContent = symbol;
}, 100);
