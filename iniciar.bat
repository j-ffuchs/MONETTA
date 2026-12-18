@echo off
setlocal
cd /d "%~dp0"
echo Iniciando o Monetta...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0iniciar.ps1"
if errorlevel 1 (
  echo Falha ao iniciar o Monetta.
  pause
  exit /b 1
)
echo Monetta pronto em http://localhost:5174
start "" "http://localhost:5174"
