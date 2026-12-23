@echo off
rem Double click: installs once, then runs StroyGen for this computer and for phones on the same Wi-Fi.
cd /d "%~dp0frontend"
if not exist node_modules call npm install
call npm run phone
pause
