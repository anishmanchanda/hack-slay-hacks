export type Lang = "hi" | "bn" | "ta" | "ur" | "ar" | "es" | "vi" | "zh";

export interface Language {
  code: Lang;
  name: string;
  own: string;
  dir: "ltr" | "rtl";
  /** A model that translates back into English is installed for these. */
  back: boolean;
  /** Written forms of 2 to 12 that count as "the number is still there". Matched as substrings. */
  numbers: Record<number, string[]>;
  /** Words for a tablet computer or a device, which is never what "tablet" means in a medicine instruction. */
  device?: string[];
}

const list = (from: number, forms: string) =>
  Object.fromEntries(forms.split("|").map((f, i) => [from + i, f.split(" ")]));

export const LANGUAGES: Language[] = [
  { code: "hi", name: "Hindi", own: "हिन्दी", dir: "ltr", back: false, numbers: list(2, "दो|तीन|चार|पांच पाँच|छह छः छे|सात|आठ|नौ|दस|ग्यारह|बारह") },
  { code: "bn", name: "Bengali", own: "বাংলা", dir: "ltr", back: false, numbers: list(2, "দুই দুটি দু'টি দুবার দুইটি|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়|দশ|এগারো|বারো") },
  { code: "ta", name: "Tamil", own: "தமிழ்", dir: "ltr", back: false, numbers: list(2, "இரண்டு இரு இரண்டாவது|மூன்று|நான்கு|ஐந்து|ஆறு|ஏழு|எட்டு|ஒன்பது|பத்து|பதினொரு பதினொன்று|பன்னிரண்டு") },
  { code: "ur", name: "Urdu", own: "اردو", dir: "rtl", back: false, numbers: list(2, "دو|تین|چار|پانچ|چھ|سات|آٹھ|نو|دس|گیارہ|بارہ") },
  { code: "ar", name: "Arabic", own: "العربية", dir: "rtl", back: true, device: ["جهاز", "لوح"], numbers: list(2, "اثن إثن مرتين مرتان قرصين قرصان كبسولتين قطرتين قطرتان ساعتين يومين أسبوعين شهرين ملعقتين جرعتين حبتين بختين نفختين دقيقتين|ثلاث|أربع اربع|خمس|ست|سبع|ثماني ثمان|تسع|عشر|أحد عشر إحدى عشرة|اثني عشر اثنا عشر اثنتي عشرة") },
  { code: "es", name: "Spanish", own: "Español", dir: "ltr", back: true, numbers: list(2, "dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce") },
  { code: "vi", name: "Vietnamese", own: "Tiếng Việt", dir: "ltr", back: false, device: ["máy tính bảng"], numbers: list(2, "hai|ba|bốn|năm|sáu|bảy|tám|chín|mười|mười một|mười hai") },
  { code: "zh", name: "Chinese", own: "中文", dir: "ltr", back: true, device: ["平板"], numbers: list(2, "两 二|三|四|五|六|七|八|九|十|十一|十二") },
];

export const language = (code: string) => LANGUAGES.find((l) => l.code === code);
