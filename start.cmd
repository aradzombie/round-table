@echo off
rem Starts Round Table. Double-click this file. It finds Python itself, starts the table and opens the page.
setlocal
cd /d "%~dp0"
set "PYTHONIOENCODING=utf-8"
set "PYEXE="
where py >nul 2>nul && (call py -3 -c "import sys" >nul 2>nul && set "PYEXE=py -3")
if not defined PYEXE (where python >nul 2>nul && (call python -c "import sys" >nul 2>nul && set "PYEXE=python"))
if not defined PYEXE goto nopython
call %PYEXE% -c "import sys; sys.exit(0 if sys.version_info[:2] >= (3, 10) else 1)" >nul 2>nul
if errorlevel 1 goto oldpython
echo Starting Round Table. Leave this window open; closing it stops the table.
call %PYEXE% roundtable_server.py %*
echo.
echo Round Table has stopped. Read any message above.
pause
exit /b
:nopython
echo.
echo Python was not found on this PC.
echo Install Python 3.10 or newer from https://www.python.org/downloads/ ,
echo tick "Add python.exe to PATH" in the installer, then double-click start.cmd again.
pause
exit /b 1
:oldpython
echo.
echo Your Python is older than 3.10. Round Table needs 3.10 or newer.
echo Install a newer one from https://www.python.org/downloads/ and start again.
pause
exit /b 1
