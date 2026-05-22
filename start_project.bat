@echo off
TITLE Student Attendance Project - Runner
COLOR 0A

echo ---------------------------------------------------------
echo    STUDENT ATTENDANCE RFID PROJECT - STARTUP SCRIPT
echo ---------------------------------------------------------
echo.

:: Kill any existing uvicorn / python processes holding port 8000
echo [0/2] Cleaning up old processes on port 8000...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :8000 ^| findstr LISTENING') do (
    echo       Killing PID %%a...
    taskkill /PID %%a /F >nul 2>&1
)
:: Small pause so port is released
timeout /t 2 /nobreak >nul

:: 1. Start Backend in a new window
echo [1/2] Starting Backend Server (FastAPI) on https://0.0.0.0:8000 ...
start "Backend Server" cmd /k "cd /d "%~dp0backend" && .venv\Scripts\activate && uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"

:: Wait for backend to start
timeout /t 4 /nobreak >nul

:: 2. Start Frontend in a new window
echo [2/2] Starting Frontend Server (Vite)...
start "Frontend Server" cmd /k "cd /d "%~dp0frontend" && npm run dev"

:: Detect local IP address
FOR /F "tokens=2 delims=:" %%A IN ('ipconfig ^| findstr /R "IPv4"') DO (
    SET LOCAL_IP=%%A
    GOTO :found
)
:found
SET LOCAL_IP=%LOCAL_IP: =%

echo.
echo ---------------------------------------------------------
echo    SUCCESS: Both servers are starting!
echo    - Backend (localhost): http://127.0.0.1:8000
echo    - Backend (network)  : http://%LOCAL_IP%:8000   ^<-- for ESP32
echo    - Frontend:            https://localhost:5173
echo.
echo    --------------------------------------------------
echo    ESP32 API URL --> http://%LOCAL_IP%:8000
echo    Copy this into the WiFi portal when configuring the device.
echo    --------------------------------------------------
echo.
echo    Keep the other windows open to see the logs.
echo    Press any key to close this launcher...
echo ---------------------------------------------------------
pause >nul
