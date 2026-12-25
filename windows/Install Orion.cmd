@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "compiler=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
if not exist "%compiler%" set "compiler=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%compiler%" goto fallback
set "dest=%LOCALAPPDATA%\Orion\Planner"
if /i "%~1"=="--build-only" set "dest=%CD%"
if not exist "%dest%" mkdir "%dest%"
"%compiler%" /nologo /target:winexe /platform:anycpu /optimize+ /reference:System.Windows.Forms.dll /reference:Microsoft.CSharp.dll /win32icon:Orion.ico /resource:Orion.html,Orion.html /out:"%dest%\Orion.exe" Orion.cs
if errorlevel 1 goto fallback
if /i "%~1"=="--build-only" exit /b 0
start "" "%dest%\Orion.exe" --install
popd
exit /b 0
:fallback
if /i "%~1"=="--build-only" exit /b 1
echo The desktop launcher was unavailable. Opening the portable page instead.
start "" "Orion.html"
popd
exit /b 0
