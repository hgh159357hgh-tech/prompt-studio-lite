@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer, then reopen this launcher.
  pause
  exit /b 1
)
node -e "process.exit(Math.sign(Math.max(0,22-parseInt(process.versions.node))))"
if errorlevel 1 (
  echo Prompt Studio Lite requires Node.js 22 or newer.
  pause
  exit /b 1
)
if not defined PROMPT_STUDIO_LITE_PORT set "PROMPT_STUDIO_LITE_PORT=43139"
node launch.mjs --no-browser
if errorlevel 1 (
  pause
  exit /b 1
)
if /i "%~1"=="--no-browser" exit /b 0
start "" "http://127.0.0.1:%PROMPT_STUDIO_LITE_PORT%/"
if errorlevel 1 (
  echo Open http://127.0.0.1:%PROMPT_STUDIO_LITE_PORT%/ manually.
  pause
  exit /b 1
)
