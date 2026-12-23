# Lost Dose

Lost Dose finds medicine instructions that machine translation has broken, even if you cannot read the translation.

It changes one detail in the English, such as "every other day" to "every day", and translates both versions. If the two
translations are identical, the detail is gone, and the matching text proves it. It then looks for a wording that keeps the detail.

![Two different instructions, one identical Vietnamese translation](docs/screenshots/1-lost.png)

## Run it

You need Node.js 22.18 or newer, and about 1.5 GB of free disk space.

```
./run.sh              # http://localhost:8000
PORT=9000 ./run.sh    # another port
```

The first run downloads about 400 MB of translation models from the npm registry. After that it works offline. There is no
API key and no account. Everything is installed inside this folder.

## Try this

1. The first page opens on a saved result. Press **Check live** to run the model in your browser.
2. Press **Reword and retest**. It offers a wording only if every changed version now translates differently.
3. Choose **Weekly teaspoon, Chinese** and press **Reword and retest**. Nothing passes, so it says to ask a pharmacist.
4. Open **Other translators** to test any app or website by copy and paste.
5. Open **Evidence** for the measured results and every sentence pair.

## What we measured

The benchmark has 111 made-up instructions in 8 languages, which gives 2,632 pairs of instructions that differ in one detail.

| Result | Count |
| --- | --- |
| Pairs with identical translations | 30 of 2,632 (1.1%) |
| "Every day" swapped with "every other day" | 23 of 80 identical (28.8%) |
| Pairs that differ in duration, limit, do/do not, or body site | 0 of 600 identical |
| Instructions with a lost detail that got a wording that passed | 29 of 30 |

Losses are rare overall and concentrated in a few phrases. Hindi, Bengali, Tamil, Arabic, Vietnamese and Chinese had at least
one. Urdu and Spanish had none. The raw data is in `public/results`, and `pairs.csv` has every pair.

`npm run benchmark` repeats the whole run in about two minutes on an Apple M2 and overwrites those files.

## How it works

1. **Fact finder** (`src/core/facts.ts`). Fixed rules mark dose, frequency, duration, timing, limits, negation and body site.
   Wording that no rule covers is shown as "Not checked", never as safe.
2. **Twin test** (`src/core/check.ts`). It changes one fact at a time and translates each version separately with the same settings.
   Only Unicode form and spacing are normalised before comparing.
3. **Verdict**.
   - **Lost**: two different instructions gave the same translation.
   - **Suspect**: a number is missing, or the back-translation disagrees.
   - **No loss found**: neither happened. This does not mean the translation is correct.
4. **Reword and retest**. It tries up to 24 wordings. One is offered only if all its twins differ, its numbers survive and, where
   a reverse model exists, the back-translation confirms the details it can compare. Otherwise it declines.

## AI and other components

| Part | What it does | Licence |
| --- | --- | --- |
| [Firefox Translations models](https://github.com/mozilla/translations) by Mozilla, from the `@langle/mt-*` npm packages | Neural translation from English to 8 languages, and back from Arabic, Spanish and Chinese | MPL 2.0 |
| Bergamot translator, from `@anylang/bergamot-wasm` | Runs the models in the browser and in Node | MPL 2.0 |
| React, Vite, TypeScript, Vitest | Interface, build and tests | MIT, Apache 2.0 |
| Atkinson Hyperlegible Next and Noto Sans, from Fontsource | Fonts | OFL 1.1 |
| PyQt6 WebEngine (tests only, not shipped) | Browser for the automated tests | GPL 3 |

The models are both the thing being tested and part of the repair. The fact finder and the comparison use no AI, so they give the
same answer every time. AI coding agents wrote most of the code and text in this repository. No earlier project code was reused.

## Limits

- Identical translations prove that a distinction was lost. They do not show which version is wrong. In some pairs the original
  was translated acceptably and only the changed version was not.
- Different translations do not prove that either is right. Some wordings that passed may still read badly or be wrong.
- The sentences are generated from templates. The rates are not estimates for real prescriptions.
- Results apply only to these models and versions, not to other translators.
- There is no reverse model for Hindi, Bengali, Tamil, Urdu or Vietnamese, so those languages get fewer Suspect flags.
- The rules read English only and cover common phrasings. Abbreviations such as "BID" are reported as not checked.
- No clinician or fluent reader has reviewed the results, and there was no user study. This is not a medical device.

## Tests

```
./test.sh
```

It installs what is missing, builds the site, and runs the unit tests, a check that the real models reproduce the saved results,
and browser tests of the whole demo. The browser tests also need Python 3.10 or newer, and download a test browser on the
first run. Set `TEST_PORT` if port 13570 is taken, or `PYTHON` to choose an interpreter.

## Hosting

`npm run build` writes a static site to `dist`, with the models included. Any static host that allows files of 8 MB and about
420 MB in total will do.
