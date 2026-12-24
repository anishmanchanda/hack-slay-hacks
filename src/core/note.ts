// The note that goes with a sentence to the person who can read the language.
import type { Result, Rewording } from "./check.ts";
import type { Language } from "./languages.ts";

export function noteFor(r: Result, lang?: Language, rewording?: Rewording | null): string {
  const name = lang?.name ?? "Translation", lost = r.twins.filter((t) => t.identical), new_ = rewording?.found;
  const out = [
    "Please check this translation of a medicine instruction.",
    "",
    `English: ${r.source}`,
    `${name}: ${r.output}`,
  ];
  if (r.back !== undefined) out.push(`Machine translation back into English: ${r.back}`);
  out.push("", "What Lost Dose found:");
  for (const t of lost) out.push(`- "${t.from}" and "${t.to}" give the same ${lang?.name ?? "translated"} sentence.`);
  for (const c of r.concerns) out.push(`- ${c.detail}.`);
  if (!lost.length && !r.concerns.length) out.push("- No lost detail in the parts it could test. This does not show that the translation is right.");
  for (const u of r.parsed.unchecked) out.push(`- Not tested: "${u}".`);
  if (new_) out.push("", "Suggested new wording, also not checked by a person:", `English: ${new_.text}`, `${name}: ${new_.output}`);
  else if (rewording) out.push("", "No other wording passed the tests.");
  out.push("", "Questions for you:", "1. Does it say the same dose, times and warnings as the English?", "2. Could any word be read in another way?");
  return out.join("\n");
}
