# One-shot local Windows Speech Recognition dictation for SkyMate.
# Works 100% offline — avoids Electron's "Mic error: network" Web Speech bug.

$ErrorActionPreference = "Stop"

try {
    Add-Type -AssemblyName System.Speech
    $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
    $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
    $engine.SetInputToDefaultAudioDevice()
    $engine.InitialSilenceTimeout = [TimeSpan]::FromSeconds(6)
    $engine.BabbleTimeout = [TimeSpan]::FromSeconds(8)
    $engine.EndSilenceTimeout = [TimeSpan]::FromSeconds(1.2)

    [Console]::Out.WriteLine('{"event":"ready"}')
    [Console]::Out.Flush()

    $result = $engine.Recognize([TimeSpan]::FromSeconds(10))
    $engine.Dispose()

    if ($null -ne $result -and $result.Text.Trim().Length -gt 0) {
        $safe = $result.Text.Trim().Replace('\', '\\').Replace('"', '\"')
        [Console]::Out.WriteLine("{`"event`":`"result`",`"text`":`"$safe`"}")
    } else {
        [Console]::Out.WriteLine('{"event":"empty"}')
    }
    [Console]::Out.Flush()
} catch {
    $msg = $_.Exception.Message.Replace('\', '\\').Replace('"', '\"').Replace("`r", " ").Replace("`n", " ")
    [Console]::Out.WriteLine("{`"event`":`"error`",`"message`":`"$msg`"}")
    [Console]::Out.Flush()
    exit 1
}
