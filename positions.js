// Карточки позиций на графике: прибыль, перетаскивание TP и SL
let openPositions = [], posDrag = null;
const posTags = new Map(), posWait = new Map(), posLines = new Map();
function posAsk(text) {
  return new Promise(done => {
    const box = document.createElement("div");
    box.className = "ask";
    box.innerHTML = '<div><b>Trading Terminal</b><p></p><nav><button>\u041e\u0442\u043c\u0435\u043d\u0430</button><button class="ok">OK</button></nav></div>';
    box.querySelector("p").textContent = text;
    const [no, yes] = box.querySelectorAll("button");
    const end = answer => { box.remove(); done(answer); };
    no.onclick = () => end(false);
    yes.onclick = () => end(true);
    box.onkeydown = e => { if (e.key === "Escape") end(false); };
    document.body.append(box);
    no.focus();
  });
}
function posLine(key, price, color) {
  let line = posLines.get(key);
  if (!line) posLines.set(key, line = candleSeries.createPriceLine({ price, color, lineWidth: 1, lineStyle: key.endsWith("open") ? LW.LineStyle.Solid : LW.LineStyle.Dashed }));
  else if (line.options().price !== price) line.applyOptions({ price });
}
const posView = p => p && { ...p, ...posWait.get(p.ticket) };
chart.applyOptions({ layout: { fontFamily: "'Segoe UI', sans-serif" } });

document.head.insertAdjacentHTML("beforeend", `<style>
  #pos { position: absolute; inset: 0; z-index: 6; pointer-events: none; overflow: hidden; }
  .tag { position: absolute; transform: translateY(-50%); display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 5px 0 12px;
    pointer-events: auto; cursor: ns-resize; touch-action: none; user-select: none; white-space: nowrap; border-radius: 14px;
    background: #2c2c2ee6; color: #fff; border: 1px solid #ffffff26; box-shadow: 0 6px 18px #0007, inset 0 1px 0 #ffffff1f;
    backdrop-filter: blur(20px) saturate(180%); font-variant-numeric: tabular-nums; }
  .tag i { width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
  .tag b { font-weight: 600; } .tag em { font-style: normal; font-weight: 600; }
  .tag .plus { color: #30d158; } .tag .minus { color: #ff6961; }
  .tag button { width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; background: #ffffff1f; font-size: 11px; }
  .tag.ghost { pointer-events: none; padding-right: 12px; border-color: var(--c); }
</style>`);

const signOf = p => p.side === "buy" ? 1 : -1;
// сколько денег даст позиция, если закрыть ее по этой цене
function result(p, price) {
  if (!quote || quote.name !== p.symbol) return "";
  const v = (price - p.open) * signOf(p) / quote.pip * quote.pip_value * p.volume;
  return `<em class="${v >= 0 ? "plus" : "minus"}">${v >= 0 ? "+" : "−"}${money(Math.abs(v))} ${currency}</em>`;
}

function tag(key, price, color, html, right) {
  let el = posTags.get(key);
  if (!el) { el = document.createElement("div"); el.dataset.key = key; $("pos").append(el); posTags.set(key, el); }
  const y = candleSeries.priceToCoordinate(price);
  el.className = key === "ghost" ? "tag ghost" : "tag";
  el.style.cssText = `--c:${color};top:${y}px;right:${right}px;${y === null ? "display:none" : ""}`;
  if (el.html !== html) el.innerHTML = el.html = html;  // не пересоздаем кнопки каждый кадр
}

function renderTags() {
  requestAnimationFrame(renderTags);
  const used = new Set(), edge = chart.priceScale("right").width() + 10;
  const put = (key, price, color, ...args) => { used.add(key); tag(key, price, color, ...args); if (key !== "ghost") posLine(key, price, color); };
  const mine = cfg.showPositions ? openPositions.filter(p => p.symbol === symbol) : [];
  mine.map(posView).forEach((p, n) => {
    const shift = edge + n * 14;
    const profit = `<em class="${p.profit >= 0 ? "plus" : "minus"}">${p.profit >= 0 ? "+" : "−"}${money(Math.abs(p.profit))} ${currency}</em>`;
    put(`${p.ticket}:open`, p.open, "#0a84ff",
      `<i></i><b>${p.side === "buy" ? "Long" : "Short"} ${p.volume}</b>${profit}${["tp", "sl"].filter(k => !p[k]).map(k => `<button data-drag="${k}">${k.toUpperCase()}</button>`).join("")}<button data-act="close" title="Закрыть позицию">✕</button>`, shift);
    for (const [kind, color] of [["tp", "#30d158"], ["sl", "#ff453a"]]) if (p[kind] && !(posDrag?.price && posDrag.p.ticket === p.ticket && posDrag.kind === kind))
      put(`${p.ticket}:${kind}`, p[kind], color,
        `<i></i><b>${kind.toUpperCase()}</b>${result(p, p[kind])}<button data-act="${kind}" title="Убрать">✕</button>`, shift + 280);
  });
  if (posDrag?.price) {
    const { p, kind, price, valid } = posDrag, color = !valid ? "#8e8e93" : kind === "tp" ? "#30d158" : "#ff453a";
    put("ghost", price, color, `<i></i><b>${kind.toUpperCase()} ${price.toFixed(precision)}</b>${valid ? result(p, price) : "здесь нельзя"}`, edge + 190);
    posDrag.line.applyOptions({ price, color });
  }
  for (const [key, line] of posLines) if (!used.has(key)) { candleSeries.removePriceLine(line); posLines.delete(key); }
  for (const [key, el] of posTags) if (!used.has(key)) { el.remove(); posTags.delete(key); }
}

async function setLevels(p, sl, tp) {
  posWait.set(p.ticket, { sl, tp });
  toast('\u041e\u0442\u043f\u0440\u0430\u0432\u043b\u044f\u044e\u2026');
  const r = await pywebview.api.modify(p.ticket, sl, tp).finally(() => posWait.delete(p.ticket));
  if (r.ok) Object.assign(openPositions.find(q => q.ticket === p.ticket) || {}, { sl, tp });
  toast(r.ok ? "SL / TP изменены" : r.error);
}

function endDrag() {
  if (posDrag?.line) candleSeries.removePriceLine(posDrag.line);
  posDrag = null;
}

$("pos").onpointerdown = async e => {
  const el = e.target.closest(".tag");
  if (!el || e.button) return;
  e.stopPropagation();
  const [ticket, kind] = el.dataset.key.split(":"), p = posView(openPositions.find(q => q.ticket === ticket));
  if (!p) return;
  const act = e.target.dataset.act;
  if (act === "close") {
    if (!await posAsk("Закрыть позицию?")) return;
    const r = await pywebview.api.close(ticket);
    return toast(r.ok ? "Позиция закрыта" : r.error);
  }
  if (act) return setLevels(p, act === "sl" ? 0 : p.sl, act === "tp" ? 0 : p.tp);
  posDrag = { p, from: e.target.dataset.drag || kind, start: e.clientY, line: candleSeries.createPriceLine({ price: p.open, lineWidth: 1, lineStyle: LW.LineStyle.Dashed }) };
};

window.addEventListener("pointermove", e => {
  if (!posDrag || posDrag.asking || Math.abs(e.clientY - posDrag.start) < 4 && !posDrag.price) return;
  const price = candleSeries.coordinateToPrice(e.clientY - $("chart").getBoundingClientRect().top);
  if (price === null) return;
  const { p, from } = posDrag, sign = signOf(p);
  // от цены входа: в сторону прибыли это TP, против позиции это SL
  const kind = from !== "open" ? from : (price - (quote ? (sign > 0 ? quote.bid : quote.ask) : p.open)) * sign > 0 ? "tp" : "sl";
  const now = quote && (sign > 0 ? quote.bid : quote.ask);
  const valid = price > 0 && (kind === "tp" ? price - now : now - price) * sign > 0;
  Object.assign(posDrag, { price: +price.toFixed(precision), kind, valid });
});

window.addEventListener("pointerup", async () => {
  if (!posDrag || posDrag.asking) return;
  const { p, kind, price, valid } = posDrag;
  if (!price) return endDrag();
  posDrag.asking = true;  // new level stays on screen while we ask
  if (!valid) return endDrag(), toast("TP и SL нельзя ставить по эту сторону от текущей цены");
  const yes = !cfg.confirmOrders || await posAsk(`Поставить ${kind.toUpperCase()} на ${price}?`);
  endDrag();
  if (yes) await setLevels(p, kind === "sl" ? price : p.sl, kind === "tp" ? price : p.tp);
});
window.addEventListener("pointercancel", endDrag);
window.addEventListener("keydown", e => { if (e.key === "Escape") endDrag(); });
renderTags();

// draw the new chart right after a click
let shownKey = "";
setInterval(async () => {
  const key = symbol + timeframe;
  if (key === shownKey || $("app").classList.contains("hidden")) return;
  shownKey = key;
  if (loaded === key) return;
  const row = [...$("watch").querySelectorAll("[data-s]")].find(el => el.dataset.s === symbol);
  const digits = row ? (row.querySelector("span").textContent.split(".")[1] || "").length : 2;
  const candles = await pywebview.api.history(symbol, timeframe);
  if (key !== symbol + timeframe || loaded === key || !candles.length) return;
  draw({ candles, indicators: [], positions: openPositions, orders: [] }, true, key, digits);
  loaded = "";  // the next full refresh adds indicators and orders
}, 50);

// bottom panel: SL, TP and profit on the right, plus total profit
document.head.insertAdjacentHTML("beforeend", `<style>
  #positions { display: flex; gap: 18px; align-items: flex-start; }
  #positions table { flex: 1; align-self: flex-start; }
  #positions th:nth-child(5), #positions td:nth-child(5) { width: 36%; }
  #total { position: sticky; top: 0; min-width: 260px; padding: 14px 20px; border-radius: 18px; background: #0008; border: 1px solid #ffffff2b; text-align: right; }
  #total small { display: block; font-size: 13px; color: #fff; }
  #total b { font-size: 34px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
</style>`);
$("positions").insertAdjacentHTML("beforeend", '<div id="total"><small>\u041e\u0431\u0449\u0430\u044f \u043f\u0440\u0438\u0431\u044b\u043b\u044c</small><b></b></div>');
function movePips(row) { if (row.cells.length === 9) row.insertBefore(row.cells[6], row.cells[4]); }
movePips($("positions").querySelector("thead tr"));
new MutationObserver(() => [...$("rows").rows].forEach(movePips)).observe($("rows"), { childList: true });
setInterval(() => {
  const sum = openPositions.reduce((all, p) => all + p.profit, 0), el = $("total").querySelector("b");
  el.textContent = `${sum >= 0 ? "+" : "\u2212"}${money(Math.abs(sum))} ${currency}`;
  el.style.color = sum >= 0 ? "#3dff8b" : "#ff5c5c";
  el.style.textShadow = `0 0 18px ${sum >= 0 ? "#3dff8b88" : "#ff5c5c88"}`;
}, 200);

// smooth wheel zoom (towards the cursor) and smooth price movement
const scaleT = chart.timeScale(), noWheel = { handleScale: { mouseWheel: false }, handleScroll: { mouseWheel: false } };
chart.applyOptions(noWheel);
let goal = null, lastFrame = 0;
function glide(now) {
  if (!goal) return;
  const range = scaleT.getVisibleLogicalRange(), k = 1 - Math.exp(-Math.min(now - lastFrame, 50) / 70);
  lastFrame = now;
  const from = range.from + (goal.from - range.from) * k, to = range.to + (goal.to - range.to) * k;
  const done = Math.abs(goal.from - from) + Math.abs(goal.to - to) < (to - from) / 2000;
  scaleT.setVisibleLogicalRange(done ? goal : { from, to });
  if (done) goal = null; else requestAnimationFrame(glide);
}
$("chartWrap").addEventListener("wheel", e => {
  e.preventDefault(); e.stopPropagation();
  const now = goal || scaleT.getVisibleLogicalRange();
  if (!now) return;
  const span = now.to - now.from, unit = e.deltaMode === 1 ? 33 : 1;
  let from, to;
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
    const move = (e.deltaX || e.deltaY) * unit * span / 1200;
    from = now.from + move; to = now.to + move;
  } else {
    const share = Math.min(1, Math.max(0, (e.clientX - $("chart").getBoundingClientRect().left) / scaleT.width()));
    const next = Math.min(12000, Math.max(10, span * Math.exp(e.deltaY * unit * 0.0016)));
    from = now.from + (span - next) * share; to = from + next;
  }
  const idle = !goal;
  goal = { from, to };
  if (idle) { lastFrame = performance.now(); requestAnimationFrame(glide); }
}, { capture: true, passive: false });
$("chartWrap").addEventListener("pointerdown", () => goal = null, true);

const setBars = candleSeries.setData.bind(candleSeries), putBar = candleSeries.update.bind(candleSeries);
let liveBar = null, aimBar = null, run = 0;
candleSeries.setData = data => {
  run++; goal = null;
  liveBar = aimBar = data.length ? { ...data[data.length - 1] } : null;
  setBars(data);
};
candleSeries.update = next => {
  const id = ++run;
  if (!liveBar || next.time !== liveBar.time) {
    if (aimBar && next.time > aimBar.time) putBar(aimBar);  // finish the previous candle
    liveBar = { ...next }; aimBar = next;
    return putBar(next);
  }
  const from = { ...liveBar }, started = performance.now();
  aimBar = next;
  (function step(now) {
    if (id !== run) return;
    const t = Math.min(1, Math.max(0, (now - started) / 600)), k = 1 - (1 - t) ** 3;
    for (const key of ["high", "low", "close"]) liveBar[key] = from[key] + (next[key] - from[key]) * k;
    putBar({ ...liveBar });
    if (t < 1) requestAnimationFrame(step);
  })(started);
};
loaded = "";

// even total card, green long and red short
document.head.insertAdjacentHTML("beforeend", `<style>
  #positions { align-items: stretch; }
  #total { position: static; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; min-width: 300px; }
  .side { display: inline-block; min-width: 92px; padding: 2px 10px; border-radius: 8px; text-align: center; font-weight: 700; text-shadow: none; }
  .side.long { background: #30d158; color: #04210c; }
  .side.short { background: #ff453a; color: #fff; }
</style>`);
new MutationObserver(() => [...$("rows").rows].forEach(row => {
  const cell = row.cells[1];
  if (cell && !cell.querySelector(".side"))
    cell.innerHTML = `<span class="side ${/\u043e\u043a\u0443\u043f\u043a/.test(cell.textContent) ? "long" : "short"}">${cell.innerHTML}</span>`;
})).observe($("rows"), { childList: true });

window.addEventListener("error", e => pywebview.api.jserror(`${e.filename.split("/").pop()}:${e.lineno} ${e.message}`));
window.addEventListener("unhandledrejection", e => pywebview.api.jserror(String(e.reason)));

chart.applyOptions({ timeScale: { minBarSpacing: 0.05 } });
