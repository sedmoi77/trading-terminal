"""Демо-торговля Bybit (бессрочные USDT-контракты) с тем же набором функций, что у MetaTrader5.

Приватные запросы идут только на демо-адрес: ключ реального счета там не работает,
поэтому настоящими деньгами этот модуль торговать не может.
"""
import hashlib
import hmac
import json
import time
from types import SimpleNamespace as NS
from urllib.parse import urlencode

import requests

PUBLIC = "https://api.bybit.com"       # котировки (без ключа)
PRIVATE = "https://api-demo.bybit.com"  # демо-счет; не менять на реальный адрес
RECV_WINDOW = "5000"
DEFAULT_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XAUUSDT", "USOUSDT", "CLUSDT", "NATGASUSDT"]

ALIASES = {"CL": "CL нефть oil WTI", "NATGAS": "NATGAS газ gas"}  # чтобы находились поиском

_session = requests.Session()
_key = _secret = ""
_offset = 0  # разница часов сервера и компьютера, мс
_error = (1, "ok")
_instruments, _tickers, _tickers_at, _tickets = {}, {}, 0.0, {}
_orders = {}  # номер в терминале -> (orderId, symbol)
_intervals = {}


class BybitError(Exception):
    pass


def setup(real):
    """Берет константы из библиотеки MetaTrader5, чтобы app.py работал без изменений."""
    globals().update({name: getattr(real, name) for name in dir(real) if name.isupper() and name not in
                      ("PUBLIC", "PRIVATE", "RECV_WINDOW", "DEFAULT_SYMBOLS")})
    for name, interval in dict(M1="1", M5="5", M15="15", M30="30", H1="60", H4="240", D1="D", W1="W").items():
        _intervals[getattr(real, "TIMEFRAME_" + name)] = interval


def _sign(timestamp, payload):
    text = f"{timestamp}{_key}{RECV_WINDOW}{payload}"
    return hmac.new(_secret.encode(), text.encode(), hashlib.sha256).hexdigest()


def _request(method, path, params=None, private=False):
    params = params or {}
    query = urlencode(params) if method == "GET" else ""
    body = json.dumps(params, separators=(",", ":")) if method == "POST" else None
    headers = {"Content-Type": "application/json"}
    if private:
        timestamp = str(int(time.time() * 1000) + _offset)
        headers.update({"X-BAPI-API-KEY": _key, "X-BAPI-TIMESTAMP": timestamp, "X-BAPI-RECV-WINDOW": RECV_WINDOW,
                        "X-BAPI-SIGN": _sign(timestamp, body if method == "POST" else query)})
    url = (PRIVATE if private else PUBLIC) + path + (f"?{query}" if query else "")
    try:
        response = _session.request(method, url, data=body, headers=headers, timeout=10)
        data = response.json()
    except (requests.RequestException, ValueError) as error:
        raise BybitError(f"нет ответа от Bybit ({type(error).__name__}, {path})") from error
    if data.get("retCode") != 0:
        raise BybitError(f"Bybit {data.get('retCode')}: {data.get('retMsg')}")
    return data["result"]


def _number(text):
    return float(text or 0)


def _load_instruments():
    cursor = ""
    _instruments.clear()
    while True:
        result = _request("GET", "/v5/market/instruments-info",
                          {"category": "linear", "limit": 1000, **({"cursor": cursor} if cursor else {})})
        for item in result["list"]:
            if item.get("quoteCoin") != "USDT" or item.get("contractType") != "LinearPerpetual" or item.get("status") != "Trading":
                continue
            tick, lot = item["priceFilter"]["tickSize"], item["lotSizeFilter"]
            digits = len(tick.rstrip("0").split(".")[1]) if "." in tick else 0
            step = float(tick)
            _instruments[item["symbol"]] = NS(
                name=item["symbol"], kind=item.get("symbolType", ""), description=ALIASES.get(item.get("baseCoin"), item.get("baseCoin", "")), digits=digits, point=step,
                pip=step,  # 1 "пипс" на Bybit = один шаг цены
                trade_tick_size=step, trade_tick_value=step,  # объем задается в монетах
                volume_min=float(lot["minOrderQty"]), volume_step=float(lot["qtyStep"]),
                volume_max=float(lot.get("maxMktOrderQty") or lot["maxOrderQty"]), filling_mode=2)
        cursor = result.get("nextPageCursor", "")
        if not cursor:
            break


def connect(key, secret):
    """Проверяет ключ на демо-счете. Ключ хранится только в памяти."""
    global _key, _secret, _offset, _error
    _key, _secret = key, secret
    try:
        server = _request("GET", "/v5/market/time")
        _offset = int(server["timeNano"]) // 1_000_000 - int(time.time() * 1000)
        _load_instruments()
        _wallet()
        _request("GET", "/v5/position/list", {"category": "linear", "settleCoin": "USDT"}, private=True)
    except BybitError as error:
        _error = (-1, str(error))
        shutdown()
        return False
    return True


def shutdown():
    global _key, _secret, _tickers_at
    _key = _secret = ""
    _tickers_at = 0.0
    _tickers.clear()
    _tickets.clear()
    _orders.clear()


def last_error():
    return _error


def symbols_get():
    return list(_instruments.values())


def symbol_info(symbol):
    return _instruments.get(symbol)


def symbol_select(symbol, enable):
    return symbol in _instruments


def symbol_info_tick(symbol):
    global _tickers_at, _error
    if time.monotonic() - _tickers_at > 0.8:  # все котировки одним запросом
        try:
            result = _request("GET", "/v5/market/tickers", {"category": "linear"})
        except BybitError as error:
            _error = (-1, str(error))
            return None
        _tickers.clear()
        for item in result["list"]:
            if item.get("bid1Price") and item.get("ask1Price"):
                _tickers[item["symbol"]] = NS(bid=float(item["bid1Price"]), ask=float(item["ask1Price"]))
        _tickers_at = time.monotonic()
    return _tickers.get(symbol)


_history = {}


def copy_rates_from_pos(symbol, timeframe, start, count):
    old = _history.get((symbol, timeframe))
    if start == 0 and old and len(old) >= count:
        new = _load_rates(symbol, timeframe, 0, 200)
        if not new:
            return None
        if new[0]["time"] <= old[-1]["time"]:  # no gap
            old[:] = ([r for r in old if r["time"] < new[0]["time"]] + new)[-len(old):]
            return old[-count:]
    rows = _load_rates(symbol, timeframe, start, count)
    if start == 0 and rows:
        _history[(symbol, timeframe)] = rows
    return rows and rows[:]


def _load_rates(symbol, timeframe, start, count):
    """Свечи от старых к новым. Bybit отдает не больше 1000 за запрос."""
    global _error
    rows, end, need = [], None, start + count
    try:
        while len(rows) < need:
            params = {"category": "linear", "symbol": symbol, "interval": _intervals[timeframe],
                      "limit": min(1000, need - len(rows))}
            if end:
                params["end"] = end
            page = _request("GET", "/v5/market/kline", params)["list"]  # от новых к старым
            rows += page
            if len(page) < params["limit"]:
                break
            end = int(page[-1][0]) - 1
    except BybitError as error:
        _error = (-1, str(error))
        return None
    return [{"time": int(r[0]) // 1000, "open": float(r[1]), "high": float(r[2]), "low": float(r[3]),
             "close": float(r[4]), "tick_volume": float(r[5])} for r in reversed(rows[start:need])]


_cache = [None, 0.0, None]


def _wallet():
    if _cache[0] != _key or time.monotonic() - _cache[1] > 5:
        _cache[:] = _key, time.monotonic(), _request("GET", "/v5/account/wallet-balance", {"accountType": "UNIFIED"}, private=True)["list"][0]
    return _cache[2]


def account_info():
    global _error
    try:
        w = _wallet()
    except BybitError as error:
        _error = (-1, str(error))
        return None
    return NS(balance=_number(w.get("totalWalletBalance")), equity=_number(w.get("totalEquity")),
              margin=_number(w.get("totalInitialMargin")), margin_free=_number(w.get("totalAvailableBalance")),
              currency="USD", trade_mode=ACCOUNT_TRADE_MODE_DEMO)


def positions_get(ticket=None):
    """Ошибка связи поднимается наверх: пустой список означал бы, что позиций нет."""
    found, cursor = [], ""
    while True:
        result = _request("GET", "/v5/position/list", {"category": "linear", "settleCoin": "USDT", "limit": 200,
                                                       **({"cursor": cursor} if cursor else {})}, private=True)
        for item in result["list"]:
            if not _number(item.get("size")):
                continue
            index = int(item.get("positionIdx", 0))
            number = _tickets.setdefault((item["symbol"], index, item["side"]), len(_tickets) + 1)
            found.append(NS(
                ticket=number, symbol=item["symbol"], volume=float(item["size"]), position_idx=index,
                type=POSITION_TYPE_BUY if item["side"] == "Buy" else POSITION_TYPE_SELL,
                price_open=_number(item.get("avgPrice")), sl=_number(item.get("stopLoss")),
                tp=_number(item.get("takeProfit")), profit=_number(item.get("unrealisedPnl"))))
        cursor = result.get("nextPageCursor", "") if len(result["list"]) >= 200 else ""
        if not cursor:
            break
    return [p for p in found if ticket is None or p.ticket == ticket]


def orders_get():
    """Открытые лимитные ордера. Ошибка связи поднимается наверх, как в positions_get."""
    found, cursor = [], ""
    known = {order_id: number for number, (order_id, _) in _orders.items()}
    while True:
        result = _request("GET", "/v5/order/realtime", {"category": "linear", "settleCoin": "USDT", "openOnly": 0,
                                                        "limit": 50, **({"cursor": cursor} if cursor else {})}, private=True)
        for item in result["list"]:
            if item.get("orderType") != "Limit" or item.get("stopOrderType") or item.get("orderStatus") not in ("New", "PartiallyFilled"):
                continue
            number = known.get(item["orderId"]) or len(_orders) + 1
            _orders[number] = (item["orderId"], item["symbol"])
            found.append(NS(
                ticket=number, symbol=item["symbol"], volume_current=_number(item.get("leavesQty") or item.get("qty")),
                type=ORDER_TYPE_BUY_LIMIT if item["side"] == "Buy" else ORDER_TYPE_SELL_LIMIT,
                price_open=_number(item.get("price")), sl=_number(item.get("stopLoss")), tp=_number(item.get("takeProfit"))))
        cursor = result.get("nextPageCursor", "") if len(result["list"]) >= 50 else ""
        if not cursor:
            return found


def set_levels(ticket, sl, tp):
    found = next((key for key, number in list(_tickets.items()) if number == ticket), None)
    if not found:
        return {"ok": False, "error": "position not found"}
    symbol, index, _ = found
    digits = _instruments[symbol].digits
    try:
        _request("POST", "/v5/position/trading-stop", {
            "category": "linear", "symbol": symbol, "tpslMode": "Full", "positionIdx": index,
            "stopLoss": f"{sl:.{digits}f}" if sl else "0",
            "takeProfit": f"{tp:.{digits}f}" if tp else "0"}, private=True)
    except BybitError as error:
        return {"ok": False, "error": str(error)}
    return {"ok": True}


def order_send(request):
    if request["action"] == TRADE_ACTION_REMOVE:
        if request["order"] not in _orders:
            return NS(retcode=-1, comment="Ордер уже закрыт")
        order_id, symbol = _orders[request["order"]]
        try:
            _request("POST", "/v5/order/cancel", {"category": "linear", "symbol": symbol, "orderId": order_id}, private=True)
        except BybitError as error:
            return NS(retcode=-1, comment=str(error))
        return NS(retcode=TRADE_RETCODE_DONE, comment="")
    info = _instruments[request["symbol"]]
    if request["action"] == TRADE_ACTION_SLTP:
        try:
            opened = positions_get(ticket=request["position"])
            if not opened:
                return NS(retcode=-1, comment="Позиция уже закрыта")
            _request("POST", "/v5/position/trading-stop", {
                "category": "linear", "symbol": info.name, "tpslMode": "Full", "positionIdx": opened[0].position_idx,
                "stopLoss": f"{request['sl']:.{info.digits}f}" if request["sl"] else "0",
                "takeProfit": f"{request['tp']:.{info.digits}f}" if request["tp"] else "0"}, private=True)
        except BybitError as error:
            return NS(retcode=-1, comment=str(error))
        return NS(retcode=TRADE_RETCODE_DONE, comment="")
    decimals = len(f"{info.volume_step:.10f}".rstrip("0").split(".")[1])
    order = {
        "category": "linear", "symbol": info.name, "orderType": "Market",
        "side": "Buy" if request["type"] in (ORDER_TYPE_BUY, ORDER_TYPE_BUY_LIMIT) else "Sell",
        "qty": f"{request['volume']:.{decimals}f}",
    }
    if request["action"] == TRADE_ACTION_PENDING:
        order.update(orderType="Limit", price=f"{request['price']:.{info.digits}f}", timeInForce="GTC")
    try:
        if "position" in request:  # закрытие: только уменьшает позицию
            opened = positions_get(ticket=request["position"])
            if not opened:
                return NS(retcode=-1, comment="Позиция уже закрыта")
            order.update(reduceOnly=True, positionIdx=opened[0].position_idx)
        else:
            for field, name in (("sl", "stopLoss"), ("tp", "takeProfit")):
                if request[field]:
                    order[name] = f"{request[field]:.{info.digits}f}"
        _request("POST", "/v5/order/create", order, private=True)
    except BybitError as error:
        hint = ". Проверьте позиции перед повтором" if str(error).startswith("нет ответа") else ""
        return NS(retcode=-1, comment=f"{error}{hint}")
    return NS(retcode=TRADE_RETCODE_DONE, comment="")


import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path

log = logging.getLogger("terminal")
log.setLevel(logging.INFO)
_handler = RotatingFileHandler(Path(__file__).with_name("terminal.log"), maxBytes=500_000, backupCount=1, encoding="utf-8")
_handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
log.addHandler(_handler)
_logged_request = _request


def _request(method, path, params=None, private=False):
    start, error = time.perf_counter(), ""
    try:
        return _logged_request(method, path, params, private)
    except Exception as e:
        error = f"ERROR {e}"
        raise
    finally:
        ms = round((time.perf_counter() - start) * 1000)
        if error or method == "POST" or ms > 500:
            log.info("%s %s %s ms %s", method, path, ms, error)
