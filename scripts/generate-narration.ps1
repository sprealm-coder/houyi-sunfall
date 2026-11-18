$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$projectRoot = Split-Path -Parent $PSScriptRoot
$audioDirectory = Join-Path $projectRoot 'public\audio'
New-Item -ItemType Directory -Force -Path $audioDirectory | Out-Null
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'zh-CN' } | Select-Object -First 1
if (-not $voice) { throw 'A local zh-CN SAPI voice is required.' }
$synth.SelectVoice($voice.VoiceInfo.Name)
$lines = @(
    @{ File = 'heaven-narrator.wav'; Text = '十只金乌齐出。焦禾稼，杀草木，民无所食。'; Rate = -1 },
    @{ File = 'emperor.wav'; Text = '羿。携此彤弓素矰，下界，以扶下国。'; Rate = -2 },
    @{ File = 'landing.wav'; Text = '人间已成炼狱。先让这把弓，记住我的手。'; Rate = -1 },
    @{ File = 'hub-landing.wav'; Text = '人间已成炼狱。村中尚有炊烟，先去问问这里的人。'; Rate = -1 },
    @{ File = 'elder.wav'; Text = '畴华之野有凿齿作乱，少侠速去。'; Rate = -1 },
    @{ File = 'hunter.wav'; Text = '凶水有九婴，青丘有大风，你要小心天上的烈日。'; Rate = -1 },
    @{ File = 'finale-houyi.wav'; Text = '拉满弓弦的一瞬，我却听到了它微弱的哀鸣。'; Rate = -1 },
    @{ File = 'finale-jinwu.wav'; Text = '杀了我，天地将陷入永夜。万物不活。'; Rate = -2 },
    @{ File = 'epilogue.wav'; Text = '我是羿。我曾射落过九个太阳，诛杀过六头凶兽。但我这辈子做过最正确的决定，是留下了最后一个。'; Rate = -1 }
)
try {
    foreach ($line in $lines) {
        $synth.Rate = $line.Rate
        $synth.SetOutputToWaveFile((Join-Path $audioDirectory $line.File))
        $synth.Speak($line.Text)
        $synth.SetOutputToNull()
        Get-Item -LiteralPath (Join-Path $audioDirectory $line.File) | Select-Object Name, Length
    }
} finally { $synth.Dispose() }
