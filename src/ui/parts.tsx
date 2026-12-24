import { wordProblems } from "../core/words.ts";
import { FACT_LABEL, type Parsed } from "../core/facts.ts";
import { tidy, type Result, type TwinResult, type Verdict } from "../core/check.ts";
import type { Language } from "../core/languages.ts";

export const VERDICT: Record<Verdict, string> = { lost: "Lost", suspect: "Suspect", partial: "Partly checked", clear: "No loss found" };
export const Badge = ({ v }: { v: Verdict }) => <span className={`badge ${v}`}>{VERDICT[v]}</span>;

export const NotChecked = ({ parsed }: { parsed: Parsed }) => parsed.unchecked.length > 0 && (
  <p className="unchecked"><strong>Not checked:</strong> {parsed.unchecked.map((u) => `“${u}”`).join(", ")}. No rule covers this wording, so treat it as unknown.</p>
);

/** The instruction with every fact the rules found marked, and the rest reported as unchecked. */
export function Facts({ parsed, brief = false }: { parsed: Parsed; brief?: boolean }) {
  const out = [];
  let at = 0;
  for (const f of parsed.facts) {
    out.push(parsed.text.slice(at, f.start), <mark key={f.start} title={FACT_LABEL[f.type]}>{f.text}<small>{FACT_LABEL[f.type]}</small></mark>);
    at = f.end;
  }
  out.push(parsed.text.slice(at));
  return (
    <div className="facts">
      <p className="marked">{out}</p>
      {!brief && <NotChecked parsed={parsed} />}
    </div>
  );
}

/** Marks the changed words. A twin has the same text as the original up to the changed fact. */
export function Changed({ text, start, value }: { text: string; start: number; value: string }) {
  return <>{text.slice(0, start)}<b className="chg">{text.slice(start, start + value.length)}</b>{text.slice(start + value.length)}</>;
}

export function Proof({ result, twin, lang }: { result: Result; twin: TwinResult; lang?: Language }) {
  const start = result.parsed.facts[twin.fact].start;
  const name = lang?.name ?? "Translation";
  const side = (english: string, value: string, output: string) => (
    <div className="side">
      <div className="eng"><span className="cap">English</span><p><Changed text={english} start={start} value={value} /></p></div>
      <div className="out"><span className="cap">{name}</span><p lang={lang?.code} dir={lang?.dir ?? "auto"}>{output}</p></div>
    </div>
  );
  return (
    <figure className={`proof ${twin.identical ? "same" : "diff"}`}>
      <div className="pair">
        {side(result.source, twin.from, result.output)}
        {side(twin.text, twin.to, twin.output)}
        <span className="join" aria-hidden="true">{twin.identical ? "=" : "≠"}</span>
      </div>
      <figcaption>
        {twin.identical
          ? <>The English differs. The translations are identical, all {[...tidy(twin.output)].length} characters. A reader cannot tell which instruction they were given.</>
          : <>The two translations differ, so this detail had some effect. That does not show that either one is right.</>}
      </figcaption>
    </figure>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function headline(r: Result, lang?: Language): string {
  const name = lang?.name ?? "the translation";
  const lost = r.twins.find((t) => t.identical);
  if (lost) return `“${lost.from}” and “${lost.to}” come out the same in ${name}`;
  if (r.verdict === "suspect") {
    const kinds = r.concerns.map((c) => c.kind);
    const word = kinds.includes("word") && lang && wordProblems(r.source, r.output, lang)[0];
    if (word) return `“${cap(word.name)}” may have been misread in ${name}`;
    if (kinds.includes("abbr") || kinds.includes("english")) return `This shorthand may not survive in ${name}`;
    return kinds.includes("number") ? `A number may be missing in ${name}` : `The ${lang?.name ?? "translation"} may say something else`;
  }
  if (r.verdict === "partial") return "No loss found, but part of this was not checked";
  return "Each change we tried gave a different translation";
}

/** The instruction next to its back-translation, shown for every verdict so that people can judge for themselves. */
export function RoundTrip({ source, back, different, lang }: { source: string; back?: string; different: boolean; lang?: Language }) {
  if (back === undefined) {
    return <p className="trip-none"><strong>Nothing here checks the meaning.</strong> No {lang?.name}-to-English model is included, so ask someone who reads {lang?.name}.</p>;
  }
  return (
    <figure className={`trip ${different ? "differs" : ""}`}>
      <div><span className="cap">You wrote</span><p>{source}</p></div>
      <div><span className="cap">The {lang?.name}, translated back</span><p>{back}</p></div>
      <figcaption>
        {different ? "These do not match. The fault can be in either direction, so treat it as a warning. This check also flags some good translations (see Evidence)." : "The rules see no difference. Compare them yourself too."}
        {" "}A word with two meanings, such as “tablet”, can come back looking right when it is wrong.
      </figcaption>
    </figure>
  );
}

export function TwinTable({ twins, lang }: { twins: TwinResult[]; lang?: Language }) {
  return (
    <div className="scroll">
      <table>
        <thead><tr><th>Detail</th><th>Changed from</th><th>To</th><th>Translation after the change</th><th>Compared</th></tr></thead>
        <tbody>
          {twins.map((t) => (
            <tr key={t.text}>
              <td>{FACT_LABEL[t.type]}</td><td>{t.from}</td><td>{t.to}</td>
              <td lang={lang?.code} dir={lang?.dir ?? "auto"}>{t.output}</td>
              <td>{t.identical ? <b className="lost-text">Identical</b> : "Different"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const problem = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
