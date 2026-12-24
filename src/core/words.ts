// What medicine words such as "puff" and "patch" should and should not become in each language.
// "Tablet" can come out as a computer and "puffs" as cream puffs, and translating back can hide both.
// The lists were written by an AI coding agent and no fluent reader has checked them. A correct word that is not
// listed gives a false alarm, never a pass.
import type { Lang } from "./languages.ts";

interface Wrong { re: string; means: string }
export interface Form {
  /** The word to show, in the singular. */
  name: string;
  en: RegExp;
  /** At least one of these has to be in the translation. Left out when only wrong words are known. */
  right?: Record<Lang, string>;
  wrong: Partial<Record<Lang, Wrong | Wrong[]>>;
  /** Clearer English to try instead, matched to `en`. */
  instead?: string[];
}

const DEVICE = "a tablet computer or a device, not a pill";
const BIRTH_CONTROL = "the contraceptive pill, not this medicine";
const FIX = "a software fix or a repair patch, not a medicine patch";

export const FORMS: Form[] = [
  {
    name: "tablet", en: /\b(?:tab(?:let)?|pill)s?\b/i, instead: ["pill", "medicine tablet"],
    right: { hi: "टैबलेट|टेबलेट|गोली|गोलिय|टिकिया|दवा", bn: "ট্যাবলেট|বড়ি|পিল|ঔষধ|ওষুধ", ta: "மாத்திரை|டேப்லெட|டேப்லட", ur: "گولی|ٹیبلٹ|ٹیبلیٹ", ar: "قرص|أقراص|اقراص|حبة|حبوب|حبت|حبات", es: "tableta|comprimido|pastilla|píldora", vi: "viên|thuốc", zh: "片|粒|丸|颗|药" },
    wrong: { // "Take the pill" can become the contraceptive pill, and then come back as "the pill"
      ar: [{ re: "جهاز|لوح", means: DEVICE }, { re: "منع الحمل", means: BIRTH_CONTROL }], vi: [{ re: "máy tính bảng", means: DEVICE }, { re: "tránh thai", means: BIRTH_CONTROL }],
      zh: [{ re: "平板", means: DEVICE }, { re: "避孕", means: BIRTH_CONTROL }], es: [{ re: "(?<!\\p{L})tablets?(?!\\p{L})", means: DEVICE }, { re: "anticoncepti", means: BIRTH_CONTROL }],
      hi: { re: "गर्भनिरोध", means: BIRTH_CONTROL }, bn: { re: "গর্ভনিরোধ|জন্মনিয়ন্ত্রণ", means: BIRTH_CONTROL }, ta: { re: "கருத்தடை", means: BIRTH_CONTROL }, ur: { re: "مانع حمل", means: BIRTH_CONTROL },
    },
  },
  {
    name: "capsule", en: /\bcap(?:sule)?s?\b/i,
    right: { hi: "कैप्सूल|कैप्सुल", bn: "ক্যাপসুল", ta: "ப்ஸ்யூ|ப்சூ|மாத்திரை", ur: "کیپسول", ar: "كبسول", es: "cápsula", vi: "viên|nang", zh: "胶囊|粒|颗" },
    wrong: { hi: { re: "टोपी|टोपियां|टोपियाँ", means: "a hat" }, bn: { re: "টুপি", means: "a hat" }, ur: { re: "ٹوپی", means: "a hat" }, ar: { re: "قبعة|قبعات|قبعت", means: "a hat" }, es: { re: "gorra|sombrero", means: "a hat" }, vi: { re: "mũ|nắp", means: "a hat or a lid" }, zh: { re: "帽|太空舱", means: "a hat or a space capsule" }, ta: { re: "தொப்பி", means: "a hat" } },
  },
  {
    name: "puff", en: /\b(?:puff|inhalation)s?\b/i, instead: ["inhaler puff", "inhalation"],
    right: { hi: "पफ|कश", bn: "পাফ", ta: "பஃப", ur: "پف", ar: "نفخ|بخة|بخات|بخت", es: "bocanada|inhalaci|puff|pulsaci", vi: "nhát|xịt|hít", zh: "喷|吸|揿" },
    wrong: { zh: { re: "泡芙|泡泡|泡沫", means: "a cream puff or bubbles, not an inhaler puff" }, hi: { re: "फूल", means: "flowers, not inhaler puffs" }, vi: { re: "bánh", means: "a pastry, not an inhaler puff" }, es: { re: "hojaldre|profiterol", means: "a pastry, not an inhaler puff" } },
  },
  {
    name: "patch", en: /\bpatch(?:es)?\b/i, instead: ["medicated skin patch", "skin patch"],
    right: { hi: "पैच", bn: "প্যাচ", ta: "பேட்ச|ஒட்டு", ur: "پیچ", ar: "لصق|لاصق|رقعة|رقع", es: "parche", vi: "miếng dán|cao dán", zh: "贴" },
    wrong: { zh: { re: "补丁", means: FIX }, vi: { re: "bản vá|miếng vá", means: FIX }, ar: { re: "تصحيح", means: FIX }, ta: { re: "திட்டு", means: "a blotch, not a medicine patch" } },
  },
  {
    name: "drop", en: /\bdrops?\b/i,
    right: { hi: "बूंद|बूँद|ड्रॉप", bn: "ফোঁটা|ফোটা|ড্রপ", ta: "சொட்டு|துளி", ur: "قطر|ڈراپ|بوند", ar: "قطر|نقط", es: "gota|colirio", vi: "giọt|nhỏ", zh: "滴" },
    wrong: {},
  },
  {
    name: "spoonful", en: /\b(?:tea|table)?spoon(?:ful)?s?\b|\bt(?:b)?sp\b/i,
    right: { hi: "चम्मच", bn: "চামচ", ta: "ஸ்பூ|கரண்டி", ur: "چمچ", ar: "ملعق|ملاعق", es: "cucharad|cucharita|cuchara", vi: "muỗng|thìa", zh: "匙|勺" },
    wrong: {},
  },
  {
    name: "spray", en: /\bsprays?\b/i,
    right: { hi: "स्प्रे", bn: "স্প্রে", ta: "ஸ்ப்ரே|தெளி", ur: "سپرے|اسپرے|چھڑک", ar: "رذاذ|بخ|رش", es: "spray|aerosol|pulveriza|rocia|atomiza", vi: "xịt", zh: "喷" },
    wrong: {},
  },
  {
    name: "sachet", en: /\b(?:sachet|packet)s?\b/i, instead: ["packet"],
    right: { hi: "पाउच|सैशे|साशे|पैकेट", bn: "স্যাচেট|পাউচ|প্যাকেট", ta: "சாக்கெட|பாக்கெட|சாசெட|பொட்டல", ur: "ساشے|تھیلی|ساشیٹ|پیکٹ", ar: "كيس|أكياس|ظرف|عبوة", es: "sobre|bolsita|paquete", vi: "gói", zh: "袋|包" },
    wrong: {},
  },
  {
    name: "lozenge", en: /\blozenges?\b/i,
    right: { hi: "लोज़ेंज|लोजेंज|लोजेज|गोली|गोलिय", bn: "লজেন্স", ta: "லோசெஞ|லோசன்ஜ|மாத்திரை", ur: "لوزینج", ar: "استحلاب|مستحلب|أقراص|قرص", es: "pastilla|comprimido", vi: "viên ngậm", zh: "含片|锭|糖" },
    wrong: { ar: { re: "مسكن", means: "painkillers, not lozenges" } },
  },
  {
    name: "suppository", en: /\bsuppositor(?:y|ies)\b/i,
    right: { hi: "सपोसिटरी|सपोज़िटरी|सपोजिटरी", bn: "সাপোজি", ta: "சப்போசிட்டரி|சப்போசிட்டரீ", ur: "سپپوزیٹری|سپوزیٹری", ar: "تحميل|تحاميل|لبوس", es: "supositorio", vi: "thuốc đạn|viên đặt|thuốc đặt", zh: "栓剂|栓" },
    wrong: { zh: { re: "栓塞", means: "a blood clot, not a suppository" } },
  },
  {
    name: "cream", en: /\bcreams?\b/i, instead: ["medicated cream", "skin cream"],
    right: { hi: "क्रीम", bn: "ক্রিম|ক্রীম", ta: "கிரீ|க்ரீ", ur: "کریم", ar: "كريم", es: "crema", vi: "kem", zh: "霜|膏|乳" },
    wrong: { zh: { re: "奶油", means: "dairy cream, not skin cream" }, es: { re: "(?<!\\p{L})nata(?!\\p{L})", means: "dairy cream, not skin cream" }, ar: { re: "قشدة", means: "dairy cream, not skin cream" } },
  },
  {
    name: "ointment", en: /\bointments?\b/i,
    right: { hi: "मरहम|मलहम|ऑइंटमेंट", bn: "মলম", ta: "களிம்ப", ur: "مرہم", ar: "مرهم", es: "pomada|ungüento", vi: "thuốc mỡ", zh: "膏" },
    wrong: {},
  },
  {
    name: "syrup", en: /\bsyrups?\b/i, instead: ["medicine syrup"],
    right: { hi: "सिरप|शरबत", bn: "সিরাপ", ta: "சிரப", ur: "شربت|سیرپ", ar: "شراب", es: "jarabe", vi: "xi-rô|xi rô|siro|si-rô", zh: "糖浆" },
    wrong: { es: { re: "almíbar", means: "the syrup on tinned fruit, not a medicine" } },
  },
  {
    name: "inhaler", en: /\binhalers?\b/i,
    right: { hi: "इनहेलर|इन्हेलर", bn: "ইনহেলার", ta: "இன்ஹேல", ur: "انہیلر|ان ہیلر", ar: "استنشاق|بخاخ|منشقة", es: "inhalador", vi: "ống hít|bình xịt|máy hít|thuốc hít", zh: "吸入" },
    wrong: {},
  },
  {
    name: "miss", en: /\bmiss(?:ed)?\b/i, instead: ["forget"],
    wrong: { ar: { re: "ملكة جمال|آنسة", means: "“Miss”, as in a beauty queen" }, vi: { re: "hoa hậu", means: "“Miss”, as in a beauty queen" }, es: { re: "(?<!\\p{L})(?:miss|señorita)(?!\\p{L})", means: "“Miss”, the title" }, zh: { re: "小姐", means: "“Miss”, the title" } },
  },
  { // "10 drops with water" that became "10 drops of water"
    name: "drops with water", en: /\bdrops?\b[^.;]*\bwith\b[^.;]*\bwater\b/i,
    wrong: { zh: { re: "滴水", means: "drops of water, so the medicine is gone" }, vi: { re: "giọt nước", means: "drops of water, so the medicine is gone" }, ta: { re: "சொட்டு தண்ணீர்", means: "drops of water, so the medicine is gone" } },
  },
];

const cache = new Map<string, RegExp>();
const find = (re: string, text: string) => {
  let r = cache.get(re);
  if (!r) cache.set(re, (r = new RegExp(re.normalize("NFC"), "iu")));
  return r.exec(text.normalize("NFC"))?.[0];
};
const asked = (text: string) => FORMS.filter((f) => f.en.test(text));

export interface WrongWord { form: Form; word: string; detail: string }
/** Words in the translation that are known to mean something else. */
export function wrongWords(text: string, output: string, lang: Lang): WrongWord[] {
  return asked(text).flatMap((form) => {
    const w = [form.wrong[lang] ?? []].flat().map((x) => ({ ...x, word: find(x.re, output) })).find((x) => x.word);
    return w ? [{ form, word: w.word!, detail: `“${w.word}” means ${w.means}` }] : [];
  });
}
/** Dose words in the English for which no known word was found in the translation. */
export const unconfirmedWords = (text: string, output: string, lang: Lang): string[] =>
  asked(text).filter((f) => f.right && !find(f.right[lang], output)).map((f) => f.name);

/** Output that broke down, such as the same character four times in a row. */
export function garbled(output: string): string | undefined {
  const m = /\uFFFD|(\p{L})\1{2,}|(?<!\p{L})([\p{L}\p{M}]+)(?:\s+\2){2,}(?![\p{L}\p{M}])/u.exec(output);
  return m ? `“${m[0]}” shows that the translation broke down` : undefined;
}
/** Everything wrong with the dose words, in one list. A form with a known wrong word is not reported twice. */
export function wordProblems(text: string, output: string, lang: { code: Lang; name: string }): { name: string; detail: string }[] {
  const wrong = wrongWords(text, output, lang.code);
  return [...wrong.map((w) => ({ name: w.form.name, detail: w.detail })),
    ...unconfirmedWords(text, output, lang.code).filter((n) => !wrong.some((w) => w.form.name === n))
      .map((name) => ({ name, detail: `No known ${lang.name} word for “${name}” was found in the translation` }))];
}
/** The forms that have clearer English to try. */
export const replaceable = (text: string, output: string, lang: { code: Lang; name: string }): Form[] => {
  const names = wordProblems(text, output, lang).map((p) => p.name);
  return FORMS.filter((f) => f.instead && names.includes(f.name));
};

/** Writes clearer English for one form, keeping "patch" or "patches" in agreement. */
export function swapWord(text: string, form: Form, instead: string): string {
  return text.replace(new RegExp(form.en.source, "gi"), (m) => {
    if (form.name === "miss") return /ed$/i.test(m) ? "forgotten" : instead;
    const many = /s$/i.test(m) && !/^miss$/i.test(m);
    return !many ? instead : /ch$/.test(instead) ? `${instead}es` : `${instead}s`;
  });
}
