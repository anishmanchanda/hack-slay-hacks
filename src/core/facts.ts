// Finds the critical facts in an English medicine instruction with fixed rules (no AI).
// Every fact knows how to say itself with a different value, which is how twins are made.
// Anything no rule covers is reported as unchecked, never as safe.

export type FactType = "dose" | "frequency" | "duration" | "timing" | "limit" | "negation" | "site" | "warning";

export const FACT_LABEL: Record<FactType, string> = {
  dose: "Dose",
  frequency: "How often",
  duration: "How long",
  timing: "When",
  limit: "Limit",
  negation: "Do / do not",
  site: "Where",
  warning: "Warning, handling",
};

/** One way of wording a fact. `own` wordings leave the sentence and become a sentence of their own. */
export interface Wording {
  say: string[]; // say[0] is the instruction's value, say[i] is alternative i
  own?: boolean;
}

export interface Fact {
  type: FactType;
  start: number;
  end: number;
  text: string;
  /** Canonical value, used to compare facts found in two texts. */
  value: string;
  altValues: string[];
  /** wordings[0] is the original wording. */
  wordings: Wording[];
  /** Numbers that a translation should still show. */
  numbers: number[];
  /** Set when the fact is written as an abbreviation, such as "BID" or "tabs". */
  abbr?: string;
}

export interface Parsed {
  text: string;
  facts: Fact[];
  /** Pieces of the text that no rule covers. */
  unchecked: string[];
}

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const NTH: Record<string, number> = { third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7 };
const NUM = String.raw`(?:(?<![\d/])(?:\d+\s+)?\d+/\d+|(?<![/\d.,])\d{1,3}(?:,\d{3})+|(?<![/\d.,])\d+(?:\.\d+)?|half|a|an|${WORDS.slice(1).join("|")})`;
const RANGE = String.raw`(${NUM})(?:\s*(?:to|or|-|–)\s*(${NUM}))?`;
const COUNTED = "tablet|capsule|pill|puff|drop|patch|sachet|spoonful|teaspoonful|tablespoonful|teaspoon|tablespoon|tab|cap|tsp|tbsp|gtt|lozenge|suppository|spray|injection|dose|unit";
const MEASURED = "mg|mcg|µg|g|ml|milligrams?|micrograms?|grams?|millilitres?|milliliters?";
const UNIT = String.raw`(?:(?:${COUNTED})(?:s|es)?|patches|suppositories|${MEASURED})`;
const TIME = "minute|hour|hr|day|week|month";
const timeUnit = (u: string) => ({ hr: "hour" })[u.toLowerCase().replace(/s$/, "")] ?? u.toLowerCase().replace(/s$/, "");
const SHORT: Record<string, string> = { tab: "tablet", cap: "capsule", tsp: "teaspoon", tbsp: "tablespoon", gtt: "drop" };
const full = (u: string) => SHORT[u] ?? u;

type Num = { n: number; raw: string };

function num(raw: string): Num {
  const r = raw.toLowerCase();
  if (r === "a" || r === "an") return { n: 1, raw };
  if (r === "half") return { n: 0.5, raw };
  const w = WORDS.indexOf(r);
  return { n: w >= 0 ? w : toNumber(r), raw };
}

/** "2.5", "1,000", "1/2" or "1 1/2" as a number. */
export function toNumber(raw: string): number {
  const f = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(raw);
  return f ? Number(f[1] ?? 0) + Number(f[2]) / Number(f[3]) : Number(raw.replace(/,/g, ""));
}

/** Writes a number the way the original was written: words stay words, digits stay digits. */
function like(n: number, original: Num): string {
  if (n === original.n) return original.raw;
  if (/\d/.test(original.raw)) return original.raw.includes(",") ? n.toLocaleString("en-US") : String(n);
  return n === 0.5 ? "half" : (WORDS[n] ?? String(n));
}
const digits = (n: number) => String(Number(n.toFixed(3)));
const words = (n: number) => (n === 0.5 ? "half" : (WORDS[n] ?? String(n)));

const singular = (u: string) => {
  const l = u.toLowerCase();
  if (l === "suppositories") return "suppository";
  if (l === "patches") return "patch";
  return new RegExp(`^(?:${MEASURED})$`).test(l) && l.length <= 3 ? l : l.replace(/s$/, "");
};
function unitFor(u: string, n: number): string {
  const s = singular(u);
  if (/^(mg|mcg|µg|g|ml)$/.test(s)) return s === "ml" ? "ml" : s;
  if (n <= 1 || s === "tsp" || s === "tbsp") return s;
  return s === "patch" ? "patches" : s === "suppository" ? "suppositories" : `${s}s`;
}

/** A nearby, plausible, clearly different amount. */
function otherAmount(n: number): number {
  if (n === 0.5) return 1;
  if (n < 1) return 1;
  if (!Number.isInteger(n)) return Math.ceil(n) + 1;
  if (n < 10) return n + 1;
  return n % 10 === 0 ? n / 10 : n * 10;
}
const HOURS: Record<number, number> = { 1: 2, 2: 4, 3: 6, 4: 6, 6: 8, 8: 12, 12: 6, 24: 12, 48: 24, 72: 48 };
const SPAN: Record<number, number> = { 1: 2, 2: 3, 3: 5, 4: 6, 5: 7, 6: 8, 7: 10, 10: 14, 14: 7, 15: 30, 21: 14, 28: 14, 30: 60, 60: 30 };
const otherSpan = (n: number, unit: string) => (unit === "hour" ? HOURS[n] : SPAN[n]) ?? n + 1;

interface Draft {
  type: FactType;
  value: string;
  alts: { value: string; say: string[] }[]; // say[i] matches the wording with the same index
  say: string[];
  own?: boolean[];
  numbers?: number[];
  abbr?: string;
}
interface Rule {
  re: RegExp;
  make: (m: RegExpExecArray, text: string) => Draft | null;
}

/** Builds a draft from values and wording functions, so every wording exists for every value. */
function draft<V>(
  type: FactType,
  values: V[],
  key: (v: V) => string,
  say: ((v: V) => string)[],
  opts: { own?: number[]; numbers?: number[] } = {},
): Draft {
  return {
    type,
    value: key(values[0]),
    say: say.map((f) => f(values[0])),
    alts: values.slice(1).map((v) => ({ value: key(v), say: say.map((f) => f(v)) })),
    own: say.map((_, i) => opts.own?.includes(i) ?? false),
    numbers: opts.numbers ?? [],
  };
}

const times = (n: number, w: (n: number) => string = words) =>
  n === 1 ? "once" : n === 2 ? "twice" : `${w(n)} times`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const flipUnit: Record<string, string> = {
  teaspoon: "tablespoon", tablespoon: "teaspoon", teaspoonful: "tablespoonful", tablespoonful: "teaspoonful",
  tsp: "tbsp", tbsp: "tsp", mg: "mcg", mcg: "mg", "µg": "mg", milligram: "microgram", microgram: "milligram",
};
const longUnit: Record<string, string> = { mg: "milligram", mcg: "microgram", "µg": "microgram" };

const COMPARE: Record<string, "max" | "min"> = {
  "no more than": "max", "not more than": "max", "at most": "max", "a maximum of": "max", "up to": "max",
  "maximum of": "max", "max of": "max", maximum: "max", max: "max",
  "at least": "min", "no less than": "min", "not less than": "min", "a minimum of": "min",
  "minimum of": "min", minimum: "min",
};
const OPPOSITE: Record<string, string> = {
  "no more than": "no less than", "not more than": "not less than", "at most": "at least",
  "a maximum of": "a minimum of", "up to": "at least", "at least": "at most",
  "maximum of": "minimum of", "max of": "minimum of", maximum: "minimum", max: "minimum",
  "minimum of": "maximum of", minimum: "maximum", "no less than": "no more than", "not less than": "not more than", "a minimum of": "a maximum of",
};

const MEAL = "food|meals|a meal|each meal|every meal|breakfast|lunch|dinner|eating|you eat|(?:each|every|a) feed(?:ing)?|(?:your|the|an) (?:evening meal|dinner|breakfast|lunch)";
const eat = (rel: string, noun: string) => {
  if (rel === "with" || rel === "without") return null;
  const clause: Record<string, string> = {
    breakfast: "you eat breakfast", lunch: "you eat lunch", dinner: "you eat dinner",
    "each meal": "you eat each meal", "every meal": "you eat every meal",
  };
  return `${rel} ${clause[noun] ?? "you eat"}`;
};
const REL: Record<string, string> = { before: "after", after: "before", with: "without", without: "with" };
const PART: Record<string, string> = {
  "in the morning": "in the evening", "in the evening": "in the morning", "in the afternoon": "in the morning",
  "at noon": "at midnight", "at midday": "at midnight", "at breakfast": "at dinner", "at lunch": "at breakfast", "at dinner": "at breakfast",
  "at night": "in the morning", "at bedtime": "in the morning", "every morning": "every night",
  "every night": "every morning", "every evening": "every morning", "each morning": "each night", "each night": "each morning",
};
const PART_SAY: Record<string, string> = {
  "at bedtime": "just before you go to sleep", "in the morning": "after you wake up in the morning",
};

const PER = String.raw`\s+(?:in|per|a|every|within)\s+(?:(?:any|a|one)\s+)?(?:24 (?:hours|hrs)|24-hour period|day|week)|\s*/\s*day|\s+daily`;

/** Label abbreviations for "n times a day", in the American and the British style. */
const LATIN: Record<string, number> = { qd: 1, bid: 2, tid: 3, qid: 4, bd: 2, tds: 3, qds: 4 };
const US = ["", "qd", "bid", "tid", "qid"], UK = ["", "daily", "bd", "tds", "qds"];
/** Other abbreviations: what they mean, and the abbreviation or words for a different meaning. */
const LABEL: Record<string, { type: FactType; value: string; means: string; more?: string; other: string; otherValue: string; otherMeans: string }> = {
  qod: { type: "frequency", value: "every 2 day", means: "every other day", more: "once every 2 days", other: "qd", otherValue: "every 1 day", otherMeans: "every day" },
  qhs: { type: "timing", value: "bedtime", means: "at bedtime", other: "qam", otherValue: "morning", otherMeans: "in the morning" },
  qam: { type: "timing", value: "morning", means: "in the morning", other: "qpm", otherValue: "evening", otherMeans: "in the evening" },
  qpm: { type: "timing", value: "evening", means: "in the evening", other: "qam", otherValue: "morning", otherMeans: "in the morning" },
  prn: { type: "timing", value: "as needed", means: "as needed", more: "only when you need it", other: "regularly", otherValue: "regularly", otherMeans: "regularly" },
  ac: { type: "timing", value: "before food", means: "before meals", other: "pc", otherValue: "after food", otherMeans: "after meals" },
  pc: { type: "timing", value: "after food", means: "after meals", other: "ac", otherValue: "before food", otherMeans: "before meals" },
  po: { type: "site", value: "by mouth", means: "by mouth", other: "by injection", otherValue: "by injection", otherMeans: "by injection" },
};
const dotted = (list: string[]) => list.map((k) => `${[...k].join("\\.")}\\.|${k}`).join("|");
const plainKey = (raw: string) => raw.toLowerCase().replace(/\./g, "");
/** Writes a replacement abbreviation in the style of the original: BID, bid or b.i.d. */
const cased = (raw: string, s: string) => {
  if (s.includes(" ") || s === "daily" || s === "regularly") return s;
  const styled = raw.includes(".") ? `${[...s].join(".")}.` : s;
  return /^[A-Z.]+$/.test(raw) ? styled.toUpperCase() : styled;
};

/**
 * Things that warnings name: the words for each, a different thing to swap in, and another way to say it.
 * Words that are not listed here stay "not checked".
 */
const NAMED: { is: string; re: string; other: string; again?: string }[] = [
  { is: "kidney", re: "(?:kidney|renal)(?: disease| problems| failure)?", other: "liver" },
  { is: "liver", re: "(?:liver|hepatic)(?: disease| problems| failure)?", other: "kidney" },
  { is: "rash", re: "(?:skin )?rash(?:es)?", other: "fever", again: "skin rash" },
  { is: "fever", re: "fever|high temperature", other: "rash", again: "high temperature" },
  { is: "pregnant", re: "pregnant|pregnancy", other: "breastfeeding", again: "expecting a baby" },
  { is: "breastfeeding", re: "breast-?feeding|nursing", other: "pregnant" },
  { is: "penicillin", re: "penicillin", other: "aspirin" },
  { is: "aspirin", re: "aspirin", other: "penicillin" },
  { is: "ibuprofen", re: "ibuprofen", other: "paracetamol" },
  { is: "paracetamol", re: "paracetamol|acetaminophen", other: "ibuprofen" },
  { is: "alcohol", re: "alcohol(?:ic (?:drinks?|beverages?))?", other: "milk", again: "alcoholic drinks" },
  { is: "milk", re: "milk", other: "alcohol" },
  { is: "grapefruit", re: "grapefruit", other: "orange" },
  { is: "chest pain", re: "chest (?:pains?|hurts)|pain in (?:the|your) chest", other: "stomach pain", again: "pain in your chest" },
  { is: "stomach pain", re: "(?:stomach|abdominal) pains?|pain in (?:the|your) stomach", other: "chest pain", again: "pain in your stomach" },
  { is: "breathing", re: "(?:trouble|difficulty|difficulties|problems?) (?:in |with )?breathing|breathing (?:trouble|problems?|difficult(?:y|ies))|shortness of breath", other: "trouble sleeping", again: "difficulty breathing" },
  { is: "wheezing", re: "wheez(?:ing|es?|y)?", other: "itching" },
  { is: "migraine", re: "migraines?", other: "stomach pain" },
  { is: "headache", re: "headaches?", other: "stomach pain" },
  { is: "cough", re: "cough(?:ing|s)?", other: "fever" },
  { is: "nausea", re: "nausea|nauseous|feeling sick", other: "headache", again: "feeling sick" },
  { is: "vomiting", re: "vomit(?:ing|s)?|throw(?:ing)? up", other: "coughing" },
  { is: "itching", re: "itch(?:ing|y|es)?", other: "bleeding" },
  { is: "swelling", re: "swell(?:ing|s)?|swollen", other: "itching" },
  { is: "infection", re: "infections?", other: "pain" },
  { is: "diarrhoea", re: "diarrh(?:o?ea)", other: "fever" },
  { is: "pain", re: "pains?|painful", other: "fever" },
  { is: "sleepy", re: "sleepy|drowsy|fall asleep", other: "hungry", again: "drowsy" },
  { is: "sleep", re: "(?<=for |to )sleep(?:ing)?", other: "pain" },
  { is: "sunlight", re: "(?:direct )?(?:sunlight|sun exposure|exposure to (?:the )?(?:sun|sunlight))", other: "cold air" },
  { is: "sore throat", re: "sore throat|throat pain", other: "stomach pain" },
  { is: "face", re: "(?<=(?:the|your) )face", other: "feet" },
  { is: "wound", re: "wounds?", other: "healthy skin" },
  { is: "double dose", re: "double dose", other: "half dose" },
  { is: "affected area", re: "affected (?:area|skin|part)s?", other: "healthy skin", again: "affected part" },
  { is: "asthma", re: "asthma", other: "diabetes" },
  { is: "diabetes", re: "diabetes", other: "asthma" },
  { is: "bleeding", re: "bleed(?:ing|s)?", other: "itching" },
  { is: "drowsiness", re: "drowsiness|sleepiness", other: "nausea", again: "sleepiness" },
  { is: "dizziness", re: "dizz(?:y|iness|ily|ies)", other: "itching" },
  { is: "driving", re: "driving", other: "swimming" },
  { is: "broken skin", re: "(?:broken|damaged) skin", other: "dry skin" },
];
const NOT_BEFORE = String.raw`(?<!\b(?:not|never|cannot|to)\s+|n['’]t\s+)`;
/** Two opposite readings of a warning. `value` starts with its kind, so that like is compared with like. */
const either = (yes: string, no: string, say: [string, string][]) =>
  draft<boolean>("warning", [true, false], (v) => (v ? yes : no), say.map(([a, b]) => (v: boolean) => (v ? a : b)));

/** Warnings, conditions and handling. Checked before the general "do not" rule. */
const WARNINGS: Rule[] = [
  { // even if you feel better
    re: /\beven (?:if|when|though) (?:(?:you (?:feel|are feeling|are)|it feels) (?:better|well|good|fine|healthy)|(?:your|the) symptoms (?:go away|disappear|improve|stop|get better|are gone))\b/gi,
    make: (m) => either("finish: even if better", "finish: until better", [[m[0], "only until you feel better"], ["do not stop when you feel better", "stop when you feel better"]]),
  },
  { // until it is finished
    re: /\buntil (?:(?:it is|(?:the )?(?:bottle|pack|box) is|it's|they are|you have|you) )?(?:all )?(?:finish(?:ed)?|completed?|empty|done|gone|used up)(?: it| them)?\b/gi,
    make: (m) => either("finish: all", "finish: until better", [[m[0], "until you feel better"], ["until none is left", "until you feel well"]]),
  },
  { // if you have, if you do not get, when you are
    re: /\b(if|when|whenever|in case) you (?:(do not|don['’]t) )?(?!do\b|don|should|must|will|may|can|need|eat|still|go\b|wake|sleep)([a-z]+)( not)?\b/gi,
    make: (m) => {
      const verb = m[3].toLowerCase(), be = verb === "are", no = !!(m[2] || m[4]);
      const say = (lead: string, not: boolean) => (be ? `${lead} you are${not ? " not" : ""}` : `${lead} you ${not ? "do not " : ""}${verb}`);
      const v = (not: boolean) => (not ? "if: not so" : "if: so");
      return either(v(no), v(!no), [[m[0], say(m[1].toLowerCase(), !no)], [say("in case", no), say("in case", !no)]]);
    },
  },
  { // children under 12 years
    re: new RegExp(String.raw`\b(under|below|younger than|less than|over|above|older than)\s+(?:the age of\s+)?(${NUM})\s*(?:(year|month)s?(?: old| of age)?|(?=[.,;]|$))`, "gi"),
    make: (m, text) => {
      if (!m[3] && !/the age of|child|kid|adult|people|baby|babies|infant/i.test(text)) return null;
      const q = num(m[2]), u = m[3]?.toLowerCase() ?? "year", under = /under|below|younger|less/i.test(m[1]);
      type V = { under: boolean; n: number };
      const age = (v: V, w: string) => `${w} ${v.n === 1 ? u : `${u}s`}`;
      return draft<V>("warning", [{ under, n: q.n }, { under: !under, n: q.n }, { under, n: q.n > 10 ? q.n - 10 : q.n + 2 }],
        (v) => `age: ${v.under ? "under" : "over"} ${v.n} ${u}`,
        [(v) => `${v.under === under ? m[1] : under ? "over" : "under"} ${age(v, like(v.n, q))}`,
          (v) => `${v.under ? "younger" : "older"} than ${age(v, digits(v.n))}`], { numbers: [q.n] });
    },
  },
  { // stop taking
    re: new RegExp(String.raw`${NOT_BEFORE}\bstop (taking|using|giving)\b`, "gi"),
    make: (m) => {
      const verb = m[1].toLowerCase();
      return either("go on: no", "go on: yes", [[m[0], `keep ${verb}`], [`do not continue ${verb}`, `continue ${verb}`]]);
    },
  },
  { // call your doctor
    re: new RegExp(String.raw`${NOT_BEFORE}\b(call|see|tell|contact|ask|consult|inform) (your|a|the) (doctor|physician|pharmacist)\b`, "gi"),
    make: (m) => either("ask: yes", "ask: no", [[m[0], `do not ${m[0].toLowerCase()}`], [`you must ${m[0].toLowerCase()}`, `you do not need to ${m[0].toLowerCase()}`]]),
  },
  {
    re: /\bwithout (asking|telling|consulting|talking to|checking with)\b/gi,
    make: (m) => either("ask: first", "ask: already", [[m[0], `after ${m[1].toLowerCase()}`], [`before ${m[1].toLowerCase()}`, `after you finish ${m[1].toLowerCase()}`]]),
  },
  {
    re: /\ballergic to\b/gi,
    make: (m) => either("allergy: yes", "allergy: no", [[m[0], "already taking"], ["allergic (sensitive) to", "already using"]]),
  },
  { // may cause
    re: /\b(?:may|can|could|might) (?:cause|make you)\b/gi,
    make: (m) => {
      const what = /you$/i.test(m[0]) ? "make you" : "cause";
      return either("effect: yes", "effect: no", [[m[0], `does not ${what}`], [`sometimes ${what === "cause" ? "causes" : "makes you"}`, `never ${what === "cause" ? "causes" : "makes you"}`]]);
    },
  },
  { // shake the bottle
    re: new RegExp(String.raw`${NOT_BEFORE}\bshake\b`, "gi"),
    make: (m) => either("shake: yes", "shake: no", [[m[0], "do not shake"], ["always shake", "never shake"]]),
  },
  { // swallow the tablet whole
    re: new RegExp(String.raw`${NOT_BEFORE}\bswallow (the|each|your) (?:(?:whole|entire) (tablet|capsule|pill)|(tablet|capsule|pill)s?(?: as a)? whole)\b`, "gi"),
    make: (m) => {
      const it = `${m[1]} ${m[2] ?? m[3]}`;
      return either("whole: yes", "whole: no", [[m[0], `chew ${it}`], [`swallow ${it} without chewing it`, `chew ${it} before you swallow it`]]);
    },
  },
  {
    re: /\bout of (?:the )?reach (?:of|for|from) (?:the )?children\b/gi,
    make: (m) => either("reach: no", "reach: yes", [[m[0], "within the reach of children"], ["where children cannot reach it", "where children can reach it"]]),
  },
  {
    re: /\bin (?:the|a) (?:refrigerator|fridge)\b/gi,
    make: (m) => either("store: cold", "store: room", [[m[0], "at room temperature"], ["in a cold place", "in a warm place"]]),
  },
  ...NAMED.map((w): Rule => ({
    re: new RegExp(String.raw`\b(?:${w.re})\b`, "gi"),
    make: (m) => {
      const tail = / (?:disease|problems|failure)$/i.exec(m[0])?.[0] ?? "";
      const other = /^dizzy$/i.test(m[0]) ? "itchy" : w.other + tail;
      return either(`name: ${w.is}`, `name: ${w.other}`, [[m[0], other], ...(w.again ? [[w.again, other] as [string, string]] : [])]);
    },
  })),
];

/** A two-way swap that is only about time, order or amount, labelled "When". */
const when = (yes: string, no: string, say: [string, string][]) => ({ ...either(yes, no, say), type: "timing" as const });
/** Actions: every word for each, first the one that names it. */
const ACTIONS = ["rinse wash clean", "change replace", "remove peel", "dissolve melt", "chew", "discard dispose", "skip omit", "mix stir"].map((g) => g.split(" "));
const ADJECTIVES: [string, string, string][] = [["thin", "thick", "thin"], ["thick", "thin", "thick"], ["old", "new", "old"], ["used", "new", "old"], ["new", "old", "new"], ["clean", "dirty", "clean"], ["dry", "wet", "dry"]];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ORDINAL = ["zero", "first", "second", "third", "fourth", "fifth", "sixth", "seventh"];
const DOING = "taking|using|swallowing|applying|opening|giving|putting(?: on)?|wearing|you (?:take|use|swallow|apply|open|give|wear|put(?: it)? on)";

/** Everyday phrases around a dose. They come before the general rules, because some contain a shorter phrase. */
const PHRASES: Rule[] = [
  { // 1 hour before or 2 hours after meals
    re: new RegExp(String.raw`\b(${NUM})\s+(minute|hour)s?\s+before\s+(?:\w+\s+)?or\s+(${NUM})\s+(minute|hour)s?\s+after\s+(${MEAL}|food|a meal)\b`, "gi"),
    make: (m) => {
      const a = num(m[1]), b = num(m[3]), noun = m[5].toLowerCase(), un = (n: number, u: string) => (n === 1 ? u : `${u}s`);
      type V = { a: number; b: number; flip: boolean };
      const say = (v: V, x: string, y: string) => `${x} ${un(v.a, m[2].toLowerCase())} ${v.flip ? "after" : "before"} or ${y} ${un(v.b, m[4].toLowerCase())} ${v.flip ? "before" : "after"} ${noun}`;
      const base = { a: a.n, b: b.n, flip: false };
      return draft<V>("timing", [base, { ...base, a: otherSpan(a.n, m[2].toLowerCase()) }, { ...base, b: otherSpan(b.n, m[4].toLowerCase()) }],
        (v) => `${v.a} before or ${v.b} after food`, [(v) => say(v, like(v.a, a), like(v.b, b)), (v) => say(v, digits(v.a), digits(v.b))], { numbers: [a.n, b.n] });
    },
  },
  { // if you miss a dose
    re: /\b(if|when) you (?:miss|forget)(?: to take)? (?:(?:a|one|your|the) dose|one|it)\b/gi,
    make: (m) => {
      const lead = m[1].toLowerCase(), key = ["missed", "not missed", "extra"];
      const ways = [[m[0], `${lead} you do not miss a dose`, `${lead} you take an extra dose`], [`${lead} you forget to take a dose`, `${lead} you do not forget to take a dose`, `${lead} you take a dose too many`]];
      return draft<number>("warning", [0, 1, 2], (v) => `dose: ${key[v]}`, ways.map((w) => (v: number) => w[v]));
    },
  },
  {
    re: /\bmissed dose\b/gi,
    make: (m) => either("which: missed", "which: next", [[m[0], "next dose"], ["dose that you forgot", "dose that comes next"]]),
  },
  { // every fourth day
    re: new RegExp(String.raw`\bevery (${Object.keys(NTH).join("|")}) (day|week)\b`, "gi"),
    make: (m) => {
      const n = NTH[m[1].toLowerCase()], u = m[2].toLowerCase();
      return draft<number>("frequency", [n, n - 1], (v) => `every ${v} ${u}`, [(v) => (v === n ? m[0] : v === 2 ? `every other ${u}` : `every ${Object.keys(NTH).find((k) => NTH[k] === v)} ${u}`), (v) => `every ${v} ${u}s`, (v) => `once every ${v} ${u}s`]);
    },
  },
  { // for the first week
    re: /\b(for|in|during) the (first|second|last) (day|week|month)\b/gi,
    make: (m) => when(`span: ${m[2].toLowerCase()} ${m[3].toLowerCase()}`, "span: other", [[m[0], `after the ${m[2].toLowerCase()} ${m[3].toLowerCase()}`]]),
  },
  { // above 38 degrees
    re: new RegExp(String.raw`\b(above|over|higher than|more than|below|under|lower than|less than) (${NUM}) ?(?:degrees?|°)`, "gi"),
    make: (m) => {
      const q = num(m[2]), up = /above|over|higher|more/i.test(m[1]);
      type V = { up: boolean; n: number };
      return draft<V>("warning", [{ up, n: q.n }, { up: !up, n: q.n }, { up, n: q.n + 2 }], (v) => `degrees: ${v.up ? "above" : "below"} ${v.n}`,
        [(v) => (v.up === up && v.n === q.n ? m[0] : `${v.up === up ? m[1] : up ? "below" : "above"} ${digits(v.n)} degrees`), (v) => `${v.up ? "higher" : "lower"} than ${digits(v.n)} degrees`], { numbers: [q.n] });
    },
  },
  {
    re: /\b(today|tomorrow|the (?:next day|day after|following day))\b/gi,
    make: (m) => {
      const day = /today/i.test(m[1]) ? "today" : /tomorrow/i.test(m[1]) ? "tomorrow" : "next day", other = day === "tomorrow" ? "today" : day === "today" ? "tomorrow" : "the same day";
      return when(`date: ${day}`, `date: ${other}`, [[m[0], other]]);
    },
  },
  { // in the affected eye
    re: /\b(?:affected|infected|sore) (eye|ear)\b/gi,
    make: (m) => ({ ...either("which part: affected", "which part: healthy", [[m[0], `healthy ${m[1].toLowerCase()}`]]), type: "site" }),
  },
  { // on day 1, on the first day
    re: /\b(?:on (?:the )?)?(?:day (\d+)|(first|second|third|fourth|fifth|sixth|seventh) day)\b/gi,
    make: (m) => {
      const n = m[1] ? Number(m[1]) : ORDINAL.indexOf(m[2].toLowerCase()), on = /^on/i.test(m[0]) ? "on " : "";
      if (n < 1 || n > 6) return null;
      return draft<number>("timing", [n, n + 1], (v) => `day: ${v}`, [(v) => (v === n ? m[0] : m[1] ? `${on}day ${v}` : `${on}the ${ORDINAL[v]} day`), (v) => `on the ${ORDINAL[v]} day`]);
    },
  },
  { // on Monday
    re: new RegExp(String.raw`\b(on\s+|every\s+|each\s+)?(${WEEKDAYS.join("|")})(s?)\b`, "gi"),
    make: (m) => {
      const i = WEEKDAYS.findIndex((d) => d.toLowerCase() === m[2].toLowerCase()), other = WEEKDAYS[(i + 3) % 7];
      return when(`weekday: ${WEEKDAYS[i]}`, `weekday: ${other}`, [[m[0], `${(m[1] ?? "").toLowerCase()}${other}${m[3]}`]]);
    },
  },
  { // immediately, now, as soon as you remember. "Right away" with "call" is still about time.
    re: /\b(?:immediately|straight(?= (?:after|before))|right away|straight away|at once|as soon as (?:possible|you (?:can|remember)(?: it)?|remembered)|now)\b/gi,
    make: (m) => when("soon: now", "soon: later", [[m[0], "later"], ["without waiting", "after waiting a while"]]),
  },
  {
    re: /\b(?:it is |it's )?(?:almost|nearly|close to) (?:the )?time (?:for|of) (?:the|your) next (?:dose|one)\b/gi,
    make: (m) => when("next: near", "next: far", [[m[0], "it is still a long time until the next dose"], ["you will take the next dose soon", "you will not take the next dose soon"]]),
  },
  { // with milk or food
    re: /\b(with|without) (?:food or (?:a glass of )?milk|milk or food)\b/gi,
    make: (m) => {
      const w = /^with /i.test(m[0]);
      return draft<boolean>("timing", [w, !w], (v) => `${v ? "with" : "without"} food`, [(v) => (v === w ? m[0] : `${v ? "with" : "without"} food or milk`), (v) => (v ? "while you eat food or drink milk" : "without eating food or drinking milk")]);
    },
  },
  {
    re: /\bat the same time\b/gi,
    make: (m) => when("same time: yes", "same time: no", [[m[0], "at a different time"], ["at one fixed time", "at a different time"]]),
  },
  {
    re: /\b(?:as a single dose|as one dose|in a single dose|in one dose|all together|all at one time)\b/gi,
    make: (m) => when("split: no", "split: yes", [[m[0], "in separate doses"], ["all at one time", "at separate times"]]),
  },
  { // at the first sign of
    re: /\bat the (?:first|earliest) signs? of\b/gi,
    make: (m) => when("sign: first", "sign: end", [[m[0], "at the end of"], ["as soon as you notice", "after the end of"]]),
  },
  { // while you are taking this medicine
    re: /\b(?:while|when|whilst|during)\s+(?:you\s+are\s+|you're\s+)?(taking|using|on)\b|\bduring (?=(?:this|the|your) (?:medication|medicine|treatment))/gi,
    make: (m) => {
      const verb = /using/i.test(m[1] ?? "") ? "using" : "taking";
      return when("while: during", "while: afterwards", [[m[0], `after you stop ${verb}`], [`during the time you are ${verb}`, `after you finish ${verb}`]]);
    },
  },
  { // before using, an hour before you travel, after each use
    re: new RegExp(String.raw`\b(?:(?<!\bfor )(${NUM})\s+(minute|hour|day|week)s?\s+)?(before|after)\s+(${DOING}|(?:each |every |the )?use|you [a-z]+|exercise|exercising|surgery|(?:the|your|an?) (?:test|scan|operation|surgery|procedure|trip|journey|pain)|[a-z]{3,}ing)\b(?<!eating|you eat|feeding)`, "gi"),
    make: (m) => {
      const q = m[1] ? num(m[1]) : null, u = m[2]?.toLowerCase(), rel = m[3].toLowerCase(), what = m[4].toLowerCase();
      type V = { r: string; n?: number };
      const lead = (v: V, w: (n: number) => string) => (v.n === undefined ? "" : `${w(v.n)} ${v.n === 1 ? u : `${u}s`} `);
      const values: V[] = [{ r: rel, n: q?.n }, { r: REL[rel], n: q?.n }];
      if (q) values.push({ r: rel, n: otherSpan(q.n, u!) });
      const say: ((v: V) => string)[] = [(v) => (v.r === rel && v.n === q?.n ? m[0] : `${lead(v, (n) => like(n, q!))}${v.r} ${what}`)];
      if (q) say.push((v) => `${lead(v, digits)}${v.r} ${what}`);
      if (!q && /ing$/.test(what)) say.push((v) => `${v.r} you start ${what}`);
      return draft<V>("timing", values, (v) => `order: ${v.n ? `${v.n} ${u} ` : ""}${v.r}`, say, { numbers: q ? [q.n] : [] });
    },
  },
  { // after 14 days, for 30 minutes
    re: new RegExp(String.raw`\b(for(?: at least)?|after(?: at least)?|wait(?: for)?|(?:within|in)(?: any)?(?! (?:24|one day)))\s+(${NUM})\s+(minute|hour|second)s?\b|\bafter\s+(${NUM})\s+(day|week|month)s?\b`, "gi"),
    make: (m) => {
      const q = num(m[2] ?? m[4]), u = (m[3] ?? m[5]).toLowerCase(), rel = (m[1] ?? "after").toLowerCase(), pl = (v: number) => (v === 1 ? u : `${u}s`);
      const at = m[0].toLowerCase().indexOf((m[2] ?? m[4]).toLowerCase(), rel.length);
      return draft<number>("duration", [q.n, otherSpan(q.n, u)], (v) => `${/^after/.test(rel) ? "after " : /in/.test(rel) ? "within " : ""}${v} ${u}`, [(v) => `${m[0].slice(0, at)}${like(v, q)} ${pl(v)}`, (v) => `${rel} ${digits(v)} ${pl(v)}`], { numbers: [q.n] });
    },
  },
  { // with a full glass of water, plenty of water
    re: /\b(with|without) (?:(?:a |some |enough |plenty of |lots of |a lot of )?(?:(?:full |large |whole |big )?(?:glass|cup) of )?)water\b/gi,
    make: (m) => {
      const w = /^with /i.test(m[0]);
      return when(`water: ${w ? "with" : "without"}`, `water: ${w ? "without" : "with"}`, [[m[0], w ? "without water" : "with water"], [w ? "while you drink water" : "without drinking water", w ? "without drinking water" : "while you drink water"]]);
    },
  },
  {
    re: /\ba (small|little) (?:amount|bit) of\b/gi,
    make: (m) => either("amount: little", "amount: much", [[m[0], "a large amount of"], ["only a little", "a lot of"]]),
  },
  { // at 8 in the morning, at 9 pm
    re: /\b(at\s+)?(\d{1,2})(?::00)?\s*(o['’]clock\b|a\.?m\b\.?|p\.?m\b\.?|(?=in the (?:morning|evening|afternoon)\b|at night\b))/gi,
    make: (m) => {
      const n = Number(m[2]);
      if (n < 1 || n > 12) return null;
      const say = (v: number) => `${m[1] ?? ""}${v}${m[0].slice((m[1] ?? "").length + m[2].length)}`;
      return draft<number>("timing", [n, n > 2 ? n - 2 : n + 2], (v) => `clock: ${v}`, [say], { numbers: [n] });
    },
  },
  {
    re: /\b(?:plenty|lots|a lot) of\b/gi,
    make: (m) => either("amount: much", "amount: little", [[m[0], "only a little"], ["a large amount of", "a small amount of"]]),
  },
  { // over 4 weeks
    re: new RegExp(String.raw`(?<!\b(?:lasts|for|not) )\bover (${NUM}) (day|week|month)s?\b(?! old)`, "gi"),
    make: (m) => {
      const q = num(m[1]), u = m[2].toLowerCase(), pl = (v: number) => (v === 1 ? u : `${u}s`);
      return draft<number>("duration", [q.n, otherSpan(q.n, u)], (v) => `${v} ${u}`, [(v) => `over ${like(v, q)} ${pl(v)}`, (v) => `during ${digits(v)} ${pl(v)}`], { numbers: [q.n] });
    },
  },
  { // a quarter of a tablet
    re: /\b(?:an? |one )?(quarter|third) (?:of )?(?:an?|one|the) (tablet|capsule|pill|dose|sachet|patch)\b/gi,
    make: (m) => {
      const unit = m[2].toLowerCase(), n = /quarter/i.test(m[1]) ? 0.25 : 0.33;
      return draft<number>("dose", [n, 0.5, 1], (v) => `${v} ${canonicalUnit(unit)}`, [(v) => (v === n ? m[0] : v === 1 ? `one ${unit}` : `half of a ${unit}`), (v) => (v === n ? `${n === 0.25 ? "1/4" : "1/3"} of a ${unit}` : v === 1 ? `1 ${unit}` : `1/2 of a ${unit}`)]);
    },
  },
  {
    re: /\bwith or without (food|meals)\b/gi,
    make: (m) => when("either: yes", "either: no", [[m[0], `only with ${m[1].toLowerCase()}`], ["when you have eaten or when you have not", "only when you have eaten"]]),
  },
  { // breathe out
    re: /\bbreathe (in|out)\b/gi,
    make: (m) => {
      const v = m[1].toLowerCase(), other = v === "in" ? "out" : "in";
      return either(`breath: ${v}`, `breath: ${other}`, [[m[0], `breathe ${other}`], [v === "in" ? "inhale" : "exhale", v === "in" ? "exhale" : "inhale"]]);
    },
  },
  { // take it off
    re: new RegExp(String.raw`${NOT_BEFORE}\btake (?:(it|them|the (?:old )?patch) off|off)\b`, "gi"),
    make: (m) => either("do remove: yes", "do remove: no", [[m[0], m[1] ? `keep ${m[1].toLowerCase()} on` : "keep on"]]),
  },
  {
    re: /\b(?:the )?(?:full|whole|entire|complete) course\b/gi,
    make: (m) => either("course: all", "course: half", [[m[0], "half of the course"], ["all of the course", "only part of the course"]]),
  },
  {
    re: /\b(reduce|lower|decrease|increase|raise)\b/gi,
    make: (m) => {
      const less = /reduce|lower|decrease/i.test(m[1]);
      return either(`change: ${less ? "less" : "more"}`, `change: ${less ? "more" : "less"}`, [[m[0], less ? "increase" : "reduce"]]);
    },
  },
  {
    re: /\b(?:for )?as long as\b/gi,
    make: (m) => when("until: as long", "until: as soon", [[m[0], "as soon as"], ["for the whole time that", "from the moment that"]]),
  },
  {
    re: /\b(?:in the )?morning and (?:at )?(?:night|evening)\b/gi,
    make: (m) => when("parts: both", "parts: one", [[m[0], "only in the morning"], ["once in the morning and once in the evening", "in the morning and not in the evening"]]),
  },
  { // in your eyes
    re: /\b(in|into|on) (?:the|your) (eyes|ears|nose|mouth)\b/gi,
    make: (m) => {
      const part = m[2].toLowerCase(), other = part === "eyes" ? "ears" : part === "ears" ? "eyes" : part === "nose" ? "mouth" : "nose";
      const key = (x: string) => (x === "eyes" || x === "ears" ? `both ${x.slice(0, 3)}` : `part: ${x}`); // "both eyes" is the same place
      return { ...either(key(part), key(other), [[m[0], `${m[1].toLowerCase()} your ${other}`]]), type: "site" };
    },
  },
  {
    re: /\b(?:suddenly|abruptly)\b/gi,
    make: (m) => either("pace: sudden", "pace: slow", [[m[0], "slowly"], ["all of a sudden", "little by little"]]),
  },
  {
    re: /\b(?:under|into|in|below|beneath) (?:the|your) (skin|muscle)\b/gi,
    make: (m) => {
      const skin = /skin/i.test(m[1]);
      return { ...either(skin ? "under skin" : "in muscle", skin ? "in muscle" : "under skin", [[m[0], skin ? "into the muscle" : "under the skin"]]), type: "site" };
    },
  },
  { // throw it away
    re: new RegExp(String.raw`${NOT_BEFORE}\bthrow (?:(it|them|the bottle|the rest)(?: away| out)?|away|out)\b`, "gi"),
    make: (m) => either("do discard: yes", "do discard: no", [[m[0], `keep ${m[1]?.toLowerCase() ?? "it"}`]]),
  },
  { // rinse, chew, dissolve
    re: new RegExp(String.raw`${NOT_BEFORE}(?<!\b(?:is|are|on|the|a) )\b(${ACTIONS.flat().filter((w) => w !== "clean").join("|")})\b`, "gi"),
    make: (m) => {
      const verb = m[1].toLowerCase(), name = ACTIONS.find((g) => g.includes(verb))![0];
      return either(`do ${name}: yes`, `do ${name}: no`, [[m[0], `do not ${verb}`], [`you must ${verb}`, `you must not ${verb}`]]);
    },
  },
  ...ADJECTIVES.map(([is, other, value]): Rule => ({
    re: new RegExp(String.raw`(?<=\b(?:a|an|the|your|any|on|to|in|of|with|clean,?|dry,?|and) )${is}(?=,? (?:layer|patch|skin|dry|clean|and|one|bottle|area|hands|syringe|needle|spoon|film|coat|cloth))\b`, "gi"),
    make: (m) => either(`adj: ${value}`, `adj: ${other}`, [[m[0], other]]),
  })),
];

const RULES: Rule[] = [
  ...PHRASES,
  { // BID, t.i.d., qds. "OD" is left out on purpose: it can mean once a day or the right eye.
    re: new RegExp(String.raw`(?<![\w.])(${dotted(Object.keys(LATIN))})(?!\w)`, "gi"),
    make: (m) => {
      const n = LATIN[plainKey(m[1])], names = /^(bd|tds|qds)$/.test(plainKey(m[1])) ? UK : US;
      const d = draft<number>("frequency", [n, n === 1 ? 2 : n - 1], (v) => (v === 1 ? "every 1 day" : `${v} per day`), [
        (v) => (v === n ? m[1] : cased(m[1], names[v])),
        (v) => `${times(v)} a day`,
        (v) => (v === 1 ? "one time every day" : `${digits(v)} times every day`),
        (v) => `Do this ${times(v)} every day.`,
      ], { own: [3] });
      return { ...d, abbr: m[1] };
    },
  },
  { // prn, qhs, po
    re: new RegExp(String.raw`(?<![\w.])(${dotted(Object.keys(LABEL))})(?!\w)`, "gi"),
    make: (m) => {
      const l = LABEL[plainKey(m[1])];
      const say: ((v: boolean) => string)[] = [(v) => (v ? m[1] : cased(m[1], l.other)), (v) => (v ? l.means : l.otherMeans)];
      if (l.more) say.push((v) => (v ? l.more! : l.otherMeans));
      return { ...draft<boolean>(l.type, [true, false], (v) => (v ? l.value : l.otherValue), say), abbr: m[1] };
    },
  },
  { // q4h, q4-6h, q 8 hrs
    re: /(?<![\w.])q\.?\s*(\d+)(?:\s*(?:-|–|to)\s*(\d+))?\s*(h|hrs?|hours?|d|days?)\b/gi,
    make: (m) => {
      const a = Number(m[1]), b = m[2] ? Number(m[2]) : null, u = /^h/i.test(m[3]) ? "hour" : "day";
      type V = { a: number; b: number | null };
      const range = (v: V, sep: string) => `${v.a}${v.b ? `${sep}${v.b}` : ""}`;
      return { ...draft<V>("frequency", [{ a, b }, b ? { a, b: otherSpan(b, u) } : { a: otherSpan(a, u), b: null }],
        (v) => `every ${range(v, "-")} ${u}`, [
          (v) => (v.a === a && v.b === b ? m[0] : `q${range(v, "-")}${m[3]}`),
          (v) => `every ${range(v, " to ")} ${(v.b ?? v.a) === 1 ? u : `${u}s`}`,
          (v) => `once every ${range(v, " to ")} ${(v.b ?? v.a) === 1 ? u : `${u}s`}`,
        ], { numbers: b ? [a, b] : [a] }), abbr: m[0] };
    },
  },
  { // as needed, if required
    re: /\b(?:only\s+)?(?:as|when|if|whenever)\s+(?:it is\s+|you\s+)?(?:still\s+)?(?:needed|required|necessary|need (?:it|them)|need to)\b/gi,
    make: (m) => draft<boolean>("timing", [true, false], (v) => (v ? "as needed" : "regularly"),
      [(v) => (v ? m[0] : "regularly"), (v) => (v ? "only when you need it" : "regularly, even if you feel well"), (v) => (v ? "only if needed" : "always, on a schedule")]),
  },
  { // by mouth
    re: /\b(by mouth|orally)\b/gi,
    make: (m) => draft<boolean>("site", [true, false], (v) => (v ? "by mouth" : "by injection"),
      [(v) => (v ? m[0] : "by injection"), (v) => (v ? "through the mouth" : "through an injection")]),
  },
  { // no more than 4 tablets a day, at least 4 hours
    re: new RegExp(String.raw`\b(${Object.keys(COMPARE).join("|")})\s+(${NUM})(?:\s*(${UNIT}|(?:${TIME})s?|times)(?![a-z]))?(${PER})?(?![\w/])`, "gi"),
    make: (m) => {
      const c = m[1].toLowerCase(), q = num(m[2]), unit = m[3] ?? "", tail = m[4] ?? "";
      if (!unit && !tail) return null;
      const isTime = unit !== "" && new RegExp(`^(?:${TIME})s?$`, "i").test(unit);
      const s = isTime ? timeUnit(unit) : unit && singular(unit);
      const n2 = isTime ? otherSpan(q.n, s) : otherAmount(q.n);
      const amount = (n: number, w: string, u = unit) => (u ? `${w} ${u === "times" ? "times" : n === q.n && u === unit ? u : unitFor(u, n)}` : w);
      const long = SHORT[s] ?? unit; // "tabs" is only kept in the original wording
      const plain = { max: ["no more than", "at most"], min: ["at least", "a minimum of"] };
      type V = { c: string; n: number };
      const kind = (v: V) => COMPARE[v.c];
      const d = draft<V>("limit", [{ c, n: q.n }, { c, n: n2 }, { c: OPPOSITE[c], n: q.n }],
        (v) => `${kind(v)} ${v.n} ${canonicalUnit(s)}`.trim(),
        [
          (v) => `${v.c} ${amount(v.n, like(v.n, q))}${tail}`,
          (v) => `${v.c} ${amount(v.n, digits(v.n), long)}${tail}`,
          (v) => `${plain[kind(v)][0]} ${amount(v.n, digits(v.n), long)}${tail}`,
          (v) => `${plain[kind(v)][1]} ${amount(v.n, digits(v.n), long)}${tail}`,
        ], { numbers: [q.n, ...(/24/.test(tail) ? [24] : [])] });
      return SHORT[s] ? { ...d, abbr: unit } : d;
    },
  },
  { // (do not take) more than 8 tablets in 24 hours
    re: new RegExp(String.raw`\b(more than|less than|do not exceed|don.t exceed)\s+(${NUM})(?:\s*(${UNIT}|(?:${TIME})s?|times)(?![a-z]))?(${PER})?(?![\w/])`, "gi"),
    make: (m) => {
      const c = m[1].toLowerCase(), q = num(m[2]), unit = m[3] ?? "", tail = m[4] ?? "";
      if (!unit && !tail) return null;
      const isTime = unit !== "" && new RegExp(`^(?:${TIME})s?$`, "i").test(unit);
      const s = isTime ? timeUnit(unit) : unit && singular(unit);
      const n2 = isTime ? otherSpan(q.n, s) : otherAmount(q.n);
      const amount = (n: number, w: string, u = unit) => (u ? `${w} ${u === "times" ? "times" : n === q.n && u === unit ? u : unitFor(u, n)}` : w);
      const long = SHORT[s] ?? unit; // "tabs" is only kept in the original wording
      type V = { c: string; n: number };
      const values: V[] = [{ c, n: q.n }, { c, n: n2 }];
      const exceed = c.endsWith("exceed");
      if (!exceed) values.push({ c: c === "more than" ? "less than" : "more than", n: q.n });
      const d = draft<V>("limit", values, (v) => `${exceed ? "more than" : v.c} ${v.n} ${canonicalUnit(s)}`.trim(),
        [
          (v) => `${v.c} ${amount(v.n, like(v.n, q))}${tail}`,
          (v) => `${v.c} ${amount(v.n, digits(v.n), long)}${tail}`,
          (v) => `${v.c} ${amount(v.n, digits(v.n), long)}${tail.replace(/ (?:in|within) (?:any )?24 hours/i, " in one day (24 hours)")}`,
        ], { numbers: [q.n, ...(/24/.test(tail) ? [24] : [])] });
      return SHORT[s] ? { ...d, abbr: unit } : d;
    },
  },
  { // x 7 days, x7d
    re: /(?<![\w.])[x×]\s*(\d+)\s*(d|days?|wks?|weeks?)\b/gi,
    make: (m) => {
      const n = Number(m[1]), u = /^d/i.test(m[2]) ? "day" : "week";
      return { ...draft<number>("duration", [n, otherSpan(n, u)], (v) => `${v} ${u}`, [
        (v) => (v === n ? m[0] : m[0].replace(m[1], String(v))),
        (v) => `for ${v} ${v === 1 ? u : `${u}s`}`,
        (v) => `Do this for ${v} ${v === 1 ? u : `${u}s`}.`,
      ], { own: [2], numbers: [n] }), abbr: m[0] };
    },
  },
  { // for 7 days
    re: new RegExp(String.raw`\bfor\s+(?:the next\s+)?(${NUM})\s+(day|night|week|month)s?\b`, "gi"),
    make: (m) => {
      const q = num(m[1]), u = m[2].toLowerCase();
      type V = { n: number; u: string };
      const u2 = u === "day" || u === "night" ? "week" : u === "week" ? "day" : "week";
      const pl = (v: V) => (v.n === 1 ? v.u : `${v.u}s`);
      return draft<V>("duration", [{ n: q.n, u }, { n: otherSpan(q.n, u), u }, { n: q.n, u: u2 }],
        (v) => `${v.n} ${v.u}`,
        [
          (v) => `${m[0].slice(0, m[0].toLowerCase().indexOf(m[1].toLowerCase(), 3))}${like(v.n, q)} ${pl(v)}`,
          (v) => `for ${digits(v.n)} ${pl(v)}`,
          (v) => `Do this for ${digits(v.n)} ${pl(v)}.`,
        ], { own: [2], numbers: [q.n] });
    },
  },
  { // every other day
    re: /\b(every other|every second|alternate)\s+(day|week|night|morning|evening)s?\b/gi,
    make: (m) => {
      const u = m[2].toLowerCase();
      return draft<boolean>("frequency", [true, false], (v) => (v ? `every 2 ${u}` : `every 1 ${u}`),
        [
          (v) => (v ? m[0] : `every ${u}`),
          (v) => (v ? `once every 2 ${u}s` : `once every ${u}`),
          (v) => (v ? `every 2 ${u}s` : `every ${u}`),
          (v) => (v ? `Do this once every 2 ${u}s.` : `Do this once every ${u}.`),
          (v) => (v ? `Do this one ${u}, then skip the next ${u}.` : `Do this every ${u}. Do not skip a ${u}.`),
        ], { own: [3, 4] });
    },
  },
  { // every 4 to 6 hours
    re: new RegExp(String.raw`\b(once\s+)?every\s+${RANGE}\s*(${TIME})s?\b`, "gi"),
    make: (m) => {
      const pre = m[1] ?? "", a = num(m[2]), b = m[3] ? num(m[3]) : null, u = timeUnit(m[4]);
      type V = { a: number; b: number | null };
      const alt: V = b ? { a: a.n, b: otherSpan(b.n, u) } : { a: otherSpan(a.n, u), b: null };
      const pl = (v: V) => ((v.b ?? v.a) === 1 ? u : `${u}s`);
      return draft<V>("frequency", [{ a: a.n, b: b?.n ?? null }, alt],
        (v) => `every ${v.a}${v.b ? `-${v.b}` : ""} ${u}`,
        [
          (v) => `${pre}every ${like(v.a, a)}${v.b ? ` to ${like(v.b, b!)}` : ""} ${pl(v)}`,
          (v) => `every ${digits(v.a)}${v.b ? ` to ${digits(v.b)}` : ""} ${pl(v)}`,
          (v) => `Do this once every ${digits(v.a)}${v.b ? ` to ${digits(v.b)}` : ""} ${pl(v)}.`,
          (v) => `Wait ${digits(v.a)}${v.b ? ` to ${digits(v.b)}` : ""} ${pl(v)} between doses.`,
        ], { own: [2, 3], numbers: b ? [a.n, b.n] : [a.n] });
    },
  },
  { // twice a day, three times daily
    re: new RegExp(String.raw`\b(once|twice|thrice|(${NUM})\s+times?)\s+(?:(a|per|each|every)\s+(day|week|month)|(daily|weekly|monthly))\b`, "gi"),
    make: (m) => {
      const n = /once/i.test(m[1]) ? 1 : /twice/i.test(m[1]) ? 2 : /thrice/i.test(m[1]) ? 3 : num(m[2]).n;
      const style = m[2] ? num(m[2]) : null;
      const LY: Record<string, string> = { daily: "day", weekly: "week", monthly: "month" };
      const p = m[4]?.toLowerCase() ?? LY[m[5].toLowerCase()];
      type V = { n: number; p: string };
      const p2 = p === "day" ? "week" : "day";
      const saytimes = (k: number) => (k === n ? m[1] : times(k, (x) => (style ? like(x, style) : words(x))));
      const period = (v: V) => (m[3] ? `${m[3]} ${v.p}` : v.p === "day" ? "daily" : `${v.p}ly`);
      return draft<V>("frequency", [{ n, p }, { n: n === 1 ? 2 : n - 1, p }, { n, p: p2 }],
        (v) => (v.n === 1 ? `every 1 ${v.p}` : `${v.n} per ${v.p}`),
        [
          (v) => `${saytimes(v.n)} ${period(v)}`,
          (v) => (v.n === 1 ? `one time every ${v.p}` : `${digits(v.n)} times every ${v.p}`),
          (v) => (v.n === 1 ? `once in one ${v.p}` : `${digits(v.n)} times in one ${v.p}`),
          (v) => `Do this ${times(v.n, digits)} every ${v.p}.`,
        ], { own: [3], numbers: style && n > 1 ? [n] : [] });
    },
  },
  { // every morning, at bedtime
    re: new RegExp(String.raw`\b(${Object.keys(PART).join("|")})\b`, "gi"),
    make: (m) => {
      const v = m[1].toLowerCase();
      return draft<string>("timing", [v, PART[v]], (x) => x.replace(/^(in the|at|every|each) /, ""),
        [(x) => (x === v ? m[0] : x), (x) => PART_SAY[x] ?? x, (x) => `Do this ${x}.`], { own: [2] });
    },
  },
  { // every day, daily
    re: /\b(?:(every|each)\s+(day|week|month)|(daily|weekly|monthly))\b/gi,
    make: (m) => {
      const u = m[2]?.toLowerCase() ?? (/daily/i.test(m[3]) ? "day" : /weekly/i.test(m[3]) ? "week" : "month");
      return draft<number>("frequency", [1, 2], (v) => `every ${v} ${u}`,
        [
          (v) => (v === 1 ? m[0] : `every other ${u}`),
          (v) => (v === 1 ? `once every ${u}` : `once every 2 ${u}s`),
          (v) => `Do this once every ${v === 1 ? u : `2 ${u}s`}.`,
        ], { own: [2] });
    },
  },
  { // 30 minutes before meals, with food
    re: new RegExp(String.raw`\b(?:(${NUM})\s+(minute|hour)s?\s+)?(before|after|with|without)\s+(${MEAL})\b`, "gi"),
    make: (m, text) => {
      const q = m[1] ? num(m[1]) : null, u = m[2]?.toLowerCase();
      const rel = m[3].toLowerCase(), noun = m[4].toLowerCase();
      if (q && (rel === "with" || rel === "without")) return null;
      if ((noun === "eating" && rel === "with") || (noun === "you eat" && REL[rel].startsWith("with"))) return null;
      type V = { r: string; n?: number };
      const lead = (v: V, w: (n: number) => string) => (v.n === undefined ? "" : `${w(v.n)} ${v.n === 1 ? u : `${u}s`} `);
      const values: V[] = [{ r: rel, n: q?.n }, { r: REL[rel], n: q?.n }];
      if (q) values.push({ r: rel, n: otherSpan(q.n, u!) });
      const say: ((v: V) => string)[] = [
        (v) => `${lead(v, (n) => like(n, q!))}${v.r} ${noun}`,
      ];
      const own: number[] = [];
      // "You eat" is only right when the reader is the one taking the medicine.
      const self = /\b(take|swallow)\b/i.test(text) && !/\bgive\b/i.test(text);
      if (self) say.push((v) => `${lead(v, digits)}${eat(v.r, noun) ?? (v.r === "with" ? "while you eat" : "without eating")}`);
      if (self && (rel === "before" || rel === "after")) {
        say.push((v) => `${v.r === "before" ? "Take the medicine first. Eat later" : "Eat first. Take the medicine later"}${v.n ? `, after ${digits(v.n)} ${v.n === 1 ? u : `${u}s`}` : ""}.`);
        own.push(2);
      }
      return draft<V>("timing", values, (v) => `${v.n ? `${v.n} ${u} ` : ""}${v.r} food`, say, { own, numbers: q ? [q.n] : [] });
    },
  },
  {
    re: /\bon an? (empty|full) stomach\b/gi,
    make: (m) => {
      const e = m[1].toLowerCase() === "empty";
      return draft<boolean>("timing", [e, !e], (v) => (v ? "empty stomach" : "full stomach"),
        [(v) => (v ? "on an empty stomach" : "on a full stomach"),
          (v) => (v ? "when your stomach is empty" : "when your stomach is full"),
          (v) => (v ? "before you eat any food" : "after you eat food")]);
    },
  },
  { // in the left eye, in both ears
    re: /\b(?:(?:(the|your)\s+)?(left|right)\s+(eye|ear|nostril|arm|leg|foot|hand|knee|side)|(both|each)\s+(eye|ear|nostril)s?)\b/gi,
    make: (m) => {
      const part = (m[3] ?? m[5]).toLowerCase(), det = m[1] ? `${m[1]} ` : m[4] ? "the " : "";
      const v0 = m[2]?.toLowerCase() ?? "both";
      const other = v0 === "both" ? ["left"] : [v0 === "left" ? "right" : "left"];
      if (v0 !== "both" && /eye|ear|nostril/.test(part)) other.push("both");
      const both = m[4]?.toLowerCase() === "each" ? `each ${part}` : `both ${part}s`;
      return draft<string>("site", [v0, ...other], (v) => `${v} ${part}`,
        [
          (v) => (v === "both" ? both : `${det}${v} ${part}`),
          (v) => (v === "both" ? `the left ${part} and the right ${part}` : `only ${det || "the "}${v} ${part}`),
        ]);
    },
  },
  {
    re: /\b(under|on) (the|your) tongue\b/gi,
    make: (m) => {
      const u = m[1].toLowerCase() === "under";
      return draft<boolean>("site", [u, !u], (v) => (v ? "under tongue" : "on tongue"),
        [(v) => `${v ? "under" : "on"} ${m[2]} tongue`, (v) => (v ? "below your tongue" : "on top of your tongue")]);
    },
  },
  { // half a tablet, one half of one tablet
    re: new RegExp(String.raw`(?<!\band\s+(?:an?\s+|one\s+)?)\b(?:(?:a|one)\s+)?half\s+(?:of\s+)?(?:an?|one)\s+(${COUNTED})\b`, "gi"),
    make: (m) => {
      const unit = m[1].toLowerCase();
      type V = { n: number; u: string };
      const values: V[] = [{ n: 0.5, u: unit }, { n: 1, u: unit }];
      if (flipUnit[unit]) values.push({ n: 0.5, u: flipUnit[unit] });
      return draft<V>("dose", values, (v) => `${v.n} ${canonicalUnit(v.u)}`,
        [(v) => (v.n === 1 ? `one ${v.u}` : `${m[0].slice(0, m[0].length - unit.length)}${v.u}`),
          (v) => (v.n === 1 ? `1 whole ${v.u}` : `1/2 ${v.u}`),
          (v) => (v.n === 1 ? `one full ${v.u}` : `one half of one ${v.u}`)]);
    },
  },
  { // 1 to 2 tablets, 500 mg
    re: new RegExp(String.raw`(?<![\d.,/-])\b${RANGE}\s*(${UNIT})\b`, "gi"),
    make: (m) => {
      const a = num(m[1]), b = m[2] ? num(m[2]) : null, unit = m[3], s = singular(unit);
      if (a.n === 0.5 && !/\d/.test(a.raw)) return null;
      type V = { a: number; b: number | null; u: string };
      const base: V = { a: a.n, b: b?.n ?? null, u: s };
      const values: V[] = [base, b ? { ...base, b: otherAmount(b.n) } : { ...base, a: otherAmount(a.n) }];
      if (flipUnit[s]) values.push({ ...base, u: flipUnit[s] });
      const gap = /\d(?:mg|mcg|µg|g|ml)$/i.test(m[0]) ? "" : " ";
      const top = (v: V) => v.b ?? v.a;
      const u = (v: V) => (v.u === s && top(v) === top(base) ? unit : unitFor(v.u, top(v)));
      const say: ((v: V) => string)[] = [
        (v) => `${like(v.a, a)}${v.b ? ` to ${like(v.b, b!)}` : ""}${gap}${u(v)}`,
        (v) => `${digits(v.a)}${v.b ? ` to ${digits(v.b)}` : ""} ${SHORT[v.u] ? unitFor(full(v.u), top(v)) : u(v)}`,
      ];
      if (SHORT[s]) say.push((v) => `${b ? `${words(v.a)} to ${words(v.b!)}` : words(v.a)} ${unitFor(full(v.u), top(v))}`);
      const lng = (v: V) => longUnit[v.u] ?? v.u;
      if (longUnit[s]) say.push((v) => `${digits(v.a)}${v.b ? ` to ${digits(v.b)}` : ""} ${lng(v)}s`);
      const ml: Record<string, number> = { teaspoon: 5, tablespoon: 15, teaspoonful: 5, tablespoonful: 15 };
      if (ml[full(s)] && !b) say.push((v) => `${digits(v.a)} ${unitFor(full(v.u), v.a)} (${v.a * ml[full(v.u)]} ml)`);
      const d = draft<V>("dose", values, (v) => `${v.a}${v.b ? `-${v.b}` : ""} ${canonicalUnit(v.u)}`, say,
        { numbers: b ? [a.n, b.n] : [a.n] });
      return SHORT[s] ? { ...d, abbr: unit } : d;
    },
  },
  ...WARNINGS,
  { // do not crush
    re: /\b(do not|don['’]t|never)\s+(?!exceed\b)(lie down|[a-z]+)\b/gi,
    make: (m) => {
      const verb = m[2].toLowerCase();
      return draft<boolean>("negation", [true, false], (v) => (v ? "not" : "do"),
        [(v) => (v ? m[0].toLowerCase() : verb), (v) => (v ? `you must not ${verb}` : `you must ${verb}`),
          (v) => (v ? `never ${verb}` : `always ${verb}`), (v) => (v ? `it is forbidden to ${verb}` : `it is allowed to ${verb}`)]);
    },
  },
  { // avoid alcohol
    re: /\bavoid\b/gi,
    make: (m) => draft<boolean>("negation", [true, false], (v) => (v ? "not" : "do"),
      [(v) => (v ? m[0] : "do not avoid"), (v) => (v ? "stay away from" : "do not stay away from")]),
  },
  { // must not
    re: /\b(must|should|may|can)(?:\s+not|not)\b/gi,
    make: (m) => draft<boolean>("negation", [true, false], (v) => (v ? "not" : "do"),
      [(v) => (v ? m[0] : m[1]), (v) => (v ? "must never" : "must always")]),
  },
  {
    re: /\bunless\b/gi,
    make: (m) => draft<boolean>("negation", [true, false], (v) => (v ? "unless" : "if"),
      [(v) => (v ? m[0] : "if")]),
  },
];

function canonicalUnit(u: string): string {
  const l = longUnit[u] ?? full(u);
  return { teaspoonful: "teaspoon", tablespoonful: "tablespoon", pill: "tablet", gram: "g", millilitre: "ml", milliliter: "ml" }[l] ?? l;
}

// Words that carry no dosing fact on their own. Everything else outside a fact is reported.
const PLAIN = new Set(("take give use put apply place inhale instil insert swallow the a an your this it its of to in into and then medicine medication "
  + "dose doses please you for with by on wait leave keep store inject between next doctor pharmacist "
  // Dose forms and other things that are named, not measured. words.ts checks that the dose forms were not misread.
  + "taking using giving instill tablet tablets capsule capsules pill pills cream ointment inhaler patch drops spray syrup eye bottle mouth hands skin water drink layer child child's children baby all time these those another other more powder gel can wear tells only glass cup box pack in row test before affected area area").split(" "));

export function parse(text: string): Parsed {
  const taken: Fact[] = [];
  const free = (s: number, e: number) => taken.every((f) => e <= f.start || s >= f.end);
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (let m = rule.re.exec(text); m; m = rule.re.exec(text)) {
      const start = m.index, end = start + m[0].length;
      if (!free(start, end)) { rule.re.lastIndex = start + 1; continue; }
      const d = rule.make(m, text);
      if (!d) continue;
      const fit = (s: string, i: number) => (d.own?.[i] ? cap(s) : s); // render() capitalises sentence starts
      taken.push({
        type: d.type, start, end, text: m[0], value: d.value, abbr: d.abbr, altValues: d.alts.map((a) => a.value),
        numbers: d.numbers ?? [],
        wordings: d.say.map((s, i) => ({ say: [i === 0 ? m![0] : fit(s, i), ...d.alts.map((a) => fit(a.say[i], i))], own: d.own?.[i] })),
      });
    }
  }
  taken.sort((a, b) => a.start - b.start);
  // With several sentences, "How often: ..." at the end could be read as belonging to the wrong one.
  // The same goes for one sentence with two doses, two times or two frequencies.
  const repeated = taken.some((f, i) => ["dose", "frequency", "timing"].includes(f.type) && taken.some((g, j) => j < i && g.type === f.type));
  if (repeated || /[.!?;\n]\s*\S/.test(text.replace(/\d\.\d/g, "0"))) {
    for (const f of taken) f.wordings = f.wordings.filter((w) => !w.own);
  }

  const unchecked: string[] = [];
  let at = 0;
  for (const f of [...taken, { start: text.length, end: text.length }]) {
    for (const piece of text.slice(at, f.start).split(/[.;:!?\n]+/)) {
      const tokens = piece.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? [];
      if (tokens.some((t) => !PLAIN.has(t.toLowerCase()))) unchecked.push(piece.replace(/^[\s,()]+|[\s,()]+$/g, ""));
    }
    at = f.end;
  }
  return { text, facts: taken, unchecked };
}

/** Rebuilds the text with chosen wordings and, for one fact, a different value. */
export function render(p: Parsed, wording: number[] = [], change?: { fact: number; alt: number }): string {
  let out = "", at = 0;
  const own: string[] = [];
  p.facts.forEach((f, i) => {
    const w = f.wordings[wording[i] ?? 0];
    const s = w.say[change?.fact === i ? change.alt + 1 : 0];
    out += p.text.slice(at, f.start);
    if (w.own) {
      own.push(s);
      out = out.replace(/[\s,]+$/, "");
    } else {
      out += out && !/(?<!\.[a-z])[.!?;:]\s*$/i.test(out) ? s : cap(s); // "b.i.d. for" is not a new sentence
    }
    at = f.end;
  });
  out += p.text.slice(at);
  out = out.replace(/\s+([.,!?])/g, "$1").replace(/ {2,}/g, " ").trim();
  if (own.length && out && !/[.!?]$/.test(out)) out += ".";
  return [out, ...own].filter(Boolean).join(" ");
}

export interface Twin {
  fact: number;
  alt: number;
  type: FactType;
  from: string;
  to: string;
  text: string;
}

/** Every version of the text with exactly one fact changed. */
export function twins(p: Parsed, wording: number[] = []): Twin[] {
  return p.facts.flatMap((f, i) =>
    f.altValues.map((_, a) => ({
      fact: i, alt: a, type: f.type,
      from: f.wordings[0].say[0], to: f.wordings[0].say[a + 1],
      text: render(p, wording, { fact: i, alt: a }),
    })));
}
