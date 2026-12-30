# Persistent Warm Win32 Worker Daemon for SkyMate v0.9.0 ("Speed of Thought")
# Pre-compiles Win32 APIs ONCE at startup so mouse, scroll, keys, cursor & window actions
# execute in ~5-15ms instead of spawning powershell.exe (~600-1200ms) every time.

$ErrorActionPreference = "Continue"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class SkyWin32 {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder text, int count);
}
"@

$script:synth = $null
function Ensure-Synth {
    if ($null -eq $script:synth) {
        Add-Type -AssemblyName System.Speech
        $script:synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
        $script:synth.Volume = 92
        try {
            $female = $script:synth.GetInstalledVoices() | Where-Object {
                $_.Enabled -and ($_.VoiceInfo.Gender -eq [System.Speech.Synthesis.VoiceGender]::Female -or $_.VoiceInfo.Name -like "*Zira*")
            } | Select-Object -First 1
            if ($female) { $script:synth.SelectVoice($female.VoiceInfo.Name) }
        } catch {}
    }
    return $script:synth
}

function Reply([int]$id, [bool]$ok, [string]$data = "", [string]$err = "") {
    $obj = [PSCustomObject]@{ id = $id; ok = $ok; data = $data; error = $err }
    [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
    [Console]::Out.Flush()
}

function Find-AppWindow([string]$name) {
    if (-not $name) { return $null }
    return (Get-Process | Where-Object {
        $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$name*" -or $_.MainWindowTitle -like "*$name*")
    } | Select-Object -First 1)
}

[Console]::Out.WriteLine('{"event":"ready"}')
[Console]::Out.Flush()

while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $id = 0
    try {
        $req = $line | ConvertFrom-Json
        $id = [int]$req.id
        switch ($req.op) {
            "ping" {
                Reply $id $true "pong"
            }
            "cursor" {
                $p = [System.Windows.Forms.Cursor]::Position
                Reply $id $true "$($p.X),$($p.Y)"
            }
            "click" {
                if ($null -ne $req.x -and $null -ne $req.y) {
                    [SkyWin32]::SetCursorPos([int]$req.x, [int]$req.y) | Out-Null
                }
                $kind = [string]$req.kind
                if ($kind -eq "right_click" -or $kind -eq "right_click_here") {
                    [SkyWin32]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero)
                    [SkyWin32]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero)
                } elseif ($kind -eq "double_click" -or $kind -eq "double_click_here") {
                    [SkyWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
                    [SkyWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
                    Start-Sleep -Milliseconds 40
                    [SkyWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
                    [SkyWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
                } else {
                    [SkyWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
                    [SkyWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
                }
                Reply $id $true "ok"
            }
            "scroll" {
                $delta = [int]$req.delta
                [SkyWin32]::mouse_event(0x0800, 0, 0, $delta, [UIntPtr]::Zero)
                Reply $id $true "ok"
            }
            "vk" {
                $vk = [byte]$req.vk
                [SkyWin32]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
                [SkyWin32]::keybd_event($vk, 0, 2, [UIntPtr]::Zero)
                Reply $id $true "ok"
            }
            "keys" {
                [System.Windows.Forms.SendKeys]::SendWait([string]$req.keys)
                Reply $id $true "ok"
            }
            "desktop" {
                (New-Object -ComObject Shell.Application).ToggleDesktop()
                Reply $id $true "ok"
            }
            "fgtitle" {
                $h = [SkyWin32]::GetForegroundWindow()
                $sb = New-Object System.Text.StringBuilder 256
                [void][SkyWin32]::GetWindowText($h, $sb, 256)
                Reply $id $true $sb.ToString()
            }
            "speak" {
                $text = [string]$req.text
                $rate = if ($null -ne $req.rate) { [int]$req.rate } else { 1 }
                if ($rate -lt -5) { $rate = -5 }
                if ($rate -gt 5) { $rate = 5 }
                if ($text) {
                    $s = Ensure-Synth
                    $s.SpeakAsyncCancelAll()
                    $s.Rate = $rate
                    [void]$s.SpeakAsync($text)
                }
                Reply $id $true "ok"
            }
            "stopspeak" {
                if ($null -ne $script:synth) {
                    $script:synth.SpeakAsyncCancelAll()
                }
                Reply $id $true "ok"
            }
            "waitwin" {
                $target = [string]$req.target
                $maxMs = if ($req.timeoutMs) { [int]$req.timeoutMs } else { 3500 }
                $sw = [System.Diagnostics.Stopwatch]::StartNew()
                $found = $null
                while ($sw.ElapsedMilliseconds -lt $maxMs) {
                    $found = Find-AppWindow $target
                    if ($found) { break }
                    Start-Sleep -Milliseconds 120
                }
                if ($found) {
                    [SkyWin32]::ShowWindow($found.MainWindowHandle, 9) | Out-Null
                    [SkyWin32]::SetForegroundWindow($found.MainWindowHandle) | Out-Null
                    Reply $id $true $found.ProcessName
                } else {
                    Reply $id $false "" "Window timeout: $target"
                }
            }
            "arrange" {
                $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
                $half = [int]($wa.Width / 2)
                $mode = [string]$req.mode
                if ($mode -eq "side_by_side") {
                    $p1 = Find-AppWindow ([string]$req.target)
                    $p2 = Find-AppWindow ([string]$req.secondTarget)
                    if ($p1) {
                        [SkyWin32]::ShowWindow($p1.MainWindowHandle, 9) | Out-Null
                        [SkyWin32]::MoveWindow($p1.MainWindowHandle, $wa.X, $wa.Y, $half, $wa.Height, $true) | Out-Null
                    }
                    if ($p2) {
                        [SkyWin32]::ShowWindow($p2.MainWindowHandle, 9) | Out-Null
                        [SkyWin32]::MoveWindow($p2.MainWindowHandle, $wa.X + $half, $wa.Y, $half, $wa.Height, $true) | Out-Null
                    }
                    if (-not $p1 -and -not $p2) { Reply $id $false "" "Window nahi mili"; continue }
                    Reply $id $true "ok"
                } else {
                    $p = Find-AppWindow ([string]$req.target)
                    if (-not $p) { Reply $id $false "" "Window nahi mili: $($req.target)"; continue }
                    $h = $p.MainWindowHandle
                    switch ($mode) {
                        "left"     { [SkyWin32]::ShowWindow($h, 9) | Out-Null; [SkyWin32]::MoveWindow($h, $wa.X, $wa.Y, $half, $wa.Height, $true) | Out-Null; [SkyWin32]::SetForegroundWindow($h) | Out-Null }
                        "right"    { [SkyWin32]::ShowWindow($h, 9) | Out-Null; [SkyWin32]::MoveWindow($h, $wa.X + $half, $wa.Y, $half, $wa.Height, $true) | Out-Null; [SkyWin32]::SetForegroundWindow($h) | Out-Null }
                        "maximize" { [SkyWin32]::ShowWindow($h, 3) | Out-Null; [SkyWin32]::SetForegroundWindow($h) | Out-Null }
                        "minimize" { [SkyWin32]::ShowWindow($h, 6) | Out-Null }
                        "restore"  { [SkyWin32]::ShowWindow($h, 9) | Out-Null; [SkyWin32]::SetForegroundWindow($h) | Out-Null }
                        "close"    { [SkyWin32]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
                    }
                    Reply $id $true "ok"
                }
            }
            default {
                Reply $id $false "" "Unknown op: $($req.op)"
            }
        }
    } catch {
        Reply $id $false "" $_.Exception.Message
    }
}
