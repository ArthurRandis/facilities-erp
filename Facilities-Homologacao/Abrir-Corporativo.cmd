@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\@supabase\supabase-js\package.json" call npm ci
if errorlevel 1 goto erro
if not exist "dist\index.html" call npm run build
if errorlevel 1 goto erro
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\abrir-corporativo.ps1"
if errorlevel 1 goto erro
exit /b 0
:erro
pause
exit /b 1
