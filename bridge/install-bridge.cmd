@echo off
rem Switchboard: puts the Lolalytics Bridge in a folder of its own, starts it with Windows (hidden) and starts it now.
setlocal
set "TARGET=%LOCALAPPDATA%\Switchboard"
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Switchboard Lolalytics Bridge.vbs"
where node >nul 2>nul || (echo Node.js was not found. Install it from https://nodejs.org and run this again. & pause & exit /b 1)
if not exist "%TARGET%" mkdir "%TARGET%"
copy /y "%~dp0lolalytics-bridge.mjs" "%TARGET%\" >nul || (echo The bridge could not be copied to %TARGET%. & pause & exit /b 1)
rem An older one may still be running.
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"name='node.exe'\" | Where-Object { $_.CommandLine -like '*lolalytics-bridge.mjs*' } | Invoke-CimMethod -MethodName Terminate | Out-Null"
rem Windows fills in the folder at every start. A path written down here could have letters that get lost.
> "%VBS%" echo CreateObject("WScript.Shell").Run "node ""%%LOCALAPPDATA%%\Switchboard\lolalytics-bridge.mjs""", 0, False
wscript "%VBS%"
echo Lolalytics Bridge installed. It starts with Windows and is running now (http://127.0.0.1:47213/health).
echo To remove it, run uninstall-bridge.cmd.
timeout /t 5 >nul
