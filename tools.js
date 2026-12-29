// Настройки графика (шестеренка) и панель рисования. Подключается из ui.html после графика.

// ---------- настройки ----------
const DEFAULTS = {
  up: "#4ee59b", down: "#ff7a90", borders: false, borderUp: "#4ee59b", borderDown: "#ff7a90",
  wicks: true, wickUp: "#4ee59b", wickDown: "#ff7a90", volume: true,
  showTitle: true, showOHLC: true, showChange: true,
  lastValue: true, priceLine: true, timeVisible: true, scaleMode: "0",
  bgType: "glass", bg: "#161a33", bg2: "#0d1020",
  vGrid: true, vGridColor: "#ffffff", vGridAlpha: 5, hGrid: true, hGridColor: "#ffffff", hGridAlpha: 7,
  cursorColor: "#9598a1", cursorStyle: "3",
  watermark: "none", watermarkColor: "#ffffff", watermarkAlpha: 10,
  textColor: "#c5cbe3", textSize: "12", lineColor: "#ffffff", lineAlpha: 15,
  navigation: "hover", top: 10, bottom: 8, right: 8,
  showPositions: true, showOrders: true, confirmOrders: true,
};
let cfg = { ...DEFAULTS }, drawings = {};

const TABS = {
  "Инструмент": [["Свечи"], ["up", "Рост", "color"], ["down", "Падение", "color"],
    ["borders", "Границы", "check"], ["borderUp", "Граница роста", "color"], ["borderDown", "Граница падения", "color"],
    ["wicks", "Фитили", "check"], ["wickUp", "Фитиль роста", "color"], ["wickDown", "Фитиль падения", "color"],
    ["volume", "Объем под графиком", "check"]],
  "Строка статуса": [["Показывать"], ["showTitle", "Название инструмента", "check"], ["showOHLC", "Цены O H L C", "check"], ["showChange", "Изменение свечи", "check"]],
  "Шкалы и линии": [["Числа и текст на графике"], ["textColor", "Цвет чисел и текста", "color"],
    ["textSize", "Размер текста", { 10: "10", 11: "11", 12: "12", 14: "14", 16: "16" }],
    ["lineColor", "Цвет границ шкал", "color", "lineAlpha"],
    ["Шкала цен"], ["scaleMode", "Тип шкалы", { 0: "Обычная", 1: "Логарифмическая", 2: "Проценты" }],
    ["lastValue", "Метка последней цены", "check"], ["priceLine", "Линия последней цены", "check"], ["timeVisible", "Время на шкале", "check"]],
  "Оформление": [["Основной стиль графика"], ["bgType", "Фон", { glass: "Стекло", solid: "Сплошной", gradient: "Градиент" }],
    ["bg", "Цвет фона", "color"], ["bg2", "Второй цвет градиента", "color"],
    ["vGrid", "Вертикальные линии сетки", "check"], ["vGridColor", "Цвет вертикальных", "color", "vGridAlpha"],
    ["hGrid", "Горизонтальные линии сетки", "check"], ["hGridColor", "Цвет горизонтальных", "color", "hGridAlpha"],
    ["cursorColor", "Линии курсора", "color"], ["cursorStyle", "Стиль курсора", { 0: "Сплошная", 1: "Точки", 2: "Пунктир", 3: "Длинный пунктир" }],
    ["watermark", "Водяной знак", { none: "Нет", symbol: "Инструмент", full: "Инструмент и таймфрейм", demo: "Демо-торговля" }],
    ["watermarkColor", "Цвет водяного знака", "color", "watermarkAlpha"],
    ["Кнопки"], ["navigation", "Навигация", { hover: "При наведении курсора", always: "Всегда", never: "Никогда" }],
    ["Поля"], ["top", "Сверху, %", "number"], ["bottom", "Снизу, %", "number"], ["right", "Справа, бары", "number"]],
  "Торговля": [["На графике"], ["showPositions", "Позиции, SL и TP", "check"], ["showOrders", "Лимитные ордера", "check"],
    ["Безопасность"], ["confirmOrders", "Спрашивать перед ордером", "check"]],
};

const save = async () => {
  const r = await pywebview.api.save_settings({ cfg, drawings, indicators: [...enabled] });
  if (!r.ok) toast(r.error);
};
const rgba = (hex, alpha) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(",")},${alpha / 100})`;
const clamp = (v, low, high) => Math.min(high, Math.max(low, Number(v) || 0));

function applySettings() {
  candleSeries.applyOptions({
    upColor: cfg.up, downColor: cfg.down, borderVisible: cfg.borders, borderUpColor: cfg.borderUp, borderDownColor: cfg.borderDown,
    wickVisible: cfg.wicks, wickUpColor: cfg.wickUp, wickDownColor: cfg.wickDown,
    lastValueVisible: cfg.lastValue, priceLineVisible: cfg.priceLine,
  });
  volumeSeries.applyOptions({ visible: cfg.volume });
  const background = cfg.bgType === "gradient" ? { type: "gradient", topColor: cfg.bg, bottomColor: cfg.bg2 }
    : { type: "solid", color: cfg.bgType === "solid" ? cfg.bg : "transparent" };
  const cursor = { color: cfg.cursorColor, style: +cfg.cursorStyle };
  chart.applyOptions({
    layout: { background, textColor: cfg.textColor, fontSize: +cfg.textSize },
    grid: {
      vertLines: { visible: cfg.vGrid, color: rgba(cfg.vGridColor, cfg.vGridAlpha) },
      horzLines: { visible: cfg.hGrid, color: rgba(cfg.hGridColor, cfg.hGridAlpha) },
    },
    crosshair: { vertLine: cursor, horzLine: cursor },
    rightPriceScale: {
      mode: +cfg.scaleMode, borderColor: rgba(cfg.lineColor, cfg.lineAlpha),
      scaleMargins: { top: clamp(cfg.top, 0, 40) / 100, bottom: clamp(cfg.bottom, 0, 40) / 100 },
    },
    timeScale: { borderColor: rgba(cfg.lineColor, cfg.lineAlpha), timeVisible: cfg.timeVisible, rightOffset: clamp(cfg.right, 0, 200) },
  });
  $("legend").style.color = cfg.textColor;
  $("title").style.visibility = cfg.showTitle ? "" : "hidden";
  $("watermark").style.color = rgba(cfg.watermarkColor, cfg.watermarkAlpha);
  $("nav").className = cfg.navigation;
  loaded = "";  // перерисовать объемы и уровни
}

// на светлом фоне светлые числа не видны (и наоборот): подбираем черный или белый текст
const light = hex => [1, 3, 5].reduce((sum, i, n) => sum + parseInt(hex.slice(i, i + 2), 16) * [.3, .59, .11][n], 0);
function readable() {
  if (Math.abs(light(cfg.bg) - light(cfg.textColor)) >= 90) return;
  const dark = light(cfg.bg) > 128;
  cfg.textColor = dark ? "#131722" : "#e8eaf2";
  cfg.lineColor = cfg.vGridColor = cfg.hGridColor = dark ? "#000000" : "#ffffff";
}

function row([key, label, type, alpha]) {
  if (!label) return `<h4>${key}</h4>`;
  let field;
  if (type === "check") return `<label><span><input type="checkbox" data-key="${key}" ${cfg[key] ? "checked" : ""}> ${label}</span></label>`;
  if (type === "color") field = `<input type="color" data-key="${key}" value="${cfg[key]}">` +
    (alpha ? `<input type="range" min="0" max="100" data-key="${alpha}" value="${cfg[alpha]}" title="Непрозрачность">` : "");
  else if (type === "number") field = `<input type="number" data-key="${key}" value="${cfg[key]}">`;
  else field = `<select data-key="${key}">${Object.entries(type).map(([v, name]) => `<option value="${v}" ${String(cfg[key]) === v ? "selected" : ""}>${name}</option>`).join("")}</select>`;
  return `<label><span>${label}</span><span>${field}</span></label>`;
}
let tab = "Оформление", before = null;
function renderDialog() {
  $("tabs").innerHTML = Object.keys(TABS).map(name => `<button data-tab="${name}" class="${name === tab ? "active" : ""}">${name}</button>`).join("");
  $("fields").innerHTML = TABS[tab].map(row).join("");
}
function closeDialog(keep) {
  if (!keep) { cfg = before; applySettings(); } else save();
  $("dialog").classList.add("hidden");
}
$("gear").onclick = () => { before = { ...cfg }; renderDialog(); $("dialog").classList.remove("hidden"); };
$("tabs").onclick = e => { if (e.target.dataset.tab) { tab = e.target.dataset.tab; renderDialog(); } };
$("fields").oninput = e => {
  const input = e.target, key = input.dataset.key;
  cfg[key] = input.type === "checkbox" ? input.checked : input.value;
  if ((key === "bg" && cfg.bgType !== "glass") || (key === "bgType" && cfg.bgType !== "glass")) readable();
  applySettings();  // результат виден сразу, "Отмена" вернет как было
};
$("ok").onclick = () => closeDialog(true);
$("cancel").onclick = $("closeDialog").onclick = () => closeDialog(false);
$("defaults").onclick = () => { cfg = { ...DEFAULTS }; applySettings(); renderDialog(); };

$("nav").onclick = e => {
  const action = e.target.dataset.nav, scale = chart.timeScale(), range = scale.getVisibleLogicalRange();
  if (!action || !range) return;
  const step = (range.to - range.from) * .2;
  if (action === "reset") { scale.resetTimeScale(); chart.priceScale("right").applyOptions({ autoScale: true }); return; }
  const [a, b] = { in: [step, -step], out: [-step, step], left: [-step, -step], right: [step, step] }[action];
  scale.setVisibleLogicalRange({ from: range.from + a, to: range.to + b });
};

window.addEventListener("pywebviewready", async () => {
  const s = await pywebview.api.load_settings();
  const old = s.colors ? { up: s.colors.up, down: s.colors.down, wickUp: s.colors.up, wickDown: s.colors.down,
    ...(s.customBackground ? { bgType: "solid", bg: s.colors.background } : {}) } : {};  // настройки прошлой версии
  cfg = { ...DEFAULTS, ...old, ...s.cfg };
  drawings = s.drawings || {};
  for (const id of s.indicators || []) enabled.add(id);
  if (cfg.bgType !== "glass") readable();
  for (const list of Object.values(drawings)) for (const d of list) if (!d.p) d.p = [d.a, d.b].filter(Boolean);
  applySettings();
  if (await pywebview.api.bybit_saved()) { showSaved(true); $("bybitBtn").click(); }  // вход без ввода ключа
});

// ---------- рисование ----------
const icon = body => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.3">${body}</svg>`;
const TOOLS = [  // [код, подсказка, значок]
  ["", "Курсор: выбрать и двигать", icon('<path d="M10 2v5M10 13v5M2 10h5M13 10h5"/>')],
  ["trend", "Линия тренда", icon('<path d="M4 16L16 4"/><circle cx="3.5" cy="16.5" r="1.5"/><circle cx="16.5" cy="3.5" r="1.5"/>')],
  ["ray", "Луч", icon('<path d="M4 16L18 2"/><circle cx="3.5" cy="16.5" r="1.5"/><circle cx="10" cy="10" r="1.5"/>')],
  ["hline", "Горизонтальный уровень", icon('<path d="M2 10h16"/><circle cx="10" cy="10" r="2"/>')],
  ["vline", "Вертикальная линия", icon('<path d="M10 2v16"/><circle cx="10" cy="10" r="2"/>')],
  ["rect", "Зона", icon('<rect x="3" y="5" width="14" height="10"/>')],
  ["fib", "Уровни Фибоначчи", icon('<path d="M2 4h16M2 8h16M2 12h16M2 16h16"/>')],
  ["xabcd", "Паттерн XABCD (5 точек)", icon('<path d="M2 16L6 4l4 9 4-8 4 11"/>')],
  ["position", "Позиция: вход, стоп, цель", icon('<rect x="3" y="3" width="14" height="6"/><rect x="3" y="11" width="14" height="6"/>')],
  ["brush", "Кисть", icon('<path d="M3 17c4 1 4-3 6-5l7-8M3 17c2-1 1-4 4-4"/>')],
  ["text", "Текст", icon('<path d="M4 4h12M10 4v13"/>')],
  ["emoji", "Смайлик", icon('<circle cx="10" cy="10" r="7.5"/><path d="M7 12q3 3 6 0M7.5 8h.1M12.5 8h.1"/>')],
  ["ruler", "Линейка", icon('<path d="M3 13L13 3l4 4L7 17zM6 10l2 2M9 7l2 2"/>')],
  ["zoom", "Увеличить участок", icon('<circle cx="9" cy="9" r="6"/><path d="M14 14l4 4M6 9h6M9 6v6"/>')],
  ["magnet", "Магнит: к ценам свечи", icon('<path d="M4 3v7a6 6 0 0012 0V3h-4v7a2 2 0 01-4 0V3z"/>')],
  ["keep", "Не выключать инструмент", icon('<path d="M4 16l1-4 8-8 3 3-8 8zM12 17h5v-4h-5z"/>')],
  ["lock", "Заблокировать рисунки", icon('<rect x="4" y="9" width="12" height="8"/><path d="M7 9V6a3 3 0 016 0v3"/>')],
  ["hide", "Скрыть рисунки", icon('<path d="M2 10q8-10 16 0-8 10-16 0z"/><circle cx="10" cy="10" r="2.5"/>')],
  ["undo", "Отменить последний рисунок", icon('<path d="M7 5L3 9l4 4M3 9h9a5 5 0 010 10"/>')],
  ["trash", "Удалить все на инструменте", icon('<path d="M4 6h12M8 6V3h4v3M5 6l1 11h8l1-11"/>')],
];
const EMOJI = ["🚀", "🔥", "⚠️", "✅", "❌", "⬆️", "⬇️", "⭐"];
const NEED = { hline: 1, vline: 1, text: 1, emoji: 1, trend: 2, ray: 2, rect: 2, fib: 2, ruler: 2, zoom: 2, position: 3, xabcd: 5 };
const flags = { magnet: false, keep: false, lock: false, hide: false };
let tool = "", points = [], mouse = null, ruler = null, selected = null, drag = null, stroke = null, emoji = EMOJI[0];

$("drawbar").innerHTML = TOOLS.map(([id, title, svg]) => `<button data-tool="${id}" title="${title}">${svg}</button>`).join("");
function setTool(name) {
  tool = name; points = []; stroke = ruler = selected = null;
  $("draw").classList.toggle("on", !!tool);
  $("emojis").classList.toggle("hidden", tool !== "emoji");
  markButtons();
}
const markButtons = () => document.querySelectorAll("[data-tool]").forEach(b =>
  b.classList.toggle("active", b.dataset.tool in flags ? flags[b.dataset.tool] : b.dataset.tool === tool));
$("drawbar").onclick = e => {
  const name = e.target.closest("[data-tool]")?.dataset.tool;
  if (name === undefined) return;
  if (name in flags) { flags[name] = !flags[name]; selected = null; markButtons(); }
  else if (name === "undo") { if (points.length) setTool(""); else if (!flags.lock) { (drawings[symbol] || []).pop(); save(); } }
  else if (name === "trash") { if (!flags.lock && confirm(`Удалить все рисунки на ${symbol}?`)) { delete drawings[symbol]; setTool(""); save(); } }
  else setTool(tool === name ? "" : name);
};
$("emojis").innerHTML = EMOJI.map(e => `<button>${e}</button>`).join("");
$("emojis").onclick = e => { if (e.target.tagName === "BUTTON") { emoji = e.target.textContent; $("emojis").classList.add("hidden"); } };

// точка рисунка хранится как время и цена, поэтому остается на месте при смене таймфрейма
const barStep = () => barTimes.length > 1 ? barTimes[barTimes.length - 1] - barTimes[barTimes.length - 2] : 60;
function toLogical(time) {
  const n = barTimes.length;
  if (time >= barTimes[n - 1]) return n - 1 + (time - barTimes[n - 1]) / barStep();
  if (time <= barTimes[0]) return (time - barTimes[0]) / barStep();
  let low = 0, high = n - 1;
  while (high - low > 1) { const mid = (low + high) >> 1; barTimes[mid] <= time ? low = mid : high = mid; }
  return low + (time - barTimes[low]) / (barTimes[high] - barTimes[low]);
}
function toTime(logical) {
  const n = barTimes.length, i = Math.floor(logical);
  if (i < 0) return barTimes[0] + logical * barStep();
  if (i >= n - 1) return barTimes[n - 1] + (logical - n + 1) * barStep();
  return barTimes[i] + (logical - i) * (barTimes[i + 1] - barTimes[i]);
}
function toX(time) {  // библиотека считает координаты только для целых номеров свечей
  const logical = toLogical(time), i = Math.floor(logical), scale = chart.timeScale();
  const a = scale.logicalToCoordinate(i), b = scale.logicalToCoordinate(i + 1);
  return a === null || b === null ? null : a + (b - a) * (logical - i);
}
function pointAt(event) {
  const box = $("draw").getBoundingClientRect(), x = event.clientX - box.left, scale = chart.timeScale();
  const i = scale.coordinateToLogical(x), at = i === null ? null : scale.logicalToCoordinate(i);
  let price = candleSeries.coordinateToPrice(event.clientY - box.top);
  if (at === null || price === null || !barTimes.length) return null;
  const width = scale.logicalToCoordinate(i + 1) - at;
  let time = toTime(i + (width ? (x - at) / width : 0));
  if (flags.magnet) {
    const near = barTimes[clamp(Math.round(toLogical(time)), 0, barTimes.length - 1)], ohlc = bars.get(near);
    if (ohlc) { time = near; price = ohlc.reduce((best, v) => Math.abs(v - price) < Math.abs(best - price) ? v : best); }
  }
  return { time, price };
}

const FIB = [0, .236, .382, .5, .618, .786, 1];
function shape(d) {
  const width = chart.timeScale().width(), height = chart.panes()[0].getHeight();
  const p = d.p.map(q => ({ x: toX(q.time), y: candleSeries.priceToCoordinate(q.price), price: q.price, time: q.time }));
  if (p.some(q => q.x === null || q.y === null)) return "";
  const [a, b = a, c = b] = p, thick = d.width || 1.5, dash = d.dash ? `stroke-dasharray="${d.dash}"` : "";
  // широкая прозрачная обводка, чтобы по тонкой линии было легко попасть мышью
  const line = (x1, y1, x2, y2, tint = "#ffd166") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="10"/>` +
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${d.color || tint}" stroke-width="${thick}" ${dash}/>`;
  const label = (x, y, text, tint = cfg.textColor, size = 11) => `<text x="${x}" y="${y}" fill="${tint}" font-size="${size}">${esc(text)}</text>`;
  const box = (x1, y1, x2, y2, tint) => `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" ` +
    `fill="${rgba(d.fill || tint, d.fillAlpha ?? 20)}" stroke="${d.color || tint}" stroke-width="${thick}" ${dash}/>`;
  const path = q => ["transparent", d.color || "#ffd166"].map((tint, i) =>
    `<polyline points="${q.map(v => `${v.x},${v.y}`).join(" ")}" fill="none" stroke="${tint}" stroke-width="${i ? thick : 10}" ${i ? dash : ""}/>`).join("");
  const caption = (x, y) => d.text ? `<text x="${x}" y="${y}" fill="${d.textColor || cfg.textColor}" font-size="13" text-anchor="middle">${esc(d.text)}</text>` : "";
  if (d.type === "hline") return line(0, a.y, width, a.y) + label(4, a.y - 4, a.price.toFixed(precision), d.color || cfg.textColor) + caption(width / 2, a.y - 6);
  if (d.type === "vline") return line(a.x, 0, a.x, height) + caption(a.x, 14);
  if (d.type === "text" || d.type === "emoji") return label(a.x, a.y, d.text, d.textColor || cfg.textColor, d.type === "emoji" ? 22 : 14);
  if (d.type === "brush") return path(p);
  if (d.type === "xabcd") return path(p) + p.map((q, i) => label(q.x - 3, q.y - 6, "XABCD"[i])).join("");
  if (p.length < 2) return "";
  if (d.type === "trend") return line(a.x, a.y, b.x, b.y) + caption((a.x + b.x) / 2, (a.y + b.y) / 2 - 8);
  if (d.type === "ray") { const k = a.x === b.x && a.y === b.y ? 0 : 5000 / Math.hypot(b.x - a.x, b.y - a.y); return line(a.x, a.y, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k) + caption((a.x + b.x) / 2, (a.y + b.y) / 2 - 8); }
  if (d.type === "rect" || d.type === "zoom") return box(a.x, a.y, b.x, b.y, "#8ea2ff") + caption((a.x + b.x) / 2, (a.y + b.y) / 2 + 4);
  if (d.type === "fib") return FIB.map(level => {
    const price = b.price + (a.price - b.price) * level, y = candleSeries.priceToCoordinate(price);
    return line(Math.min(a.x, b.x), y, Math.max(a.x, b.x), y, "#c792ff") + label(Math.max(a.x, b.x) + 4, y + 4, `${level} (${price.toFixed(precision)})`, "#c792ff");
  }).join("");
  if (d.type === "ruler") {
    const change = b.price - a.price, tint = change >= 0 ? "#4ee59b" : "#ff7a90";
    return box(a.x, a.y, b.x, b.y, tint) + label(b.x + 6, b.y, `${change.toFixed(precision)} (${(change / a.price * 100).toFixed(2)}%), свечей: ${Math.round(toLogical(b.time) - toLogical(a.time))}`);
  }
  // position: a = вход, b = стоп, c = цель
  const right = Math.max(b.x, c.x, a.x + 80), risk = Math.abs(a.price - b.price);
  return box(a.x, a.y, right, b.y, "#ff7a90") + (p.length > 2 ? box(a.x, a.y, right, c.y, "#4ee59b") +
    label(a.x + 4, a.y - 4, `${c.price > a.price ? "Лонг" : "Шорт"}, риск/прибыль 1:${risk ? (Math.abs(c.price - a.price) / risk).toFixed(2) : "—"}`) : "");
}

// какие точки рисунка меняет каждый маркер: [x, y, номер точки по времени, номер точки по цене]
function handles(d) {
  if (d.locked || d.type === "brush") return [];
  const x = d.p.map(q => toX(q.time)), y = d.p.map(q => candleSeries.priceToCoordinate(q.price));
  if (d.type !== "rect") return d.p.map((q, i) => [x[i], d.type === "vline" ? chart.panes()[0].getHeight() / 2 : y[i], i, d.type === "vline" ? null : i]);
  const mx = (x[0] + x[1]) / 2, my = (y[0] + y[1]) / 2;
  return [[x[0], y[0], 0, 0], [x[1], y[1], 1, 1], [x[0], y[1], 0, 1], [x[1], y[0], 1, 0],
    [x[0], my, 0, null], [x[1], my, 1, null], [mx, y[0], null, 0], [mx, y[1], null, 1]];
}
const marks = d => handles(d).map(([x, y], i) => `<circle data-h="${i}" cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#2962ff" stroke-width="2"/>`).join("");

// панель свойств выбранного объекта
let shown = null;
function showBar() {
  const d = !tool && !flags.lock && !flags.hide && (drawings[symbol] || []).includes(selected) ? selected : null;
  if (d === shown) return;
  shown = d;
  $("objbar").classList.toggle("hidden", !d);
  if (!d) return;
  const written = d.type === "text" || d.type === "emoji";
  const color = { rect: "#8ea2ff", fib: "#c792ff" }[d.type] || "#ffd166";
  for (const [key, value] of Object.entries({ color: d.color || color, fill: d.fill || "#8ea2ff", fillAlpha: d.fillAlpha ?? 20,
    textColor: d.textColor || "#ffffff", width: d.width || 1.5, dash: d.dash || "" }))
    $("objbar").querySelector(`[data-prop=${key}]`).value = value;
  $("objbar").querySelectorAll("[data-for]").forEach(el => el.classList.toggle("hidden",
    el.dataset.for === "line" ? written : !["rect", "position"].includes(d.type)));
  $("objLock").textContent = d.locked ? "🔒" : "🔓";
}
$("objbar").oninput = e => {
  const key = e.target.dataset.prop;
  if (key) selected[key] = ["width", "fillAlpha"].includes(key) ? +e.target.value : e.target.value;
};
$("objbar").onchange = () => save();
function remove() {
  if (!selected || selected.locked || flags.lock) return;
  drawings[symbol] = drawings[symbol].filter(d => d !== selected); selected = null; save();
}
$("objText").onclick = () => {
  const text = prompt("Текст объекта", selected.text || "");
  if (text !== null) { selected.text = text; save(); }
};
$("objClone").onclick = () => {
  const shift = barStep() * 5;
  const copy = { ...selected, locked: false, p: selected.p.map(q => ({ time: q.time + shift, price: q.price })) };
  drawings[symbol].push(copy); selected = copy; save();
};
$("objLock").onclick = () => { selected.locked = !selected.locked; shown = null; save(); };
$("objDelete").onclick = remove;

let drawn = "";
(function paint() {
  requestAnimationFrame(paint);
  const svg = $("draw");
  $("watermark").textContent = { symbol, full: `${symbol} · ${timeframe}`, demo: "ДЕМО-ТОРГОВЛЯ" }[cfg.watermark] || "";
  if (!symbol || !barTimes.length || loaded !== symbol + timeframe) { svg.innerHTML = drawn = ""; return; }
  svg.setAttribute("width", chart.timeScale().width());
  svg.setAttribute("height", chart.panes()[0].getHeight());
  let html = flags.hide ? "" : (drawings[symbol] || []).map((d, i) => `<g data-n="${i}" class="${!tool && !flags.lock ? "grab" : ""}">${shape(d)}${d === selected && !tool && !flags.lock ? marks(d) : ""}</g>`).join("");
  showBar();
  if (stroke) html += shape(stroke);
  else if (points.length && mouse) {
    const p = [...points, mouse];
    html += shape({ type: tool === "xabcd" || (tool === "position" && p.length < 2) ? "brush" : tool, p });
  }
  if (ruler) html += shape(ruler);
  if (html !== drawn) svg.innerHTML = drawn = html;
})();

function finish(d) {
  (drawings[symbol] ||= []).push(d);
  flags.hide = false;
  save();
  if (flags.keep) { points = []; stroke = null; markButtons(); } else setTool("");
}
$("draw").onpointerdown = e => {
  const at = pointAt(e);
  if (!at) return;
  if (!tool) {  // курсор: берем рисунок и двигаем
    const n = e.target.closest("[data-n]")?.dataset.n;
    if (n === undefined || flags.lock) return;
    selected = drawings[symbol][n];
    if (selected.locked) return;
    const h = e.target.dataset.h;
    drag = { from: at, p: selected.p.map(q => ({ ...q })), handle: h === undefined ? null : handles(selected)[h] };
    return;
  }
  if (tool === "brush") { stroke = { type: "brush", p: [at] }; return; }
  if (tool === "ruler" && ruler) { ruler = null; return; }
  if (tool === "text") { const text = prompt("Текст на графике"); if (text) finish({ type: "text", p: [at], text }); return; }
  if (tool === "emoji") return finish({ type: "emoji", p: [at], text: emoji });
  points.push(at); mouse = at;
  if (points.length < NEED[tool]) return;
  if (tool === "ruler") { ruler = { type: "ruler", p: points }; points = []; return; }
  if (tool === "zoom") {
    const [from, to] = points.map(q => toLogical(q.time)).sort((x, y) => x - y);
    if (to - from >= 2) chart.timeScale().setVisibleLogicalRange({ from, to });
    return setTool("");
  }
  finish({ type: tool, p: points });
};
window.addEventListener("pointermove", e => {
  if (!tool && !drag) return;
  const at = pointAt(e);
  if (!at) return;
  mouse = at;
  if (stroke && e.buttons) stroke.p.push(at);
  if (drag?.handle) {  // тянем за маркер: меняется только своя точка
    const [, , byTime, byPrice] = drag.handle;
    if (byTime !== null) selected.p[byTime].time = at.time;
    if (byPrice !== null) selected.p[byPrice].price = at.price;
  } else if (drag) selected.p = drag.p.map(q => ({ time: q.time + at.time - drag.from.time, price: q.price + at.price - drag.from.price }));
});
window.addEventListener("pointerup", () => {
  if (drag) { drag = null; save(); }
  if (stroke) finish(stroke);
});
$("chart").addEventListener("pointerdown", () => selected = null);
document.addEventListener("keydown", e => {
  if (e.key === "Escape") { if (!$("dialog").classList.contains("hidden")) closeDialog(false); else setTool(""); }
  if (e.key === "Delete" && e.target.tagName !== "INPUT") remove();
});
markButtons();
