# Lost Dose

Lost Dose tests whether machine translation has dropped a detail from a medicine instruction, even if you cannot read the
translation.

It changes one detail in the English, such as "every other day" to "every day", and translates both versions. If the two
translations are identical, the detail is gone, and the matching text proves it. Where it can, it also translates the result back
and compares the meaning. It then looks for a wording that survives both tests.

By [[NAME]] (solo entry, team Lost Dose). [Live demo]([[DEMO]]) · [Demo video](media/demo.mp4) · [Source]([[REPO]]) · [Slides](deck.html)

![Two different instructions, one identical Chinese translation, and what it says when translated back](docs/screenshots/7-back-translation.png)

## Run it

You need Node.js 22.18 or newer, and about 1.5 GB of free disk space.

```
./run.sh              # http://localhost:8000
PORT=9000 ./run.sh    # another port
```

The first run downloads about 400 MB of translation models from the npm registry. After that it works offline. There is no
API key and no account. Everything is installed inside this folder.

### What is live and what is saved

| In the demo | Source |
| --- | --- |
| **Check live**, **Reword and retest**, **Check this wording** | Live. The models run in your browser |
| **Compare** and **Score benchmark** on pasted translations | Scored in your browser, on the text you give it |
| The result shown when you open the page or press an example button | Saved benchmark result, labelled as such |
| The Evidence page and the Qwen responses | Saved |

## Who it is for

Staff who hand out written instructions and use machine translation when no interpreter is there: a clinic nurse, a community
pharmacist, a carer.

1. **Before printing or sending**, they check each English sentence on its own.
2. **Lost or Suspect** means do not use the translation. They try the new wording, or stop if none is offered.
3. **In every case**, they copy the note under the result and send it to an interpreter, a bilingual colleague or a pharmacist. The
   note holds both texts, what was found and what was not tested. That person decides.

This is a proposal. No clinic, pharmacist or carer has tried it yet.

## Try this

1. The first page opens on a saved result. Press **Check live** to run the model in your browser.
2. Press **Reword and retest**. It offers a wording whose changed versions all translate differently.
3. Choose **Twice a week, Chinese**. Translated back, it says "Take a pill last week and don't eat food".
4. Choose **5 ml without food, Chinese** and press **Reword and retest**. Nothing passes, so it says to ask a pharmacist.
5. Choose **Swallow whole, Chinese**. The Chinese says to swallow a tablet computer. **Reword and retest** offers "Swallow the pill
   whole", which does not.
6. Choose **Skin patch, Chinese**. "Patches" became software patches, and still came back as "patches".
7. Choose **Call your doctor, Hindi**. The verdict is Partly checked, and it lists the words no rule covers.
8. Choose **Label shorthand, Spanish**. "2 tabs" comes back as "eyelashes". Rewording writes the shorthand out in full.
9. Open **Other translators** to test any app or website by copy and paste, and **Evidence** for every measured pair.

## What we measured

The benchmark has 111 made-up instructions in 8 languages, which gives 2,696 pairs of instructions that differ in one detail.
Each pair of English sentences is counted once for each language.

To reproduce, run `./run.sh` once to install, stop it, and then use these commands. `npm run benchmark` overwrites the saved files in
`public/results`. `./test.sh` checks that the real models reproduce saved results.

| Figures | Command |
| --- | --- |
| Identical pairs, verdicts, back-translation flags, rewordings, planted errors, warnings, label shorthand | `npm run benchmark` |
| False alarms and catches on the 45 new sentences (scores the saved translations and judgements) | `npm run unseen` |
| Fluent reader counts | `npm run review` |
| Qwen3-0.6B | The three commands under [Add your own evidence](#add-your-own-evidence) |

| Result | Count |
| --- | --- |
| Pairs with identical translations | 30 of 2,696 (1.1%) |
| "Every day" swapped with "every other day" | 23 of 80 identical (28.8%) |
| "Once a week" swapped with "twice a week" | 2 of 56 identical, both in Chinese |
| Pairs that differ in duration, limit, do/do not, or body site | 0 of 600 identical |
| Translations flagged by the back-translation check (Arabic, Spanish, Chinese) | 46 of 333. 41 of them had no identical pair |

Of the 888 translations, 78 were marked Lost or Suspect. In another 5, nothing was found but some words had no rule, so the verdict
is Partly checked. The reword search gave these results:

| Result | Count |
| --- | --- |
| A wording with no difference flagged when translated back | 40 |
| A wording with no check of its meaning, because the language has no reverse model | 24 |
| Declined | 14 |

**These are not counts of correct translations.** No fluent reader has checked any of them yet (0 of 325, which also
counts the flagged translations and the first-page examples).

**Warnings.** Another 26 sentences are warnings, such as "Stop taking this medicine if you get a rash". 2 of 544 pairs were
identical, both in Tamil. The back-translation check flagged 10 of 78 translations. In 37 of 208, nothing was found but part of the
sentence had no rule.

**Misread words.** "Swallow the tablet whole" and two similar sentences came out as a tablet computer or a device in Chinese, Vietnamese and
Arabic, 9 translations in all. "Patch" became a software patch or a repair patch in Chinese and Vietnamese, and an inhaler's "puffs" became cream puffs in
Chinese. Translating back often hides this, because the word returns as "tablet" or "puffs". For 14 dose words, such as tablet, patch, puff and cream, the tool now
looks for a known right word in each language and for known wrong ones. A wording that fails is never offered. An AI coding agent wrote these word lists
(`src/core/words.ts`), and no fluent reader has checked them.

**Label shorthand.** Another 26 instructions use label shorthand, such as "Take 1 tab BID". In 115 of 208 translations some English was left
standing. Every instruction with shorthand is marked Suspect by rule, so the Suspect count for that set is not a finding.

### How far to trust the back-translation check

| Test | Result |
| --- | --- |
| New sentences whose meaning came back intact, but were flagged (false alarms) | 27 of 113 |
| New sentences whose meaning did change, and were flagged | 19 of 22 |
| Planted errors that were flagged (a best case) | 865 of 867 |

The new sentences are 45 everyday instructions written after the last change to the back-translation rules, and translated into Arabic, Spanish and
Chinese and back. The AI coding agent that built this project judged whether each returned sentence means the same, before seeing the flags. Both
sides are in English, so you can check every judgement on the Evidence page or in `data/unseen/labels.json`. No person has checked them
yet, and 22 changed meanings is a small number.

So about one good translation in four is flagged on text like this. An earlier set gave 2 of 113, but its sentences were close to the
templates the rules were written for. Two harder sets after it gave 37 of 121 and 21 of 115. We used those to improve the rules, so
they no longer count as a fair test, and this is a fresh one. Those earlier figures came from older versions of the rules, so this code does
not reproduce them. 39 of the 45 instructions also had words that no rule covers, so new text often ends as Partly checked.

For the planted errors, we gave the check the translation of the changed version in place of the right one. These are changes the rules
already know, so that rate is a best case. Neither test sees an error that only shows in the other language.

### A second translator: a small language model

We also ran the same 111 instructions through Qwen3-0.6B, a general language model, from English to Chinese only.

| Result, English to Chinese | Qwen3-0.6B |
| --- | --- |
| Pairs with identical translations | 10 of 337 (3.0%) |
| Instructions marked Lost | 9 of 111 |
| Instructions marked Suspect | 26 of 111 |
| Responses with no Chinese characters at all | 29 of 440 |

This is a very small, compressed model with one plain prompt. It says nothing about larger models or about popular services such as
Google Translate, which we have not tested. The Suspect count uses no back-translation, so do not compare it with the table above.

The raw data is in `public/results`, and `pairs.csv` has every pair.

## How it works

1. **Fact finder** (`src/core/facts.ts`). Fixed rules mark dose, frequency, duration, timing, limits, negation, body site and warnings. They
   read common label shorthand such as BID, q4h, prn and "1-2 tabs". Wording that no rule covers is shown as "Not checked".
2. **Twin test** (`src/core/check.ts`). It changes one fact at a time and translates each version separately with the same settings.
   Only Unicode form and spacing are normalised before comparing.
3. **Back-translation check** (`src/core/back.ts`). Fixed rules compare the English that comes back with the original. They report
   facts that vanished or changed, and words that came from nowhere, such as "5 ml of food".
4. **Verdict**.
   - **Lost**: two different instructions gave the same translation.
   - **Suspect**: a number is missing, a dose word was misread, English was left standing, the instruction uses shorthand, or the back-translation differs.
   - **Partly checked**: nothing was found, but no rule covers some of the words. They are listed.
   - **No loss found**: none of these happened. This does not mean the translation is correct.
5. **Reword and retest**. It tries up to 24 wordings. One is offered only if all its twins differ, its numbers survive, its
   shorthand is written out, its dose words are known to be right and, where a reverse model exists, the back-translation matches. Otherwise it declines.

## Add your own evidence

**Score another translator.** `data/sentences.txt` has all 440 benchmark sentences, one on each line. Translate the file with any
tool, keep one sentence on each line, and save the output. Then run:

```
npm run outside -- add hi output.txt "Name of translator"
```

The counts appear on the Evidence page. You can also paste the output into **Other translators**, under "Test the full
benchmark". That page has buttons that copy the list in parts short enough for Google Translate.

The saved Qwen run was made this way. To repeat it (about 900 MB of downloads and files, and a minute or two of computing):

```
npm install --prefix .cache/qwen node-llama-cpp@3.22.5 tripilot-model-qwen@0.1.0-alpha.1
node scripts/qwen.mjs
npm run outside -- add zh .cache/qwen/zh.txt "Qwen3-0.6B Q4_K_M"
```

**Have a fluent reader check the results.** Send them the page at `#review`, for example `http://localhost:8000/#review`. They press
"Same meaning" or "Not the same", then download a sheet. Put it in `data/review` in place of the empty one and run `npm run review`.
The sheets start with the translations the back-translation check flagged, so a "yes" there is a false alarm.

## Reused components

| Part | What it does | Licence |
| --- | --- | --- |
| [Firefox Translations models](https://github.com/mozilla/translations) by Mozilla, from the `@langle/mt-*` npm packages | Neural translation from English to 8 languages, and back from Arabic, Spanish and Chinese | MPL 2.0 |
| Bergamot translator, from `@anylang/bergamot-wasm` | Runs the models in the browser and in Node | MPL 2.0 |
| Qwen3-0.6B (Q4_K_M), from the `tripilot-model-qwen` npm package | The second translator tested. Only its saved responses ship with the demo | Apache 2.0 |
| node-llama-cpp | Runs Qwen for that test. Not needed for the demo | MIT |
| WordNet 3.1, from the `wordnet-db` npm package | Everyday synonyms for the back-translation check (`src/core/synonyms.json`) | WordNet licence, in `docs/WORDNET-LICENSE.txt` |
| React, Vite, TypeScript, Vitest | Interface, build and tests | MIT, Apache 2.0 |
| Atkinson Hyperlegible Next and Noto Sans, from Fontsource | Fonts | OFL 1.1 |
| PyQt6 WebEngine (tests only, not shipped) | Browser for the automated tests | GPL 3 |
| GitHub and GitHub Pages | Hosting for the source and the static demo | GitHub's terms of service |
| Synthetic voice (Kokoro or macOS text to speech) | Narration of the demo video | Kokoro: Apache 2.0. macOS voices: Apple's licence |

The models are both the thing being tested and part of the repair. The fact finder and the comparison use no AI, so they give the
same answer every time. No earlier project code was reused.

## AI use

This project was built with Claude agents (Anthropic) and OpenAI Codex, directed by the entrant, [[NAME]]. AI coding agents wrote most
of the code and drafted the text, including this file. An agent also wrote the dose word lists and made the 135 same-meaning
judgements on the new sentences. No person has checked either yet. Claude and Codex were used to build the project; the demo does
not call them.

## Limits

- It finds lost and changed details. It does not find every bad translation, and it cannot say that one is right.
- Identical translations prove that a distinction was lost. They do not show which version is wrong. In some pairs the original
  was translated acceptably and only the changed version was not.
- The back-translation check has many false alarms on new text (see above). It also misses words with two meanings. Only the 14 listed
  dose words, and "miss", have a check of their own.
- The word lists may lack a correct word, which gives a false alarm, or a wrong one, which would be missed.
- Hindi, Bengali, Tamil, Urdu and Vietnamese have no reverse model here, so nothing checks the meaning in those languages.
- The back-translation check was adjusted after seeing results from the benchmark and the warnings. Only the 45 new sentences test it
  fairly. The identical-pair counts do not depend on it.
- Warnings are covered by a fixed list of conditions, illnesses, medicines and handling steps. Anything else is listed as not checked.
- The sentences are generated from templates. The rates are not estimates for real prescriptions.
- Results apply only to these models and versions, not to other translators.
- The rules read English only. Shorthand with two meanings, such as "OD", is reported as not checked.
- No clinician or fluent reader has reviewed the results, and there was no user study. This is not a medical device.

## Tests

```
./test.sh
```

It installs what is missing, builds the site, and runs the unit tests, a check that the real models reproduce the saved results,
and browser tests of the whole demo. The browser tests also need Python 3.10 or newer, and download a test browser on the
first run. It uses ports 13570 and 13571. Set `TEST_PORT` if they are taken, or `PYTHON` to choose an interpreter.

## Hosting

`npm run build` writes a static site to `dist`, about 400 MB with the models included. No file is over 8.4 MB. The tests also run it
from a sub-folder on a plain file server, which is how GitHub Pages serves a project.

`.github/workflows/pages.yml` publishes it to GitHub Pages. In the repository settings, set the Pages source to GitHub Actions, then
start the workflow by hand from the Actions tab.

## Licence

The code is under the MIT licence (`LICENSE`). The components above keep their own licences.
