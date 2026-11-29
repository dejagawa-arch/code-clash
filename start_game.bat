@echo off
cd /d "%~dp0"
echo Starting CODE CLASH...
call npm.cmd run dev -- --open
pause
