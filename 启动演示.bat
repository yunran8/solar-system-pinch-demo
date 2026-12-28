@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

rem ---------------------------------------------------------------
rem  NOTE 1: keep this file pure ASCII.
rem    Chinese here breaks on a GBK console (code page 936):
rem    cmd re-parses UTF-8 bytes as GBK and every line explodes.
rem  NOTE 2: do NOT use  for %%P in ("...\*...")  to find node.
rem    A quoted wildcard is NOT expanded by cmd - tested, it yields
rem    nothing. Iterate directories with  for /d  instead.
rem ---------------------------------------------------------------

set "PORT=8123"
set "URL=http://127.0.0.1:%PORT%/"

echo.
echo   Solar System Gesture Demo
echo   ----------------------------------------
echo   URL: %URL%
echo   Keep this window open. Closing it stops the server.
echo.

rem ---- locate node ----
set "NODE="
where node >nul 2>nul && set "NODE=node"

if not defined NODE (
  for /d %%D in ("%USERPROFILE%\.dsh\dsh-runtimes\*") do (
    if exist "%%~fD\dependencies\node\bin\node.exe" set "NODE=%%~fD\dependencies\node\bin\node.exe"
  )
)

if not defined NODE (
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
)

if not defined NODE (
  if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
)

if not defined NODE (
  echo   [x] Node.js not found.
  echo.
  echo   This demo needs a local server: browsers only allow
  echo   camera access on localhost or https - not from file://.
  echo.
  echo   Install Node.js first: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo   Node: !NODE!
echo.

rem open the browser a couple of seconds later
start "" /b cmd /c "timeout /t 2 >nul & start %URL%"

"!NODE!" serve.mjs %PORT%

echo.
echo   Server stopped.
pause
endlocal
