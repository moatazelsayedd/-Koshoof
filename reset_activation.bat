@echo off
TITLE AttendAI - Reset Activation
COLOR 0C

echo =========================================================
echo    ATTENDAI - RESET ACTIVATION AND LICENSE DATA
echo =========================================================
echo.
echo This script will delete the local licensing files to simulate
echo a fresh, first-time installation of the AttendAI application.
echo.
echo WARNING: This will clear the activation key on this device!
echo.
set /p confirm="Are you sure you want to reset activation? (Y/N): "
if /I "%confirm%" NEQ "Y" (
    echo Reset cancelled.
    pause
    exit /b
)

echo.
echo Clearing activation state...

:: Delete the attendai-desktop folder in AppData
if exist "%APPDATA%\attendai-desktop" (
    rd /s /q "%APPDATA%\attendai-desktop"
    echo [OK] Cleared attendai-desktop activation folder.
) else (
    echo [INFO] No active license folder found in AppData\attendai-desktop.
)

echo.
echo Success! When you launch the Electron App next time, it will ask for activation.
echo.
pause
