@echo off
cd /d "%~dp0"
if not exist ".env" (
  echo Chua co file .env. Hay copy env.example thanh .env va dien cau hinh.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Khong tim thay Node.js. Hay cai Node.js 18 tro len.
  pause
  exit /b 1
)
echo Starting TaskMate print_system...
node printAgent.cjs
pause
