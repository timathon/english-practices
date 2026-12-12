#!/usr/bin/env python3
"""
2-align-asr.py
Run ASR (faster-whisper) on full_audio.mp3 (or .wav) and align timestamps to sentences.json.

Usage:
  python3 scripts/audio-pipeline/2-align-asr.py <work_dir> [--model base]
"""

import argparse
import json
import os
import re
import sys
from difflib import SequenceMatcher


def normalize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower())


def find_audio_file(work_dir: str) -> str:
    for name in ("full_audio.mp3", "full_audio.wav", "full_audio.m4a"):
        p = os.path.join(work_dir, name)
        if os.path.exists(p):
            return p
    raise FileNotFoundError(f"No full_audio.(mp3|wav|m4a) found in {work_dir}")


def align_sentences(sentences: list[dict], asr_words: list[dict]) -> list[dict]:
    results = []
    cursor = 0
    total_words = len(asr_words)

    for sent in sentences:
        target_tokens = normalize(sent["text"])
        n = len(target_tokens)
        if n == 0 or cursor >= total_words:
            prev_end = results[-1]["end"] if results else 0.0
            results.append({**sent, "start": round(prev_end, 3), "end": round(prev_end + 1.0, 3)})
            continue

        # Search window around expected position
        best_score = -1.0
        best_start = cursor
        best_end = min(total_words, cursor + n)

        search_end = min(total_words, cursor + max(15, n * 3))
        for s_idx in range(cursor, search_end):
            for length in range(max(1, n - 2), n + 4):
                e_idx = min(total_words, s_idx + length)
                window_tokens = [w["norm"] for w in asr_words[s_idx:e_idx]]
                score = SequenceMatcher(None, target_tokens, window_tokens).ratio()
                # Slight preference for staying close to cursor
                score -= (s_idx - cursor) * 0.002
                if score > best_score:
                    best_score = score
                    best_start = s_idx
                    best_end = e_idx

        start_t = asr_words[best_start]["start"]
        end_t = asr_words[best_end - 1]["end"]
        cursor = best_end

        results.append({
            **sent,
            "start": round(max(0.0, start_t - 0.05), 3),
            "end": round(end_t + 0.20, 3),
        })

    # Clamp end times so they never overlap the next sentence's start
    for i in range(len(results) - 1):
        max_end = max(results[i]["start"] + 0.1, results[i + 1]["start"] - 0.02)
        if results[i]["end"] > max_end:
            results[i]["end"] = round(max_end, 3)

    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("work_dir", help="Directory containing sentences.json and full_audio.mp3")
    parser.add_argument("--model", default="base", help="Whisper model size (tiny, base, small, medium)")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        print("Error: faster-whisper is not installed. Run: pip install faster-whisper", file=sys.stderr)
        sys.exit(1)

    sentences_path = os.path.join(args.work_dir, "sentences.json")
    sentences = json.load(open(sentences_path, encoding="utf-8"))
    asr_raw_path = os.path.join(args.work_dir, "asr_raw.json")

    reuse_asr = False
    if os.path.exists(asr_raw_path):
        ans = input(f"Found existing {asr_raw_path}. Reuse? (Y/n): ").strip()
        reuse_asr = (ans == "" or ans.lower() in ("y", "yes"))

    if reuse_asr:
        print(f"Reusing {asr_raw_path}...")
        asr_raw = json.load(open(asr_raw_path, encoding="utf-8"))
        asr_words = []
        for seg in asr_raw:
            for w in seg.get("words", []):
                for tok in normalize(w["word"]):
                    asr_words.append({"norm": tok, "start": w["start"], "end": w["end"]})
    else:
        audio_path = find_audio_file(args.work_dir)
        print(f"Running faster-whisper ({args.model}) on {audio_path}...")
        model = WhisperModel(args.model, device="cpu", compute_type="int8")
        segments, _ = model.transcribe(audio_path, word_timestamps=True, language="en")

        asr_raw = []
        asr_words = []
        for seg in segments:
            seg_dict = {"start": seg.start, "end": seg.end, "text": seg.text, "words": []}
            for w in (seg.words or []):
                w_dict = {"word": w.word, "start": w.start, "end": w.end}
                seg_dict["words"].append(w_dict)
                for tok in normalize(w.word):
                    asr_words.append({"norm": tok, "start": w.start, "end": w.end})
            asr_raw.append(seg_dict)

        with open(asr_raw_path, "w", encoding="utf-8") as f:
            json.dump(asr_raw, f, ensure_ascii=False, indent=2)

    aligned = align_sentences(sentences, asr_words)
    ts_path = os.path.join(args.work_dir, "timestamps.json")
    with open(ts_path, "w", encoding="utf-8") as f:
        json.dump(aligned, f, ensure_ascii=False, indent=2)

    print(f"Aligned {len(aligned)} sentences -> {ts_path}")


if __name__ == "__main__":
    main()
