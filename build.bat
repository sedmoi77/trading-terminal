@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist .venv py -3.12 -m venv .venv
if not exist .venv py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt pyinstaller || goto :error
.venv\Scripts\python -m PyInstaller --noconfirm --onefile --windowed --name TradingTerminal --add-data "ui.html;." --add-data "tools.js;." --add-data "lightweight-charts.js;." --collect-all MetaTrader5 --collect-all numpy app.py || goto :error
xcopy /e /i /y indicators dist\indicators >nul || goto :error
echo Готово: dist\TradingTerminal.exe
pause
exit /b
:error
pause
