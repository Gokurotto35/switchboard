@echo off
rem Switchboard: start the Lolalytics Bridge with Windows (hidden) and start it now.
setlocal
set "BRIDGE=%~dp0lolalytics-bridge.mjs"
where node >nul 2>nul || (echo Node.js was not found. Install it from https://nodejs.org and run this again. & pause & exit /b 1)
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "VBS=%STARTUP%\Switchboard Lolalytics Bridge.vbs"
> "%VBS%" echo CreateObject("WScript.Shell").Run "node ""%BRIDGE%""", 0, False
wscript "%VBS%"
echo Lolalytics Bridge installed. It starts with Windows and is running now (http://127.0.0.1:47213/health).
echo To remove it, run uninstall-bridge.cmd.
timeout /t 5 >nul
