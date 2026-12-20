@echo off
title ClassSeat
cd /d "%~dp0"
echo ClassSeat is starting... Keep this black window open while you use the app.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\server.ps1"
if errorlevel 1 (
  echo.
  echo ClassSeat could not start or stopped with an error.
  echo If PowerShell is blocked by school policy, ask IT to allow it. See the usage txt file in this folder.
  pause
)
