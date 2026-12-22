@echo off
cd /d "%~dp0"
python -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install -r requirements.txt
if errorlevel 1 exit /b 1
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node.js 20+ and run: cd frontend ^&^& npm ci ^&^& npm run build
  pause
  exit /b 1
)
cd frontend
call npm ci
call npm run build
if errorlevel 1 exit /b 1
cd ..
echo Setup complete. Run start.bat.
pause
