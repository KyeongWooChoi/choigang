@echo off
setlocal
set "CHOIGAENG_CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHOIGAENG_CHROME%" set "CHOIGAENG_CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHOIGAENG_CHROME%" set "CHOIGAENG_CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CHOIGAENG_CHROME%" (
    echo Google Chrome was not found.
    pause
    exit /b 1
)

powershell.exe -NoProfile -Command "Add-Type -AssemblyName System.Windows.Forms; $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea; $height = [Math]::Min(780, [Math]::Min($area.Height - 28, [Math]::Floor(($area.Width - 28) * 13 / 6))); $width = [Math]::Round($height * 6 / 13); $x = $area.Right - $width - 18; $y = $area.Top + [Math]::Floor(($area.Height - $height) / 2); $profile = Join-Path (Join-Path $env:LOCALAPPDATA 'Choigaeng') 'ChromeProfile'; $profileArg = '--user-data-dir=' + [char]34 + $profile + [char]34; Start-Process -FilePath $env:CHOIGAENG_CHROME -ArgumentList @($profileArg, '--no-first-run', '--app=https://choigang.onrender.com/', ('--window-size={0},{1}' -f $width,$height), ('--window-position={0},{1}' -f $x,$y)) -WindowStyle Normal"
if errorlevel 1 pause
