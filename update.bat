@echo off
chcp 65001 >nul
cd /d "%~dp0"
git pull --ff-only || (pause & exit /b)
call run.bat
