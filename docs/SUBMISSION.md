# Draft submission text

Check every line before submitting. The numbers come from `public/results/summary.json`.

**Tagline:** Shows when translation has dropped a detail from a medicine instruction, even if you cannot read the language.

**Problem.** People use machine translation for medicine instructions in languages they cannot check. A translation can read
smoothly and still have dropped "every other day".

**Who it is for.** Anyone who writes or passes on instructions across a language barrier: clinic staff, pharmacists, carers.

**Solution.** Lost Dose changes one detail in the English and translates both versions. If the results are identical, the detail
is gone, and anyone can see that by eye. For Arabic, Spanish and Chinese it also translates
the result back and compares the meaning. It then searches for a wording that survives, and declines if there is none.

**AI.** Mozilla's Firefox Translations neural models (MPL 2.0) run on the user's device through the Bergamot engine. They are what
is tested. They also retest each new wording, and reverse models translate the results back. Finding the facts and comparing the text use fixed rules.

**Results.** On 111 generated instructions in 8 languages, 30 of 2,632 pairs came out identical. Swapping "every day" with
"every other day" was lost in 23 of 80. In the three languages with a reverse model, the back-translation check flagged 48 of 333
translations, and 43 of those had no identical pair. A second translator, the small language model Qwen3-0.6B, gave 10 identical
pairs out of 329 from English to Chinese. No fluent reader has checked the rewordings, so we do not claim how many are right.

**Limits.** It can prove a loss. It cannot certify a translation. The sentences are generated, and no clinician, fluent reader or
user study has checked the results.

**Disclosure.** AI coding agents wrote most of the code and drafted this text. The entrant should add which tools were used, and what they
decided and checked themselves.

## Video script (2 minutes 30 seconds)

| Time | Show | Say |
| --- | --- | --- |
| 0:00 | The first page | "One of these instructions says every other day. The other says every day. Would the translation tell you which one you were given?" |
| 0:15 | Press Check live | "You do not need to read Vietnamese to see that these are the same. The difference is gone." |
| 0:35 | Press Reword and retest | "This wording keeps the versions apart. Nothing here checks the meaning in Vietnamese, and the app says so." |
| 0:55 | Twice a week, Chinese; Reword and retest | "Translated back, this one says: take a pill last week and don't eat food. This new wording comes back with no change flagged. It still needs a qualified reader." |
| 1:20 | 5 ml without food, Chinese; Reword and retest | "Five millilitres without food became five millilitres of food. No wording passes, so it refuses." |
| 1:40 | Label shorthand, Spanish | "Two tabs came back as eyelashes. Rewording writes shorthand out in full." |
| 1:55 | Other translators, Fill in a sample, Compare | "It works with any translator you already use." |
| 2:10 | Evidence, select a cell | "Every number opens the sentences behind it." |
| 2:20 | The footer | "Lost Dose can prove a loss. It cannot certify a translation." |

## Still to do by a person

- Have fluent readers fill in `data/review`, then run `npm run review`.
- Score a widely used service, such as Google Translate. Only a small Qwen model has been scored so far. The README has the steps.
- Publish the repository, run the Pages workflow (README, Hosting), and open both links while signed out.
- Record the video.
