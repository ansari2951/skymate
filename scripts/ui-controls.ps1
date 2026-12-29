# Lists clickable UI controls on the active Windows foreground window using UI Automation.
# Zero external dependencies — built into .NET on Windows 10/11.

param(
    [string]$Query = ""
)

$ErrorActionPreference = "Stop"

try {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinFG {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
"@

    $hwnd = [WinFG]::GetForegroundWindow()
    if ($hwnd -eq [IntPtr]::Zero) {
        [Console]::Out.WriteLine('[]')
        exit 0
    }

    $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
    $cond = New-Object System.Windows.Automation.OrCondition(@(
        (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)),
        (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Hyperlink)),
        (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)),
        (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)),
        (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem))
    ))

    $elements = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
    $results = @()
    $limit = 45

    foreach ($el in $elements) {
        if ($results.Count -ge $limit) { break }
        $name = ""
        try { $name = $el.Current.Name } catch { continue }
        if ([string]::IsNullOrWhiteSpace($name)) { continue }
        if ($Query -and ($name -notlike "*$Query*")) { continue }

        $rect = $el.Current.BoundingRectangle
        if ($rect.Width -le 0 -or $rect.Height -le 0) { continue }

        $cx = [int][Math]::Round($rect.X + ($rect.Width / 2))
        $cy = [int][Math]::Round($rect.Y + ($rect.Height / 2))
        $results += [PSCustomObject]@{
            name = $name.Trim()
            role = $el.Current.ControlType.ProgrammaticName.Replace("ControlType.", "").ToLower()
            x    = $cx
            y    = $cy
        }
    }

    $json = $results | ConvertTo-Json -Compress
    if (-not $json) { $json = '[]' }
    if (-not $json.StartsWith('[')) { $json = "[$json]" }
    [Console]::Out.WriteLine($json)
} catch {
    [Console]::Out.WriteLine('[]')
    exit 0
}
