@echo off
title DPR Construction CAD Suite
echo ========================================================
echo   Starting DPR Construction CAD Suite...
echo ========================================================
echo.

cd /d "%~dp0"

echo Opening browser at http://localhost:3001 ...
start "" "http://localhost:3001"

echo.
echo Running server (Keep this window open while using the app)...
echo To stop the application, close this window or press Ctrl + C.
echo.

npm run dev
pause
