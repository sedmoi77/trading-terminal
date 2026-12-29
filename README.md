# Trading Terminal

Нужны Windows, Python 3 (python.org) и установленный MetaTrader 5 с включенной алготорговлей.

Запуск: двойной щелчок по run.bat. Логин, пароль и сервер те же, что в MT5.

Ордера по умолчанию разрешены только на демо-счете (ALLOW_REAL_TRADING в app.py).

Сборка приложения: двойной щелчок по build.bat, результат в dist\TradingTerminal.exe.
MetaTrader 5 на компьютере все равно нужен: терминал работает через него.

## Свои индикаторы

Положите файл .py в папку indicators. Он появится кнопкой над графиком, перезапуск не нужен.

    TITLE = "EMA 50"
    PANEL = False   # True: отдельное окно под графиком

    def calc(df):   # колонки: df.open, df.high, df.low, df.close, df.tick_volume
        return df.close.ewm(span=50).mean()

Индикатор это обычная программа на Python с полным доступом к компьютеру.
Не запускайте чужие файлы, не прочитав их.
