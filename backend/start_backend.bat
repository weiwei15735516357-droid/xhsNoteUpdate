@echo off
setlocal
cd /d "%~dp0\.."
set "PYTHON=C:\Users\WeiWei\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe"
if not exist "%PYTHON%" (
  echo Codex bundled Python not found:
  echo %PYTHON%
  pause
  exit /b 1
)
"%PYTHON%" backend\run_server.py
pause
