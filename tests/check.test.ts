import { describe, expect, it } from "vitest";
import { differences } from "../src/core/back.ts";
import { check, MAX_ATTEMPTS, reword, same, showsNumber, whyNot } from "../src/core/check.ts";
import { parse } from "../src/core/facts.ts";
import { language } from "../src/core/languages.ts";
import { noteFor } from "../src/core/note.ts";
import { compare, nextWordings, sentences } from "../src/core/paste.ts";

const loses = (from: RegExp, to: string) => (s: string) => `T:${s.replace(from, to)}`;

describe("verdicts", () => {
  it("is lost when two different instructions translate the same", async () => {
    const r = await check("Take one tablet every other day.", loses(/every other day/, "every day"));
    expect(r.verdict).toBe("lost");
    expect(r.twins.filter((t) => t.identical).map((t) => t.to)).toEqual(["every day"]);
  });
  it("is suspect when a number is missing", async () => {
    const r = await check("Take 250 mg every 6 hours.", (s) => `T:${s.replace(/\b6\b/, "some")}`);
    expect(r.verdict).toBe("suspect");
    expect(r.concerns[0].detail).toContain("number 6");
  });
  it("is suspect when the back-translation disagrees", async () => {
    const r = await check("Take 250 mg every other day.", (s) => s + "!", { back: () => "Take 250 mg every day." });
    expect(r.verdict).toBe("suspect");
  });
  it("is only partly checked when a part has no rule", async () => {
    const t = (s: string) => `T:${s}`;
    const r = await check("Take one tablet with cranberry juice.", t);
    expect([r.verdict, r.parsed.unchecked]).toEqual(["partial", ["with cranberry juice"]]);
    expect((await check("Take one tablet with cranberry juice.", () => "same")).verdict).toBe("lost");
    expect(compare(r.source, sentences(r.source).map(t).join("\n")).verdict).toBe("partial");
  });
  it("puts the finding and the untested part in the note for the reader", async () => {
    const t = loses(/every other day/, "every day"), r = await check("Take 250 mg every other day with juice.", t);
    const note = noteFor(r, language("hi"), await reword(r, t));
    for (const s of ['"every other day" and "every day" give the same Hindi sentence', 'Not tested: "with juice"', "Suggested new wording, also not checked by a person", "once every 2 days"]) expect(note).toContain(s);
    expect(noteFor(await check("Take 250 mg daily.", (s) => `T:${s}`))).toContain("does not show that the translation is right");
  });
  it("finds no loss when everything stays distinct", async () => {
    expect((await check("Take 250 mg every other day.", (s) => `T:${s}`)).verdict).toBe("clear");
  });
  it("does not count two empty translations as a match", () => expect(same("", " ")).toBe(false));
  it("ignores only Unicode form and spacing", () => {
    expect(same("a\u0301 b", "\u00e1  b ")).toBe(true);
    expect(same("Tome 1.", "tome 1.")).toBe(false);
  });
});

describe("numbers", () => {
  it("reads native digits, separators and number words", () => {
    expect(showsNumber("كل ٢٤ ساعة", 24)).toBe(true);
    expect(showsNumber("हर ६ घंटे", 6)).toBe(true);
    expect(showsNumber("2,5 ml", 2.5)).toBe(true);
    expect(showsNumber("1.000 mg", 1000)).toBe(true);
    expect(showsNumber("1½ viên", 1.5)).toBe(true);
    expect(showsNumber("1/4 tableta", 0.25)).toBe(true);
    expect(showsNumber("cada seis horas", 6, language("es"))).toBe(true);
  });
  it("does not find a number inside a longer one", () => expect(showsNumber("24 horas", 4)).toBe(false));
});

const diff = (source: string, back: string) => differences(parse(source), back).map((d) => d.detail);
describe("back-translation", () => {
  it.each([
    ["a new thing being measured", "Give 5 ml twice a day after food.", "Give 5 ml of food twice a day.", /ml of food/],
    ["a fact that vanished", "Give 5 ml twice a day after food.", "Give 5 ml twice a day.", /“after food” did not come back/],
    ["a changed frequency", "Take one tablet every other day.", "Take one tablet every day.", /came back as “every day”/],
    ["a lost dose count", "Take 2 capsules before meals.", "Take a capsule before meals.", /came back as “a capsule”/],
    ["a lost “not”", "Do not crush the tablet.", "Crush the tablet.", /did not come back/],
    ["an added “not”", "Take 2 capsules with milk.", "Do not take 2 capsules with milk.", /says “not”/],
    ["an unrelated noun", "Do not crush the tablet.", "Don't crush the board.", /“board”/],
    ["a frequency that became a deadline", "Take one tablet once a week.", "Take one tablet within a week.", /once a week/],
    ["a dropped warning target", "Avoid alcohol.", "Avoid drinking.", /avoid “alcohol”/],
    ["a dropped limit window", "Maximum 4 in 24 hours.", "Maximum 4.", /24-hour limit/],
    ["a limit turned into a duration", "Maximum 4 tablets in 24 hours.", "Maximum 4 tablets for 24 hours.", /24-hour limit/],
    ["a warning turned around", "Tell your doctor if you are pregnant.", "Tell your doctor if you are not pregnant.", /if you are/],
    ["a different illness", "Do not take this if you have asthma.", "Do not take this if you have diabetes.", /came back as “diabetes”/],
    ["a changed limit", "Take no more than 4 tablets a day.", "Take at least 4 tablets a day.", /limit/],
  ])("flags %s", (_, source, back, why) => expect(diff(source, back).join("; ")).toMatch(why));
  it.each([
    ["Take no more than 4 tablets a day.", "Do not take more than 4 tablets a day."],
    ["Take 500 mcg every 2 days.", "Take 500 micrograms every two days."],
    ["Give one teaspoon once a day after meals.", "Give a teaspoon once a day after eating."],
    ["Take one tablet every night.", "Take one tablet per night."],
    ["Stop taking this medicine if you get a rash.", "If a rash occurs, stop taking this medicine."],
    ["Do not take ibuprofen if you are pregnant.", "Do not take ibuprofen during pregnancy."],
    ["Do not swallow the tablet whole.", "Don't swallow the entire tablet."],
  ])("accepts %s as %s", (source, back) => expect(diff(source, back)).toEqual([]));
  it.each([
    ["Change the patch every 3 days.", "Replace the patch every 3 days."],
    ["Take 1 tablet an hour before you travel.", "Take one tablet an hour before the trip."],
    ["Take one tablet every fourth day.", "Take one tablet every four days."],
    ["Take your tablet at 8 in the morning.", "Take your tablet at 8 a.m."],
    ["Take one tablet a day, except on Sundays.", "Take one tablet a day, except on Sundays."],
    ["Take 25 mg daily, in the morning.", "Take 25 mg every morning."],
  ])("accepts the synonyms in %s", (source, back) => expect(diff(source, back)).toEqual([]));
  it("still tells apart what synonyms do not cover", () => {
    expect(diff("Rub the gel into the knee.", "Rub the gel into the elbow.").join()).toMatch(/elbow/);
    expect(diff("Take one tablet every other night.", "Take one tablet every night.").join()).toMatch(/every other night/);
  });
  it("does not flag a value that belongs to another part of the instruction", () => {
    expect(diff("Take two tablets now, then one tablet every 6 hours.", "Take two tablets now, then one every 6 hours.")).toEqual([]);
  });
  it("accepts another way of saying the same thing", () => {
    const p = parse("Put one drop in both eyes in the morning.");
    const why = (back: string) => whyNot(p, "Put 1 drop in both eyes in the morning.", "1", undefined, back);
    expect(why("One drop in both eyes. Time: Morning.")).toBeNull();
    expect(why("In the morning, put a drop in the left and right eye.")).toBeNull();
    expect(why("One drop in the left eye. Time: Morning.")).toMatch(/eye/);
    expect(why("One drop in both eyes. Time: Evening.")).toMatch(/in the morning/);
  });
  it("rejects a known ambiguous food instruction even if the reverse translation matches", () => {
    const p = parse("Take one tablet twice a week without food.");
    expect(whyNot(p, p.text, "服用1片不含食物。 每周做两次。", language("zh"), p.text)).toMatch(/contains/);
  });
  it("must confirm a new wording, not just fail to contradict it", () => {
    const p = parse("Take 250 mg every other day.");
    expect(whyNot(p, "Take 250 mg every other day.", "250", undefined, "Take 250 mg.")).toMatch(/did not come back/);
    expect(whyNot(p, "Take 250 mg every 2 days.", "250 / 2", undefined, "Take 250 mg every 2 days.")).toBeNull();
  });
});

describe("label shorthand", () => {
  const hindi = language("hi");
  it("is suspect even when the translation shows no sign of it", async () => {
    const r = await check("Take 2 caps q8h.", (s) => `अ ${s.replace(/[a-z]+/gi, "")} ${s.length}`, { lang: hindi });
    expect(r.verdict).toBe("suspect");
    expect(r.concerns.filter((c) => c.kind === "abbr").map((c) => c.fact)).toEqual([0, 1]);
  });
  it("notices shorthand left in the translation, digits included", async () => {
    const r = await check("Take 1 tablet q4h.", () => "1 टैबलेट q4h लें।", { lang: hindi });
    expect(r.concerns.filter((c) => c.kind === "english").map((c) => c.detail)).toEqual(["“q4h” was left in English"]);
  });
  it("is written out in full in every new wording", async () => {
    const t = (s: string) => `T ${s}`;
    const r = await reword(await check("Take 1-2 tabs PO q4-6h prn x 7 days.", t), t);
    expect(r.found?.text).toBe("Take 1 to 2 tablets by mouth every 4 to 6 hours as needed for 7 days.");
    const limit = await reword(await check("Take 1 tab daily, max 2 tabs per day.", t), t);
    expect(limit.found?.text).toBe("Take 1 tablet daily, max 2 tablets per day.");
  });
});

describe("tablet read as a computer", () => {
  const vi = language("vi"), t = (s: string) => s.replace(/tablet/i, "máy tính bảng").replace(/pill/i, "viên thuốc").replace(/swallow/i, "nuốt").replace(/chew/i, "nhai");
  it("is suspect, and is retried with “pill”", async () => {
    const r = await check("Swallow the tablet whole.", t, { lang: vi });
    expect([r.verdict, r.concerns[0].kind]).toEqual(["suspect", "word"]);
    expect((await reword(r, t, { lang: vi })).found?.text).toBe("Swallow the pill whole.");
  });
  it("leaves the medicine word alone", async () => {
    expect((await check("Swallow the tablet whole.", (s) => t(s.replace("tablet", "pill")), { lang: vi })).verdict).toBe("clear");
  });
});

describe("dose words with the wrong meaning", () => {
  const zh = language("zh"), ar = language("ar");
  const words = async (text: string, out: string, lang = zh) => (await check(text, () => out, { lang })).concerns.filter((c) => c.kind === "word").map((c) => c.detail).join();
  it.each([
    ["Take 1-2 puffs only when you need it.", "只有在需要时才服用1-2个泡芙。", /泡芙.*cream puff/],
    ["Apply 1 patch once a week.", "每周使用一次补丁。", /补丁.*software/],
    ["Apply the cream twice a day.", "每天涂抹奶油两次。", /奶油.*dairy/],
    ["Take the pill every day.", "每天服用避孕药。", /避孕.*contraceptive/],
    ["Take 10 drops with water.", "10滴水。", /滴水.*drops of water/],
    ["Take one tablet.", "上周服用一次。", /No known Chinese word for “tablet”/],
    ["Take one tablet.", "睡觉前先先先先服用一片药片。", /先先先先.*broke down/],
  ])("flags %s as %s", async (text, out, why) => expect(await words(text, out)).toMatch(why));
  it("accepts the right words", async () => {
    expect(await words("Inhale 2 puffs.", "吸入2喷。")).toBe("");
    expect(await words("Take 1 pill.", "خذ حبة واحدة.", ar)).toBe("");
  });
  it("does not offer a wording that still says cream puffs, whatever comes back", async () => {
    const t = (s: string) => `${s.replace(/puffs?/g, "泡芙")}`, r = await check("Take 1-2 puffs only when you need it.", t, { lang: zh });
    const w = await reword(r, t, { lang: zh, back: (s) => s.replace(/泡芙/g, "puffs") });
    expect(w.attempts.length).toBeGreaterThan(3);
    expect(w.found).toBeNull();
  });
  it("tries clearer English for the misread word", async () => {
    const t = (s: string) => s.replace(/skin patch/, "贴片").replace(/patch/, "补丁").replace(/[A-Za-z]+/g, (w) => "字".repeat(w.length % 2 + 1) + w.length);
    expect((await reword(await check("Apply 1 patch every 3 days.", t, { lang: zh }), t, { lang: zh })).found?.text).toMatch(/skin patch/);
  });
  it("needs the words of a part no rule covers to come back in a new wording", () => {
    const p = parse("Rub the gel into the knee 4 times a day.");
    expect(whyNot(p, p.text, "4", undefined, "They are the gel on the knee 4 times a day.")).toMatch(/Rub/);
  });
});

describe("reword and retest", () => {
  it("never moves a detail into a sentence of its own when there are two doses", async () => {
    const t = () => "same", r = await reword(await check("Take 2 tablets at breakfast and 1 tablet at dinner.", t), t);
    for (const a of r.attempts) expect(a.text).not.toMatch(/Do this/);
  });
  it("says whether a reverse model confirmed the meaning", async () => {
    const t = loses(/every other day/, "every day"), r = await check("Take one tablet every other day.", t);
    expect((await reword(r, t)).found?.confirmed).toBe(false);
    expect((await reword(r, t, { back: (s) => s.slice(2) })).found?.confirmed).toBe(true);
    expect((await reword(r, t, { back: () => "Take one tablet of food." })).found).toBeNull();
  });
  it("offers a wording that keeps every twin apart", async () => {
    const t = loses(/every other day/, "every day");
    const r = await reword(await check("Take one tablet every other day.", t), t);
    expect(r.found?.text).toBe("Take one tablet once every 2 days.");
    expect(r.found?.twins.some((x) => x.identical)).toBe(false);
  });
  it("refuses when nothing passes", async () => {
    const t = () => "always the same";
    const r = await reword(await check("Take one tablet every other day.", t), t);
    expect(r.found).toBeNull();
    expect(r.attempts.length).toBeGreaterThan(3);
    expect(r.attempts.length).toBeLessThanOrEqual(MAX_ATTEMPTS);
    expect(r.attempts.every((a) => a.rejected)).toBe(true);
  });
});

describe("other translators", () => {
  const source = "Take 250 mg every other day.";
  it("compares pasted lines", () => {
    const pasted = sentences(source).map((s) => s.replace("every other day", "every day").replace("Take", "X"));
    const r = compare(source, pasted.join("\r\n\n"));
    expect(r.verdict).toBe("lost");
    expect(nextWordings(r)[0]).toBe("Take 250 mg once every 2 days.");
  });
  it("explains a wrong number of lines", () => expect(() => compare(source, "one\ntwo")).toThrow("Expected 4 lines"));
  it("notices the English pasted back", () => expect(() => compare(source, sentences(source).join("\n"))).toThrow("still the English"));
});
