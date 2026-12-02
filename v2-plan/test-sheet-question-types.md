# Test Sheet Question Titles, Types & Attributes

Quick reference mapping common Chinese exam section titles to `v2` test-sheet JSON `type` and section/question attributes.

| Common Section Title | `section.type` | Key Section Attributes | Question `type` & Attributes | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **一、单项选择** | `multiple-choice` | `questions` | `prompt`, `options` (array), `answer` (0-based index), `translation`, `explanation` | Standard 4-option multiple choice |
| **二、语法选择 / 完形填空** | `cloze-passage` | `passage` (with `[1]`, `[2]`... placeholders), `questions` | `blankIndex`, `options` (array), `answer` (0-based index), `translation`, `explanation` | Renders inline `<select>` dropdowns in passage |
| **三、语篇填空** (adapted for dropdowns) | `cloze-passage` | `passage` (with `[1]`, `[2]`... placeholders), `questions` | `blankIndex`, `options` (4 plausible forms), `answer` (0-based index), `translation`, `explanation` | `cloze-passage` requires `options` on each question so dropdowns are populated |
| **阅读还原（五选四 / 七选五）** | `cloze-passage-wordbank` | `passage` (with `[1]`, `[2]`... placeholders), `wordbank` (array of choices), `questions` | `blankIndex`, `prompt` (e.g. `"17. [1]"`), `answer` (0-based index into `wordbank`), `translation`, `explanation` | Do not put `options` on individual questions; `wordbank` is shared at section level |
| **阅读理解** | `reading-comprehension` | `passage`, `questions` | `type: "multiple-choice"`, `prompt`, `options`, `answer` (0-based index), `translation`, `explanation` | Standard reading comprehension |
| **任务型阅读 / 阅读与表达** | `reading-comprehension` | `passage`, `hideOptionsInitially: true`, `questions` | `type: "multiple-choice"`, `prompt`, `options`, `answer` (0-based index), `translation`, `explanation` | Options are hidden initially (`hideOptionsInitially: true` or title containing `任务型阅读` / `阅读与表达`) |
