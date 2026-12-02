#!/usr/bin/env python3
"""
gen_10_test.py — Generate a test JSON from a unit markdown file via Gemini API.

Usage:
    python3 scripts/genai/gen_10_test.py <path-to-test.md> [--level "Grade X Semester Y Unit Z"]

Example:
    python3 scripts/genai/gen_10_test.py data/A8A/a8a-u1/a8a-u1-test.md --level "Grade 8 Semester 1 - Unit 1"

Requires:
    pip install google-genai
    export GOOGLE_API_KEY_FREE=<your key>

Output:
    Saves <same-dir>/<basename>.json next to the source file.
"""

import os, sys, json, argparse, re, random, string
from pathlib import Path
from google import genai
from google.genai import types
from config import get_genai_config, parse_high_flag, parse_paid_flag, get_fallback_api_key, get_fallback_model

def generate_id(length=8):
    return ''.join(random.choices(string.ascii_lowercase + string.digits, k=length))

def extract_json(text: str) -> dict:
    """Extract the first balanced JSON object from a string with fallback repair logic."""
    start = text.find("{")
    if start == -1:
        raise ValueError("No JSON object found in response")
    depth = 0
    end_idx = -1
    for i, ch in enumerate(text[start:], start):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                end_idx = i
                break
    if end_idx == -1:
        raise ValueError("Unbalanced JSON in response")

    candidate = text[start:end_idx + 1]

    # 1. Try standard json.loads with strict=False (allows raw control characters in strings)
    try:
        return json.loads(candidate, strict=False)
    except Exception:
        pass

    # 2. Try trailing comma removal
    cleaned_commas = re.sub(r',\s*([}\]])', r'\1', candidate)
    try:
        return json.loads(cleaned_commas, strict=False)
    except Exception:
        pass

    # 3. Try removing single-line comments // ...
    cleaned_comments = re.sub(r'//.*$', '', cleaned_commas, flags=re.MULTILINE)
    try:
        return json.loads(cleaned_comments, strict=False)
    except Exception:
        pass

    # Fallback to raise exact parse exception
    return json.loads(candidate)

PROMPT_TEMPLATE = """\
You are an expert English curriculum designer and test generator. Generate a Test Sheet JSON by parsing the following test markdown.

RULES:
1. Parse the provided test markdown into a structured JSON file.
2. Structure:
   - `level`: The Grade/Semester info (e.g. "Grade 8 Semester 1").
   - `title`: The display title of the test (e.g. "Unit 1 自测卷").
   - `sections`: Array of section objects.
3. Passage & Mapping Integrity:
   - **Passage Integrity:** You MUST include the **entire full passage/article/dialogue** verbatim (every single sentence, inline parenthetical Chinese annotations like "(洞)" or "(装订)", name prefix, signature, etc.) exactly as it appears in the source markdown. Do NOT summarize, omit, remove, clean up, or truncate any paragraphs, sentences, inline parenthetical Chinese annotations, headers, list items, quotes, or signatures (e.g. keep "Make a hole (洞) at the top of the plate.", "--Jenny", "--Lisa", etc.).
   - **Instruction Mapping Rule:** Always map sections with instructions such as "阅读短文，从所给的选项中选出可以填入空白处的最佳选项，其中有一个多余的选项。", "阅读短文，从方框内所给的选项中选出可以填入空白处的最佳选项，其中有一个多余的选项。", or "从文后的七个选项中选择五个还原到文章中" (typically known as "阅读还原") to the `"cloze-passage-wordbank"` type. Do NOT use `"dialogue-completion"` for non-dialogue reading passage completion exercises.
   - **任务型阅读 / 阅读与表达 Conversion Rule:** Always map the section "任务型阅读" or "阅读与表达" (Task-based Reading / Reading & Expression, which traditionally has open-ended or short-answer questions based on a passage) to the `"multiple-choice"` type under a `"reading-comprehension"` section (instead of short-answer), generate 4 plausible multiple-choice options (`options` array) with one correct answer index (0-3) for each question using AI, and set `"hideOptionsInitially": true` at the section level so that students must first think of their answer before revealing options in the frontend.
   - **Multi-Passage Reading Comprehension Rule:** When a reading comprehension section in the markdown source contains multiple distinct passages (e.g. labeled "### A", "### B", or "Passage A", "Passage B"), you MUST generate each passage as its own separate section object in the `sections` array (e.g. `s2`: "二、阅读理解 A", `s3`: "三、阅读理解 B"), with its own `id`, `title`, `instruction`, `type`: `"reading-comprehension"`, `passage` containing ONLY that passage's text, and its respective subset of `questions`. Do NOT combine multiple distinct passages into a single section.
   - **Visual Diagram Conversion Rule:** If there is any `[*VISUAL: ...*]` diagram description (like a bar chart or graph) inside a passage, convert it into a beautiful, styled, responsive HTML/CSS diagram/chart (with proper bars, colors, labels, legends, etc. using inline CSS layout styles) wrapped in `[HTML: <chart-html>]`. The design must be extremely clean, polished, use modern color palettes, and be readable on light background themes.
   - **Listening Questions & Audio Specification Rule:**
      When a section contains listening comprehension exercises (e.g., instructions like "听对话", "听短文", "根据听到的内容", "听录音", or questions tied to listening scripts under `听力原文` / appendix at the bottom of the markdown):
      - **One Section per Spoken Audio:** Each distinct listening passage or dialogue (e.g., "请听第一段对话, 完成第1、2小题", "请听第二段对话, 完成第3、4、5小题") MUST be its own separate section object in `sections` (e.g., `s1`: "一、听对话 1", `s2`: "二、听对话 2") so that questions 1 and 2 share the first conversation audio at the section level, and questions 3, 4, and 5 share the second conversation audio at their section level.
      - Place the `audio` object at the **section level** (`section.audio`):
        ```json
        "audio": {{
          "text": "Boy: Hi, Amy! Do you often spend your pocket money on toys?\\nGirl: No, not really. I like to save my pocket money.\\nBoy: Then what do you usually do with it?\\nGirl: I buy books and share them with my classmates.\\nBoy: That's wise.",
          "maxReplays": 1
        }}
        ```
      - Do NOT place duplicate `audio` on each individual question item if they share the section dialogue/passage.
      - `audio.text` MUST contain ONLY the spoken English dialogue/monologue verbatim without Chinese directions like "请听第一段对话..." or question guidance.
      - `audio.maxReplays` must be an integer, default to 1.
   - `id`: Unique string ID identifying the section (e.g. "s1", "s2", "s3").
   - `title`: Short, clean, and concise display title (e.g. "一、完形填空", "二、阅读理解").
   - `instruction`: Instruction text in Chinese.
   - `type`: The question type in this section, which must be one of:
     - "cloze-passage" (Passage with inline blanks where each blank has its own independent options)
     - "cloze-passage-wordbank" (Passage with inline blanks filled from a shared option/word pool)
     - "reading-comprehension" (Reading passages with multiple-choice or short-answer questions)
     - "multiple-choice" (Traditional multiple-choice or phonetic choice)
     - "fill-in-the-blank-wordbank" (Fill-in-the-blank from a shared word bank)
     - "fill-in-the-blank-firstletter" (Fill-in-the-blank using a first-letter clue)
     - "definition-matching" (Matching definitions to a word list)
     - "dialogue-completion" (Completing dialogue with candidate sentences)
     - "true-false" (True or False questions)
     - "put-words-in-order" (Putting words/punctuation blocks in order to form a sentence / 连词成句)
     - "story-ordering" (Ordering sentences chronologically based on a passage / 故事排序)
   - `passage`: (Required for `cloze-passage`, `cloze-passage-wordbank`, `reading-comprehension`, `story-ordering`, `true-false` if applicable) Full text string or string array (e.g. `["[HTML: <svg...>]", "1. text [1]..."]` for easier editing of multi-image/comic passages) with blanks represented by "[1]", "[2]", etc.
   - `wordbank`: (Required for `fill-in-the-blank-wordbank`, `cloze-passage-wordbank`, `definition-matching`) Array of strings representing candidate words or sentences.
   - `dialogue`: (Required for `dialogue-completion`) Array of turn objects: `{{ "speaker": string, "text": string }}` where blanks are indicated by placeholders like "[1]".
   - `options`: (Required for `dialogue-completion` and `story-ordering` at section level) Array of candidate sentences (for dialogue) or number strings (e.g. `["1", "2", "3", "4", "5"]` for story-ordering).
   - `audio`: (Optional for listening section) `{{ "text": string, "maxReplays": 1 }}`
   - `questions`: Array of question items.

4. Question item fields:
   - `id`: A unique 8-character alphanumeric string.
   - **Mandatory for EVERY question item in all sections:**
     - `translation`: Chinese translation of the sentence, question prompt, or the context.
     - `explanation`: Detailed grammatical or contextual explanation in Chinese explaining why the answer is correct.
       - **CRITICAL:** Do NOT use option letter identifiers (like "故选A", "故选B", "故选C", "故选D", "答案选A") in `explanation`, because options are shuffled on the frontend and option letters are not shown. ALWAYS refer directly to the actual content of the correct option, formatted as "故选 [correct option text]" (e.g., "故选 grade。", "故选 'No, he isn't.'。").
   - For `cloze-passage`, `cloze-passage-wordbank`, `dialogue-completion`:
     - `blankIndex`: 1-based integer corresponding to the blank `[1]`, `[2]`, etc.
   - For `reading-comprehension`:
     - `type`: Must be specified for each question item under `reading-comprehension` (either `"multiple-choice"` or `"short-answer"`).
   - For `multiple-choice` or `reading-comprehension` (multiple-choice):
     - `prompt`: The question sentence. For phonetic/pronunciation questions requiring visual comparison of specific letters in words, wrap those target letters/groups inside HTML underline tags: `<u>letters</u>` (e.g. `Let's <u>g</u>o to the zoo and see the <u>g</u>iraffes.`). Convert markdown bold markers (e.g. `**l**ove`) in phonetic questions to HTML underline tags (e.g. `<u>l</u>ove`).
     - `options`: Array of strings.
     - `answer`: 0-indexed integer of the correct option.
   - For `reading-comprehension` (short-answer):
     - `prompt`: The question prompt.
     - `answer`: A sample answer string.
   - For `fill-in-the-blank-wordbank` / `definition-matching` / `cloze-passage-wordbank`:
     - `answer`: 0-indexed integer of the correct item in `wordbank`.
   - For `dialogue-completion`:
     - `answer`: 0-indexed integer of the correct sentence in section-level `options`.
   - For `story-ordering`:
     - `prompt`: The English sentence string to be ordered.
     - `answer`: String representing its chronological position (e.g. `"1"`, `"2"`, `"3"`, `"4"`, `"5"`).
     - `isExample`: (Optional boolean) Set to `true` if the question was given as an example in the test paper (e.g. `"第一个答案已给出"`).
   - For `fill-in-the-blank-firstletter`:
     - `prompt`: Question sentence. Use "______" for the blank.
     - `answer`: Correct word string.
   - For `put-words-in-order`:
     - `prompt`: Sequence of scrambled word/punctuation blocks separated by commas or spaces (e.g. `"do, Amy, can, chores, well (.)"`). Punctuation inside brackets such as `(.)` or `(?)` must be treated as an individual word block.
     - `answer`: The correctly ordered full target sentence string (e.g. `"Amy can do chores well."`).
   - For `true-false`:
     - `prompt`: The statement.
     - `answer`: Boolean (`true` or `false`).

Output ONLY valid JSON, no markdown fences, no commentary.

LEVEL LABEL: {level}
{conversion_instruction}
TEST MARKDOWN:
{source}
"""

def main():
    use_high = parse_high_flag()
    force_paid = parse_paid_flag()

    parser = argparse.ArgumentParser(description="Generate test JSON via Gemini API.")
    parser.add_argument("md_file", help="Path to the test markdown file (e.g. data/A8A/a8a-u1/a8a-u1-test.md)")
    parser.add_argument("--level", default="", help='Level label, e.g. "Grade 8 Semester 1"')
    args = parser.parse_args()

    md_path = Path(args.md_file)
    if not md_path.exists():
        print(f"Error: file not found: {md_path}", file=sys.stderr)
        sys.exit(1)

    source = md_path.read_text(encoding="utf-8")
    source_file = md_path.name
    level = args.level or source_file.replace("-", " ").replace(".md", "").title()

    is_a7a_a9 = bool(re.search(r'\b(a7a|a7b|a8a|a8b|a9)\b', str(md_path).lower()) or re.search(r'^(a7a|a7b|a8a|a8b|a9)', md_path.name.lower()))
    
    conversion_instruction = ""
    if is_a7a_a9:
        conversion_instruction = (
            "\n**CRITICAL:** For this unit (A7A/A7B/A8A/A8B/A9), the section '短文填空' "
            "(which asks to fill in the blanks with correct forms of bracketed words) "
            "MUST be converted into the 'cloze-passage' type (multiple-choice format with distractors). "
            "In the `passage` text, keep the bracketed word hint in place next to the blank placeholder "
            "(e.g., 'It's a [20] (wonder) place.'). "
            "For each blank, generate 4 options representing different forms or spellings of the word "
            "(e.g. ['wonderful', 'wonderfully', 'wonder', 'wonders']), with the correct form as the answer "
            "(0-indexed integer)."
        )

    api_key, model_name = get_genai_config(use_high, force_paid=force_paid)

    client = genai.Client(api_key=api_key)
    prompt = PROMPT_TEMPLATE.format(level=level, conversion_instruction=conversion_instruction, source=source)

    print(f"Calling {model_name} for: {md_path}", file=sys.stderr)
    import time
    parsed = None
    gen_config = {
        "temperature": 0.2,
        "response_mime_type": "application/json"
    }
    if "3.5" in model_name:
        gen_config["thinking_config"] = types.ThinkingConfig(thinking_level="minimal")
    elif "3.7" in model_name:
        gen_config["thinking_config"] = types.ThinkingConfig(thinking_budget=0)

    for attempt in range(5):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(**gen_config)
            )
            parsed = extract_json(response.text)
            break
        except Exception as e:
            print(f"Error calling Gemini API / parsing JSON (attempt {attempt + 1}/5): {e}", file=sys.stderr)
            alt_key = get_fallback_api_key(api_key)
            if alt_key and alt_key != api_key:
                print("Switching to alternative API key...", file=sys.stderr)
                api_key = alt_key
                client = genai.Client(api_key=api_key)
            if attempt == 4:
                raise e
            time.sleep(min(30, 2 ** (attempt + 2)))

    # Post-process to ensure all sections and questions have valid structure/IDs
    for i, section in enumerate(parsed.get("sections", []), 1):
        if "id" not in section or not section["id"]:
            section["id"] = f"s{i}"
        
        # Keep section titles clean and concise
        if "title" in section:
            section["title"] = section["title"].strip()

        if "audio" in section and isinstance(section["audio"], dict):
            if "maxReplays" not in section["audio"] or not isinstance(section["audio"]["maxReplays"], int):
                section["audio"]["maxReplays"] = 1
            if "text" in section["audio"]:
                section["audio"]["text"] = section["audio"]["text"].strip()

        for q in section.get("questions", []):
            if "id" not in q or len(q["id"]) != 8:
                q["id"] = generate_id(8)
            if "audio" in q and isinstance(q["audio"], dict):
                if "maxReplays" not in q["audio"] or not isinstance(q["audio"]["maxReplays"], int):
                    q["audio"]["maxReplays"] = 1
                if "text" in q["audio"]:
                    q["audio"]["text"] = q["audio"]["text"].strip()

    # Determine output path
    stem = md_path.stem
    if stem.endswith("-test"):
        out_name = f"{stem}.json"
    else:
        out_name = f"{stem}-test.json"

    out_path = md_path.parent / out_name
    parsed["generated_by"] = model_name
    
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(parsed, f, ensure_ascii=False, indent=2)

    total_questions = sum(len(sec.get("questions", [])) for sec in parsed.get("sections", []))
    print(f"Done! {total_questions} questions -> {out_path}", file=sys.stderr)

if __name__ == "__main__":
    main()
