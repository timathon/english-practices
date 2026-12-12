# Audio Pipeline (`scripts/audio-pipeline`)

Sentence-level TTS + ASR alignment + interactive waveform editor for Text Navigator (`*-text-navigator.json`) passages.

## Prerequisites

- **Node.js** & **ffmpeg**
- **Python 3** with `faster-whisper` (`pip install faster-whisper`) and `google-genai` (for Auto Mode)
- Environment variables:
  - `GOOGLE_API_KEY_FREE` or `GOOGLE_API_KEY` (for Auto Mode TTS)
  - `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` (for R2 upload)

---

## Auto Mode (Recommended)

Runs **Step 1 (Extract) → Step 2 (Gemini 2.5 TTS) → Step 3 (ASR Alignment) → Step 4 (Waveform Editor)** automatically. Supports single, multiple (`1,3` or `1-3`), or `all` sections (batched into one TTS call).

```bash
node scripts/audio-pipeline/0-auto-tts.cjs <tn_json_path> [section_name|all] [port]
```

**Example:**
```bash
node scripts/audio-pipeline/0-auto-tts.cjs v2-data/A8B/a8b-u3/a8b-u3-text-navigator.json
```

1. Select section(s) when prompted (shows estimated token counts).
2. Existing `sentences.json`, `full_text.txt`, `full_audio.mp3`, `asr_raw.json`, and `timestamps.json` can be reused when prompted.
3. Open `http://localhost:4173` to inspect/adjust timestamps, then click **Save**, **Cut**, and **Upload to R2** directly in the UI.

---

## Manual Mode

Use this when generating `full_audio.mp3` with an external TTS engine.

### 1. Extract text & metadata
```bash
node scripts/audio-pipeline/1-extract.cjs <tn_json_path> [section_name|all] [out_dir]
```
Outputs `sentences.json` and `full_text.txt` to `temp/audio/<unit>-<section>/`.

### 2. Generate audio manually
Copy `full_text.txt` into your TTS engine and save the resulting audio as:
`temp/audio/<unit>-<section>/full_audio.mp3` (or `.wav` / `.m4a`).

### 3. Align timestamps with ASR
```bash
python3 scripts/audio-pipeline/2-align-asr.py <work_dir> [--model base]
```
Generates `asr_raw.json` and `timestamps.json`.

### 4. Review & adjust in Waveform Editor
```bash
node scripts/audio-pipeline/3-editor-server.cjs <work_dir> [port]
```
Open `http://localhost:4173`:
- **Zoom:** slider or mouse wheel over waveform
- **play-1:** plays `[start, end]` from full audio
- **play-2:** plays cut clip (enabled when clips exist)
- **Set:** snaps `start`/`end` to current waveform cursor
- **Save / Cut / Upload to R2:** saves `timestamps.json`, cuts clips, and uploads to R2

### 5. Cut clips (CLI alternative)
```bash
node scripts/audio-pipeline/4-cut.cjs <work_dir>
```
Saves clips to `<work_dir>/clips/<hash>.mp3` (and copies to `<sectionDir>/clips/` for batch runs).

### 6. Upload to R2 (CLI alternative)
```bash
node scripts/audio-pipeline/5-upload-r2.cjs <work_dir>
```
Uploads clips to `s3://embroid-001/ep/<book>/<hash>.mp3`.
