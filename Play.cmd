@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 before starting Flick.
  pause
  exit /b 1
)
if not defined PORT set PORT=3031
if not exist "node_modules\socket.io\package.json" (
  call npm ci --ignore-scripts
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node -e "fetch('http://127.0.0.1:'+process.env.PORT,{signal:AbortSignal.timeout(1400)}).then(r=>r.text()).then(t=>process.exit(t.includes('Flick')?0:1)).catch(()=>process.exit(1))"
if not errorlevel 1 (
  start "" "http://127.0.0.1:%PORT%/"
  exit /b 0
)
echo Starting Flick on http://127.0.0.1:%PORT%/
echo Leave this window open while playing. Press Ctrl+C to stop the game.
node server.js --open
if errorlevel 1 pause
