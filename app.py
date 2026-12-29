"""Торговый терминал: MetaTrader 5 или демо-счет Bybit (только Windows)."""
import json
import math
import sys
import threading
from pathlib import Path

import MetaTrader5 as mt5
import numpy as np
import pandas as pd
import webview

import bybit
import devmt5
import keystore

REAL_MT5 = mt5

# Защита: пока False, ордера и закрытие позиций работают только на демо-счете.
ALLOW_REAL_TRADING = False

MAGIC = 260001
TIMEFRAMES = {
    "M1": mt5.TIMEFRAME_M1, "M5": mt5.TIMEFRAME_M5, "M15": mt5.TIMEFRAME_M15,
    "M30": mt5.TIMEFRAME_M30, "H1": mt5.TIMEFRAME_H1, "H4": mt5.TIMEFRAME_H4, "D1": mt5.TIMEFRAME_D1, "W1": mt5.TIMEFRAME_W1,
}
# Нефть и газ: у разных брокеров разные названия, берем все, что найдется
ENERGY = ["XTIUSD", "XBRUSD", "USOIL", "UKOIL", "WTI", "BRENT", "SPOTCRUDE", "SPOTBRENT",
          "USOUSD", "UKOUSD", "XNGUSD", "NATGAS", "NGAS"]


# В .exe папка indicators лежит рядом с программой, чтобы ее можно было менять без пересборки
HOME = Path(sys.executable if getattr(sys, "frozen", False) else __file__).parent
BARS = 6000     # свечей истории на графике
WARMUP = 300    # дополнительная история для расчета индикаторов
SETTINGS = HOME / "settings.json"  # цвета и рисунки; ключей и паролей здесь нет


def indicators(rates, count):
    """Выполняет каждый файл из indicators; файлы читаются заново, перезапуск не нужен."""
    frame = pd.DataFrame(rates)
    result = []
    for path in sorted((HOME / "indicators").glob("*.py")):
        item = {"id": path.stem, "title": path.stem, "panel": False, "lines": []}
        try:
            space = {"pd": pd, "np": np}
            exec(compile(path.read_text(encoding="utf-8-sig"), str(path), "exec"), space)
            item["title"] = str(space.get("TITLE", path.stem))
            item["panel"] = bool(space.get("PANEL", False))
            output = space["calc"](frame.copy())
            for line in (output.values() if isinstance(output, dict) else [output]):
                values = pd.Series(line, dtype="float64")
                if len(values) != len(frame):
                    raise ValueError("calc должен вернуть столько же значений, сколько свечей")
                item["lines"].append([float(v) if math.isfinite(v) else None for v in values.iloc[-count:]])
        except Exception as error:
            item["lines"], item["error"] = [], f"{path.name}: {error!r}"
        result.append(item)
    return result


def pip_size(info):
    """Нефть: 0.01, газ: 0.001. Остальное по обычному правилу форекса."""
    if getattr(info, "pip", None):  # Bybit задает пипс сам
        return info.pip
    name = info.name.upper()
    if name.startswith(("XNG", "NATGAS", "NGAS")):
        return 0.001
    if name.startswith(("XTI", "XBR", "USOIL", "UKOIL", "USOUSD", "UKOUSD", "WTI", "BRENT", "SPOTCRUDE", "SPOTBRENT")):
        return 0.01
    return info.point * (10 if info.digits in (3, 5) else 1)


def pip_value(info):
    """Сколько денег дает 1 пипс при объеме 1 лот."""
    return info.trade_tick_value * pip_size(info) / info.trade_tick_size


def fail(text):
    return {"ok": False, "error": text}


class Api:
    def __init__(self):
        self._lock = threading.RLock()  # библиотеку MT5 вызываем из одного потока за раз
        self._connected = False

    def load_settings(self):
        try:
            return json.loads(SETTINGS.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def save_settings(self, settings):
        with self._lock:
            try:
                SETTINGS.write_text(json.dumps(settings, ensure_ascii=False), encoding="utf-8")
            except OSError as error:
                return fail(f"Настройки не сохранены: {error}")
            return {"ok": True}

    def login(self, login, password, server):
        with self._lock:
            login, server = str(login).strip(), str(server).strip()
            if not login.isdigit() or not password or not server:
                return fail("Заполните логин (цифры), пароль и сервер")
            self.logout()
            if not mt5.initialize(login=int(login), password=password, server=server):
                error = mt5.last_error()
                mt5.shutdown()
                return fail(f"Не удалось подключиться: {error}")
            self._connected = True
            return {"ok": True, "symbols": self._symbols()}

    def bybit_saved(self):
        return keystore.load() is not None

    def bybit_forget(self):
        keystore.forget()
        return {"ok": True}

    def bybit_login(self, key, secret):
        """Демо-счет Bybit по API-ключу."""
        global mt5
        with self._lock:
            key, secret = str(key).strip(), str(secret).strip()
            if not key and not secret:  # пустые поля: берем сохраненный ключ
                key, secret = keystore.load() or ("", "")
            if not key or not secret:
                return fail("Заполните API Key и Secret")
            self.logout()
            bybit.setup(REAL_MT5)
            if not bybit.connect(key, secret):
                return fail(f"Не удалось подключиться: {bybit.last_error()[1]}")
            mt5 = bybit
            self._connected = True
            result = {"ok": True, "symbols": self._symbols()}
            try:
                keystore.save(key, secret)  # только после удачного входа
            except (OSError, AttributeError) as error:
                result["warning"] = f"Ключ не сохранен: {error}"
            return result

    def dev_login(self, balance=devmt5.START_BALANCE):
        """Режим разработчика: вместо MetaTrader 5 работает имитация из devmt5.py."""
        global mt5
        with self._lock:
            try:
                balance = float(balance)
            except ValueError:
                return fail("Введите сумму числом")
            if not 0 < balance <= 1e9:
                return fail("Сумма должна быть больше нуля")
            self.logout()
            devmt5.setup(REAL_MT5, balance)
            mt5 = devmt5
            self._connected = True
            return {"ok": True, "symbols": self._symbols()}

    def logout(self):
        global mt5
        with self._lock:
            if self._connected:
                mt5.shutdown()
                self._connected = False
            mt5 = REAL_MT5
            return {"ok": True}

    def _symbols(self):
        names = [s.name for s in (mt5.symbols_get() or [])]
        if mt5 is bybit:
            return [n for n in self.favorites() if n in names] or [n for n in bybit.DEFAULT_SYMBOLS if n in names]
        chosen = []
        for want in ENERGY:  # учитываем суффиксы, например XTIUSDm или USOIL.cash
            found = next((n for n in names if n.upper().startswith(want)), None)
            if found and found not in chosen and mt5.symbol_select(found, True):
                chosen.append(found)
        return chosen or [n for n in names[:12] if mt5.symbol_select(n, True)]

    def find(self, text):
        """Поиск инструмента по части названия или описания."""
        with self._lock:
            text = str(text).strip().lower()
            if not self._connected or not text:
                return fail("Введите название инструмента")
            for s in sorted(mt5.symbols_get() or [], key=lambda s: not s.name.lower().startswith(text)):
                if (text in s.name.lower() or text in s.description.lower()) and mt5.symbol_select(s.name, True):
                    return {"ok": True, "symbol": s.name}
            return fail("Инструмент не найден")

    def snapshot(self, symbols, symbol, timeframe, full=True):
        with self._lock:
            if not self._connected:
                return fail("Нет подключения")
            account = mt5.account_info()
            if account is None:
                return fail(f"Связь потеряна: {mt5.last_error()}")

            quotes = []
            for name in symbols:
                tick, info = mt5.symbol_info_tick(name), mt5.symbol_info(name)
                if tick and info:
                    quotes.append({"name": name, "bid": tick.bid, "ask": tick.ask, "digits": info.digits,
                                   "pip": pip_size(info), "pip_value": pip_value(info),
                                   "volume_min": info.volume_min, "volume_step": info.volume_step})

            count = BARS if full else 3  # после первой загрузки шлем только свежие свечи
            rates = mt5.copy_rates_from_pos(symbol, TIMEFRAMES.get(timeframe, mt5.TIMEFRAME_M15), 0, count + WARMUP)
            candles = [] if rates is None else [
                [int(r["time"]), float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"]), float(r["tick_volume"])]
                for r in rates[-count:]
            ]
            positions = []
            for p in (mt5.positions_get() or []):
                buy = p.type == mt5.POSITION_TYPE_BUY
                info, tick = mt5.symbol_info(p.symbol), mt5.symbol_info_tick(p.symbol)
                pips = None
                if info and tick:
                    pips = ((tick.bid - p.price_open) if buy else (p.price_open - tick.ask)) / pip_size(info)
                positions.append({
                    "ticket": str(p.ticket), "symbol": p.symbol, "side": "buy" if buy else "sell",
                    "volume": p.volume, "open": p.price_open, "profit": p.profit,
                    "sl": p.sl, "tp": p.tp, "pips": pips,
                })

            orders = [{
                "ticket": str(o.ticket), "symbol": o.symbol,
                "side": "buy" if o.type in (mt5.ORDER_TYPE_BUY_LIMIT, mt5.ORDER_TYPE_BUY_STOP) else "sell",
                "volume": o.volume_current, "price": o.price_open, "sl": o.sl, "tp": o.tp,
            } for o in (mt5.orders_get() or [])]

            return {
                "ok": True, "orders": orders, "indicators": [] if rates is None else indicators(rates, count), "quotes": quotes, "candles": candles, "positions": positions,
                "account": {
                    "balance": account.balance, "equity": account.equity,
                    "free": account.margin_free, "margin": account.margin, "currency": account.currency, "dev": mt5 is devmt5,
                    "demo": account.trade_mode == mt5.ACCOUNT_TRADE_MODE_DEMO,
                },
            }

    def _trading_blocked(self):
        if not self._connected:
            return "Нет подключения"
        account = mt5.account_info()
        if account is None:
            return "Связь с MT5 потеряна"
        if account.trade_mode != mt5.ACCOUNT_TRADE_MODE_DEMO and not ALLOW_REAL_TRADING:
            return "Это не демо-счет: торговля отключена (ALLOW_REAL_TRADING в app.py)"
        return None

    def _send(self, request, info):
        # filling_mode символа: 1 = разрешен FOK, 2 = разрешен IOC
        if request["action"] == mt5.TRADE_ACTION_PENDING:
            request["type_filling"] = mt5.ORDER_FILLING_RETURN
        elif info.filling_mode & 1:
            request["type_filling"] = mt5.ORDER_FILLING_FOK
        elif info.filling_mode & 2:
            request["type_filling"] = mt5.ORDER_FILLING_IOC
        else:
            request["type_filling"] = mt5.ORDER_FILLING_RETURN
        result = mt5.order_send(request)
        if result is None:
            return fail(f"Ордер не отправлен: {mt5.last_error()}")
        if result.retcode not in (mt5.TRADE_RETCODE_DONE, mt5.TRADE_RETCODE_PLACED):
            return fail(f"Отклонено ({result.retcode}): {result.comment}")
        return {"ok": True}

    def order(self, symbol, side, volume, sl, tp, limit=""):
        with self._lock:
            if blocked := self._trading_blocked():
                return fail(blocked)
            info, tick = mt5.symbol_info(symbol), mt5.symbol_info_tick(symbol)
            if not info or not tick or side not in ("buy", "sell"):
                return fail("Инструмент недоступен")
            try:
                volume, sl, tp, limit = float(volume), float(sl or 0), float(tp or 0), float(limit or 0)
            except ValueError:
                return fail("Объем, цена, SL и TP должны быть числами")
            if not all(map(math.isfinite, (volume, sl, tp, limit))) or sl < 0 or tp < 0 or limit < 0:
                return fail("Некорректное число")
            steps = volume / info.volume_step
            if not info.volume_min <= volume <= info.volume_max or abs(steps - round(steps)) > 1e-6:
                return fail(f"Объем: от {info.volume_min} до {info.volume_max}, шаг {info.volume_step}")
            buy = side == "buy"
            # sl и tp приходят в пипсах от цены входа, 0 означает "не задан"; limit = 0: ордер по рынку
            price, sign, pip = tick.ask if buy else tick.bid, 1 if buy else -1, pip_size(info)
            if limit:
                limit = round(limit, info.digits)
                if (price - limit) * sign <= 0:  # иначе ордер исполнился бы сразу по рынку
                    return fail(f"Лимитная цена должна быть {'ниже' if buy else 'выше'} текущей {price}")
                price = limit
            sl_price = round(price - sign * sl * pip, info.digits) if sl else 0.0
            tp_price = round(price + sign * tp * pip, info.digits) if tp else 0.0
            if (sl and sl_price <= 0) or (tp and tp_price <= 0):
                return fail("Слишком большое расстояние в пипсах")
            if limit:
                action, kind = mt5.TRADE_ACTION_PENDING, mt5.ORDER_TYPE_BUY_LIMIT if buy else mt5.ORDER_TYPE_SELL_LIMIT
            else:
                action, kind = mt5.TRADE_ACTION_DEAL, mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL
            return self._send({
                "action": action, "symbol": symbol, "volume": volume,
                "type": kind,
                "price": price, "sl": sl_price, "tp": tp_price,
                "deviation": 20, "magic": MAGIC, "type_time": mt5.ORDER_TIME_GTC,
            }, info)

    def cancel(self, ticket):
        """Отмена лимитного ордера."""
        with self._lock:
            if blocked := self._trading_blocked():
                return fail(blocked)
            result = mt5.order_send({"action": mt5.TRADE_ACTION_REMOVE, "order": int(ticket)})
            if result is None or result.retcode != mt5.TRADE_RETCODE_DONE:
                return fail(f"Не отменен: {result.comment if result else mt5.last_error()}")
            return {"ok": True}

    def modify(self, ticket, sl, tp):
        if mt5 is bybit and self._connected:
            return bybit.set_levels(int(ticket), float(sl), float(tp))
        """Новые цены SL и TP открытой позиции, 0 убирает уровень."""
        with self._lock:
            if blocked := self._trading_blocked():
                return fail(blocked)
            found = mt5.positions_get(ticket=int(ticket))
            if not found:
                return fail("Позиция уже закрыта")
            p = found[0]
            info, tick = mt5.symbol_info(p.symbol), mt5.symbol_info_tick(p.symbol)
            if not info or not tick:
                return fail("Инструмент недоступен")
            sl, tp = round(float(sl), info.digits), round(float(tp), info.digits)
            if not all(math.isfinite(v) and v >= 0 for v in (sl, tp)):
                return fail("Некорректная цена")
            buy = p.type == mt5.POSITION_TYPE_BUY
            price, sign = tick.bid if buy else tick.ask, 1 if buy else -1
            # проверяем только измененный уровень
            if sl and sl != p.sl and (price - sl) * sign <= 0:
                return fail(f"Stop Loss должен быть {'ниже' if buy else 'выше'} текущей цены {price}")
            if tp and tp != p.tp and (tp - price) * sign <= 0:
                return fail(f"Take Profit должен быть {'выше' if buy else 'ниже'} текущей цены {price}")
            result = mt5.order_send({"action": mt5.TRADE_ACTION_SLTP, "position": p.ticket,
                                     "symbol": p.symbol, "sl": sl, "tp": tp})
            if result is None or result.retcode != mt5.TRADE_RETCODE_DONE:
                return fail(f"Не изменено: {result.comment if result else mt5.last_error()}")
            return {"ok": True}

    def history(self, symbol, timeframe):
        if not self._connected:
            return []
        if mt5 is bybit:  # plain HTTP, no need to wait for the refresh cycle
            rates = mt5.copy_rates_from_pos(symbol, TIMEFRAMES.get(timeframe, mt5.TIMEFRAME_M15), 0, BARS + WARMUP)
        else:
            with self._lock:
                rates = mt5.copy_rates_from_pos(symbol, TIMEFRAMES.get(timeframe, mt5.TIMEFRAME_M15), 0, BARS + WARMUP)
        return [] if rates is None else [
            [int(r["time"]), float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"]), float(r["tick_volume"])]
            for r in rates[-BARS:]]

    def favorites(self):
        try:
            return json.loads((HOME / "favorites.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return list(bybit.DEFAULT_SYMBOLS)

    def set_favorites(self, names):
        (HOME / "favorites.json").write_text(json.dumps([str(n) for n in names]), encoding="utf-8")

    def catalog(self):
        if mt5 is not bybit or not self._connected:
            return []
        return sorted(({"name": s.name, "kind": s.kind.lower()} for s in bybit.symbols_get()
                       if s.kind.lower() in ("stock", "etf", "commodity", "forex")), key=lambda s: s["name"])

    def jserror(self, text):
        bybit.log.info("UI %s", str(text)[:500])

    def close(self, ticket):
        with self._lock:
            if blocked := self._trading_blocked():
                return fail(blocked)
            found = mt5.positions_get(ticket=int(ticket))
            if not found:
                return fail("Позиция уже закрыта")
            p = found[0]
            info, tick = mt5.symbol_info(p.symbol), mt5.symbol_info_tick(p.symbol)
            if not info or not tick:
                return fail("Инструмент недоступен")
            buy = p.type == mt5.POSITION_TYPE_BUY
            return self._send({
                "action": mt5.TRADE_ACTION_DEAL, "position": p.ticket, "symbol": p.symbol,
                "volume": p.volume,
                "type": mt5.ORDER_TYPE_SELL if buy else mt5.ORDER_TYPE_BUY,
                "price": tick.bid if buy else tick.ask,
                "deviation": 20, "magic": MAGIC, "type_time": mt5.ORDER_TIME_GTC,
            }, info)


if __name__ == "__main__":
    api = Api()
    webview.create_window(
        "Trading Terminal", str(Path(__file__).with_name("ui.html")),
        js_api=api, width=1280, height=800, min_size=(1000, 650), maximized=True,
    )
    webview.start()
    api.logout()
