# Submission answers

## Project name and overview

**Name:** Lost Dose

**Tagline:** Shows when machine translation has dropped a detail from a medicine instruction, even if you cannot read the language.

**Overview:** Lost Dose changes one detail in an English medicine instruction, such as "every other day" to "every day", and translates
both versions. If the two translations are identical, the detail is gone. It also translates results back where it can, looks for a
safer wording, and declines when it finds none.

## Problem and solution description

**Problem.** People use machine translation for medicine instructions in languages they cannot check. A translation can read smoothly
and still have dropped "every other day".

**Who it is for.** Clinic nurses, community pharmacists and carers who use machine translation when no interpreter is there. This
workflow is a proposal. Nobody in those jobs has tried it yet.

**Solution.**

1. Fixed rules find the dose, frequency, timing, limits and other details in the English.
2. Each detail is changed, one at a time, and every version is translated. Identical output means the distinction was lost.
3. For Arabic, Spanish and Chinese, the result is translated back and compared. Hindi, Bengali, Tamil, Urdu and Vietnamese have no
   meaning check here.
4. It tries other wordings and offers one only if it passes the checks. Otherwise it says to ask a pharmacist or translator.
5. It writes a note to send to someone who can read the language.

**Results on generated sentences.** 111 instructions in 8 languages gave 2,696 pairs that differ in one detail, and 30 pairs came out
identical (1.1%). Swapping "every day" with "every other day" was lost in 23 of 80. On 45 new sentences, the back-translation check
flagged 19 of 22 translations whose meaning changed, and also 27 of 113 whose meaning came back intact. An AI coding agent made those
judgements, comparing English with English.

## AI implementation details

- **Translation models:** Mozilla Firefox Translations neural models (MPL 2.0), from the `@langle/mt-*` npm packages: English to
  Hindi, Bengali, Tamil, Urdu, Arabic, Spanish, Vietnamese and Chinese, and Arabic, Spanish and Chinese back to English. They are what
  is tested, they retest each new wording, and they do the back-translation.
- **Engine:** Bergamot translator, from `@anylang/bergamot-wasm` (MPL 2.0), running in the browser and in Node. No translation API
  and no API key. Text typed into the app stays on the device.
- **Second translator tested:** Qwen3-0.6B Q4_K_M (Apache 2.0), from the `tripilot-model-qwen` npm package, run with node-llama-cpp
  (MIT). English to Chinese only: 10 of 337 pairs identical. Only its saved responses are in the demo.
- **Not AI:** finding the details, comparing text, checking back-translations, the dose word lists and the verdicts are fixed rules.
- **Other libraries and data:** React, Vite (MIT), TypeScript (Apache 2.0), Vitest (MIT), WordNet 3.1 from `wordnet-db` (WordNet
  licence), Atkinson Hyperlegible Next and Noto Sans from Fontsource (OFL 1.1), PyQt6 WebEngine for tests only (GPL 3).
- **Hosting:** GitHub for the source and GitHub Pages for the static demo, under GitHub's terms. Models are downloaded at install
  time from the npm registry.
- **Video narration:** a synthetic voice (Kokoro, Apache 2.0, or macOS text to speech, Apple's licence).

**AI use in building it.** The project was built with Claude agents (Anthropic) and OpenAI Codex, directed by the entrant. AI coding
agents wrote most of the code and drafted the text. An agent also wrote the dose word lists and made the same-meaning judgements.

**What the entrant personally decided and checked.** [[OWNER: in one or two sentences, what you personally decided and what you personally checked in this project]]

## Working demo and access instructions

**Live demo:** [[DEMO]]

No account or key is needed. Use a current desktop browser.

1. The first page opens on a saved result. Press **Check live** to run the model in your browser. The first check in each language
   downloads a model of 21 to 105 MB.
2. Press **Reword and retest**.
3. Choose **5 ml without food, Chinese**, then **Reword and retest**, to see it decline.
4. Open **Evidence** to read the sentences behind each count.

**Live:** Check live, Reword and retest, and scoring of pasted translations. **Precomputed:** the result shown when the page opens or
an example is pressed (labelled "Saved benchmark result"), the Evidence page and the Qwen responses.

To run it locally: Node.js 22.18 or newer, about 1.5 GB of disk, then `./run.sh` and open http://localhost:8000.

## Screenshots

| File | Caption |
| --- | --- |
| `docs/screenshots/1-lost.png` | Live check: "every other day" and "every day" give the same Vietnamese |
| `docs/screenshots/7-back-translation.png` | Saved result: a Chinese collision and what it says when translated back |
| `docs/screenshots/2-reworded.png` | A candidate wording, with the warning that nothing checks its meaning |
| `docs/screenshots/3-declined.png` | No wording passes, so none is offered |
| `docs/screenshots/5-evidence.png` | The benchmark results by language and detail |
| `docs/screenshots/6-phone.png` | The same test on a phone-sized screen |

## Source code repository

[[REPO]]

The README has setup instructions, how it works, the command for each measured result, limits and reused components. `./test.sh` runs
the unit tests, the model reproduction check and the browser tests. MIT licence.

## Demonstration video

[[VIDEO]]

## Team information

[[NAME]], solo entry. Team name: Lost Dose.

## Disclosures and limits

- AI coding agents (Claude agents and OpenAI Codex) wrote most of the code and drafted the text.
- The test sentences are generated, not real prescriptions or patient data. No clinical or user study was done, and no clinician or
  fluent reader has checked the results. This is not a medical device.
- Identical outputs prove that a distinction was lost, not which version is wrong. Different outputs do not prove either is correct.
- Results apply only to the models, versions and languages tested. Google Translate and other popular services were not tested.
- Five of the 8 languages have no meaning check, so a wrong but distinct translation can show "No loss found".
- No earlier project code was reused.
