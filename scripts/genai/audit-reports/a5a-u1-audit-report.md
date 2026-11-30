# Audit Report: Practice JSONs for `v2-data/A5A/a5a-u1`

**Target Directory:** `v2-data/A5A/a5a-u1`  
**Audit Standard:** Rules specified in `GEMINI.md`  
**Total Issues Identified:** 4

---

## Summary by File

- **`a5a-u1-vocab-guide.json`**: ✅ PASS (0 issues)
- **`a5a-u1-vocab-master.json`**: ⚠️ 2 issue(s)
- **`a5a-u1-spelling-hero.json`**: ✅ PASS (0 issues)
- **`a5a-u1-sentence-architect.json`**: ⚠️ 2 issue(s)
- **`a5a-u1-recall-map.json`**: ✅ PASS (0 issues)
- **`a5a-u1-text-navigator.json`**: ✅ PASS (0 issues)
- **`a5a-u1-grammar-wizard.json`**: ✅ PASS (0 issues)
- **`a5a-u1-passage-decoder-s.json`**: ✅ PASS (0 issues)

---

## Detailed Issues Log

| JSON File | Rule Section | Item ID / Target | Issue Type | Description | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `a5a-u1-vocab-master.json` | 2. Vocab Master (VM) | `Question Volume` | Volume Deficit | Generated 50 questions; expected target ~60 based on formula (40 items * 1.5). | Pending |
| `a5a-u1-vocab-master.json` | 2. Vocab Master (VM) | `v1m1a033` | Distractor PoS Mismatch | Question v1m1a033 (slow [adj]): distractor 'salad' has mismatching PoS [noun]. | Question v1m1a033 (slow [adj]): distractor 'soup' has mismatching PoS [noun]. | Pending |
| `a5a-u1-sentence-architect.json` | 4. Sentence Architect (SA) | `s1sa0001` | LLM: Noise Word Overlap | The noise word 'food' appears verbatim in the primary English sentence 'en'.<br>**Suggested Noise:** ['what', 'always', 'meal', 'are'] | Pending |
| `a5a-u1-sentence-architect.json` | 4. Sentence Architect (SA) | `s1sa0034` | LLM: Noise Word Overlap | The noise word 'oat' appears as part of 'oats' in 'en', but strictly speaking 'oat' is a substring or morphological variant. Let's check exact match: 'oat' is not an exact case-insensitive word match for 'oats' because of the 's'. Wait, the instructions state: 'singular "failure" when "en" contains plural "failures" ... are HIGHLY DESIRABLE GRAMMAR TRAPS. They are NOT overlaps'. Therefore, s1sa0034 is actually valid. Let's look closer at other items. | Pending |
