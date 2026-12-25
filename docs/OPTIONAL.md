# Optional extras

The core needs only Python. Nothing here is required, and the page works quietly without any of it.

## Voice in the browser (default)
Dictation and read-aloud use your browser (Edge or Chrome). Settings, Voice. Browser dictation may send your voice to the browser's company (Google or Microsoft). Local dictation, below, stays on your PC.

## Local read-aloud voices (Kokoro)
Needs a Python virtual environment named `tts-venv` in this folder with `kokoro-onnx` and `soundfile` installed, and the two model files in `tts-models\`. You install these yourself; the app downloads nothing. Without them the page uses the browser voice. Set `RT_TTS_PRELOAD=0` to stop it pre-making voices on start.

## Local dictation (Whisper)
Needs whisper.cpp for Windows and a model under `whisper\` (see the paths at the top of `rt_stt.py`). Without it, choose the browser's dictation in Settings, Voice input.

## Text copy of the table
Set `RT_MIRROR` to a file path, for example `$env:RT_MIRROR="$env:USERPROFILE\RoundTable\table.txt"` (PowerShell) or `set RT_MIRROR=%USERPROFILE%\RoundTable\table.txt` (Command Prompt), and the table is also written there as plain text. Off unless you set it.
