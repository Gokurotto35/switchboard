@echo off
rem Switchboard: stop the Lolalytics Bridge and remove it from Windows startup.
set "VBS=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Switchboard Lolalytics Bridge.vbs"
if exist "%VBS%" del "%VBS%"
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"name='node.exe'\" | Where-Object { $_.CommandLine -like '*lolalytics-bridge.mjs*' } | Invoke-CimMethod -MethodName Terminate | Out-Null"
echo Lolalytics Bridge stopped and removed from startup.
timeout /t 5 >nul
