@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist .venv py -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt || goto :error
.venv\Scripts\python app.py || goto :error
exit /b
:error
pause
