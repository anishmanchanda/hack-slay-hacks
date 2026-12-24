// Compares a back-translation with the English instruction, using fixed rules (no AI).
// It reports facts that vanished, changed or appeared, and words that came from nowhere.
// The reverse model makes mistakes of its own, so a difference here is a reason to look, not a proof.
import synonyms from "./synonyms.json" with { type: "json" };
import { parse, type Fact, type FactType, type Parsed } from "./facts.ts";

export interface Difference {
  kind: "missing" | "changed" | "added";
  type: FactType;
  detail: string;
  /** Index of the fact in the instruction, when the difference is about one. */
  fact?: number;
}

const COUNT = "one|two|three|four|five|six|1|2|3|4|5|6";
const BODY = "eye|ear|nostril";
const VERB = "take|give|use|put|apply|drop|place|inject|inhale|eat|drink|swallow";

/** Rewrites harmless differences in phrasing, so that only differences in meaning are left. */
export function plainEnglish(text: string, unit = "tablet", single = false): string {
  let out = text
    .replace(/\btime:\s*(?:in the\s+)?(morning|afternoon|evening)\b/gi, "in the $1")
    .replace(new RegExp(String.raw`\bleft\s+(?:(${BODY})\s+)?and\s+(?:in\s+)?(?:the\s+|your\s+)?right\s+(${BODY})s?\b`, "gi"), "both $2s")
    .replace(new RegExp(String.raw`\b(?:the|your)\s+(${BODY})s\b`, "gi"), "both $1s")
    .replace(/\b(?:before|when|while|prior to)\s+(?:you\s+)?(?:go(?:ing)? to\s+)?(?:bed|sleep|sleeping)\b/gi, "at bedtime")
    .replace(/\b(before|after|with|without)\s+(?:(?:the|a|your|any|each|every|some)\s+)?(?:meals?|foods?|eating)\b/gi, "$1 food")
    .replace(/\bper\s+(morning|night|evening)\b|\bevery (evening)\b/gi, (_, a, b) => `every ${a ?? b}`)
    .replace(/\b(times?|once|twice|thrice)\s+(?:in|within)\s+(?:a|one)\s+(day|week)\b/gi, "$1 a $2")
    .replace(/\bafter (\w+ (?:minutes?|hours?)) (?:of|from) (?=food|meals?|eating|the meal|a meal)/gi, "$1 after ")
    // "a day" with no count in front means every day: "Take 2 capsules a day".
    .replace(/(\b(?:times?|once|twice|thrice|half|within|in|for|after|than|during)\s+)?\b(?:a|per|each)\s+(day|week)\b/gi, (m, n, p) => (n ? m : `every ${p}`))
    .replace(/\s*\ba\.?m\b\.?/gi, " in the morning ").replace(/\s*\bp\.?m\b\.?/gi, " in the evening ")
    .replace(/\b(?:evening meal|supper)\b/gi, "dinner")
    .replace(/\bget rid of\b/gi, "throw away").replace(/\bexhale\b/gi, "breathe out")
    .replace(/\bprior to\b/gi, "before").replace(/\bsolve\b/gi, "dissolve")
    .replace(/\b(?:exceeds|is over|is more than|is higher than) (?=\d+(?:\.\d+)? ?(?:degrees|°))/gi, "is above ")
    .replace(/\b(before|after) (?:exercising|working out)\b/gi, "$1 exercise")
    .replace(/\bevery (?:two|2|second) (night|morning|evening)s?\b/gi, "every other $1")
    .replace(/\b(?:bag|packet|pouch)(s|es)?\b/gi, (_, many) => (many ? "sachets" : "sachet"))
    .replace(/\bfor (breakfast|lunch|dinner)\b/gi, "at $1")
    // Conditions: "if a rash occurs", "if there is a rash", "during pregnancy", "if the dose is missed"
    .replace(/\b(?:if|when) there (?:is|are)\b/gi, "if you have")
    .replace(/\b(?:if|when) ((?:an? |the )?[a-z]+(?: [a-z]+)?) (?:occurs?|appears?|develops?)\b/gi, "if you have $1")
    .replace(/\b(?:during|in) pregnancy\b|\b(?:if|when|while) pregnant\b/gi, "if you are pregnant")
    .replace(/\b(if|when) (?:a|the|one) dose is (?:missed|forgotten)\b|\b(if|when) you (?:miss|forget)(?: to take)? (?:it|one|the medicine|the medication|a time|a shot|a jab)\b(?: once| one time)?/gi, (_, a, b) => `${a ?? b} you miss a dose`)
    .replace(/\b(if|when|and) (?:your )?breathing (?:is|becomes|gets) (?:difficult|hard)\b|\b(if|when) it is (?:difficult|hard) to breathe\b/gi, (_, a, b) => `${a ?? b} you have trouble breathing`)
    .replace(/\b(if|when) (?:you )?(?:feel|experience|suffer from|get|develop) (?=(?:chest |stomach )?pains?\b)/gi, "$1 you have ")
    .replace(/\b(?:every|each) (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, "every week on $1")
    .replace(/\bnot (suddenly|abruptly) stop (taking|using)\b/gi, "not stop $2 $1")
    .replace(/\b(?:infants?|newborns?)\b/gi, "baby")
    .replace(/\bduring (?=(?:this|the|your) (?:medication|medicine|treatment))/gi, "while taking ")
    .replace(/\bafter (?:this|the|your) (?:medication|medicine)\b/gi, "after taking this medicine")
    .replace(/\b(may|can|could|might) lead to\b/gi, "$1 cause")
    // "Take one every 6 hours", "take the pill once a day"
    .replace(new RegExp(String.raw`\b(${VERB})\s+(${COUNT})\s+(?=(?:every|each|at|in|once|twice|before|after)\b)`, "gi"), `$1 $2 ${unit} `)
    .replace(new RegExp(String.raw`\bthen\s+(?:take\s+)?(${COUNT})\s+(?=every\b)`, "gi"), `then $1 ${unit} `);
  // "Take the pill once a day" says one pill, but only answers an instruction that gives a dose of one.
  if (unit === "puff") out = out.replace(/\b(?:breath|inhalation|jet|whiff)(s?)\b(?= )/gi, "puff$1");
  return single ? out.replace(/\bthe (pill|tablet|capsule)\b(?! whole)/gi, "one $1") : out;
}

const NOT = String.raw`(?:\b(?:not|never|no|cannot|avoid|forbidden|prohibited|stay away)\b|n't\b)`;
const says = (text: string, re: string) => new RegExp(re, "i").test(text);

/** Upper and lower limits, however they are worded: "do not exceed 4" and "up to 4" are both "max 4". */
export function limits(text: string): string[] {
  const value: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const n = String.raw`(\d[\d,]*(?:\.\d+)?|an?(?= (?:hour|day|minute|week))|${Object.keys(value).join("|")})\b`;
  const out: string[] = [];
  const add = (kind: string, raw: string) => out.push(`${kind} ${/^an?$/i.test(raw) ? 1 : value[raw.toLowerCase()] ?? Number(raw.replace(/,/g, ""))}`);
  let rest = text;
  const eat = (re: string, use: (m: string[]) => void) => { rest = rest.replace(new RegExp(re, "gi"), (...m) => { use(m as string[]); return " "; }); };
  eat(String.raw`${NOT}[^.;]{0,60}?\b(more than|less than|fewer than|over|exceed(?:ing)?)\s+(?:the\s+)?${n}`, (m) => add(/less|fewer/i.test(m[1]) ? "min" : "max", m[2]));
  eat(String.raw`\b(?:up to|at most|(?:a |the )?max(?:imum|\.)?(?: dose)?(?: of| is|:)?|limit(?:ed)? to)\s+${n}`, (m) => add("max", m[1]));
  eat(String.raw`\b(?:at least|(?:a )?min(?:imum)?(?: of)?)\s+${n}`, (m) => add("min", m[1]));
  eat(String.raw`\b(more than|over(?! \S+ (?:day|week|month)s?\b)|less than|fewer than)\s+${n}`, (m) => add(/less|fewer/i.test(m[1]) ? "below" : "above", m[2]));
  return out;
}

/** Groups values that mean the same to a patient. */
function meaning(type: FactType, value: string): string {
  if (type === "timing") {
    if (/^(without food|empty stomach)$/.test(value)) return "empty stomach";
    if (/^(with food|full stomach)$/.test(value)) return "with food";
    if (/night|evening|bedtime/.test(value)) return "night";
  }
  return value;
}
/** Two facts of the same kind can be compared: "morning" with "night", but not "morning" with "after food". */
const kindOf = (type: FactType, value: string) => value.includes(":") ? value.split(":")[0] : type !== "timing" ? type
  : /food|stomach/.test(value) ? "food" : /needed|regularly/.test(value) ? "need" : "part of day";

// Words that say nothing new when they turn up in a back-translation of a medicine instruction.
const HARMLESS = new Set((`a an the and or of to in into on at for from with by per is are be it its this that these you your yours i my he him his she her they them we our do does did
  if when while as so then than each every any some all there here will would can could should must may have has having been being was were time times once twice
  take taken taking give given giving use used using put apply place administer eat eaten eating drink swallow insert drop drinking have get make consume receive
  medicine medication drug dose dosage tablet pill capsule amount only just please also still but not no never without unless until up out over under before after during within
  continuously consecutive continue apart between interval next later first now one half whole full about since same
  people person patient what need relieve treat exposure together please directly go come lot want number amount both another more`).split(/\s+/));
/** Words that stand for each other in a medicine instruction. */
const SAME = [
  "food meal eat eaten eating", "crush break grind smash", "maximum max", "broken damaged injured", "doctor physician", "medicine medication drug", "sleep bed bedtime asleep",
  "child kid children baby infant", "year age old", "ask consult consulting advice", "milligram mg", "microgram mcg µg", "ml millilitre milliliter", "inject injection injecting injected",
  "mouth oral orally", "patch sticker", "hour hours", "whole entire", "tell advise instruct", "stomach fasting", "alcohol alcoholic wine", "daily day", "night evening nightly", "leave wait",
  "drive driving", "patch patches plaster", "teaspoon tsp spoon teaspoonful", "tablespoon tbsp", "swallow", "call contact phone", "well thoroughly", "keep stay", "cause lead",  "start begin beginning", "need needed necessary required", "trouble difficulty difficult problem hard", "breathing breathe breath", "good well better fine", "finish completed complete finished done empty", "inhaler inhalation inhale inhaled inhaling",
  "wheezing wheez wheeze", "sleepy drowsy drowsiness sleepiness", "plenty lot lots", "soon immediately away once now promptly remember remembered straight directly", "rinse wash clean washing cleaning", "change replace swap switch", "nose nasal nostril", "salt salty salted", "cool cold", "worse worsen", "fully completely full", "stick glue attach", "lower reduce decrease", "leave let sit", "good comfortable okay", "break broken damage destroy tear", "travel trip journey leave departure", "machine machinery", "glass cup", "old older elderly", "adult people person", "store storage keep save", "become turn turned", "drop dripping drip", "above exceed over more", "below under less", "dissolve solve", "dinner supper evening", "remove peel", "wear put putting placing placed", "forget forgotten missed miss", "tablet disc disk", "puff jet whiff inhalation", "sunlight sun", "feed feeding", "disappear vanish gone away", "sachet packet bag", "upright straight vertical vertically", "surgery operation", "mix stir", "dissolve melt", "discard throw dispose away", "itch itching itchy", "lie bed", "infection infected", "weekly week", "monthly month",
].map((g) => g.split(" "));
/** The dictionary forms a word could come from: "stopping" gives "stop", "nosebleeds" gives "nosebleed". */
const FORMS_OF = new Map<string, string[]>();
function lemmas(word: string): string[] {
  const l = word.toLowerCase().replace(/['’]s$/, "");
  let out = FORMS_OF.get(l);
  if (out) return out;
  out = [l];
  if (l.length > 3) {
    if (/ies$/.test(l)) out.push(l.replace(/ies$/, "y"));
    else if (/[^s]s$/.test(l)) out.push(l.slice(0, -1), ...(/es$/.test(l) ? [l.slice(0, -2)] : []));
    const cut = l.replace(/(?:ing|ed|er)$/, "");
    if (cut !== l && cut.length > 2) out.push(cut, `${cut}e`, ...(/([a-z])\1$/.test(cut) ? [cut.slice(0, -1)] : []));
  }
  FORMS_OF.set(l, out);
  return out;
}
/** Everyday synonyms: the list above, then WordNet (see scripts/synonyms.mjs). */
const GROUPS = new Map<string, number[]>();
[...SAME, ...synonyms.map((g) => g.split(" "))].forEach((g, i) => { for (const w of g) GROUPS.set(w, [...(GROUPS.get(w) ?? []), i]); });
const meanings = (w: string): (string | number)[] => lemmas(w).flatMap((l) => [l, ...(GROUPS.get(l) ?? [])]);
const alike = (a: string, b: string) => { const m = new Set(meanings(a)); return meanings(b).some((x) => m.has(x)); };
const NUMBER = /^(?:\d|one$|two$|three$|four$|five$|six$|seven$|eight$|nine$|ten$|eleven$|twelve$|thirty$|twenty$|hundred$|half$)/i;
const tokens = (s: string) => s.match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu) ?? [];

/** Content words in the back-translation that nothing in the English accounts for. */
export function newWords(english: string[], back: string): string[] {
  const known = new Set(english.flatMap(tokens).flatMap(meanings));
  const harmless = (w: string) => HARMLESS.has(w.toLowerCase()) || HARMLESS.has(w.toLowerCase().replace(/s$/, ""));
  return [...new Set(tokens(back).filter((w) => !NUMBER.test(w) && !/n't$/i.test(w) && !harmless(w) && !meanings(w).some((m) => known.has(m))).map((w) => w.toLowerCase()))];
}

/** Content words of these English phrases that the back-translation does not have in any form. */
export function lostWords(phrases: string[], back: string): string[] {
  const got = new Set(tokens(plainEnglish(back)).flatMap(meanings));
  return phrases.flatMap(tokens).filter((w) => !NUMBER.test(w) && !HARMLESS.has(w.toLowerCase()) && !meanings(w).some((m) => got.has(m)));
}

/** "5 ml of food": the dose now measures something other than the medicine. */
function measured(text: string): string[] {
  const re = /(?:\b[\w.]+\s+)?\b(?:tablets?|pills?|capsules?|mg|mcg|ml|milligrams?|micrograms?|teaspoons?|tablespoons?|drops?|doses?|units?|puffs?|patch(?:es)?)\s+of\s+(?:the\s+|your\s+|a\s+|this\s+)?([a-z]+)/gi;
  return [...text.matchAll(re)].filter((m) => !/^(medicine|medication|drug|it|inhaler|inhalation|tablet|pill|capsule|eye|syrup|drink|liquid|solution|injection|left|right|both|time)s?$/i.test(m[1])).map((m) => m[0]);
}

/**
 * Every difference in meaning the rules can see between the instruction and its back-translation.
 * `wording` is the English that was actually translated, when it is a rewording of the instruction.
 */
export function differences(source: Parsed, backText: string, wording = source.text): Difference[] {
  const back = backText.replace(/[‘’]/g, "'").replace(/\byou're\b/gi, "you are").replace(/'(?:re|s|ll|ve)\b/g, " ");
  const unit = /(tablet|capsule|drop|puff|patch|teaspoon|tablespoon)/.exec(source.facts.find((f) => f.type === "dose")?.value ?? "")?.[1];
  const plain = plainEnglish(back, unit, source.facts.some((f) => f.type === "dose" && /^1 (tablet|capsule)$/.test(f.value)));
  const theirs = parse(plain).facts;
  const out: Difference[] = [];
  const quote = (l: string[]) => `“${[...new Set(l)].join("”, “")}”`;
  const m = (f: Fact) => meaning(f.type, f.value);

  const ourLimits = limits(source.text), theirLimits = limits(back);
  // A cap for a day can turn into a duration ("for 24 hours") or lose its window entirely.
  const dayWindow = /\b(?:(?:in|within|per|every|a)\s+(?:(?:any|one|a)\s+)?(?:24[ -](?:hours?|hrs?)|day)|daily)\b/i;
  for (const [fact, f] of source.facts.entries()) {
    if (f.type === "limit" && /\b24[ -](?:hours?|hrs?)\b/i.test(f.text) && !dayWindow.test(back)) {
      out.push({ kind: "missing", type: "limit", fact, detail: "The 24-hour limit window did not come back" });
    }
    if (f.type === "negation" && /^avoid$/i.test(f.text)) {
      const target = source.text.slice(f.end).trim().match(/^(alcohol|grapefruit(?: juice)?|driving|milk|dairy|sunlight|caffeine)\b/i)?.[0];
      if (target && !tokens(target).every((t) => tokens(back).some((b) => alike(t, b)))) {
        out.push({ kind: "missing", type: "negation", fact, detail: `The warning to avoid “${target}” did not come back in full` });
      }
    }
  }
  for (const l of ourLimits.filter((x) => !theirLimits.includes(x))) {
    const i = source.facts.findIndex((f) => f.type === "limit");
    out.push({
      kind: theirLimits.length ? "changed" : "missing", type: "limit", fact: i < 0 ? undefined : i,
      detail: theirLimits.length ? `The limit “${l}” came back as ${quote(theirLimits)}` : `The limit “${l}” did not come back`,
    });
  }

  source.facts.forEach((f, fact) => {
    if (f.type === "limit" || (f.type === "negation" && ourLimits.length)) return;
    if (f.type === "negation") {
      const ok = f.value === "unless" ? says(back, String.raw`\b(?:unless|until|only (?:if|when)|except|without)\b`) : says(back, NOT);
      if (!ok) out.push({ kind: "missing", type: f.type, fact, detail: `“${f.text}” did not come back` });
      return;
    }
    if (theirs.some((t) => t.type === f.type && m(t) === m(f))) return;
    // "Daily, in the morning" can come back as "every morning".
    if (f.value === "every 1 day" && /\b(?:every|each) (?:morning|night|evening|afternoon)\b/i.test(plain)) return;
    if (f.type === "warning" && out.some((d) => d.detail.includes(`“${f.text}`))) return; // already reported with "avoid"
    const k = kindOf(f.type, f.value);
    // A value that belongs to another part of the same instruction is not a replacement for this one.
    const rivals = theirs.filter((t) => kindOf(t.type, t.value) === k && !source.facts.some((s) => s.type === t.type && m(s) === m(t)));
    out.push(rivals.length
      ? { kind: "changed", type: f.type, fact, detail: `“${f.text}” came back as ${quote(rivals.map((r) => r.text))}` }
      : { kind: "missing", type: f.type, fact, detail: `“${f.text}” did not come back` });
  });

  if (!source.facts.some((f) => f.type === "negation" || f.type === "limit") && !says(source.text, String.raw`${NOT}|\bnone\b`) && says(back, NOT)) {
    out.push({ kind: "added", type: "negation", detail: "The back-translation says “not”, which the instruction does not" });
  }
  // A second, different dose or frequency next to the right one. "A tablet" where the instruction says "the tablet" is neither.
  const ourPlain = parse(plainEnglish(source.text, unit)).facts;
  for (const t of theirs) {
    if (ourPlain.some((s) => s.type === t.type && m(s) === m(t))) continue;
    if (t.type === "dose" && /^1 /.test(t.value) && !source.facts.some((s) => s.type === "dose" && s.value.split(" ")[1] === t.value.split(" ")[1])) continue;
    if (!["dose", "frequency", "duration"].includes(t.type) || (t.type !== "duration" && ourLimits.length)) continue;
    if (source.facts.some((s) => s.type === t.type && m(s) === m(t)) || out.some((d) => d.detail.includes(`“${t.text}”`))) continue;
    if (t.value === "24 hour" && ourLimits.length) continue; // reported with the limit
    if (t.type === "dose" && wording !== source.text && parse(wording).facts.some((w) => w.value === t.value)) continue;
    out.push({ kind: "added", type: t.type, detail: `“${t.text}” appeared in the back-translation` });
  }
  const ours = new Set([...measured(source.text), ...measured(wording)].map((s) => s.toLowerCase()));
  const wrong = measured(back).filter((s) => !ours.has(s.toLowerCase()));
  for (const s of wrong) out.push({ kind: "added", type: "dose", detail: `The dose came back as “${s}”` });
  // Another form of a warning that did come back, such as "bleed" for "bleeding", is not a new word.
  const matched = theirs.filter((t) => t.type === "warning" && source.facts.some((f) => f.type === t.type && f.value === t.value)).map((t) => t.text);
  const fresh = newWords([source.text, wording, ...matched, ...source.facts.map((f) => f.wordings.map((w) => w.say[0]).join(" "))], plain)
    .filter((w) => !out.some((d) => d.detail.toLowerCase().includes(w)));
  if (fresh.length) out.push({ kind: "added", type: "dose", detail: `${quote(fresh)} ${fresh.length === 1 ? "is" : "are"} in the back-translation but not in the instruction` });
  return out;
}
