# Local Windows Speech Recognition wake word listener for SkyMate.
# No audio leaves this computer. Prints JSON lines to stdout when a phrase is recognized.

param(
    [string]$CustomPhrase = ""
)

$ErrorActionPreference = "Stop"

try {
    Add-Type -AssemblyName System.Speech
    $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine

    $choices = New-Object System.Speech.Recognition.Choices
    $phrases = @(
        "hey skymate", "hi skymate", "hello skymate", "okay skymate", "ok skymate",
        "hey sky mate", "hi sky mate", "hello sky mate",
        "hey skymate open notepad", "hey skymate notepad kholo",
        "hey skymate open chrome", "hey skymate chrome kholo",
        "hey skymate open youtube", "hey skymate youtube kholo",
        "hey skymate open calculator", "hey skymate calculator kholo",
        "hey skymate screenshot", "hey skymate screenshot lo",
        "hey skymate scroll down", "hey skymate neeche karo",
        "hey skymate scroll up", "hey skymate upar karo",
        "hey skymate show desktop", "hey skymate desktop dikhao",
        "hey skymate stop", "skymate ruko"
    )
    if ($CustomPhrase -and $CustomPhrase.Trim().Length -gt 2) {
        $phrases += $CustomPhrase.Trim().ToLower()
    }
    $choices.Add($phrases)

    $builder = New-Object System.Speech.Recognition.GrammarBuilder
    $builder.Append($choices)
    $grammar = New-Object System.Speech.Recognition.Grammar($builder)

    $engine.LoadGrammar($grammar)
    $engine.SetInputToDefaultAudioDevice()

    [Console]::Out.WriteLine('{"event":"ready"}')
    [Console]::Out.Flush()

    while ($true) {
        $result = $engine.Recognize([TimeSpan]::FromSeconds(10))
        if ($null -ne $result -and $result.Confidence -ge 0.62) {
            $safeText = $result.Text.Replace('\', '\\').Replace('"', '\"')
            [Console]::Out.WriteLine("{`"event`":`"heard`",`"text`":`"$safeText`",`"confidence`":$([Math]::Round($result.Confidence, 2))}")
            [Console]::Out.Flush()
        }
    }
} catch {
    $msg = $_.Exception.Message.Replace('\', '\\').Replace('"', '\"').Replace("`r", " ").Replace("`n", " ")
    [Console]::Out.WriteLine("{`"event`":`"error`",`"message`":`"$msg`"}")
    [Console]::Out.Flush()
    exit 1
}
