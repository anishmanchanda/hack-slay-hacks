// The unseen test of the back-translation check: its flags against a judgement of each returned sentence.
import { differences } from "./back.ts";
import { parse } from "./facts.ts";

export interface Returned { lang: string; source: string; output: string; back: string }
export interface Label { lang: string; source: string; same: boolean; why: string }
export interface UnseenScore {
  /** Who decided whether two English sentences mean the same. */
  judge: string;
  instructions: number;
  checks: number;
  /** Instructions with words that no rule covers. */
  partly: number;
  same: number;
  /** Flagged although the returned English means the same. */
  falseAlarms: number;
  different: number;
  /** Flagged, and the returned English does mean something else. */
  caught: number;
  rows: (Returned & Label & { flagged: string[] | false })[];
}

export function scoreUnseen(returned: Returned[], { judge, labels }: { judge: string; labels: Label[] }): UnseenScore {
  const rows = returned.map((r) => {
    const label = labels.find((l) => l.lang === r.lang && l.source === r.source);
    if (!label) throw new Error(`No label for "${r.source}" (${r.lang})`);
    const found = differences(parse(r.source), r.back).map((d) => d.detail);
    return { ...r, ...label, flagged: found.length ? found : false as const };
  });
  const same = rows.filter((r) => r.same), different = rows.filter((r) => !r.same);
  return {
    judge, instructions: new Set(rows.map((r) => r.source)).size, partly: [...new Set(rows.map((r) => r.source))].filter((t) => parse(t).unchecked.length).length, checks: rows.length,
    same: same.length, falseAlarms: same.filter((r) => r.flagged).length,
    different: different.length, caught: different.filter((r) => r.flagged).length, rows,
  };
}
