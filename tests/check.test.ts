import { describe, expect, it } from "vitest";
import { backDisagrees, check, MAX_ATTEMPTS, reword, same, showsNumber, whyNot } from "../src/core/check.ts";
import { parse } from "../src/core/facts.ts";
import { language } from "../src/core/languages.ts";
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

describe("back-translation", () => {
  it("does not flag a value that belongs to another part of the instruction", () => {
    expect(backDisagrees(parse("Take two tablets now, then one tablet every 6 hours."), "Take two tablets now, then one every 6 hours.")).toEqual([]);
  });
  it("accepts another way of saying the same thing", () => {
    const p = parse("Put one drop in both eyes in the morning.");
    const why = (back: string) => whyNot(p, "Put 1 drop in both eyes in the morning.", "1", undefined, back);
    expect(why("One drop in both eyes. Time: Morning.")).toBeNull();
    expect(why("In the morning, put a drop in the left and right eye.")).toBeNull();
    expect(why("One drop in the left eye. Time: Morning.")).toMatch(/both eyes/);
    expect(why("One drop in both eyes. Time: Evening.")).toMatch(/in the morning/);
  });
  it("must confirm a new wording, not just fail to contradict it", () => {
    const p = parse("Take 250 mg every other day.");
    expect(whyNot(p, "Take 250 mg every other day.", "250", undefined, "Take 250 mg.")).toMatch(/did not confirm/);
    expect(whyNot(p, "Take 250 mg every 2 days.", "250 / 2", undefined, "Take 250 mg every 2 days.")).toBeNull();
  });
});

describe("reword and retest", () => {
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
