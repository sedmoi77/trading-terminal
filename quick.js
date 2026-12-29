// one-click trading panel and candle close countdown
document.head.insertAdjacentHTML("beforeend", `<style>
  #legend { display: none !important; }
  #quick { position: absolute; top: 10px; left: 10px; z-index: 6; display: flex; gap: 6px; padding: 6px; border-radius: 16px;
    background: #1c1c1ee8; border: 1px solid #ffffff26; box-shadow: 0 10px 30px #0007; }
  #quick button { min-width: 104px; padding: 6px 14px; border: 0; border-radius: 11px; color: #fff; line-height: 1.25; }
  #quick button small { display: block; font-size: 11px; opacity: .85; }
  #quick button b { font-size: 17px; font-variant-numeric: tabular-nums; }
  #qSell { background: #ff453a; } #qBuy { background: #30b455; }
  #qVol { width: 84px; border: 0; border-radius: 11px; background: #3a3a3c; color: #fff; text-align: center; font-weight: 700; }
</style>`);
$("chartWrap").insertAdjacentHTML("beforeend", `<div id="quick">
  <button id="qSell"><small>\u041f\u0440\u043e\u0434\u0430\u0442\u044c</small><b>-</b></button>
  <input id="qVol" type="number" min="0" title="\u041e\u0431\u044a\u0435\u043c">
  <button id="qBuy"><small>\u041a\u0443\u043f\u0438\u0442\u044c</small><b>-</b></button></div>`);
for (const type of ["pointerdown", "mousedown", "dblclick", "wheel"]) $("quick").addEventListener(type, e => e.stopPropagation());
$("qVol").oninput = () => { $("volume").value = $("qVol").value; hints(); };

let sending = false;
async function quickOrder(side) {
  if (sending || !quote || quote.name !== symbol) return;
  sending = true;
  toast("\u041e\u0442\u043f\u0440\u0430\u0432\u043b\u044f\u044e\u2026");
  try {
    const r = await pywebview.api.order(symbol, side, $("volume").value, $("sl").value, $("tp").value, "");
    toast(r.ok ? "\u041e\u0440\u0434\u0435\u0440 \u0438\u0441\u043f\u043e\u043b\u043d\u0435\u043d" : r.error);
  } finally { sending = false; }
}
$("qSell").onclick = () => quickOrder("sell");
$("qBuy").onclick = () => quickOrder("buy");

const PERIOD = { M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: 86400, W1: 604800 };
let shownTime = "";
setInterval(() => {
  const ready = !!quote && quote.name === symbol;
  $("qSell").disabled = $("qBuy").disabled = sending || !ready;
  $("qSell").querySelector("b").textContent = ready ? quote.bid.toFixed(quote.digits) : "-";
  $("qBuy").querySelector("b").textContent = ready ? quote.ask.toFixed(quote.digits) : "-";
  if (document.activeElement !== $("qVol")) $("qVol").value = $("volume").value;

  const period = PERIOD[timeframe], shift = timeframe === "W1" ? 345600 : 0;  // weeks start on Monday
  const left = Math.floor(period - ((Date.now() / 1000 - shift) % period));
  const days = Math.floor(left / 86400), two = n => String(n).padStart(2, "0");
  const text = (days ? days + "\u0434 " : "") + (left >= 3600 ? two(Math.floor(left / 3600) % 24) + ":" : "") + two(Math.floor(left / 60) % 60) + ":" + two(left % 60);
  if (text !== shownTime) candleSeries.applyOptions({ title: shownTime = text });
}, 200);
