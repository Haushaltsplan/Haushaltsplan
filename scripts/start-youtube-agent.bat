@echo off
title YouTube Longform KI-Agent (Dauerbetrieb)
cd /d "%~dp0.."

:loop
echo [%date% %time%] Starte YouTube Longform Agent Worker (--watch)...
call npm run youtube:agent:watch
echo [%date% %time%] Worker beendet (Exit %errorlevel%). Neustart in 15 Sekunden...
timeout /t 15 /nobreak >nul
goto loop
