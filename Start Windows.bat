@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Es fehlt das kostenlose Programm Node.js. Ich oeffne die Download-Seite. Danach diese Datei erneut doppelklicken.& start "" "https://nodejs.org/de/download"& pause& exit /b 1)
node server.mjs
pause
