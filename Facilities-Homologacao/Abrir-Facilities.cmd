@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (echo Instale o Node.js LTS para abrir o piloto. & pause & exit /b 1)
if not exist "node_modules\react\package.json" call npm ci
if errorlevel 1 goto falha
if not exist "dist\index.html" call npm run build
if errorlevel 1 goto falha
node scripts\abrir.mjs %*
if errorlevel 1 goto falha
exit /b 0
:falha
pause
exit /b 1
