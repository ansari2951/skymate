# Local Windows Text-to-Speech (TTS) helper for SkyMate.
# Uses built-in System.Speech.Synthesis — works 100% offline.

param(
    [Parameter(Mandatory = $true)]
    [string]$Text,
    [int]$Rate = 1
)

try {
    Add-Type -AssemblyName System.Speech
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try {
        $female = $synth.GetInstalledVoices() | Where-Object {
            $_.Enabled -and ($_.VoiceInfo.Gender -eq [System.Speech.Synthesis.VoiceGender]::Female -or $_.VoiceInfo.Name -like "*Zira*")
        } | Select-Object -First 1
        if ($female) { $synth.SelectVoice($female.VoiceInfo.Name) }
    } catch {}
    if ($Rate -lt -5) { $Rate = -5 }
    if ($Rate -gt 5) { $Rate = 5 }
    $synth.Rate = $Rate
    $synth.Volume = 90
    $synth.Speak($Text)
    $synth.Dispose()
} catch {
    exit 1
}
