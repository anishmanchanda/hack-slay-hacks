import { describe, expect, it } from "vitest";
import { parse, render, twins } from "../src/core/facts.ts";
import labels from "../data/labels.json" with { type: "json" };
import unseen from "../data/unseen.json" with { type: "json" };
import warnings from "../data/warnings.json" with { type: "json" };
import testset from "../data/testset.json" with { type: "json" };
import { buildTestset, LABELS, UNSEEN, WARNINGS } from "../scripts/testset.ts";

const found = (s: string) => parse(s).facts.map((f) => `${f.type}: ${f.value}`);
const twinTexts = (s: string) => twins(parse(s)).map((t) => t.text);

describe("fact finder", () => {
  it.each([
    ["Take one tablet twice a day after meals for 7 days.", ["dose: 1 tablet", "frequency: 2 per day", "timing: after food", "duration: 7 day"]],
    ["Take 500 mcg every other day on an empty stomach.", ["dose: 500 microgram", "frequency: every 2 day", "timing: empty stomach"]],
    ["Do not take more than 8 tablets in 24 hours.", ["negation: not", "limit: more than 8 tablet"]],
    ["Do not exceed 4 doses per day.", ["limit: more than 4 dose"]],
    ["Wait at least four hours between doses.", ["limit: min 4 hour"]],
    ["Take 1 to 2 tablets every 4 to 6 hours.", ["dose: 1-2 tablet", "frequency: every 4-6 hour"]],
    ["Put 2 drops in both eyes at bedtime.", ["dose: 2 drop", "site: both eye", "timing: bedtime"]],
    ["Give half a teaspoon 30 minutes before food.", ["dose: 0.5 teaspoon", "timing: 30 minute before food"]],
    ["Take one half of one tablet daily.", ["dose: 0.5 tablet", "frequency: every 1 day"]],
    ["Take 1/2 tablet daily.", ["dose: 0.5 tablet", "frequency: every 1 day"]],
    ["Take 1 1/2 tablets daily.", ["dose: 1.5 tablet", "frequency: every 1 day"]],
    ["Give 0.5 ml once a day.", ["dose: 0.5 ml", "frequency: every 1 day"]],
    ["Give 2.5ml daily.", ["dose: 2.5 ml", "frequency: every 1 day"]],
    ["Take 1 tab BID prn.", ["dose: 1 tablet", "frequency: 2 per day", "timing: as needed"]],
    ["Take 1-2 tabs PO q4-6h.", ["dose: 1-2 tablet", "site: by mouth", "frequency: every 4-6 hour"]],
    ["Take 1 cap t.i.d. x 7 days.", ["dose: 1 capsule", "frequency: 3 per day", "duration: 7 day"]],
    ["Take 1 tablet q4h.", ["dose: 1 tablet", "frequency: every 4 hour"]],
    ["Maximum 4 in 24 hours.", ["limit: max 4"]],
    ["Take 1-2 tabs q4h prn.", ["dose: 1-2 tablet", "frequency: every 4 hour", "timing: as needed"]],
    ["Maximum 8 tablets in 24 hours.", ["limit: max 8 tablet"]],
    ["Avoid alcohol.", ["negation: not", "warning: name: alcohol"]],
    ["Stop taking this medicine if you get a rash.", ["warning: go on: no", "warning: if: so", "warning: name: rash"]],
    ["Do not take this if you do not have diabetes.", ["negation: not", "warning: if: not so", "warning: name: diabetes"]],
    ["Do not give it to children under the age of 6.", ["negation: not", "warning: age: under 6 year"]],
    ["Take it even if you feel better.", ["warning: finish: even if better"]],
    ["Do not stop taking it.", ["negation: not"]],
    ["Swallow the capsules whole.", ["warning: whole: yes"]],
    ["Take one tablet if you need it.", ["dose: 1 tablet", "timing: as needed"]],
    ["Take 1,000 mg every 2 days.", ["dose: 1000 mg".replace("mg", "milligram"), "frequency: every 2 day"]],
  ])("%s", (text, facts) => expect(found(text)).toEqual(facts));

  it("gives the same value to different wordings of one fact", () => {
    expect(found("every other day")).toEqual(found("once every 2 days".replace("once ", "")));
    expect(found("once a day")).toEqual(found("daily"));
  });

  it("reports what it cannot parse instead of calling it safe", () => {
    expect(parse("Take 1 tab OD.").unchecked).toEqual(["OD"]);
    expect(parse("Take one tablet with cranberry juice.").unchecked).toEqual(["with cranberry juice"]);
    expect(parse("Take one tablet once a day.").unchecked).toEqual([]);
  });

  it("never leaves a stray number unreported", () => {
    const p = parse("Take one 500 mg tablet with 200 cups.");
    expect(p.unchecked.join(" ")).toMatch(/one/);
    expect(p.unchecked.join(" ")).toMatch(/200/);
  });

  it("does not read part of an amount as a whole one", () => {
    for (const s of ["Take one and a half tablets.", "Take ½ tablet.", "Take 1½ tablets.", "Take 3/ 4 tablets."]) {
      expect(parse(s).unchecked.length, s).toBeGreaterThan(0);
    }
    expect(found("Take one and a half tablets.")).toEqual([]);
  });

  it("copes with empty and odd text", () => {
    for (const s of ["", "   ", "???", "हर दिन", "a".repeat(300)]) expect(twins(parse(s))).toEqual([]);
  });
});

describe("twins", () => {
  it("changes exactly one fact", () => {
    expect(twinTexts("Take one tablet every other day.")).toEqual(["Take two tablets every other day.", "Take one tablet every day."]);
    expect(twinTexts("Do not crush the tablet.")).toEqual(["Crush the tablet."]);
    expect(twinTexts("Give one teaspoon.")).toEqual(["Give two teaspoons.", "Give one tablespoon."]);
  });
  it("turns a warning around", () => {
    expect(twinTexts("Stop taking this medicine if you get a rash.")).toEqual(["Keep taking this medicine if you get a rash.", "Stop taking this medicine if you do not get a rash.", "Stop taking this medicine if you get a fever."]);
    expect(twinTexts("Do not drive if you are dizzy.")).toContain("Do not drive if you are not dizzy.");
  });
  it("holds for every benchmark instruction", () => {
    for (const s of [...testset, ...labels, ...warnings, ...unseen]) {
      const p = parse(s), list = twins(p);
      if (!unseen.includes(s)) expect(list.length, s).toBeGreaterThan(0); // a new sentence may have nothing the rules can test
      expect(render(p)).toBe(s);
      expect(new Set([s, ...list.map((t) => t.text)]).size, s).toBe(list.length + 1);
      for (const f of p.facts) expect(f.altValues, s).not.toContain(f.value);
    }
  });
});

describe("new wordings", () => {
  // Reads each rewording back with the same rules: whatever is recognised must carry the original value.
  it("never change a value", () => {
    for (const s of [...testset, ...labels, ...warnings, ...unseen]) {
      const p = parse(s);
      p.facts.forEach((f, i) => f.wordings.forEach((w, k) => {
        expect(w.say.length, s).toBe(f.altValues.length + 1);
        const text = render(p, p.facts.map((_, j) => (j === i ? k : 0)));
        const again = parse(text).facts.filter((g) => g.type === f.type).map((g) => g.value);
        const plain = again.map((v) => v.replace(/^(no more than|at most)/, "max"));
        if (f.type === "dose" || f.type === "limit") for (const v of p.facts.filter((g) => g.type === f.type && g !== f)) expect(plain).toContain(v.value);
        if (["dose", "frequency", "duration"].includes(f.type) && again.length) expect(again, text).toContain(f.value);
      }));
    }
  });
  it("adds no trailing sentence when there are several sentences", () => {
    const p = parse("Take one tablet every day. Take no more than 4 tablets a day.");
    expect(p.facts.flatMap((f) => f.wordings).some((w) => w.own)).toBe(false);
  });
});

it("the saved test set matches its generator", () => {
  expect(testset).toEqual(buildTestset());
  expect(labels).toEqual(LABELS);
  expect(warnings).toEqual(WARNINGS);
  expect(unseen).toEqual(UNSEEN);
});

describe("everyday phrases", () => {
  it.each([
    ["Take 1 tablet every 6 hours as needed for pain.", ["1 tablet", "every 6 hour", "as needed", "name: pain"]],
    ["Take one tablet every other night.", ["1 tablet", "every 2 night"]],
    ["Do not take more than 6 capsules in 24 hours.", ["not", "more than 6 capsule"]],
    ["Take a quarter of a tablet at noon.", ["0.25 tablet", "noon"]],
    ["Take 2 tablets on day 1, then 1 tablet daily.", ["2 tablet", "day: 1", "1 tablet", "every 1 day"]],
    ["Do not stop taking this medicine suddenly.", ["not", "pace: sudden"]],
    ["Take it 1 hour before or 2 hours after meals.", ["1 before or 2 after food"]],
  ])("reads all of %s", (text, values) => {
    const p = parse(text);
    expect(p.facts.map((f) => f.value)).toEqual(values);
    expect(p.unchecked).toEqual([]);
  });
});
