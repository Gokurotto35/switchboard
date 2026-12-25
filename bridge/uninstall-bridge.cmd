@echo off
rem Switchboard: stops the Lolalytics Bridge and removes it from Windows startup and from its folder.
setlocal
set "TARGET=%LOCALAPPDATA%\Switchboard"
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Switchboard Lolalytics Bridge.vbs"
if exist "%VBS%" del "%VBS%"
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"name='node.exe'\" | Where-Object { $_.CommandLine -like '*lolalytics-bridge.mjs*' } | Invoke-CimMethod -MethodName Terminate | Out-Null"
if exist "%TARGET%\lolalytics-bridge.mjs" del "%TARGET%\lolalytics-bridge.mjs"
if exist "%TARGET%" rmdir "%TARGET%" 2>nul
echo Lolalytics Bridge stopped and removed.
timeout /t 5 >nul
