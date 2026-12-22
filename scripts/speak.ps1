# Local Windows Text-to-Speech (TTS) helper for SkyMate.
# Uses built-in System.Speech.Synthesis — works 100% offline.

param(
    [Parameter(Mandatory = $true)]
    [string]$Text
)

try {
    Add-Type -AssemblyName System.Speech
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $synth.Rate = 1
    $synth.Volume = 90
    $synth.Speak($Text)
    $synth.Dispose()
} catch {
    exit 1
}
