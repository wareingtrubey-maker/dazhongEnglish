$ErrorActionPreference = 'Stop'
$work = $env:RELEASE_TEST_DIR
$evidence = $env:EVIDENCE_DIR
$bundle = Join-Path $work 'DazhongEnglish-Windows-x64'
$game = Join-Path $bundle 'DazhongEnglish.exe'
$node = [IO.Path]::GetFullPath((Join-Path $bundle 'runtime/node.exe'))
$saveDir = Join-Path $env:APPDATA 'Godot/app_userdata/LiuXiaoyanAction-GitHub'
$captures = Join-Path $work 'qa'
New-Item -ItemType Directory -Path $evidence, $captures | Out-Null
Remove-Item Env:WORD_GAME_NODE -ErrorAction SilentlyContinue

Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class GameWindow {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool PostMessage(IntPtr window, uint message, IntPtr key, IntPtr flags);
}
'@

function Wait-ForGame($Process, [scriptblock]$Check, [string]$Description) {
    $deadline = (Get-Date).AddSeconds(45)
    do {
        $Process.Refresh()
        if ($Process.HasExited) { throw "Client exited with $($Process.ExitCode) while $Description." }
        $result = & $Check
        if ($result) { return $result }
        Start-Sleep -Milliseconds 350
    } while ((Get-Date) -lt $deadline)
    throw "Timed out while $Description."
}

function Stop-Game($Process) {
    if ($Process -and !$Process.HasExited) {
        if (!$Process.CloseMainWindow() -or !$Process.WaitForExit(5000)) {
            $Process.Kill()
            $Process.WaitForExit()
        }
    }
}

Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion | Format-Table
$app = $null
try {
    $app = Start-Process -FilePath $game -WorkingDirectory $work -PassThru
    $window = Wait-ForGame $app {
        if ($app.MainWindowHandle -ne [IntPtr]::Zero -and $app.MainWindowTitle -like '大中三角洲行动*') {
            $app.MainWindowHandle
        }
    } 'waiting for the window during launch without arguments'

    # 首次打开时，「进入游戏」按钮已获得焦点。
    if (![GameWindow]::PostMessage($window, 0x0100, [IntPtr]13, [IntPtr]0x001C0001) -or
        ![GameWindow]::PostMessage($window, 0x0101, [IntPtr]13, [IntPtr]::new(0xC01C0001L))) {
        throw 'Could not send Enter to the startup window.'
    }
    $bridge = Wait-ForGame $app {
        Get-CimInstance Win32_Process -Filter "ParentProcessId=$($app.Id) AND Name='node.exe'" |
            Where-Object { $_.ExecutablePath -eq $node -and $_.CommandLine -match 'bridge[/\\]server\.mjs' } |
            Select-Object -First 1
    } 'entering the game and starting the packaged Node bridge'
    if ((Get-Content -LiteralPath (Join-Path $saveDir 'presentation.cfg') -Raw) -notmatch 'official_notice_seen=true') {
        throw 'The first-run entry was not saved.'
    }
    Write-Host "Opened the client with no arguments and launched its packaged runtime (PID $($bridge.ProcessId))."
} finally {
    Stop-Game $app
}

$log = Join-Path $evidence 'study.log'
$study = $null
try {
    $studyArguments = "--resolution 1280x720 --log-file `"$log`" -- --study-qa"
    $study = Start-Process -FilePath $game -WorkingDirectory $work -ArgumentList $studyArguments -PassThru
    if (!$study.WaitForExit(90000)) { throw 'The graphical practice session timed out.' }
    if ($study.ExitCode -ne 0) { throw "The practice session exited with $($study.ExitCode)." }
    $lines = Get-Content -LiteralPath $log
    $finished = $false
    foreach ($line in $lines) {
        if ($line -match '^STUDY_QA_OK ') { $finished = $true }
        if ($line -notmatch '^(?:SCRIPT ERROR|ERROR):') { continue }
        # 托管运行器没有音频设备，Godot 会回退到静音驱动。
        if ($line -eq 'ERROR: Condition "hr != ((HRESULT)0x00000000)" is true. Returning: ERR_CANT_OPEN' -or
            $line -eq 'ERROR: WASAPI: init_output_device error.') { continue }
        if ($finished -and $line -match '^ERROR: \d+ resources still in use at exit') { continue }
        throw "Client error during the practice check: $line"
    }
    if (!$finished) { throw "The client did not report completing practice. See $log." }
    $save = Get-Content -LiteralPath (Join-Path $saveDir 'qa-study-learning.json.study.json') -Raw |
        ConvertFrom-Json -AsHashtable
    $completedDay = @($save.days.Values | Where-Object {
        $_.checked -and $_.correct -eq 5 -and $_.practiceRecalled.Count -eq 5
    })
    if ($completedDay.Count -ne 1 -or $save.cards.Count -ne 5 -or
        @(Get-ChildItem -LiteralPath $captures -Filter '*.png').Count -lt 4) {
        throw 'Practice did not produce five review cards, a check-in, and the expected rendered screens.'
    }
    Copy-Item -LiteralPath (Join-Path $saveDir 'qa-study-learning.json.study.json') -Destination $evidence
    Write-Host 'Completed five spelling answers and daily check-in. Review cards were saved.'
} finally {
    Stop-Game $study
    Get-ChildItem -LiteralPath $captures -File | Copy-Item -Destination $evidence
    if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log }
}
