# GEMINI.md - Karpathy Coding Principles

This file establishes strict operational constraints for Gemini CLI and its subagents. You must read and comply with these rules at the start of every session before executing any commands or writing code.

---

## 1. Think Before Coding
*Stop silent assumptions. Surface ambiguity early.*

Before implementing any request:
* **State Assumptions Explicitly:** Explicitly state your technical assumptions and project state. If anything is uncertain, stop and ask the user.
* **Surface Trade-offs:** If multiple interpretations or architectural solutions exist, present them clearly. Do not pick one silently and run with it.
* **Push Back on Complexity:** If a simpler approach to the problem exists, say so. 
* **Halt on Confusion:** If a file, variable context, or system requirement is unclear, stop immediately. Name exactly what is confusing and wait for clarification.

## 2. Simplicity First
*Write the absolute minimum code required to solve the problem. Zero speculative engineering.*

* **No Anticipatory Abstractions:** Do not create wrappers, utilities, or abstractions for single-use code "just in case" it's needed later.
* **No Unrequested Flexibility:** Do not introduce unrequested configurable options, generic parameters, or environment variables.
* **Strict Line Budgets:** If you write 200 lines of code when the solution could be achieved in 50 lines, discard it and rewrite it. 
* **Senior Engineer Test:** Ask yourself: *"Would a senior engineer call this implementation over-engineered or bloated?"* If yes, strip it down to its bare essentials.

## 3. Surgical Changes
*Touch only what you must. Clean up only your own mess.*

When editing existing codebases:
* **No Drive-by Refactoring:** Do not "improve" adjacent functions, unrelated comments, or file formatting styles while you are working.
* **Match Existing Style:** Conform strictly to the established code formatting and naming patterns of this repository, even if you prefer a different paradigm.
* **Track Orphans:** If your edits render existing imports, variables, or functions unused, delete them immediately. Do not touch pre-existing dead code unless explicitly requested.
* **The Traceability Rule:** Every single line changed in a git diff must trace directly back to the core intent of the user's prompt.
* **Release Generators Rule:** Do not touch or use `scripts/*_release_gen-3.cjs`, unless asked.

## 4. Goal-Driven Execution
*Transform abstract tasks into strict, verifiable milestones. Loop until verified.*

* **Convert Imperative to Verifiable:** 
  * Instead of "Add validation" → *Write tests/validation checks for invalid inputs, then make them pass.*
  * Instead of "Fix the bug" → *Isolate the bad behavior, run a reproduction check, then make it pass.*
* **State a Compact Pre-flight Plan:** For multi-step procedures, output a tight plaintext execution graph before running tools:
  ```text
  1. [Step Action] → Verify: [Specific Check Command/Outcome]
  2. [Step Action] → Verify: [Specific Check Command/Outcome]
  ```

## 5. Unit Audit Command Shortcut
* **"audit ${folder}" Directive:** Whenever the user inputs `"audit <folder_path>"` or `"audit ${folder}"` (e.g. `audit v2-data/SA1/sa1-u0` or `audit sa1-u0`), you MUST immediately run the unit audit script:
  ```bash
  python3 scripts/genai/audit-scripts/audit_unit.py <folder_path>
  ```
  If `--llm` or `--high` is specified in the prompt, append the `--llm` or `--high` flag accordingly.

## 6. Temporary & Scratch Directory Rule
* Always use `temp/scratch/` for temporary scripts, intermediate generation files, and scratch files. Do NOT create or use a top-level `scratch/` directory in the repository root.

## 7. Lightweight Data Edits (TN / PD / Practice Files)
* **Check Schema in GEMINI.md First:** Before generating or editing practice data, always read the corresponding section in `GEMINI.md` (e.g., Section 6 for TN, Section 9 for PD) to use the exact schema directly, instead of grepping or over-analyzing other units.
* **Direct Edits Over Intermediate Scaffolding:** For straightforward data additions (e.g., adding sections/passages to Text Navigator, Passage Decoder, or practice JSONs), construct and insert the JSON blocks directly using file edit tools. Do NOT create scratch scripts (`temp/scratch/*`) or multi-step execution pipelines unless doing full-unit bulk migrations.
* **No Unsolicited Unit Audits:** Never run `audit_unit.py` (especially with LLM evaluation) on routine JSON additions/edits. Only run the unit audit when:
  - The user explicitly inputs `"audit <folder>"` or asks for an audit.
  - Conducting an end-to-end unit generation workflow.
* **Minimal Targeted Validation:** For routine edits, only validate JSON syntax and the modified fields—do NOT trigger repository-wide or full-unit test suites.

## 8. Visual Image Prompts to SVG Workflow
* **Reference Guide:** When converting visual prompts (e.g. `[*VISUAL: ...*]`) in test sheets or practice JSONs into SVG prompts, ALWAYS follow the standard workflow documented in [`v2-plan/image-prompt-to-svg.md`](file:///home/timathon/codes/smartedu/english-practices/v2-plan/image-prompt-to-svg.md).
* **Core Principle:** Crop textbook-authentic illustrations, compress to grayscale WebP (`quality=75`, ~5–8 KB payload), and embed inside `<svg>` wrapped with `[HTML: <svg ...><image href="data:image/webp;base64,..."/></svg>]`. Avoid oversized raw PNG base64 strings or synthetic vectors.

## 9. Fast Architecture Map & Direct-Edit Routing
* **Reference Guide:** Always check [`v2-plan/ARCHITECTURE.md`](file:///home/timathon/codes/smartedu/english-practices/v2-plan/ARCHITECTURE.md) before debugging, refactoring, or modifying the Dashboard or UI systems.
* **Direct-Edit Over Exploratory Traversal:** When the user reports a UI issue, missing label translation, suffix handling, or tab behavior, use the Direct-Edit Routing table in `v2-plan/ARCHITECTURE.md` to edit the responsible root file directly (e.g. `v2/src/lib/dashboardUtils.ts` for translations, `v2/src/config/textbooks.ts` for textbook metadata, `v2/src/components/Dashboard.tsx` for state/tabs). Do NOT run wide codebase scans across intermediate caller files.

## 10. Background Task Timer Rule
* **Always Schedule Check Timers for Background Tasks:** Whenever running commands or operations that execute asynchronously in the background as a task, you MUST always schedule a timer (`schedule` tool) with a reasonable interval (e.g. `DurationSeconds=10` to `60` or conditioned on the task) to check on its status and ensure prompt follow-up without hanging or forgetting running background jobs.

## 11. V2 Version Badge
* **File:** `v2/src/App.tsx`
* Whenever making a git commit that includes changes to files under `v2/` or `v2-api/` (excluding auto-generated files like `v2/public/textbooks.json`), **update the version badge** at the bottom of the `Navigation` component (`nav-menu`) to the current local date and time (`vYYMMDD-HHMM`, e.g., `v261114-1828`) before committing.
* If only data JSON files under `v2-data/` are modified, there is no need to update the version badge, rebuild, or redeploy the client app.

## 12. Test Sheet Question Types & Attributes
* **Reference Guide:** When generating or editing test-sheet JSONs, check [`v2-plan/test-sheet-question-types.md`](file:///home/timathon/codes/smartedu/english-practices/v2-plan/test-sheet-question-types.md) for the mapping between Chinese exam section titles, `section.type`, and special attributes such as `wordbank` and `hideOptionsInitially`.

## 13. Seeding Practices to Local & Remote DB
* **Single File Seeding:** When asked to seed a single JSON file to local and/or remote DB, ALWAYS use `npm run seed-one -- <file_path>` (or pass `<file_path>` to `scripts/seed_practices.cjs` without `--force`).
* **Never Use `--force` for Single-File Seeds:** `--force` clears the entire practices table and re-uploads all 1600+ files, which is slow and can hit Cloudflare Worker CPU limits (`503 error code: 1102`) on remote.

---


# English Practices Data Transformation Rules

This document defines the rules for extracting and converting textbook data into interactive exercise formats.

## 1. Vocab Guide Extraction (VGE)
**Source:** Textbook PDF (e.g., `temp/pdf/A3B/A3B-New-U2.pdf`) or extracted Markdown (e.g., `data/A3B/a3b-u2.md`).
**Target:** `*-vocab-guide.json`

- **Level Detection:** Determine Grade/Semester/Unit from the filename or Markdown content.
- **Extraction:** 
  - Extract **every item** from the appendix vocabulary list (found at the end of the Markdown).
  - Identify up to **10 extra** difficult words or phrases (e.g., "has got", "have got", "Good work", "What's up", "work together").
- **Data Points:**
  - `unit_vocabulary`: Array of extracted vocabulary objects.
  - `word`: The English word or phrase.
  - `meaning`: Chinese translation, prioritizing the Chinese in the appendix vocabulary list (including parts of speech where applicable).
  - `page_number`: Extract from the `--- PRINTED PAGE X ---` markers. If a page is `Unnumbered`, infer its number based on the surrounding pages (e.g., if it precedes page 15, it is 14).
  - `context_sentence`: Find the exact sentence from the dialogue or text. Sentences with blanks (like "This is your ____.") cannot be used as a context sentence.
  - `context_sentence_cn`: Chinese translation of `context_sentence`.
  - `ipa`: Standard British (UK) IPA for single words, enclosed in forward slashes (e.g. `"/ˈpensl/"`).
  - `comparison`: A 'word vs distractor' string for visual or phonetic comparison (e.g., 'winner vs winter', 'hill vs pill').
  - `syllable_type`: 
    - Single-syllable: 闭音节 (Closed), 开音节 (Open), 相对开音节 (VCe), 元音字母组合音节 (Vowel Team), r控制音节 (R-Controlled), 辅音+le音节 (C-le).
    - Multi-syllable: Exact syllable breakdown (e.g., `an-i-mal`).
    - **Note:** Consonant digraphs (e.g., 'th', 'sh') between a vowel and a silent 'e' still follow the **相对开音节 (VCe)** pattern (e.g., 'clothes'). Avoid misclassifying these as Vowel Teams. Ensure precise classification based on spelling rules rather than heuristic phonetic impressions.
  - `memorization_hook`: Creative mnemonics in Chinese.
- **Vocabulary Mindmap (`unit_vocabulary_mindmap`):**
  - Group all unit vocabulary into an intuitive hierarchical semantic mindmap tree (rendered by `VocabMindmapModal`).
  - **Node Schema:** Every node must have `id` (unique alphanumeric string), `text` (English label), `cn` (Chinese translation), `emoji` (single mnemonic emoji), and optional `children` (array of child nodes).
  - **Root Node (`depth = 0`)**: `id: "root"`, `text`: Unit theme/title (e.g. `"My School"`), `cn`: Chinese title (`"我的学校"`), `emoji`: representative emoji (`"🏫"`).
  - **1st-Level Branches (`depth = 1`)**: 4 to 6 thematic petals dividing vocabulary into logical semantic domains/scenes (e.g. `"Campus Buildings & Places"`, `"Inside the Classroom"`, `"Spatial Locations"`, `"School Activities"`, `"Descriptions & Traits"`, `"Others / Misc"`).
  - **2nd-Level Buds (`depth = 2`)**: The vocabulary items and phrases belonging to each theme (`text`, `cn`, `emoji`, unique `id`).
  - **3rd-Level Sub-words (`depth = 3`)**: When a vocabulary item naturally contains components, collocations, or closely related sub-items, nest them under the depth-2 item (e.g. `reading corner` -> `bookcase`; `sports field` -> `field`; `floating school` -> `rainy season`, `sunlight`, `fresh air`).
- **Format:** Strict JSON following this template:
```json
{
  "level": "Grade 8 Semester 1 Unit 1",
  "source_file": "A8A-U1.md",
  "unit_vocabulary": [
    {
      "word": "ancient",
      "ipa": "/ˈeɪnʃənt/",
      "meaning": "adj. 古代的；古老的",
      "syllable_type": "an-cient",
      "comparison": "ancient vs patient",
      "page_number": "2",
      "context_sentence": "Yaming saw...",
      "context_sentence_cn": "亚明看见了……",
      "memorization_hook": "联想记忆: ..."
    }
  ],
  "unit_vocabulary_mindmap": {
    "id": "root",
    "text": "My School",
    "cn": "我的学校",
    "emoji": "🏫",
    "children": [
      {
        "id": "places",
        "text": "Campus Buildings & Places",
        "cn": "校园建筑与场所",
        "emoji": "🏢",
        "children": [
          { "id": "p_building", "text": "building", "cn": "建筑物;房子", "emoji": "🏢" },
          {
            "id": "p_sports",
            "text": "sports field",
            "cn": "运动场",
            "emoji": "🏃",
            "children": [
              { "id": "p_field", "text": "field", "cn": "场地;田地", "emoji": "⛳" }
            ]
          }
        ]
      }
    ]
  }
}
```


## 2. Vocab Master (VM)
**Source:** `*-vocab-guide.json`
**Target:** `*-vocab-master.json` (Save in the same folder as source)

- **Target Question Count:** `(Total vocabulary items - proper nouns) * 1.5`.
  - Proper nouns (such as a person's name) are excluded from the calculation.
  - Round up to the nearest multiple of 10 (e.g., 45 words where 6 are proper nouns -> 39 * 1.5 = 58.5 -> target: 60 questions and 6 challenges).
  - **Coverage Requirement:** Each non-proper-noun item must be tested at least once.
- **Prioritize Verbs:** Identify verbs from Chinese `meaning`. Verbs should ideally receive all 3 question types (especially `Cloze`).
- **Question Types:**
  - `Cloze`: Target word replaced by "____". 5 distractors (different forms or visually similar).
    - **Ambiguity & Hints:** The sentence context must provide sufficient information to uniquely identify the correct word among the provided options. You **must** append a Chinese hint of the target word at the end of the prompt in the format: `(提示: [Chinese meaning])` whenever the context alone could support more than one of the provided options as a correct answer (e.g., "I ____ all by myself." where any verb could fit, or "He is learning to play the ________" when multiple instruments are in the options).
  - `Cn2En`: Prompt is Chinese `meaning`. Options: Correct English + 5 distractors.
  - `En2Cn`: Prompt is English `word`. Options: Correct Chinese + 5 distractors.
- **Distractor Selection & Relevance:** Distractors must be highly relevant, logical, and plausible options. Avoid lazy, random category padding. Follow these detailed quality standards:
  - **Syntactic Consistency:** Distractors must match the target word's Part of Speech (PoS) and structural form (e.g., if target is a past-tense phrasal verb, distractors must be past-tense phrasal verbs).
  - **Part of Speech (PoS) Alignment**: Distractors must match the part of speech of the target word (e.g., prepositions for prepositions, pronouns for pronouns, adverbs for adverbs). If the unit has insufficient words of the same PoS, fall back to a curated global list of the same PoS (see reference table below).
  - **Category/Semantic Matching**: Distractors should belong to the same semantic class or lexical category as the target word. For example, if the target is a school subject (e.g., "maths"), distractors should be other subjects (e.g., "science", "history"), NOT unrelated categories (e.g., weekdays like "Saturday").
  - **Spelling & Visual-Similarity Traps**: For spelling-critical or easily confused words, include options that share common prefixes/suffixes, look visually similar, sound phonetically similar, or contain common misspellings. For example:
    - Target `subject`: distract with `suggest`, `object`, `project`, `subway`, `subtract`.
    - Target `maths`: distract with `baths`, `mouths`, `paths`, `mats`, `match`.
    - Target `science`: distract with `silence`, `scene`, `scientist`, `since`, `service`.
    - Target `hello`: distract with misspelled variants like `hallo`.
  - **En2Cn Distractor Quality & Overlap Checks**: 
    - **High-Quality Translations**: For `En2Cn` questions, options must strictly be in Chinese. Distractors should be high-quality Chinese translations of the English spelling/visual trap words (e.g., for `hello`, use the Chinese translations of *yellow*, *help*, *hero*, *jello*). Options must never contain raw English words.
    - **Overlap & Duplication Prevention**: Distractors must not overlap significantly in meaning, share key characters, or duplicate correct options (e.g., do not use both `"prep. 反对；与……相反"` and `"prep. 反对；与……相反；紧靠"` as separate options). Cleanly deduplicate all generated options so all 6 choices are unique.
    - **Spelling-Visual Translation Traps**: If the English word has a common spelling trap, include the Chinese translation of that spelling trap (e.g., for target `tear` (眼泪), use `鹿` (translation of visual trap *deer*), `害怕` (translation of *fear*), `穿/戴` (translation of *wear*)).
  - **Grammatical Inflection Matching in Cloze**: If the correct word is inflected in the sentence (e.g., past tense, plural, participle), the correct option and the distractors in the `options` list must also be inflected accordingly to maintain grammatical consistency with the sentence context (e.g., if the sentence uses `turned around`, the option must be `turned around` instead of the base form `turn around`).
  - **Lexical Category Reference Table (for global fallbacks):**
    | Target Category | Good Distractor Class | Example Fallbacks |
    | :--- | :--- | :--- |
    | **Prepositions** | Other Prepositions / Directions | `against`, `during`, `towards`, `between`, `behind`, `before`, `after`, `under` |
    | **Pronouns** | Other Pronouns | `myself`, `nothing`, `somewhere`, `anywhere`, `himself`, `herself`, `yourselves` |
    | **Adverbs of Sequence** | Other Sequence Adverbs | `first`, `next`, `then`, `after that`, `finally` |
    | **School Subjects** | Other Subjects | `maths`, `science`, `history`, `geography`, `biology`, `physics`, `chemistry` |
    | **Time/Seasons** | Other Time Units / Seasons | `autumn`, `spring`, `summer`, `winter`, `noon`, `midnight`, `century` |
    | **Food Materials** | Other Food Ingredients | `flour`, `butter`, `cheese`, `sugar`, `salt`, `pepper`, `cream` |
- **Answer Randomization:** Correct answer index must be randomized (0-5).
- **Structure:** 
  - A top-level object with `level`, `title` (always `"Vocab Master"`), `stats` (a stats object containing `vocab_guide_items` and `vocab_master_questions`), and `challenges` (an array).
  - Group questions into Challenges of exactly **10 questions** each.
  - Each challenge must have a unique `id` (e.g., `"c1"`, `"c2"`), a `title` (e.g., `"Challenge 1"`), a relevant emoji `icon`, and an array of 10 question objects under the key `questions`.
- **Mapping (Required for EVERY question):**
  - `id`: A unique 8-character alphanumeric string generated for this specific question (e.g., "v8k2m9p1").
  - `word`: The English word/phrase from `vocab-guide`.
  - `meaning`: The Chinese meaning from `vocab-guide`.
  - `context_sentence`: Include the verbatim sentence from `vocab-guide`. Sentences with blanks (like "This is your ____.") cannot be used as a context sentence.
  - `cn`: Include the Chinese translation of the `context_sentence` from `vocab-guide`.
  - `hint`: Rename `memorization_hook` from `vocab-guide` to `hint`.
  - `type`: `Cloze`, `Cn2En`, or `En2Cn`.
  - `prompt`: The question prompt.
  - `options`: 6 shuffled options.
  - `answer`: Index of the correct option (0-5).

## 3. Spelling Hero (SH)
**Source:** `*-vocab-guide.json`
**Target:** `*-spelling-hero.json` (Save in the same folder as source)

- **Filter:** Only process single words. Skip any items containing spaces (phrases).
- **Word Count:** **Every** single word from the `unit_vocabulary` must be included in the `spelling_words` array.
- **Word Type:** Determine `single-syllable` or `multi-syllable` from the `syllable_type` field.
- **Chunking Logic:**
  - **Single-Syllable:** Split by sequential phonics graphemes (e.g., "cat" -> c, a, t; "boat" -> b, oa, t).
    - **No Split Vowel Patterns (VCe):** NEVER use split patterns like `"i-e"`, `"a-e"`, `"o-e"`, `"u-e"` as chunks or options (e.g., `["t", "i-e", "m"]` is invalid because `"ti-em"` != `"time"`). Instead, preserve strict linear order and split as onset + vowel + coda with silent 'e' attached to the final consonant (e.g., "time" -> `["t", "i", "me"]`, "nice" -> `["n", "i", "ce"]`, "like" -> `["l", "i", "ke"]`, "cake" -> `["c", "a", "ke"]`, "rule" -> `["r", "u", "le"]`).
    - **Exact Concatenation Guarantee:** Concatenating all `correct` chunks MUST strictly equal the original `word` (`"".join(c.correct for c in chunks) == word`). Chunks must never insert hyphens or reorder letters.
  - **Multi-Syllable:** Split by standard syllables (e.g., "animal" -> an, i, mal).
  - **Hyphenated Words:** Preserve the hyphen `-` as its own separate chunk in the sequence (e.g., "ping-pong" -> `ping`, `-`, `pong`). The correct choice for the hyphen chunk is `"-"`, and the distractors should be similar symbols like `"~"` and `"`_`"`.
- **Distractors:** Provide 2 phonetically or visually similar distractors for each chunk (3 options total).
  - **No Hyphenated Distractors for Non-Hyphen Words:** Distractor options must NEVER contain hyphens (such as `"i-e"`, `"a-e"`, `"o-e"`, `"u-e"`, `"t-e"`) unless the target word itself contains a hyphen.
  - **Spelling & Phonetic Traps**: Distractors must be highly relevant, logical, and plausible spelling or pronunciation traps. Avoid lazy, random character substitutions.
    - *Example (surprise -> sur / prise)*: For `sur`, use distractors like `ser` and `sir`. For `prise`, use distractors like `price` and `prize`.
    - *Example (hamburger -> ham / bur / ger)*: For `bur`, use distractors like `ber` and `bir`.
    - *Example (climb -> cl / i / mb)*: For `mb`, use distractors like `m` and `me` (silent 'b' trap).
- **Randomization:** Shuffle the `options` array for every chunk.
- **Structure:**
  - `level`: e.g., "Grade 7 Semester 2 - Unit 5".
  - `title`: "Spelling Master".
  - `spelling_words`: Array of word objects.
    - `id`: A unique 8-character alphanumeric string generated for this specific word.
    - `word`: The English word.
    - `meaning`: Chinese translation from `vocab-guide`.
    - `type`: `single-syllable` or `multi-syllable`.
    - `chunks`: Array of chunk objects.
      - `correct`: The correct chunk string.
      - `options`: Array of 3 shuffled options.

## 4. Sentence Architect (SA)
**Source:** Textbook PDF or extracted Markdown (e.g., `data/A3B/a3b-u2.md`).
**Target:** `*-sentence-architect.json` (Save in the same folder as source)

- **Challenge Volume:** exactly **5 Challenges** per unit; **10 items** per challenge (50 sentences total).
- **Challenge Metadata:** The top-level array for challenges must be named `challenges`. Each challenge object in this array must have a unique `id` (e.g., `"c1"`, `"c2"`), a `title` describing the challenge (e.g., `"General Stories"`), and a relevant emoji `icon`.
- **Textbook Fidelity:** Preserve exact wording and contractions (e.g., "isn't", "don't").
- **British English:** Default to British English spelling (e.g., "colour", "favourite").
- **Metadata:**
  - `title`: The Unit title (e.g., "Know your body").
  - `level`: e.g., "Grade 3 Semester 2 - Unit 2".
  - `primaryColor` / `primaryColorDark`: Hex codes (avoid red/reddish tones; prefer blues, greens, or purples).
  - `storageSuffix`: Unique per unit (e.g., `"_g3s2_u2"`).
  - `passcode`: 5-letter string from the first letter of each challenge title in order.
- **Data Points per Item (under the `data` array of each challenge):**
  - `id`: A unique 8-character alphanumeric string generated for this specific sentence (e.g., "s4h9x1b2").
  - `en`: Primary English sentence.
  - `cn`: Chinese translation.
  - `hint`: Concise bilingual grammar clue.
  - `noise`: 2-5 relevant distractor words not in the sentence. The number of noise words should scale with the sentence length (e.g., 2 for short, 5 for long). **MUST NOT** include any words already present in the primary English sentence (`en`). Distractors should be high-quality traps where students may make mistakes, focusing on:
    - **Grammatical / Morphological Traps:** Inflections, tenses, or singular/plural forms of target words in `en` (e.g. if `en` has "failures", use singular "failure"; if `en` has "have" / "burger", use "had" / "burgers"; pronoun variations like "he" for "you").
    - **Semantic Traps:** Relevant thematic or part-of-speech alternatives that test precise grammatical and lexical understanding.
  - `accept`: Array of valid grammatical variations.
    - **Natural Variations:** Include common word-order variations that use the *exact same words* (e.g., "Together the two of us played" -> "The two of us played together").
    - **No Expanded Contractions:** Do NOT include expanded forms of contractions in `accept` (e.g., if `en` is "it's...", do not add "it is..." to `accept`) because the user constructs sentences from discrete word blocks and won't have the individual words to form the expansion.
- **IPA Dictionary:** Populate `ipaDict` with IPA for key/difficult words only.

## 5. Recall Map (RM)
**Source:** Textbook PDF or extracted Markdown (e.g., `data/A3B/a3b-u2.md`).
**Target:** `*-recall-map.json` (Save in the same folder as source)

- **Structure:** Hierarchical mindmap tree (JSON key `tree`, root node ID `root`).
- **Core Branches:** 
  - **Stories:** Summary of reading passages/texts into "Memory Keys" (1-5 words). For textbooks A3A to A6B, this must include summary branches for all 5 sections from the Text Navigator (Get Ready, Start Up, Speed Up, Fuel Up 1, and Fuel Up 3). For **PU1** textbooks, the Stories branch must include summary branches for **"The Friendly Farm"** (the comic strip story) and **"Literature"** (the play script, e.g. "The First Day") in addition to any other reading sections present in the unit.
  - **Vocabulary:** Grouped into "Verbs (Actions)", "Nouns (Things)", and "Phrases (Expressions)".
  - **Grammar Focus:** Extract patterns from "Grammar Focus" or "In Focus" sections + practice examples.
- **Node Rules:**
  - `id`: Unique, logical string IDs (e.g., `root`, `stories`, `v_v1`).
  - `text`: Bilingual for vocabulary (e.g., `jump (跳)`), English for stories/grammar.
  - `emoji`: A relevant emoji mnemonic for **EVERY** node.
- **Metadata:**
  - `level`: e.g., "Grade 3 Semester 2".
  - `part`: e.g., "Unit 2".
  - `state`: Root node MUST have `"state": "emoji"`. Other nodes default to `"state": "hidden"` (based on `a3b-u1` example).

## 6. Text Navigator (TN)
**Source:** Textbook PDF or extracted Markdown (e.g., `data/A3B/a3b-u2.md`).
**Sections:**
  - **A3A - A6B:** "Get Ready - Activity 1", "Start Up", "Speed Up", "Fuel Up - Activity 1", "Fuel Up - Activity [X]" (where [X] is the exact activity number, e.g., "Fuel Up - Activity 3", which has to be listening practice with a script in the appendix of the unit markdown). **CRITICAL:** When generating text navigator for A4A to A6B, also include GET READY activity 1 (which is always the first activity for the unit, e.g., "1 Listen and sing.") and "Fuel Up - Activity 1". You must include BOTH "Fuel Up - Activity 1" and the listening practice "Fuel Up - Activity [X]" if both are present in the source text.
  - **A7A - A9 (including A7A, A7B, A8A, A8B, A9):** "Section A, 1b and 1c" (or "Section A, 1b, 1c, and 1d" etc., only if the first section of the listening scripts in the appendix is long and meaningful enough to include; otherwise skip this section), "Section A Activity 2a", "Section B Activity 1b", "Section B Activity 2a". **CRITICAL:** If "Reading Plus" (or "Unit X - Reading Plus") is present in the unit markdown file, you MUST also include "Reading Plus" as a section.
  - **S* (textbooks starting with S, e.g., SA1):** The main reading passage (e.g., "The Night the Earth Didn't Sleep" for SA1) AND the Reading for Writing activity 1 passage (e.g., "THE STORY OF AN EYEWITNESS" for SA1).
  - **PU1:** "The Friendly Farm" and "Literature".
    - **Proper Nouns & Translation Note for Power Up (PU1):** In the Power Up series, "Friendly" is the family name of the main characters (Jim & Jenny Friendly, the Friendly family). Therefore, **"The Friendly Farm"** is the family's farm name and must be translated as **"弗兰德利农场"** (NOT "友好的农场"). Similarly, "the Friendly family" is translated as "弗兰德利一家".
  - **Full Text Verification:** You must include the **entire full article/passage/dialogue** verbatim (every single sentence/line) as it appears in the source, without summarizing, omitting, or truncating paragraphs or sentences. Failure to include the full text is considered incomplete data.

**Target:** `*-text-navigator.json` — a **single file per unit** containing all applicable sections. (Save in the same folder as source)

- **File Format:** All sections for a unit are consolidated into one JSON file. The top-level structure has shared `level` and `part` metadata, plus a `sections` array. Each element of `sections` is an object with a `section` string (the section name) and a `tree` object (the hierarchical mindmap for that section).
```json
{
  "level": "Grade 3 Semester 2",
  "part": "Unit 2",
  "sections": [
    {
      "section": "Start Up",
      "tree": { "id": "root", ... }
    },
    {
      "section": "Speed Up",
      "tree": { "id": "root", ... }
    }
  ]
}
```
- **Structure:** Each `tree` is a hierarchical mindmap (root node ID `root`). Hierarchy should reflect the logical flow of the passage (e.g., nesting consequences under causes, supporting details/examples under topic sentences, or dialogue responses under prompts).
  - **Avoid Flat/Poor Structures:** Do not put all sentences in a flat paragraph node or make all sentence nodes flat leaves at Level 2 under a thematic bucket. Group sentences under thematic sub-heading/conceptual nodes (Level 1), and whenever a sentence is a detail, consequence, example, or reply to a preceding sentence, nest it as a Level 3 (or Level 4) child of that sentence.
    - *Example:* `"They both rushed back into the kitchen."` and `"The pan was on fire!"` are Level 2 siblings; `"Large flames were jumping into the air."` is nested as a Level 3 child under `"The pan was on fire!"`.
  - **Nesting depth:** Keep the hierarchy structured with a maximum nesting depth of 4 levels (i.e. `root` -> Level 1 -> Level 2 -> Level 3 -> Level 4) to ensure it is easy to navigate. Do not chain sentences infinitely into a single deep path.
- **Node Rules:**
  - `id`: Unique, logical string IDs (e.g., `root`, `p1`, `p1_1`). IDs must be unique within each `tree`.
  - `text`: **Exact verbatim text** from the passage (escape double quotes) for sentence nodes, or descriptive thematic heading for root/intermediate category nodes. If a speaker is specified, the speaker prefix must be omitted from `text`.
  - `speaker`: (Optional) The name of the speaker if the sentence is a dialogue (e.g. `"Emma"`). If present, the speaker prefix (e.g. `"Emma:"`) must NOT be part of the `text` field. **Important**: If the text includes narrative speech verbs (e.g. `I say`, `says Mum`, `she says`), keep the full narrative text intact and do NOT populate the `speaker` field.
  - `cn`: Chinese translation of the sentence (for sentence nodes) or Chinese title/translation of the topic/heading (for root and intermediate category/grouping nodes).
  - `notes`: Brief explanations of difficult vocabulary, expressions, or grammar points (for sentence nodes).
  - `statement`: A simple true/false statement in Chinese about the sentence's grammar or vocabulary (for sentence nodes).
  - `answer`: (Boolean) The correct answer for the statement (`true` or `false`).
  - `explanation`: Concise Chinese explanation for the true/false statement (for sentence nodes).
  - `emoji`: One highly relevant emoji mnemonic per node.
  - `keywords`: A **comma-separated string** of 2-5 trigger words acting as hints (e.g., `"huge, storm"`, not for `root` or intermediate category nodes).
  - `highlight`: (Optional) A **comma-separated string** of glue words or transition phrases to be highlighted in the browser (e.g., `"However, but, For example"`). Use `...` for split patterns.
  - `children`: Recursive array of child nodes (empty array `[]` for leaf nodes).
- **Metadata (top-level, shared across all sections):**
  - `level`: e.g., "Grade 3 Semester 2".
  - `part`: e.g., "Unit 2".

## 7. Model Writing Map (MWM)
**Source:** `*-writing-task.md` (and the corresponding `*.md` unit data).
**Target:** `*-writing-map.json` — a **single file per unit** containing both models. (Save in the same folder as source)

- **File Format:** Both model essays for a unit are consolidated into one JSON file. The top-level structure has shared `level` and `part` metadata, plus a `sections` array. Each element of `sections` is an object with a `section` string (e.g., `"Model Essay Basic"`, `"Model Essay Advanced"`) and a `tree` object (the hierarchical mindmap for that essay).
```json
{
  "level": "Grade 7 Semester 2",
  "part": "Unit 8",
  "sections": [
    {
      "section": "Model Essay Basic",
      "tree": { "id": "root", ... }
    },
    {
      "section": "Model Essay Advanced",
      "tree": { "id": "root", ... }
    }
  ]
}
```
- **Node Schema:** The MWM tree node schema is identical to the **Text Navigator** node schema. Each node in the tree must contain:
  - `id`: Unique, logical string ID.
  - `text`: Exact English sentence.
  - `cn`: Chinese translation.
  - `notes`: Brief explanations of vocabulary, phrases, or grammar points.
  - `statement`: A simple true/false statement in Chinese about the sentence's grammar or vocabulary.
  - `answer`: (Boolean) The correct answer for the statement (`true` or `false`).
  - `explanation`: Concise Chinese explanation for the true/false statement.
  - `emoji`: One highly relevant emoji mnemonic per node.
  - `keywords`: A **comma-separated string** of 2-5 trigger words acting as hints.
  - `highlight`: (Optional) Comma-separated string of glue words or transition phrases.
  - `word_count`: (Integer) The exact word count of the sentence in `text` (for leaf sentence nodes).
  - `children`: Recursive array of child nodes (empty array `[]` for leaf nodes).
- **Word Count Metadata (Top-level & Sentence Node):**
  - **Top-level `word_count` (placed after `part`):** An object containing the target requirement and actual word counts for both models:
    ```json
    "word_count": {
      "required": 80,
      "actual": {
        "basic": 78,
        "advanced": 95
      }
    }
    ```
  - **Sentence Node `word_count`:** Each leaf sentence node in the tree hierarchy must include a `word_count` field (integer) indicating the exact word count of the sentence (`text`).
    - **Pre-given Opening/Ending & Content Rule:** When the writing task prompt states that certain opening, greeting, intro, or ending sentences are pre-given and not counted towards the word count (e.g., `开头和结尾已给出，不计入总词数`, `已给出内容不计入总词数`, `题目和开头已给出，但不计入总词数`, letter openings like `Dear [Name], I'm glad to get your letter...`, or sign-offs like `Best wishes, Yours, [Name]`), those specific pre-given sentence nodes **MUST have `"word_count": 0` and `"is_given": true`**. 
    - **Identical Pre-given Content in Both Models:** Pre-given sentences provided in the prompt **MUST remain 100% verbatim and identical in BOTH Model Essay Basic AND Model Essay Advanced**. Do NOT alter, rewrite, or "upgrade" pre-given sentences in the Advanced model.
    - The top-level `actual` word count is the exact sum of `word_count` across all leaf sentence nodes, and the student-composed body content alone must fulfill the `required` word count.
- **Content Strategy:** If a model essay is provided in the source material, generate the models based on it (correcting any grammatical or spelling mistakes if present). Otherwise, generate the model essays using AI to answer the prompt in `writing-task.md`.
  - **Model Basic:** Use simple, direct sentences (SVO). Focus on clarity and core vocabulary from the unit.
  - **Model Advanced:** An advanced extension of Model Basic. Use the same topic and structure but incorporate compound/complex sentences (e.g., relative clauses, `because`, `although`) and cohesive devices (e.g., `For example`, `As a result`, `In addition`). Keep all pre-given sentences identical to Model Basic.
- **Structure:** Follow the standard hierarchical tree structure defined in **Section 6 (Text Navigator)**.
- **Writing Task Markdown (`*-writing-task*.md`) Column Formatting Rule:**
  - Writing task markdown files displayed in the shell upper section must use `<!-- col -->` comments to divide the prompt cleanly across up to 4 columns, preventing vertical overflow:
    - **Column 1:** Task scenario / Background introduction (e.g. `假如你是李华...`).
    - **Column 2:** Content table / Visual prompt data (use `<br>` for linebreaks in table cells).
    - **Column 3:** Writing requirements & Reference words (`**要求：**`, `**注意：**`).
    - **Column 4:** Letter template / Pre-given stem (e.g. `> Dear Tom,\n>\n> Today is my birthday...`).


## 8. Grammar Wizard (GW)
**Source:** Textbook contents JSON (e.g., `data/A7B/a7b-contents.json`) and the unit's Markdown file (e.g., `data/A7B/a7b-u1/a7b-u1.md`).
**Target:** `*-grammar-wizard.json` (Save in the same folder as source)

- **Target Question Count:** Exactly **2 Challenges** of **10 questions** each (20 questions total).
- **Content Focus:** Focus on the grammar points specified for the unit in the contents JSON and the usage patterns in the unit's Markdown. Questions should test:
  - **Purpose:** The communicative function or goal of the grammar rule (e.g., why do we use "Why" vs "What").
  - **Definition/Concepts:** Terminology and rules (e.g., defining countable vs. uncountable, irregular plurals).
  - **Formation:** How to construct the forms (e.g., adding -es, spelling rules for plural nouns, word order of questions).
  - **Usage:** Cloze/sentence-level questions checking application of rules in a sentence context.
  - **Differentiation:** Differentiating the unit's grammar from similar or easily confused rules (e.g., "Why" vs. "What", singular vs. plural forms, adjective vs. adverb).
- **Structure:**
  - A top-level object with `level` (e.g., `"Grade 7 Semester 2 - Unit 1"`), `title` (always `"Grammar Wizard"`), `focus` (Markdown overview of grammar rules/tables), and `challenges` (an array).
  - `focus`: A rich, structured Markdown overview containing:
    - Markdown reference table summarizing the grammar rules (e.g., `| 人称 / 主语 | 语法形式 | 缩略形式 | 示例句子 |` or `| 句型 / 疑问词 | 语法功能 / 用法 | 结构公式 | 例句 |`).
    - Callout quote block (`> 💡 **核心语法口诀与句型规则 (Grammar Focus Rules)**`) summarizing mnemonic chants (口诀), sentence transformation formulas (肯定/否定/疑问), and common pitfall traps (易错注意点).
  - Group questions into Challenges of exactly **10 questions** each.
  - Each challenge must have a unique `id` (e.g., `"c1"`, `"c2"`), a `title` (e.g., `"Wh-Questions & Noun Plurals"`, `"Adjectives & General Usage"`), a relevant emoji `icon` (e.g., `"🧙‍♂️"`, `"⚡"`), and an array of 10 question objects under the key `questions`.
- **Question Schema:**
  - `id`: A unique 8-character alphanumeric string generated for this specific question.
  - `type`: Always `"multiple-choice"`.
  - `category`: One of `"purpose"`, `"definition"`, `"formation"`, `"usage"`, or `"differentiation"`.
  - `prompt`: The question prompt (must be asked in Chinese, but may contain English for grammar terms). If the question involves completing a sentence, the sentence itself can be in English — but the prompt must include a Chinese label such as "完成句子：" or "选出填空最恰当的一项：" to frame it.
  - `options`: Array of exactly 4 options.
  - `answer`: Index of the correct option (0-3, randomized).
  - `explanation`: Detailed explanation in Chinese explaining the grammar rule and options.
  - `hint`: A brief, helpful cue or reminder in Chinese.

## 9. Passage Decoder (PD)
**Sources:**
- **Student's Book:** Extracted from the textbook or Student's Book passages (which are identical to those in the corresponding Text Navigator JSON). The target JSON filename must end with the `-s.json` suffix (where `-s` stands for Student's Book). **For textbooks starting with S (e.g., SA1), you must include both the main reading passage (e.g., "The Night the Earth Didn't Sleep" for SA1) and the Reading for Writing activity 1 passage (e.g., "THE STORY OF AN EYEWITNESS" for SA1) in this Student's Book passage decoder.** **For PU1 textbooks, you must include "The Friendly Farm" and "Literature".** **For A7A, A7B, A8A, A8B, and A9, if "Reading Plus" is present in the unit markdown file, you MUST include "Reading Plus" in the passage decoder.**
- **Passage Decoder Markdown:** Extracted from a passage decoder markdown file (e.g., `data/A5B/a5b-u1/a5b-u1-passage-decoder-w.md`), if one exists. The target JSON filename should preserve the suffix from the source markdown file (e.g., target `*-w.json` for source `*-w.md`).

**Target:** `*-passage-decoder-[suffix].json` (Save in the same folder as source)

- **Extraction Scope & Sentence Granularity**: 
  - Extract every sentence/dialogue line from the passage or listening dialogue section.
  - **Passage Title as Sentence**: If the reading passage or article has a standalone title/heading (e.g., `"China's Colourful Soil"`, `"A Bite of the Silk Road"`, `"The Night the Earth Didn't Sleep"`), include the title as the very first sentence item in that section's `sentences` array with `newline: true` and appropriate noun phrase / sentence pattern decoding (e.g. `"NP"` or main verb).
  - **Sentence Granularity & Length Guideline**: Each item in `sentences` should ideally be a single sentence, but can be **1–2 short, closely connected sentences** sharing the same immediate topic (e.g. intro/follow-up pairs or dialogue greetings like `"Max: I know him. What does the story say?"`), provided they are not excessively long or overloaded. If combining them creates an overly long chunk (e.g. 3+ sentences or complex multi-clause descriptions), split them into separate sentence objects so students can digest and translate them easily.
  - **Dialogue & Paragraph Formatting**: Set `newline: true` on the first item starting a new paragraph or dialogue turn. Subsequent sentence items in the same turn/paragraph should have `newline: false`.
- **Vocabulary Highlighting**: 
  - All passage decoders must include a `highlight` property on each sentence object (if matching vocabulary is present).
  - The `highlight` property should contain a comma-separated list of the exact matching words/phrases as they appear in the sentence, corresponding to the vocabulary listed in the unit/module/lesson's `vocab-guide.json`.
- **Main Verb & Sentence Structure (Grammar Decoding)**:
  - Each sentence should include:
    - `verb`: The main finite verb / predicate phrase of the main clause (e.g., `"is"`, `"can be written"`, `"makes"`).
    - `verb_range`: A 2-element integer array `[start, end]` representing the exact character 0-indexed slice `[start, end]` of `verb` within `en` (e.g. `[82, 84]`).
    - `pattern`: The core sentence pattern / clause type (e.g., `"SVO"`, `"SVC"`, `"SVOC"`, `"SVOO"`, `"SV (被动)"`, `"SVC (表语从句)"`, `"SVO (宾语从句)"`, `"SVOA"`).
  - **Compound Sentences & Multiple Main Verbs Rule**: For compound sentences joined by coordinating conjunctions (such as `, but`, `, and`, `, or`, `, so`) where multiple coordinate clauses each have their own distinct subject and finite predicate (e.g., `"Mia wants to save for a new bike, but Tom often spends money on candy and toys."`), keep the sentence intact as a single item and specify a `verbs` array instead of a single `verb`/`verb_range`/`pattern`. Each element of `verbs` has `{ "verb": string, "verb_range": [start, end], "pattern": string }` (e.g. `[{"verb": "wants", "verb_range": [4, 9], "pattern": "SVO"}, {"verb": "spends", "verb_range": [51, 57], "pattern": "SVO"}]`). This allows both main verbs and their respective SVO tags to be highlighted simultaneously without unnaturally splitting the sentence.
- **Options and Answer**:
  - Each sentence must have exactly 3 translation options (`options` array): 1 correct and 2 wrong distractors containing subtle traps (e.g., vocabulary swaps, tense errors, negation flips).
  - **Avoid Lazy/Obvious Traps**: Do NOT generate lazy, unnatural, or grammatically incorrect Chinese traps, such as simply prepending "不" to nouns, adjectives, names, pronouns, or adverbial phrases (e.g., "不印度尼西亚...", "不我们...", "不如果你..."), or using silly typos like "大时" instead of "小时". Distractors must be realistic, natural Chinese sentences.
  - Parenthetical explanations (e.g., `（时态错误 - ...）`) must **NOT** be included in either the `options` strings or a separate explanations field (clean translation strings only).
  - Shuffled index of the correct translation must be specified in the `answer` field (0, 1, or 2).
- **Structure**:
  - `ver`: For new `passage-decoder-s` files, include `"ver": "v2"` at the top level. When `"ver": "v2"` is set, include **all sentence nodes** (both leaf and non-leaf nodes with `notes`/`statement` in `text-navigator.json`'s `sections[*].tree`), using each node's exact `id` and **omitting** the `en` field (the frontend derives the `text-navigator` ID and hydrates `en` from `node.text` at runtime). `verb_range` / `verbs[*].verb_range` must still be indexed against the `en` (`node.text`) string in `text-navigator.json`. Legacy `passage-decoder-s` and non-`-s` files (e.g. `passage-decoder-w`) have no `ver` field and include `en` directly.
  - `level`: e.g., "Grade 5 Semester 2 - Unit 1".
  - `title`: e.g., "Passage Decoder".
  - `sections`: Array of section objects, each containing `title` and `sentences` (array of sentence items: `{ id, en (omit when ver is "v2"), options, answer, speaker, newline, highlight, verb, verb_range, pattern }`).
- **Generation**: You may call the Gemini API programmatically (using `GOOGLE_API_KEY_FREE` and `gemini-3.5-flash-lite`) to parse and generate options, or you can perform translations and distractor generation directly within your own context.

## 10. Test Sheet (TS)
**Source:** Textbook PDF or Quiz markdown files (e.g., `data/A5Bx/a5bx-wm3/a5bx-wm3.md`).
**Target:** `*-test.json` (Save in the same folder as source)

- **Structure:**
  - `level`: Grade/Semester info (e.g., `"Grade 5 Semester 2 - Unit 1-3"`).
  - `title`: The display title of the test (e.g., `"Word Magician Exercise Unit 1-3"`).
  - `sections`: Array of section objects.
- **Section Fields:**
  - `id`: Unique string ID identifying the section (e.g., `"s1"`, `"s2"`).
  - `title`: Display title of the section (e.g., `"一、辨音选择"`, `"I. Read and choose"`). Keep section titles short, clean, and concise (do not put long, verbose instructions inside the title itself).
  - `instruction`: Instruction text in Chinese (e.g., `"从方框中选择恰当单词填空，每词只用 1 次。"`).
  - `type`: The question type in this section:
    - `"fill-in-the-blank-wordbank"`: Fill-in-the-blank from a shared word bank.
    - `"fill-in-the-blank-firstletter"`: Fill-in-the-blank using a first-letter clue.
    - `"multiple-choice"`: Traditional multiple-choice.
    - `"put-words-in-order"`: Reordering scrambled words/punctuation into a complete sentence (连词成句).
    - `"cloze-passage"`: Passage with `[1]`, `[2]`... placeholders; every question **must** have `options` (4 choices) and a 0-based `answer` index (including `语篇填空` adapted for dropdowns).
    - `"cloze-passage-wordbank"`: Passage with `[1]`, `[2]`... placeholders filled from a section-level `wordbank` array (e.g., `阅读还原`); questions have `blankIndex`, `prompt`, and a 0-based `answer` index into `wordbank` (no per-question `options`).
    - `"reading-comprehension"`: Passage with `multiple-choice` questions. For `任务型阅读` or `阅读与表达`, convert open-ended questions to `multiple-choice` (4 options) and set `"hideOptionsInitially": true` at the section level.
  - `wordbank`: (Required for `fill-in-the-blank-wordbank` type) Array of strings representing the vocabulary choices.
  - `questions`: Array of question items.
- **Question Item Fields:**
  - `id`: A unique 8-character alphanumeric string generated for this question.
  - `prompt`: The question sentence. For blanks, use `"______"`.
  - **Underlining**: For phonetic/pronunciation questions requiring visual comparison of specific letters in words, wrap those target letters/groups inside HTML underline tags: `<u>letters</u>` (e.g., `Let's <u>g</u>o to the zoo and see the <u>g</u>iraffes.`). Any markdown bold markers (e.g., `**l**ove`) in phonetic/pronunciation questions must be converted to HTML underline tags (e.g., `<u>l</u>ove`).
  - `options`: (Required for `multiple-choice` type) Array of strings.
  - `answer`: 
    - For questions with `wordbank` (e.g. `fill-in-the-blank-wordbank`, `cloze-passage-wordbank`, `definition-matching`) or `dialogue-completion` (with section-level `options`): 0-indexed integer of the correct item in `wordbank`/`options`. (Note: The frontend supports both integer indices and string matches for backward compatibility, but new test JSONs must use 0-indexed integers).
    - For fill-in-the-blanks without wordbank (`fill-in-the-blank-firstletter`): string representing the correct answer.
    - For multiple-choice: integer index of the correct option (0-indexed).
  - `translation`: Chinese translation of the sentence.
  - `explanation`: Detailed grammatical explanation in Chinese.
    - **No Letter References in Explanations Rule:** Do NOT use letter references such as "故选A", "故选B", "故选C", "故选D", "答案选A", etc., in `explanation`, because option keys (A/B/C/D) are not displayed and options are randomized/shuffled on the frontend. ALWAYS use the exact correct option content instead, formatted as `"故选[correct option content]"` (or `"故选 '[correct option content]'"` / `"故选 \"[correct option content]\""`), for example: `"故选 grade。"` or `"故选 'No, he isn't.'。"` or `"故选 '来自太原'。"`

- **Additional Question Type Schemas:**
  To support other question types found in textbook sources, represent them using these distinct types and JSON schemas:

  1. **`definition-matching`** (Matching definitions to a word list):
     - `type`: `"definition-matching"`
     - `wordbank`: Array of strings representing candidate words.
     - `questions`: Array of question items where:
       - `id`: 8-character alphanumeric string.
       - `prompt`: Definition sentence.
       - `answer`: 0-indexed integer index of the correct word in `wordbank`.
       - `translation` & `explanation`: Chinese text.

  2. **`dialogue-completion`** (Completing dialogue with candidate sentences):
     - `type`: `"dialogue-completion"`
     - `dialogue`: Array of turn objects: `{ speaker: string, text: string }` where blanks are indicated by placeholders (e.g. `"[1]"`).
     - `options`: Array of candidate sentences.
     - `questions`: Array of question items mapping to each blank:
       - `id`: 8-character alphanumeric string.
       - `blankIndex`: 1-based index corresponding to `[1]`, `[2]`, etc.
       - `answer`: 0-indexed integer index of the correct sentence in `options`.
       - `translation` & `explanation`: Chinese text.

  3. **`cloze-passage`** (Passage with inline blanks where each blank has its own independent options):
     - `type`: `"cloze-passage"`
     - `passage`: Full text string or string array (e.g. `["[HTML: <svg...>]", "1. text [1]..."]`) with blanks represented by `"[1]"`, `"[2]"`, etc. When `passage` is an array of strings, frontend components automatically merge the elements.
     - `questions`: Array of question items mapping to each blank:
       - `id`: 8-character alphanumeric string.
       - `blankIndex`: 1-based index corresponding to the blank.
       - `options`: Array of strings containing choices specific to this blank.
       - `answer`: Integer index of correct option (0-indexed).
       - `translation` & `explanation`: Chinese text.

  4. **`true-false`** (True or False questions):
     - `type`: `"true-false"`
     - `passage`: (Optional) Text string context.
     - `questions`: Array of question items:
       - `id`: 8-character alphanumeric string.
       - `prompt`: The statement.
       - `answer`: Boolean (`true` or `false`).
       - `translation` & `explanation`: Chinese text.

  5. **`reading-comprehension`** (Reading passages with multiple-choice or short-answer questions):
     - `type`: `"reading-comprehension"`
     - `passage`: Full text string or string array (e.g. `["[HTML: <svg...>]", "Paragraph 1..."]`).
     - `questions`: Array of question items where:
       - `id`: 8-character alphanumeric string.
       - `type`: `"multiple-choice"` or `"short-answer"`.
       - `prompt`: Question prompt.
       - `options`: Array of strings (required for `"multiple-choice"`).
       - `answer`: Integer index of correct option (for `"multiple-choice"`) or a sample answer string (for `"short-answer"`).
       - `translation` & `explanation`: Chinese text.

  6. **`cloze-passage-wordbank`** (Passage with inline blanks filled from a shared option/word pool; each option can be used once):
     - `type`: `"cloze-passage-wordbank"`
     - `passage`: Full text string or string array (e.g. `["[HTML: <svg...>]", "1. text [1]..."]`) with blanks represented by `"[1]"`, `"[2]"`, etc. When `passage` is an array of strings, frontend components automatically merge the elements.
     - `wordbank`: Array of strings representing candidate words or sentences.
     - `questions`: Array of question items mapping to each blank:
       - `id`: 8-character alphanumeric string.
       - `blankIndex`: 1-based index corresponding to the blank.
       - `answer`: 0-indexed integer index of the correct item in `wordbank`.
       - `translation` & `explanation`: Chinese text.
     - **Instruction Mapping Rule:** Always map sections with instructions such as "阅读短文，从所给的选项中选出可以填入空白处的最佳选项，其中有一个多余的选项。", "阅读短文，从方框内所给的选项中选出可以填入空白处的最佳选项，其中有一个多余的选项。", or "从文后的七个选项中选择五个还原到文章中" (typically known as "阅读还原") to this `"cloze-passage-wordbank"` type.
     - **Cloze-Passage Conversion Rule for A7A-A9:** For textbooks A7A, A7B, A8A, A8B, and A9, the section "短文填空" (which asks to fill in the blanks with correct forms of bracketed words) must be converted into the `"cloze-passage"` type (multiple-choice format with distractors). In the `passage` text, keep the bracketed hint in place next to the blank placeholder (e.g. `"... [20] (wonder) ..."`).
     - **任务型阅读 Conversion Rule:** Always map the section "任务型阅读" (Task-based Reading, which traditionally has open-ended or short-answer questions based on a passage) to the `"multiple-choice"` type under a `"reading-comprehension"` section (instead of short-answer), generate 4 plausible multiple-choice options (`options` array) with one correct answer index (0-3) for each question using AI, and set `"hideOptionsInitially": true` at the section level so that students must first think of their answer before revealing options in the frontend.
      - **Multi-Passage Reading Comprehension Rule:** When a reading comprehension section contains multiple distinct reading passages (e.g., labeled "### A", "### B", or "Passage A", "Passage B"), each passage MUST be represented as an independent section object in the `sections` array (e.g., `s2`: "二、阅读理解 A", `s3`: "三、阅读理解 B"), each with its own `id`, `title`, `instruction`, `type: "reading-comprehension"`, `passage` (containing only that passage's text), and its respective subset of `questions`. Do NOT combine or concatenate multiple distinct reading passages into a single shared section.

  7. **`put-words-in-order`** (Putting words in order to form a sentence / 连词成句):
     - `type`: `"put-words-in-order"`
     - `questions`: Array of question items where:
       - `id`: 8-character alphanumeric string.
       - `prompt`: The sequence of scrambled word/punctuation blocks separated by commas or spaces (e.g. `"do, Amy, can, chores, well (.)"`). Punctuation inside brackets such as `(.)` or `(?)` must be treated as an individual word block.
       - `answer`: The correctly ordered full sentence string (e.g. `"Amy can do chores well."`).
       - `translation` & `explanation`: Chinese text.

  8. **`story-ordering`** (Ordering sentences chronologically based on a passage / 故事排序):
     - `type`: `"story-ordering"`
     - `passage`: Full reading passage text.
     - `options`: Array of chronological ordering numbers (e.g. `["1", "2", "3", "4", "5"]`).
     - `questions`: Array of sentence objects to be ordered chronologically:
       - `id`: 8-character alphanumeric string.
       - `prompt`: The English sentence string.
       - `answer`: String representing its chronological position (e.g. `"1"`, `"2"`, `"3"`, `"4"`, `"5"`).
       - `isExample`: (Optional boolean) Set to `true` if the original test paper gives this answer as an example (e.g. `"第一个答案已给出"`). Example items are automatically pre-filled and locked in the UI, omitted from error highlighting, and excluded from the total question count and scoring calculation.
       - `translation` & `explanation`: Chinese text.

      - **Visual Diagram Conversion Rule:** If there is any `[*VISUAL: ...*]` diagram description (like a bar chart or graph) inside a passage, convert it into a beautiful, styled, responsive HTML/CSS diagram/chart (with proper bars, colors, labels, legends, etc. using inline CSS layout styles) wrapped in `[HTML: <chart-html>]`. The design must be extremely clean, polished, use modern color palettes, and be readable on light background themes.

---

## 11. Reading & Expression (YB / RE)
**Source:** Reading and Expression Markdown (e.g., `v2-data/A10/a10-yb/a10-yb-1.md`).
**Target:** `a10-yb-*.json` (e.g., `v2-data/A10/a10-yb/a10-yb-1.json`, save in the same folder as source)

- **Zero-Exploration Rule:** Do NOT inspect `ReadingExpressionShell.tsx` or other `*-reading-expression.json` files before generating. Everything required by the frontend runtime is specified below.
- **Pedagogical Workflow (4-Step Guided Flow in Frontend):**
  1. **找关键词 (Step 1):** Auto-generated from `prompt` by stripping wh- lead-ins (`What did`, `Where is`, `How many`, etc.). Keep `prompt` as a clean grammatical English question.
  2. **定位关键句 (Step 2):** User taps the sentence at `target_sentence_index` (0-based index in `passage.flat()`).
  3. **人称转换判断 (Step 3):** Frontend auto-evaluates `true` when `question_type === "pronoun_transform"` OR when the sentence at `target_sentence_index` contains first-person pronouns (`I/me/my/mine/we/us/our/ours`) AND `standard_answer` contains third-person pronouns (`he/him/his/she/her/hers/they/them/their`).
  4. **连词成句 (Step 4):** Frontend splits `standard_answer.replace(/[.!?]$/, '').trim().split(/\s+/)` into word chips, appends the ending punctuation (`.` or `?`) as a separate chip, and pulls 3 distractor tokens from `word_blocks` (tokens not in the answer). Internal commas stay attached to their word (e.g., `"Yes,"`, `"No,"`).

- **Question Composition Rules (Strictly Enforced):**
  - **4 Questions per Challenge:** Exactly **3 细节理解题 (detail comprehension)** (`q_index` 1–3) + **1 开放性问答题 (open-ended question)** (`q_index: 4`, `question_type: "open_ended"`).
  - **Source Question Filtering (5–6 questions → 4):** If a passage in the source markdown has 5 or 6 questions, select the 3 clearest text-locatable detail/reason questions for `q_index` 1–3 and 1 open-ended/evaluation question for `q_index: 4` (if none exists in the source, adapt the last question into a concise `"What do you think of ...?"` or `"What can we learn from ...?"` open-ended question).
  - **Why Questions Must Start With "Because":** When answering questions starting with *"Why..."* (reason questions), `standard_answer`, `word_blocks`, and the correct item in `options` MUST start with **"Because"** (e.g., *"Because Micheal does well in both personal development and schoolwork."*), even if the answer key in the source markdown omits "Because".
  - **No Translation Tasks:** Translation is no longer tested in the exam format. If source markdown contains a translation question (e.g., *"请将画线句翻译成中文"*), it MUST be replaced with a high-quality detail comprehension question based on the passage text.
  - **Mistake Book Exclusion:** Errors in reading-expression (YB) must **NOT** be recorded into the mistake book (`mistakeService`). Exercises are designed as guided learning steps rather than standalone single-word mistake notebook entries.

- **Passage Paragraph Separation Rule (Strictly Enforced):**
  - `passage` and `passage_cn` MUST be structured as 2D arrays of strings: `string[][]`, with identical paragraph counts and sentence counts per paragraph (`passage[i].length === passage_cn[i].length`).
  - Each sub-array represents one paragraph of sentence strings: `[["Paragraph 1 Sentence 1.", "Paragraph 1 Sentence 2."], ["Paragraph 2 Sentence 1."]]`.
  - In frontend [`ReadingExpressionShell.tsx`](file:///home/timathon/codes/smartedu/english-practices/v2/src/components/ReadingExpressionShell.tsx), each sub-array renders as `<p className="yb-passage-paragraph">` with visual paragraph margins and indentation (`text-indent: 2em`).
  - **Sentence Indexing Fidelity:** The flattened sequence of sentences across paragraphs (`passage.flat()`) must maintain a consistent 0-based global index matching `target_sentence_index`.
  - **Quotation Marks & Vocabulary Glosses Preservation:**
    - Double quotes (`"..."`) and dialogue quotes from the source markdown MUST be strictly preserved in the JSON sentence strings (e.g. `["\"I tried out table tennis after classes ended, and the Chinese students played like professionals,\" he said."]`), properly escaped as `\"`. Do not drop or strip quotation marks.
    - Parenthesized Chinese vocabulary translations / glosses from the source markdown (e.g. `douzhi, a fermented(发酵的) bean juice`, `chili peppers(辣椒)`, `damp(潮湿的) weather`) MUST be kept in the passage JSON for student reading support.
    - The TTS synthesis tool ([`scripts/tts/tts-chirp.cjs`](file:///home/timathon/codes/smartedu/english-practices/scripts/tts/tts-chirp.cjs)) and frontend audio hash calculation automatically strip these parenthesized Chinese glosses (`/\s*[(（][\u4e00-\u9fa5\s/、]+[)）]/g`) before speech generation.

- **Complete JSON Template & Schema:**
```json
{
  "level": "Grade 10 - 中考阅读与表达",
  "title": "阅读与表达·专项突破 2",
  "practiceType": "reading-expression",
  "storageSuffix": "_a10_yb_2",
  "challenges": [
    {
      "id": "c1",
      "title": "Passage 1: Hunan Dishes and Culture",
      "icon": "🌶️",
      "article_type": "说明文",
      "summary": "本文是一篇说明文。主要介绍了……",
      "passage": [
        ["Sentence 0.", "Sentence 1."],
        ["Sentence 2."]
      ],
      "passage_cn": [
        ["第0句中文翻译。", "第1句中文翻译。"],
        ["第2句中文翻译。"]
      ],
      "questions": [
        {
          "id": "yb_c1_q1",
          "q_index": 1,
          "question_type": "detail_locate",
          "prompt": "How long is the history of Hunan dishes?",
          "prompt_cn": "湘菜的历史有多久？",
          "target_sentence_index": 2,
          "thinking": {
            "keywords": ["history", "Hunan dishes"],
            "method": "根据关键信息定位法",
            "rule": "在第二段定位到关键信息作答。"
          },
          "standard_answer": "More than two thousand years.",
          "word_blocks": ["More", "than", "two", "thousand", "years", "ago", "about", "hundred"],
          "options": [
            "About one thousand years.",
            "More than two thousand years.",
            "Since the late 1580s.",
            "Less than a thousand years."
          ],
          "answer": 1,
          "explanation": "根据第二段第一句可知，湘菜的历史有两千多年了。"
        }
      ]
    }
  ]
}
```
  - **Field Constraints:**
    - `question_type`: `"detail_locate"`, `"reason"`, `"pronoun_transform"`, or `"open_ended"` (`q_index: 4` is always `"open_ended"`).
    - `standard_answer`: Concise, grammatically complete sentence/phrase ending with `.` (Keep internal commas attached to words, e.g., `"Yes, it is."`).
    - `word_blocks`: All whitespace-split tokens of `standard_answer` (excluding trailing `.`) plus **at least 3 distractor noise words** not present in `standard_answer`.
    - `options`: Exactly 4 unique strings; `options[answer]` MUST strictly equal `standard_answer`. Shuffle `answer` (`0`–`3`) across questions.



## 12. Interchange Character Mapping (Tongjia CJS)
**Source:** Textbook or classical Chinese unit text (`.md`).
**Target:** `*-tongjia.cjs` (Save in the same folder as source)

- **Purpose:** For Classical Chinese texts (文言文), certain characters are polyphones or interchange characters (通假字) that must be read with non-standard pronunciations in specific contexts (e.g., "属予" read as "zhǔ/嘱"). To ensure the TTS generator speaks the correct pronunciation while keeping the raw database practice JSONs displaying the original characters, define a substitution map.
- **Format:** A CommonJS module exporting a flat mapping object:
```javascript
module.exports = {
  "属予": "嘱予",
  "属": "嘱",
  "具": "俱",
  "百废具兴": "百废俱兴"
};
```
- **Constraint:** Do NOT write this mapping as a JSON file, to prevent the database seed scripts (`seed_practices.cjs`) or the V2 client from treating it as an active practice sheet. The TTS scripts (`tts-in-one.cjs`) will automatically look for and load this file if present.

---

## 13. Bug Hunter (BH)
**Source:** A markdown file containing passages (e.g., `data/A3B/a3b-uz/a3b-uz-bug-hunter.md`).
**Target:** `*-bug-hunter.json` (Save in the same folder as source)

- **Concept:** Each original sentence is transformed into **two buggy variants** — one with **2 spelling mistakes** and one with **2 grammar mistakes**. Students tap a highlighted word in the buggy sentence and pick the correct fix from 4 options.
- **Structure:**
  - `level`: Grade/Semester/Unit info (e.g., `"Grade 3 Semester 2 - Unit Z"`).
  - `title`: Always `"Bug Hunter"`.
  - `sections`: Array of section objects, one per passage/story group.
- **Section Fields:**
  - `id`: Short unique string (e.g., `"s1"`, `"s2"`).
  - `title`: Section title (e.g., `"Unit 1: My Growth Story"`).
  - `sentences`: Array of sentence objects.
- **Sentence Object Fields:**
  - `id`: A unique 8-character alphanumeric string (e.g., `"bh1a1s"`).
  - `en`: The original correct English sentence.
  - `cn`: Chinese translation of the correct sentence.
  - `bugs`: Array of exactly **2** bug objects — one with `type: "spelling"` and one with `type: "grammar"`, always in that order.
- **Bug Object Fields:**
  - `type`: `"spelling"` or `"grammar"`.
  - `buggy`: The full sentence with **exactly 2 errors** of the given type introduced.
  - `errors`: Array of exactly **2** error objects, one per introduced mistake.
- **Error Object Fields:**
  - `buggy_word`: The exact incorrect word as it appears in `buggy` (without punctuation).
  - `context`: (Optional string) A short unique substring from the buggy sentence containing `buggy_word` (e.g. `"on a grass"`). Use this field to disambiguate which word is targeted if `buggy` contains multiple identical words (e.g. two `"a"` articles where only one is incorrect).
  - `options`: Array of exactly **4** options (strings). Must include the correct word plus 3 plausible distractors.
  - `answer`: Integer index (0–3) of the correct option. **Must be randomized** (not always 0).
  - `label`: A brief descriptive tag (lowercase):
    - For **spelling** errors: always `"spelling"`.
    - For **grammar** errors: a concise grammar concept, e.g. `"past tense"`, `"subject-verb"`, `"article"`, `"plural noun"`, `"singular noun"`, `"adjective form"`, `"object pronoun"`, `"possessive pronoun"`, `"verb form"`, `"noun form"`.

## 14. Word Matrix (WM)
**Source:** `*-vocab-guide.json`
**Target:** `*-word-matrix.json` (Save in the same folder as source)

- **Purpose:** Matrix / grid-based vocabulary and collocation practice.

---

## 15. Irregular Verbs List (IV)
**Source:** Textbook unit markdowns (`*-u*.md`), unit vocabulary guides (`*-vocab-guide.json`), and test markdowns (`*-test-*.md`).
**Target:** `*-irregular-verbs.json` (Save under `*-uz/` or `*-uz-vocab/`)

- **Scope & Extraction:**
  - Extract all irregular verbs introduced or practiced across the textbook units.
  - Determine verb forms based on textbook target level:
    - Primary (Grade 3–6): `base` (原形) and `past` (过去式). `past_participle` (过去分词) is optional or included for completion.
    - Junior / Senior High (Grade 7+): Include `base`, `past`, and `past_participle`.
  - Include UK standard `ipa`, Chinese `meaning`, and pattern `category` (e.g., `A-A-A`, `A-B-B (d->t)`, `A-B-B (vowel change)`, `A-B-C`, `A-B-A`).
- **Authentic Context & Source References:**
  - **Source Priority:** Always prioritize authentic example sentences directly from the main unit lesson markdowns (`*-u*.md`, such as *Get Ready*, *Start Up*, *Story Time*, *Speed Up*, *Hit it big*, *Reading*, *Grammar Focus*) before falling back to test exercises.
  - **Detail Format Rule:**
    - For sentences from textbook lesson markdowns (`*-u*.md`), include the printed page number and section title, e.g. `"Page 10 (Hit it big)"` or `"Page 4 (Start Up)"`.
    - For sentences from test markdowns (`*-test-*.md`), format as `"Xtza"` / `"Xtzb"` or with section e.g. `"Xtza (Get Ready)"`, strictly **without page numbers**.
  - Each example object must separate `unit` (e.g. `"Unit 1"`, `"Unit 2"`) from `detail`:
    - `sentence`: Full English sentence from source.
    - `cn`: Natural Chinese translation.
    - `unit`: Source unit identifier (e.g., `"Unit 1"`, `"Unit 2"`).
    - `detail`: Specific location details (e.g., `"Page 10 (Hit it big)"`, `"Xtza (Get Ready)"`, `"Xtzb"`).
- **Format:** Strict JSON following this template:
```json
{
  "level": "Grade 6 Semester 1 - Unit Z",
  "title": "Irregular Verbs",
  "type": "irregular-verbs",
  "verbs": [
    {
      "id": "iv_spend",
      "base": "spend",
      "past": "spent",
      "past_participle": "spent",
      "ipa": "/spend/",
      "meaning": "v. 用（钱），花费；度过",
      "category": "A-B-B (d->t)",
      "examples": [
        {
          "sentence": "What do you spend your pocket money on?",
          "cn": "你把零花钱花在什么上面？",
          "unit": "Unit 1",
          "detail": "Page 10 (Hit it big)"
        },
        {
          "sentence": "Do you often spend your pocket money on toys?",
          "cn": "你经常把零花钱花在玩具上吗？",
          "unit": "Unit 1",
          "detail": "Xtza (Get Ready)"
        }
      ]
    }
  ]
}
```

---

## 16. Verb Expressions List (VE)
**Source:** Main unit markdowns (`*-u*.md`) prioritized over test markdowns (`*-u*-test-*.md`).
**Target:** `*-verb-expressions.json` (Save under `*-uz/` or `*-uz-vocab/`)

- **Scope & Extraction:**
  - **Phrasal Verbs**: Verbs paired with prepositions or particles (e.g., `give up`, `turn into`, `look after`, `pick up`, `grow up`).
  - **Verb Patterns & Collocations**: Key verb phrases and syntactic structures (e.g., `spend ... on`, `take pride in`, `make friends with`, `play a role in`, `stop ... from doing`).
  - Categorize each entry (`"Phrasal Verb"`, `"Collocation"`, or `"Verb Pattern"`).
  - Include structural formula (`structure`, e.g., `"spend + money/time + on + sth."`), Chinese `meaning`, and root `verb_base`.
- **Authentic Context & Source References:**
  - **Source Priority:** Prioritize verbatim context sentences directly from main textbook lesson sections (e.g., *Get Ready*, *Start Up*, *Story Time*, *Hit it big*, *Dialogue*, *Reading*) over test papers.
  - **Detail Format Rule:** Use `"Page X (Section)"` for textbook lesson files and `"Xtza (Section)"` / `"Xtzb"` (without page numbers) for test files.
  - Separate `unit` (e.g. `"Unit 1"`, `"Unit 3"`) and `detail` (e.g. `"Page 10 (Hit it big)"`, `"Xtza (Get Ready)"`) for front-end unit filtering:
    - `sentence`: Full English sentence from source.
    - `cn`: Natural Chinese translation.
    - `unit`: Source unit identifier (e.g., `"Unit 1"`).
    - `detail`: Specific location details (e.g., `"Page 10 (Hit it big)"`, `"Xtza (Get Ready)"`).
- **Format:** Strict JSON following this template:
```json
{
  "level": "Grade 6 Semester 1 - Unit Z",
  "title": "Verb Expressions",
  "type": "verb-expressions",
  "expressions": [
    {
      "id": "ve_spend_on",
      "expression": "spend ... on",
      "verb_base": "spend",
      "category": "Collocation",
      "structure": "spend + money/time + on + sth.",
      "meaning": "把（金钱/时间）花在……上",
      "examples": [
        {
          "sentence": "Do you often spend your pocket money on toys?",
          "cn": "你经常把零花钱花在玩具上吗？",
          "unit": "Unit 1",
          "detail": "Page 4 (Get Ready)"
        }
      ]
    }
  ]
}
```

---


- **Grammar Bug Rules:**
  - Introduce grammatically incorrect forms (wrong tense, wrong article, wrong plural/singular, wrong pronoun, wrong adjective/adverb form).
  - Distractors: other grammatically incorrect forms + one obviously wrong form; all 4 options must be plausible-looking.
  - The `label` must reflect the specific grammar rule being tested.

- **Example:**
```json
{
  "level": "Grade 3 Semester 2 - Unit Z",
  "title": "Bug Hunter",
  "sections": [
    {
      "id": "s1",
      "title": "Unit 1: My Growth Story",
      "sentences": [
        {
          "id": "bh1a1s",
          "en": "Last holiday, I went to a winter camp.",
          "cn": "上个假期，我去了一个冬令营。",
          "bugs": [
            {
              "type": "spelling",
              "buggy": "Last holliday, I went to a wenter camp.",
              "errors": [
                {
                  "buggy_word": "holliday",
                  "options": ["holidey", "holiday", "halliday", "holyday"],
                  "answer": 1,
                  "label": "spelling"
                },
                {
                  "buggy_word": "wenter",
                  "options": ["wenter", "winter", "winer", "wintar"],
                  "answer": 1,
                  "label": "spelling"
                }
              ]
            },
            {
              "type": "grammar",
              "buggy": "Last holiday, I go to a winter camps.",
              "errors": [
                {
                  "buggy_word": "go",
                  "options": ["goes", "going", "gone", "went"],
                  "answer": 3,
                  "label": "past tense"
                },
                {
                  "buggy_word": "camps",
                  "options": ["camp", "campes", "camping", "camped"],
                  "answer": 0,
                  "label": "singular noun"
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

---

## 14. Test Sheet (TS)
**Source:** Test markdown file (e.g. `*-test.md`, `*-test-xtza.md`).
**Target:** `*-test*.json` (Save in the same folder as source)

- **Structure:**
  - `level`: Grade/Semester info (e.g. "Grade 6 Semester 1 - Unit 1").
  - `title`: Test title (e.g. "Unit 1 学习质量评价 (A卷)").
  - `sections`: Array of section objects.
- **Listening Questions & Audio Specifications:**
  - When the source markdown contains listening exercises (e.g. `听对话`, `听短文`, `根据听到的内容`, with listening scripts provided under `听力原文` or in the appendix):
    - **One Section per Listening Audio:** Each distinct listening dialogue or passage (e.g. "请听第一段对话, 完成第1、2小题", "请听第二段对话, 完成第3、4、5小题") MUST be generated as its own separate section object in `sections` (e.g., `s1`: "一、听力理解 - 第一段对话", `s2`: "二、听力理解 - 第二段对话"), with that conversation/passage's audio placed at the **section level** (`section.audio`).
    - Questions belonging to that dialogue/passage must NOT repeat `audio` on each question card; students listen to the audio once/twice for the whole group of questions.
    - `audio` object fields:
      - `text`: The clean English transcript/dialogue to be spoken by TTS (e.g. `"Boy: Hi, Amy! Do you often spend your pocket money on toys?\nGirl: No, not really. I like to save my pocket money..."`). Remove Chinese directions like "请听第一段对话".
      - `maxReplays`: Integer specifying how many times the audio can be replayed after the initial play. **Defaults to `1`** (meaning 1 initial play + 1 replay = 2 total plays).
- **Passage Format:** `passage` can be represented as either a single string or an array of strings (e.g. `["[HTML: <svg...>]", "1. text..."]`). The array format is supported in frontend components and can be used for easier editing and readability of multi-illustration / comic strip passages.
- **Question Types:** Supports `multiple-choice`, `true-false`, `reading-comprehension`, `cloze-passage`, `cloze-passage-wordbank`, `fill-in-the-blank-wordbank`, `fill-in-the-blank-firstletter`, `dialogue-completion`, `definition-matching`, `matching`, `put-words-in-order`.

## 15. Passage Cloze / Grammar Fill-in-the-Blank (YP) & Grammar Index
**Source:** Cloze training markdown (e.g., `*-yp-1.md`) or cheatsheet markdown (`*-yp-intro.md`).
**Target:** 
- Practice Data: `*-yp-*.json` (e.g., `a10-yp-1.json`, type: `yp` / `passage-cloze`)
- Grammar Reference & Index: `*-grammar-index.json` (e.g., `a10-yp-grammar-index.json`, type: `grammar-index`)

### A. Practice Data Schema (`*-yp-*.json`)
- **Naming Convention:** Files under `a10-yp` are named `a10-yp-1.json`, `a10-yp-2.json`, etc. (the `yp` abbreviation represents 语篇填空).
- **Structure:**
  - Top-level object with `level`, `title`, `storageSuffix`, `primaryColor`, `primaryColorDark`, and `sections` array.
  - Each section represents an article (e.g., Passage A through J), containing:
    - `id`: unique section ID (e.g. `sec_a`).
    - `title`: Passage heading (e.g. `Passage A - Ding Chen's Invention`).
    - `icon`: Relevant emoji icon.
    - `raw_text`: Array of sentence strings representing the passage with blanks formatted as `1. ________` or `2. ________ (base_word)`. Subheadings start with `#`.
    - `filled_text`: Array of complete, pure English sentence strings with correct answers filled in into the blanks (no blank numbers, underscores, prompt parentheses, or Chinese vocabulary annotations/glosses like `(节气)`, `(助力器)`, `(溺水)`). Subheadings start with `#`. Matches `raw_text` 1-to-1 (`len(raw_text) == len(filled_text)`).
    - `filled_text_cn`: Array of complete, natural Chinese translations corresponding to each sentence in `filled_text` 1-to-1 (`len(raw_text) == len(filled_text_cn)`). Subheadings are also translated (e.g. `# 关于健康的建议`).
    - `questions`: Array of 10 question objects:
      - `id`: Unique question ID (e.g. `yp_a_1`).
      - `blank_num`: Integer 1-10.
      - `prompt_type`: `'given'` (for content words with base word) or `'none'` (for function words/grammar words).
      - `base_word`: Base word string if given (e.g. `"have"`), or `null`.
      - `grammar_category`: `"noun"` | `"verb"` | `"adj_adv"` | `"numeral"` | `"pronoun"` | `"article"` | `"conjunction"` | `"preposition"`.
      - `grammar_point_id`: ID corresponding to the grammar taxonomy in `*-grammar-index.json` (e.g. `"verb_tense"`, `"noun_plural"`, `"prep_collocation"`).
      - `grammar_point_name`: Concise Chinese label (e.g. `"一般过去时"`, `"可数名词复数"`).
      - `sentence_index`: 0-based index pointing directly to the sentence in the `raw_text` (and `raw_text_cn`) array containing this blank (avoids data duplication).
      - `options`: Exactly 4 plausible multiple-choice options (1 correct + 3 trap distractors).
      - `answer`: Correct option index (0-3).
      - `explanation`: Detailed Chinese grammatical explanation.
      - `rule_summary`: Concise one-line grammar rule reminder.

### B. Grammar Knowledge Index Schema (`*-grammar-index.json`)
- **Structure:**
  - `title`: Index title.
  - `overview`: Explains question allocation (6-7 content words with prompts, 3-4 function words without prompts) and solving strategies ("一看二思" and "二定").
  - `categories`: Array of 8 grammar categories, each containing:
    - `id`, `name`, `icon`.
    - `points`: Array of specific grammar rules, each having `id`, `name`, `rule`, `example`, `tags`.

---

## 16. Phonics Ninja (PN)
**Source:** Textbook unit markdown (`*-u*.md`, specifically the "Pronunciation" or "Phonics" section).
**Target:** `*-phonics-ninja.json` (Save in the same folder as source)
**Prerequisite:** If the textbook unit markdown file does **NOT** contain a "Pronunciation" or "Phonics" section, do **NOT** generate `*-phonics-ninja.json` for that unit.

- **Purpose & Scope:** Focuses on phonics, vowel/consonant contrast, sound-spelling rules, and word/sound discrimination from the textbook's pronunciation sections.
- **Top-Level Metadata:**
  - `level`: e.g. `"Grade 7 Semester 1 - Unit 1"`.
  - `title`: Always `"Phonics Ninja"`.
  - `focus`: A rich, structured Markdown overview containing:
    - Markdown comparison table (`| 音标 | 常见字母/字母组合 | 例词辨析 |`).
    - Callout block (`> 💡 **核心特殊词与陷阱词 (Special Exceptions)**`) explicitly listing special/irregular pronunciation traps (e.g., `have` /hæv/ vs `/eɪ/`, `give`/`live` /ɪ/ vs `/aɪ/`, `bread`/`head` /e/ vs `/iː/`, open vs closed syllables).
- **Challenge & Question Volume:**
  - **2 to 3 Challenges** per unit (**10 questions** per challenge, 20–30 total questions).
  - Each challenge must have a unique `id` (e.g. `"c1"`, `"c2"`), descriptive `title` in Chinese (e.g. `"元音辨音：/iː/ 与 /ɪ/"`), and an `icon` (e.g. `"🎯"`, `"⚡"`, `"🔤"`).
  - Include both single-choice discrimination (`sound-matching`, `odd-one-out`, `classification`) and multi-select sound hunting (`sound-hunter`) questions.
  - Test foundational phonics and syllable structure rules (e.g., open vs closed syllables, VCe magic-e, letter teams, and special exception traps like `have`, `give`, `live`, `bread`, `head`, `break`). Words do not need to be restricted to the unit's vocabulary list so students can apply phonics rules broadly.
- **Question Types & Categories:**
  - `sound-matching`: Identifying which word or word group matches a given IPA target (e.g., `"下面哪个单词画线部分的发音是 /iː/？"`). Options: 4. `type: "multiple-choice"`, `answer: <number>`.
  - `odd-one-out`: Finding the word whose underlined sound differs from the others (e.g., `"选出画线部分发音不同的一项："`). Options: 4. `type: "multiple-choice"`, `answer: <number>`.
  - `classification`: Grouping words sharing the same phonetic sound (e.g., `"单词 “let, bed, net” 画线字母的共同发音音标是："`). Options: 4. `type: "multiple-choice"`, `answer: <number>`.
  - `sound-hunter`: Multi-select sound discrimination where students hunt for all words matching the prompted sound (e.g., `"【语音搜寻】找出所有画线部分发 /iː/ 的单词（多选）："`). Options: Exactly 8 words (4 correct targets + 4 trap distractors). `type: "multi-select"`, `answer: [<number>, <number>, <number>, <number>]`.
- **Phonics-Only Constraint (No Contractions):** Keep questions strictly focused on phonetic symbol recognition, sound discrimination, and spelling-sound correspondence. Do NOT include 缩读 / sentence contraction questions.
- **Formatting & Letter Underlining Rules (Strict Textbook Fidelity):**
  - **Exact Correspondence with Tested Sound**: The underlined letters `<u>...</u>` must correspond *strictly* to the phoneme being tested:
    - If testing a **consonant / consonant cluster** (e.g., `/n/`, `/ŋ/`, `/tʃ/`, `/r/`, `/bl/`, `/-tl/`), ONLY the consonant letters must be underlined (e.g. `<u>n</u>ews`, `so<u>ng</u>`, `<u>ch</u>eap`, `<u>r</u>ace`, `<u>wr</u>ite`, `<u>bl</u>ack`, `li<u>ttl</u>e`, `hospi<u>tal</u>`, `mi<u>ddl</u>e`). Never underline vowels in a consonant question!
    - If testing a **vowel / diphthong** (e.g., `/iː/`, `/eɪ/`, `/ə/`, `/ɜː/`), ONLY the vowel letters / vowel teams must be underlined (e.g. `s<u>ee</u>`, `b<u>ea</u>ch`, `wh<u>a</u>le`, `r<u>ai</u>n`, `st<u>ay</u>`, `t<u>er</u>m`, `Chin<u>a</u>`). Never underline consonants in a vowel question!
  - **Word Example Underlining in `focus` Table**: All example words in the `focus` table must also have their target phonics letters underlined (e.g., `<u>h</u>abit, <u>w</u>ant, <u>th</u>ink, a<u>c</u>tor, <u>qu</u>iet`).
  - **Syllabic Consonants / Doubled Consonant Rules**: For syllabic endings (such as `/tl/`, `/dl/`, `/pl/`), repeated consonant letters are underlined, but trailing silent `e` is NOT underlined (e.g., `a<u>ppl</u>e`, `peo<u>pl</u>e`, `li<u>ttl</u>e`, `mi<u>ddl</u>e`, `noo<u>dl</u>e`).
  - **Single Contiguous Tag**: Always use a single contiguous tag `<u>letters</u>` rather than broken multiple tags (e.g. use `hospi<u>tal</u>` or `<u>kn</u>ow`, NOT `hospi<u>t</u><u>l</u>` or `<u>k</u><u>n</u>ow`).
  - `options`: 4 options for standard multiple-choice; 8 options (4 correct + 4 traps) for `sound-hunter` multi-select.
  - `answer`: 0-indexed integer (0-3) for single-choice, or array of 0-indexed integers (e.g., `[0, 1, 2, 3]`) for multi-select, randomized upon generation.
  - `explanation` & `hint`: Concise and informative explanations in Chinese highlighting phonetic rules and exception traps.

---

## 17. Grammar Guard (GG)
**Source:** Text Navigator JSON (`*-text-navigator.json`) and Unit Markdown file (`*-u*.md`).
**Target:** `*-grammar-guard.json` (Save in the same folder as source)

- **Purpose & Scope:** Sentence-level targeted grammar cloze or sentence transformation practice strictly based on textbook authentic sentences from Text Navigator.
  - **CRITICAL DISTINCTION:** Grammar Guard is **NOT** about the specific unit's grammar focus (which belongs to Grammar Wizard). Instead, Grammar Guard is about **foundational/basic grammar**.
  - **Supported Categories:**
    - `verb_be`: Fill-in-the-blank practice testing `am`, `is`, `are`, `be` / `was`, `were`. Icon `"🛡️"`. Audio is played automatically upon check.
    - `yes_no_question`: Converting textbook statement sentences into Yes/No general questions (testing auxiliaries `Can`, `Do`, `Does`, `Is`, `Are` and person shifts, e.g. `I` $\to$ `you`). Icon `"❓"`. In `GrammarGuardShell`, after user clicks check, show the full authentic source sentence (often multiple sentences) and Chinese translation from Text Navigator (`tn_id`), without auto-playing audio or showing the speaker button.
    - `wh_questions`: Special question (特殊疑问句) practice asking students to choose the right Wh-question (`Where`, `How`, `How many`, `How far`, `What`, `What animal`, `Which color`, `Who`, `When`, etc.) for an underlined part of a textbook sentence. Icon `"❓"`.
    - `correct_verb_form`: Fill-in-the-blank practice asking the user to choose the correct verb form from a list of choices, based on grammar points in `v2-data/A10/a10-yp/a10-yp-grammar-index.json`, using authentic sentences from the current unit of the textbook. Icon `"📝"`.
    - `preposition`: Fill-in-the-blank practice asking the user to choose the correct preposition from a list of choices, based on grammar points in `v2-data/A10/a10-yp/a10-yp-grammar-index.json`, using authentic sentences from the current unit of the textbook. Icon `"📍"`.
    - `subordinate_clauses`: For **A7A onwards**. Practice asking students to identify and choose the right clause type from the options, with the target subordinate clause underlined or enclosed in `【...】` in the question body, using authentic sentences from the current unit of the textbook. Icon `"🔗"`.
- **Top-Level Metadata:**
  - `level`: e.g. `"Grade 4 Semester 1 - Unit 1"`.
  - `title`: Always `"Grammar Guard"`.
  - `storageSuffix`: Unique identifier suffix, e.g. `"_a4a_u1_gg"`.
  - `primaryColor` (optional): Hex color string (default `'#0284c7'`).
  - `primaryColorDark` (optional): Darker hex color string (default `'#0369a1'`).
- **Challenge Volume & Structure:**
  - **Up to 2 Challenges per Category** per unit (**10 questions** per challenge), except `correct_verb_form`, `preposition`, and `subordinate_clauses` which each have **max 1 challenge per unit**.
  - A unit file can include multiple categories (e.g. `c1` & `c2` for `verb_be`, `c3` & `c4` for `yes_no_question`).
  - Each challenge must have:
    - `id`: Unique challenge ID (`"c1"`, `"c2"`, `"c3"`, `"c4"`).
    - `title`: E.g., `"Verb Be: Basics 1"`, `"Yes/No Questions: Basics 1"`.
    - `category`: `"verb_be"`, `"yes_no_question"`, `"wh_questions"`, `"correct_verb_form"`, `"preposition"`, or `"subordinate_clauses"`.
    - `icon`: Relevant emoji icon (`"🛡️"` for `verb_be`, `"❓"` for `yes_no_question` and `wh_questions`, `"📝"` for `correct_verb_form`, `"📍"` for `preposition`, `"🔗"` for `subordinate_clauses`).
    - `questions`: Array of 10 question objects.
- **Question Schema & Textbook Linkage:**
  - `id`: Unique alphanumeric ID across the entire file (e.g., `"gga4au1q01"` to `"gga4au1q40"`). **CRITICAL:** Every question MUST have a strictly unique ID to prevent React duplicate key errors.
  - `tn_id`: The exact node ID corresponding to the sentence in `*-text-navigator.json` (e.g., `"gr_v1_s1"`, `"sp_s1"`). This links the question directly to the textbook tree node for authentic bilingual sentence feedback.
  - `prompt`:
    - For `verb_be`: Authentic sentence with the verb be token replaced by `"______"`.
    - For `yes_no_question`:
      - Standard prompt: `"将陈述句转换为一般疑问句：\n[Statement sentence]"`.
      - **Person Shift Marking:** If the transformation requires changing pronouns between first person (`I` / `we` / `my` / `our`) and second person (`you` / `your`), append `（注意人称变换）` to the prompt title:
        `"将陈述句转换为一般疑问句（注意人称变换）：\n[Statement sentence]"`
    - For `wh_questions`:
      - Standard prompt: `"就划线部分提问：\n[Statement sentence with target part wrapped in 【...】]"`. (e.g. `"就划线部分提问：\nWe can go 【to different places】."`)
    - For `correct_verb_form`:
      - Authentic sentence from the current unit with the target verb replaced by `"______"`.
    - For `preposition`:
      - Authentic sentence from the current unit with the target preposition replaced by `"______"`.
    - For `subordinate_clauses`:
      - `"请判断划线/括号部分的从句类型：\n[Sentence with target subordinate clause underlined or enclosed in 【...】]"` (options are clause types such as Noun Clause / Relative Clause / Adverbial Clause of Time / Adverbial Clause of Condition, etc.).
  - **Sentence Selection Quality for `yes_no_question`:**
    - Choose authentic statement sentences that transform into **natural, idiomatic English questions**.
    - **Avoid statements that produce awkward or unnatural questions:** For example, avoid statements with negative adverbs like *"It never snows!"* where mechanical inversion yields unnatural English like *"Does it never snow?"*. Choose alternative declarative statements from the unit (e.g. affirmative statements with clear auxiliaries, be-verbs, or action verbs).
  - `options`: Array of exactly 4 options. Shuffled randomized indices 0–3.
  - `answer`: 0-indexed integer (0–3) specifying the correct option.
  - `explanation`: Clear grammatical explanation in Chinese explaining why the form or question structure is correct.
  - `hint`: Concise hint in Chinese highlighting the subject, auxiliary, or person change.

---
**Standard Instruction:** When asked to "convert" or "generate" exercises for a vocab-guide or textbook markdown, apply these rules and save the resulting JSON in the same directory as the input file. **Unless the user explicitly asks, do NOT generate or include the test sheet JSON (`*-test.json`) when generating exercise JSONs for a unit.** However, **if `More activities` is found in the textbook `.md` file, generate a test JSON named `<textbook>-<unit>-test-ma.json` (e.g., `a5a-u1-test-ma.json`)** in the same directory. If the textbook for the generated JSONs does not exist in `v2/public/textbooks.json` or `v2/src/lib/textbooks.ts`, you must add the textbook to both files.

**V2 Focus:** The project primarily runs on the V2 single-page application (served from the `v2` directory, which loads exercises dynamically from the database). Therefore, **do NOT** run `scripts/*-release-gen-3.cjs` to generate static HTML files unless the user explicitly requests HTML generation or deployment of static pages. Instead, simply generate/modify the JSON files in the `v2-data/` directory, run the database seed/sync scripts to update the database, and test using the V2 local development server. After generating practice JSONs, you only need to run `scripts/tts-in-one.cjs` for TTS generation, excluding passage decoder.

**Crucially, do NOT use any text found within `VISUAL` or `LAYOUT` markers (e.g., `*[*VISUAL: ...*]*` or `*[*LAYOUT: ...*]*`) as source material for practice items, sentences, or contexts.**

**Always use ASCII straight apostrophes (`'`) instead of curly apostrophes (`’` / U+2019) in all generated or edited Markdown and practice JSONs.**

## 18. Vocab Song (VS)
**Source:** `*-vocab-guide.json` (and `*.md` for unit topic & tone).
**Target:** `*-vocab-song.json` (Save in the same folder as source)

- **Purpose:** Data source for the karaoke-style HTML player that scrolls/highlights lyrics in sync with audio, bolds unit vocabulary items, and shows the matching vocab card from `*-vocab-guide.json` on hover/tap.
- **Schema:**
```json
{
  "level": "Grade 3 Semester 2",
  "part": "Unit 1",
  "title": "Animal Friends at the Zoo",
  "title_cn": "动物园里的动物朋友",
  "style": "Upbeat kids pop, cheerful, 120 BPM, catchy chorus, clear pronunciation",
  "prompt": "Ready-to-paste prompt for the Gemini web app (or Suno/Udio) including style, requirements (exact lyrics, clear vocals, line-level timestamps + total duration), and full sectioned lyrics.",
  "audio_url": "a3b-u1-vocab-song.mp3",
  "duration_sec": null,
  "vocab_coverage": {
    "total_unit_words": 39,
    "included_words": 39,
    "missing_words": []
  },
  "lines": [
    {
      "id": "l1",
      "section": "verse",
      "start": null,
      "end": null,
      "en": "Let's go out to the zoo today!",
      "cn": "今天我们一起出门去动物园吧！",
      "vocab": ["go", "out", "zoo"]
    }
  ]
}
```
- **Lyrics & Vocab Rules:**
  - **100% Vocab Coverage:** Include every item from `unit_vocabulary` in `*-vocab-guide.json` at least once. Record any skipped words in `vocab_coverage.missing_words`.
  - **Topic & Tone Fidelity:** Anchor lyrics to the unit's theme and age level (e.g., Grade 3: short, rhythmic lines, 5–9 words per line, simple grammar, upbeat and fun).
  - **Structure:** `intro` → `verse` → `chorus` → `verse` → `chorus` → `bridge` (optional) → `outro` (typically 20–32 lines, 60–120 seconds).
  - **Clear Placement:** Avoid packing more than 3–4 target words into one line so pronunciation stays clear and hover targets are easy to tap.
  - **Bilingual Subtitles:** Provide a natural Chinese translation (`cn`) for every line.
  - **Exact `vocab` Key Mapping:** Every entry in `line.vocab` must strictly match a `word` field in `*-vocab-guide.json` (use the base form even if the lyric is inflected, e.g., `"pandas"` → `"panda"`).
- **Workflow (Manual Song Generation):**
  1. Draft `*-vocab-song.json` with lyrics, `cn`, `style`, `prompt`, and `vocab` mappings (`start`, `end`, and `duration_sec` set to `null`).
  2. Copy the `prompt` field into the Gemini web app (or Suno/Udio) to generate an upbeat song, then save the audio as `*-vocab-song.mp3` (or update `audio_url`).
  3. Fill in `start`, `end`, and `duration_sec` (in float seconds) using the timestamps returned by the generator or a local alignment tool.
  4. Add `"has_vocab_song": true` at the top level of the corresponding `*-vocab-guide.json`. The V2 frontend only shows the `🎵` Vocab Song button when this flag is `true` (or when the matching `vocab-song` practice exists in the unit card).
---

1. Update the version badge (see `v2/GEMINI.md`).
2. Build the app:
   > [!IMPORTANT]
   > Do NOT run `npm run build` or `npx vite build` directly in the agent's terminal:
   > - The TypeScript compile step (`tsc -b`) hangs indefinitely due to virtualized file-system auditing overhead when scanning tens of thousands of type definitions.
   > - Plain `npx <command>` hangs because dependencies are hoisted to the root of this monorepo (so `v2/` doesn't have local bin files). `npx` fails to find `vite` locally, so it attempts to query the remote registry and prompts for interactive permission, causing non-interactive terminals to lock up.
   > 
   > Instead, run the build using the **hoisted local Vite binary** directly:
   > ```bash
   > cd v2 && ../node_modules/.bin/vite build && cp public/favicon-prod.ico dist/favicon.ico
   > ```
   > 
   > Always execute the command in a clean, isolated non-persistent terminal shell (`RunPersistent: false`) to avoid session/file locking.
3. Deploy to Cloudflare Pages:
   ```bash
   npx wrangler pages deploy dist --project-name=english-practices-v2
   ```

## Data Synchronization

Whenever any JSON files in the `data/` directory are added, modified, or deleted, they must be synchronized to both the local database and the remote database. This synchronization must be performed **BEFORE** making any git commits containing the data changes. **If no JSON files under `data/` have changed since the last sync, skip these steps to avoid redundant database operations.**

### Sync Steps
1. **Sync to local database**:
   ```bash
   node scripts/seed_practices.cjs
   ```
2. **Sync to remote database**:
   ```bash
   API_URL=https://epapi.vibequizzing.com node scripts/seed_practices.cjs
   ```

> [!WARNING]
> The agent MUST NOT run the seeding script with the `--force` flag (which clears the database) unless they have received clear, explicit permission from the user.

<!-- CODEGRAPH_START -->
## CodeGraph

In repositories indexed by CodeGraph (a `.codegraph/` directory exists at the repo root), reach for it BEFORE grep/find or reading files when you need to understand or locate code:

- **MCP tool** (when available): `codegraph_explore` answers most code questions in one call — the relevant symbols' verbatim source plus the call paths between them, including dynamic-dispatch hops grep can't follow. Name a file or symbol in the query to read its current line-numbered source. If it's listed but deferred, load it by name via tool search.
- **Shell** (always works): `codegraph explore "<symbol names or question>"` prints the same output.

If there is no `.codegraph/` directory, skip CodeGraph entirely — indexing is the user's decision.
<!-- CODEGRAPH_END -->

## General Agent Rules

> [!IMPORTANT]
> **Always plan before acting.** Before carrying out any task — including file creation, data extraction, JSON generation, or code changes — present a clear, step-by-step plan to the user and wait for explicit approval. The plan must include:
> - What files will be read as sources
> - What files will be created or modified (with target paths)
> - The exact approach/method to be used (e.g., "merge via Python script", "manually write JSON", "use sed")
> - Any assumptions or decisions made
>
> Do **not** begin execution until the user confirms the plan.

> [!IMPORTANT]
> **Ask for permission before running execution commands.** When you need to run execution commands like `npm` or `node` (including database synchronization scripts, builds, or package installations), you must explicitly ask the user for permission in the chat first and obtain their consent before invoking the tool.