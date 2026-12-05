@echo off
setlocal EnableExtensions
cd /d "%~dp0"

rem ---------------------------------------------------------------
rem  IRONHOUSE - one-click runner
rem  Usage: run.bat [dev|build|check|preview|install|help]
rem  Default: dev  (serves the site on http://127.0.0.1:5173)
rem ---------------------------------------------------------------

rem ---- locate Bun -----------------------------------------------
set "BUN="
where bun >nul 2>&1 && set "BUN=bun"

if not defined BUN if defined FREEBUFF_BUN if exist "%FREEBUFF_BUN%" set "BUN=%FREEBUFF_BUN%"

if not defined BUN if defined LOCALAPPDATA (
  if exist "%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun-baseline.exe" set "BUN=%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun-baseline.exe"
)
if not defined BUN if defined LOCALAPPDATA (
  if exist "%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun.exe" set "BUN=%LOCALAPPDATA%\Programs\@codebufffreebuff-desktop\resources\bun\bun.exe"
)

if not defined BUN (
  echo [!] Bun was not found on this computer.
  echo     Install it from https://bun.sh and run this file again,
  echo     or launch the project from Freebuff Desktop.
  pause
  exit /b 1
)

echo [*] Using Bun: "%BUN%"

rem ---- dependencies ---------------------------------------------
if not exist node_modules (
  echo [*] Installing dependencies...
  "%BUN%" install
  if errorlevel 1 goto failed
)

rem ---- task ----------------------------------------------------
set "TASK=%~1"
if "%TASK%"=="" set "TASK=dev"

if /i "%TASK%"=="dev" goto dev
if /i "%TASK%"=="build" goto build
if /i "%TASK%"=="check" goto check
if /i "%TASK%"=="preview" goto preview
if /i "%TASK%"=="install" goto done
goto usage

:dev
echo [*] Starting the gym app on http://127.0.0.1:5173  (Ctrl+C to stop)
"%BUN%" run dev
goto done

:build
echo [*] Building the site...
"%BUN%" run build
if errorlevel 1 goto failed
echo [+] Build finished. Output is in dist\
goto done

:check
echo [*] Typechecking...
"%BUN%" run typecheck
if errorlevel 1 goto failed
echo [*] Running tests...
"%BUN%" run test
if errorlevel 1 goto failed
echo [+] Typecheck and tests passed.
goto done

:preview
"%BUN%" run build
if errorlevel 1 goto failed
echo [*] Serving the built site with wrangler... (Ctrl+C to stop)
"%BUN%" x wrangler dev -c wrangler.preview.jsonc
goto done

:usage
echo Usage: run.bat [dev^|build^|check^|preview^|install^|help]
echo.
echo   dev      start the dev server (default)
echo   build    produce the production build in dist\
echo   check    run typecheck and tests
echo   preview  build, then serve the built site locally
echo   install  install dependencies only
echo   help     show this message
goto done

:failed
echo.
echo [!] That step failed - see the messages above.
pause
exit /b 1

:done
endlocal
