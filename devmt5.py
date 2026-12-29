"""Имитация MetaTrader 5 для режима разработчика: цены выдуманы, сделки никуда не уходят."""
import math
import time
from types import SimpleNamespace as NS

SYMBOLS = {  # название: (базовая цена, знаков после точки, описание)
    "XTIUSD": (70.0, 2, "WTI oil (тест)"),
    "XBRUSD": (74.0, 2, "Brent oil (тест)"),
    "XNGUSD": (3.2, 3, "Natural gas (тест)"),
}
CONTRACT = {"XTIUSD": 1000, "XBRUSD": 1000, "XNGUSD": 10000}
START_BALANCE = 1_000.0
LEVERAGE = 100     # плечо 1:100
STOP_OUT = 0.5     # уровень маржи, при котором брокер закрывает позиции сам

_positions, _pending, _balance, _ticket, _seconds = [], [], START_BALANCE, 0, {}


def setup(real, balance=START_BALANCE):
    """Берет константы из настоящей библиотеки и сбрасывает тестовый счет."""
    global _balance, _ticket
    globals().update({name: getattr(real, name) for name in dir(real) if name.isupper() and name != "SYMBOLS"})
    for name, seconds in dict(M1=60, M5=300, M15=900, M30=1800, H1=3600, H4=14400, D1=86400, W1=604800).items():
        _seconds[getattr(real, "TIMEFRAME_" + name)] = seconds
    _positions.clear()
    _pending.clear()
    _balance, _ticket = balance, 0


def _price(symbol, moment):
    base, digits, _ = SYMBOLS[symbol]
    seed = sum(map(ord, symbol))
    waves = ((2_600_000, .07), (410_000, .035), (73_000, .016), (11_000, .007), (1_700, .003), (230, .0012), (31, .0005))
    drift = sum(size * math.sin(moment * 2 * math.pi / period + seed * n) for n, (period, size) in enumerate(waves, 1))
    return round(base * (1 + drift), digits)


def copy_rates_from_pos(symbol, timeframe, start, count):
    step, now = _seconds[timeframe], time.time()
    last = int(now // step) * step
    rates = []
    for n in range(count - 1, -1, -1):
        opened = last - (n + start) * step
        end = min(opened + step, now)
        path = [_price(symbol, opened + (end - opened) * i / 12) for i in range(13)]
        rates.append({"time": opened, "open": path[0], "high": max(path), "low": min(path), "close": path[-1],
                      "tick_volume": 200 + int(abs(math.sin(opened / step * 1.7)) * 800)})
    return rates


def symbol_info(symbol):
    if symbol not in SYMBOLS:
        return None
    point = 10 ** -SYMBOLS[symbol][1]
    return NS(name=symbol, digits=SYMBOLS[symbol][1], description=SYMBOLS[symbol][2],
              point=point, trade_tick_size=point, trade_tick_value=point * CONTRACT[symbol],
              volume_min=.01, volume_max=100.0, volume_step=.01, filling_mode=2)


def symbol_info_tick(symbol):
    if symbol not in SYMBOLS:
        return None
    price, spread = _price(symbol, time.time()), 3 * 10 ** -SYMBOLS[symbol][1]
    return NS(bid=price, ask=round(price + spread, SYMBOLS[symbol][1]))


def symbols_get():
    return [symbol_info(name) for name in SYMBOLS]


def symbol_select(symbol, enable):
    return symbol in SYMBOLS


def _profit(p):
    tick = symbol_info_tick(p.symbol)
    move = tick.bid - p.price_open if p.type == POSITION_TYPE_BUY else p.price_open - tick.ask
    return move * p.volume * CONTRACT[p.symbol]


def _remove(p):
    global _balance
    _balance += _profit(p)
    _positions.remove(p)


def _margin(symbol, volume, price):
    return price * volume * CONTRACT[symbol] / LEVERAGE


def _used_margin():
    return sum(_margin(p.symbol, p.volume, p.price_open) for p in _positions)


def _stop_out():
    """Закрывает самые убыточные позиции, пока уровень маржи ниже STOP_OUT."""
    while _positions and _balance + sum(map(_profit, _positions)) < _used_margin() * STOP_OUT:
        _remove(min(_positions, key=_profit))


def _fill_pending():
    """Исполняет лимитные ордера, до цены которых дошел рынок (проверяется раз в секунду)."""
    for o in list(_pending):
        tick, buy = symbol_info_tick(o.symbol), o.type == ORDER_TYPE_BUY_LIMIT
        if (tick.ask <= o.price_open) if buy else (tick.bid >= o.price_open):
            _pending.remove(o)
            if _margin(o.symbol, o.volume_current, o.price_open) <= account_info().margin_free:
                _positions.append(NS(ticket=o.ticket, symbol=o.symbol, volume=o.volume_current,
                                     type=POSITION_TYPE_BUY if buy else POSITION_TYPE_SELL,
                                     price_open=o.price_open, sl=o.sl, tp=o.tp, profit=0.0))


def orders_get():
    _fill_pending()
    return list(_pending)


def positions_get(ticket=None):
    _fill_pending()
    for p in list(_positions):  # срабатывание SL и TP (проверяется раз в секунду)
        tick = symbol_info_tick(p.symbol)
        buy = p.type == POSITION_TYPE_BUY
        price = tick.bid if buy else tick.ask
        stop = p.sl and (price <= p.sl if buy else price >= p.sl)
        take = p.tp and (price >= p.tp if buy else price <= p.tp)
        if stop or take:
            _remove(p)
        else:
            p.profit = _profit(p)
    _stop_out()
    return [p for p in _positions if ticket is None or p.ticket == ticket]


def account_info():
    equity = _balance + sum(_profit(p) for p in _positions)
    return NS(balance=_balance, equity=equity, margin=_used_margin(), margin_free=equity - _used_margin(), currency="USD",
              trade_mode=ACCOUNT_TRADE_MODE_DEMO)


def order_send(request):
    global _ticket
    if request["action"] == TRADE_ACTION_REMOVE:
        for o in list(_pending):
            if o.ticket == request["order"]:
                _pending.remove(o)
                return NS(retcode=TRADE_RETCODE_DONE, comment="")
        return NS(retcode=10013, comment="Ордер уже закрыт")
    if request["action"] == TRADE_ACTION_SLTP:
        for p in _positions:
            if p.ticket == request["position"]:
                p.sl, p.tp = request["sl"], request["tp"]
                return NS(retcode=TRADE_RETCODE_DONE, comment="")
        return NS(retcode=10013, comment="Позиция уже закрыта")
    if "position" in request:
        for p in list(_positions):
            if p.ticket == request["position"]:
                _remove(p)
    else:
        price, sl, tp = request["price"], request["sl"], request["tp"]
        sign = 1 if request["type"] in (ORDER_TYPE_BUY, ORDER_TYPE_BUY_LIMIT) else -1
        if (sl and (price - sl) * sign <= 0) or (tp and (tp - price) * sign <= 0):
            return NS(retcode=10016, comment="Неверные SL или TP")
        if _margin(request["symbol"], request["volume"], price) > account_info().margin_free:
            return NS(retcode=10019, comment="Недостаточно средств")
        _ticket += 1
        if request["action"] == TRADE_ACTION_PENDING:
            _pending.append(NS(ticket=_ticket, symbol=request["symbol"], volume_current=request["volume"],
                               type=request["type"], price_open=price, sl=sl, tp=tp))
            return NS(retcode=TRADE_RETCODE_DONE, comment="")
        _positions.append(NS(ticket=_ticket, symbol=request["symbol"], volume=request["volume"],
                             type=POSITION_TYPE_BUY if sign == 1 else POSITION_TYPE_BUY + 1,
                             price_open=price, sl=sl, tp=tp, profit=0.0))
    return NS(retcode=TRADE_RETCODE_DONE, comment="")


def last_error():
    return (1, "ok")


def shutdown():
    pass
