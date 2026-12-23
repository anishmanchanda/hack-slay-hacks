# Draft submission text

Check every line before submitting. The numbers come from `public/results/summary.json`.

**Tagline:** Finds medicine instructions that translation has broken, even if you cannot read the language.

**Problem.** People use machine translation for medicine instructions in languages they cannot check. A translation can read
smoothly and still have dropped "every other day".

**Who it is for.** Anyone who writes or passes on instructions across a language barrier: clinic staff, pharmacists, carers.

**Solution.** Lost Dose changes one detail in the English and translates both versions. If the results are identical, the detail
is gone, and anyone can see that by eye. It then searches for a wording that survives, and declines if there is none.

**AI.** Mozilla's Firefox Translations neural models (MPL 2.0) run on the user's device through the Bergamot engine. They are what
is tested, and they retest each new wording. Finding the facts and comparing the text use fixed rules.

**Results.** On 111 generated instructions in 8 languages, 30 of 2,632 pairs came out identical. Swapping "every day" with
"every other day" was lost in 23 of 80. A passing wording was found for 29 of the 30 affected instructions.

**Limits.** It can prove a loss. It cannot certify a translation. The sentences are generated, and no clinician, fluent reader or
user study has checked the results.

**Disclosure.** AI coding agents wrote most of the code and drafted this text. The entrant should add which tools were used, and what they
decided and checked themselves.

## Video script (2 minutes)

| Time | Show | Say |
| --- | --- | --- |
| 0:00 | The first page | "One of these patients takes a tablet every day. The other, every other day. Would the translation tell you which?" |
| 0:15 | Press Check live | "You do not need to read Vietnamese to see that these are the same. The difference is gone." |
| 0:40 | Press Reword and retest | "This wording keeps it. That is not proof that it is correct, so a qualified person still reads it." |
| 0:55 | Weekly teaspoon, Chinese; Reword and retest | "Here nothing passes, so it refuses." |
| 1:10 | Other translators, Fill in a sample, Compare | "It works with any translator you already use." |
| 1:30 | Evidence, select a cell | "Every number opens the sentences behind it." |
| 1:50 | The footer | "Lost Dose can prove a loss. It cannot certify a translation." |

## Still to do by a person

- Have a fluent reader check the featured translations.
- Publish the site and the repository, and open both links while signed out.
- Record the video.
