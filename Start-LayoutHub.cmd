@echo off
cd /d "%~dp0"
echo Keep this window open while using LayoutHub.
node server.mjs --open
pause
