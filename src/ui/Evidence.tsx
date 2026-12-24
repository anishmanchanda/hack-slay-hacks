import { BatchResult } from "./Batch.tsx";
import { useEffect, useMemo, useState } from "react";
import { FACT_LABEL, type FactType } from "../core/facts.ts";
import { LANGUAGES, language } from "../core/languages.ts";
import { distinctPairs, type Raw, type RawItem, type Summary } from "../core/summary.ts";
import type { Outside, Review } from "../core/outside.ts";
import type { UnseenScore } from "../core/unseen.ts";
import { loadOutside, loadRaw, loadReview, loadSummary, loadUnseen } from "./data.ts";
import { problem } from "./parts.tsx";

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "–");
const PAGE = 25;

type SetName = "items" | "warnings" | "labels";
const SETS: Record<SetName, string> = { items: "Main set", warnings: "Warnings", labels: "Label shorthand" };
const hasConcern = (i: RawItem, kind: string) => i.concerns.some((c) => c.kind === kind);
/** The groups of translations that the counts on this page refer to. */
const SHOW = {
  lost: ["Lost", (i) => i.verdict === "lost"],
  suspect: ["Suspect", (i) => i.verdict === "suspect"],
  partial: ["Partly checked", (i) => i.verdict === "partial"],
  clear: ["No loss found", (i) => i.verdict === "clear"],
  back: ["Flagged when translated back", (i) => hasConcern(i, "back")],
  backOnly: ["Flagged when translated back, no identical pair", (i) => hasConcern(i, "back") && i.verdict !== "lost"],
  english: ["English left in the translation", (i) => hasConcern(i, "english")],
  word: ["Dose word misread or not found", (i) => hasConcern(i, "word")],
  confirmed: ["New wording, no difference on return", (i) => !!i.reword?.text && i.reword.confirmed],
  unconfirmed: ["New wording, meaning not checked", (i) => !!i.reword?.text && !i.reword.confirmed],
  declined: ["No wording offered", (i) => !!i.reword && !i.reword.text],
} satisfies Record<string, [string, (i: RawItem) => boolean]>;
type Show = keyof typeof SHOW;
const VERDICTS = ["lost", "suspect", "partial", "clear"] as const;

/** A count that opens the sentences behind it. */
function Num({ n, what, open, children }: { n: number; what: string; open: () => void; children?: React.ReactNode }) {
  return <button className="num" data-n={n} onClick={open} aria-label={`${n} ${what}. Show them`}>{children ?? n.toLocaleString("en")}</button>;
}

export function Evidence() {
  const [s, setS] = useState<Summary | null>(null);
  const [raw, setRaw] = useState<Raw[]>([]);
  const [outside, setOutside] = useState<Outside[]>([]);
  const [review, setReview] = useState<Review[]>([]);
  const [unseen, setUnseen] = useState<UnseenScore | null>(null);
  const [error, setError] = useState("");
  const [lang, setLang] = useState("");
  const [type, setType] = useState("");
  const [only, setOnly] = useState(true);
  const [show, setShow] = useState(PAGE);
  const [pairSet, setPairSet] = useState<SetName>("items");
  const [words, setWords] = useState("");
  const [tSet, setTSet] = useState<SetName>("items");
  const [tLang, setTLang] = useState("");
  const [tShow, setTShow] = useState<Show>("lost");
  const [tMore, setTMore] = useState(PAGE);
  const [judged, setJudged] = useState("");
  useEffect(() => {
    Promise.all([loadSummary().then(setS), loadOutside().then(setOutside), loadReview().then(setReview), loadUnseen().then(setUnseen)]).catch((e) => setError(problem(e)));
    Promise.all(LANGUAGES.map((l) => loadRaw(l.code))).then(setRaw, (e) => setError(problem(e)));
  }, []);
  const rows = useMemo(() => raw.filter((r) => !lang || r.lang === lang).flatMap((r) => distinctPairs(r[pairSet])
    .filter(({ t }) => (!type || t.type === type) && (!only || t.identical) && (!words || [t.from.toLowerCase(), t.to.toLowerCase()].sort().join("|") === words)).map((p) => ({ lang: r.lang, ...p }))), [raw, lang, type, only, pairSet, words]);
  const found = useMemo(() => raw.filter((r) => !tLang || r.lang === tLang).flatMap((r) => r[tSet].filter(SHOW[tShow][1]).map((i) => ({ lang: r.lang, i }))), [raw, tLang, tSet, tShow]);

  if (error) return <p role="alert" className="error">{error}. Run “npm run benchmark” to create the results.</p>;
  if (!s) return <p>Loading the saved results…</p>;
  const types = Object.keys(FACT_LABEL) as FactType[];
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  const pick = (l: string, t: string, o: { only?: boolean; set?: SetName; words?: string } = {}) => {
    setLang(l); setType(t); setOnly(o.only ?? true); setPairSet(o.set ?? "items"); setWords(o.words ?? ""); setShow(PAGE);
    go("pairs");
  };
  const list = (set: SetName, what: Show, l = "") => { setTSet(set); setTShow(what); setTLang(l); setTMore(PAGE); go("translations"); };
  const verdictCells = (set: SetName, l: Record<(typeof VERDICTS)[number], number> & { lang: string }) => VERDICTS.map((v) =>
    <td key={v}><Num n={l[v]} what={`${SHOW[v][0]}, ${language(l.lang)?.name}`} open={() => list(set, v, l.lang)} /></td>);
  const judge = (f: string) => { setJudged(f); go("judgements"); };
  const top = s.phrases[0], w = s.rewords, lab = s.labels, warn = s.warnings, plant = s.planted;
  const sum = (f: (r: Review) => number) => review.reduce((n, r) => n + f(r), 0);
  const read = sum((r) => r.read);
  const reset = <T,>(f: (v: T) => void) => (v: T) => { f(v); setShow(PAGE); };
  return (
    <>
      <section className="intro">
        <h1>What we measured</h1>
        <p>
          {s.instructions} made-up instructions, {s.languages.length} languages, one detail changed at a time, each pair counted once. Saved results
          from the same Firefox Translations models as the live test.
        </p>
      </section>
      <section className="figures">
        <p><b><Num n={s.identical} what="identical pairs" open={() => pick("", "")} /> of {s.pairs.toLocaleString("en")}</b> pairs of different instructions came out identical ({pct(s.identical, s.pairs)}).</p>
        {top && <p><b><Num n={top.identical} what="pairs lost" open={() => pick("", top.type, { words: `${top.a}|${top.b}` })} /> of {top.pairs}</b> were lost when “{top.a}” was swapped with “{top.b}” ({pct(top.identical, top.pairs)}).</p>}
        <p><b><Num n={s.backChecked.flagged} what="translations flagged" open={() => list("items", "back")} /> of {s.backChecked.checks}</b> translations were flagged because the English that came back did not match. <Num n={s.backChecked.flaggedNotLost} what="translations flagged with no identical pair" open={() => list("items", "backOnly")} /> of these had no identical pair. Some may be false alarms.</p>
      </section>

      <h2>Where details were lost</h2>
      <p>Identical pairs out of pairs tested. Select a cell to read the pairs behind it. A cell with no identical pair opens all its pairs.</p>
      <div className="scroll">
        <table className="matrix">
          <thead><tr><th>Detail</th>{s.languages.map((l) => <th key={l.lang}>{language(l.lang)?.name}</th>)}<th>All</th></tr></thead>
          <tbody>
            {types.map((t) => (
              <tr key={t}>
                <th scope="row">{FACT_LABEL[t]}</th>
                {s.languages.map((l) => {
                  const c = l.byType[t] ?? { pairs: 0, identical: 0 };
                  return <td key={l.lang}><button data-n={c.identical || c.pairs} className={c.identical ? "" : "none"} onClick={() => pick(l.lang, t, { only: c.identical > 0 })} style={{ "--heat": c.identical ? Math.min(1, 0.25 + (c.identical / c.pairs) * 6) : 0 } as React.CSSProperties} aria-label={`${language(l.lang)?.name}, ${FACT_LABEL[t]}: ${c.identical} of ${c.pairs} identical`}>{c.identical}<small>/{c.pairs}</small></button></td>;
                })}
                <td><button data-n={s.byType[t]?.identical || s.byType[t]?.pairs || 0} className="none" onClick={() => pick("", t, { only: !!s.byType[t]?.identical })} aria-label={`All languages, ${FACT_LABEL[t]}: ${s.byType[t]?.identical ?? 0} of ${s.byType[t]?.pairs ?? 0} identical`}><strong>{s.byType[t]?.identical ?? 0}</strong><small>/{s.byType[t]?.pairs ?? 0}</small></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Which words were confused</h2>
      <ul className="phrases">
        {s.phrases.map((p) => (
          <li key={p.type + p.a + p.b}>
            <span>“{p.a}” and “{p.b}”<small>{p.languages.map((l) => language(l)?.name).join(", ")}</small></span>
            <span className="track"><i style={{ width: `${(100 * p.identical) / p.pairs}%` }} /></span>
            <span><Num n={p.identical} what={`pairs with “${p.a}” and “${p.b}”`} open={() => pick("", p.type, { words: `${p.a}|${p.b}` })} /> of {p.pairs}</span>
          </li>
        ))}
      </ul>

      <h2>Independent model test</h2>
      <p>The matrix above uses Firefox Translations. These saved runs use the same English pairs in the paste-in checker.
        Open <a href="#any">Other translators</a> to rescore the responses.</p>
      {outside.map((o) => <BatchResult key={o.translator + o.lang} result={o}/>)}

      <h2>How far to trust the back-translation check</h2>
      <p>It works for {s.languages.filter((l) => language(l.lang)?.back).map((l) => language(l.lang)!.name).join(", ")} only. We found no reverse model for the other five languages that we could include.</p>
      <ul className="outcomes">
        {unseen && <li><b><Num n={unseen.falseAlarms} what="false alarms" open={() => judge("alarm")} /> of {unseen.same}</b> new sentences whose meaning came back intact were flagged. These are false alarms.</li>}
        {unseen && <li><b><Num n={unseen.caught} what="caught" open={() => judge("caught")} /> of {unseen.different}</b> new sentences whose meaning did change were flagged.</li>}
        <li><b>{plant.caught} of {plant.planted}</b> planted errors were flagged. This is a best case: we planted only the kinds of change that the rules already know.</li>
      </ul>
      {unseen && <>
        <p>The new sentences are {unseen.instructions} instructions written after the last change to the rules, giving {unseen.checks} translations.
          Whether the English that came back means the same was judged by {unseen.judge}, before seeing the flags. You can check it, because both sides are in English.
          It says nothing about errors that only show in the other language.</p>
        <p>{unseen.partly} of the {unseen.instructions} instructions had words that no rule covers, so a check of new text often ends as Partly checked.</p>
        <details id="judgements" open={!!judged} onToggle={(e) => { if (!e.currentTarget.open) setJudged(""); }}>
          <summary>{judged ? "Some" : "All"} of the {unseen.checks} judgements</summary>
          <div className="row"><label>Show<select value={judged} onChange={(e) => setJudged(e.target.value)}>
            <option value="">All</option><option value="alarm">False alarms</option><option value="caught">Changed and flagged</option><option value="missed">Changed and missed</option></select></label></div>
          <div className="scroll"><table>
            <thead><tr><th>Language</th><th>English</th><th>Came back as</th><th>Judged</th><th>Flagged</th></tr></thead>
            <tbody>{unseen.rows.filter((r) => !judged || judged === (r.same ? (r.flagged ? "alarm" : "") : r.flagged ? "caught" : "missed")).sort((a, b) => Number(a.same) - Number(b.same) || Number(!!b.flagged) - Number(!!a.flagged)).map((r) => (
              <tr key={r.lang + r.source}><td>{language(r.lang)?.name}</td><td>{r.source}</td><td>{r.back}</td>
                <td>{r.same ? "Same" : <b className="lost-text">Different</b>}{r.why && <small className="why">{r.why}</small>}</td>
                <td>{r.flagged ? "Yes" : "No"}{!!r.flagged === r.same && <small className="why">{r.same ? "False alarm" : "Missed"}</small>}</td></tr>))}</tbody>
          </table></div>
        </details>
      </>}

      <h2>Warnings and stop-if sentences</h2>
      <p>
        A separate set of {warn.instructions} sentences such as “Stop taking this medicine if you get a rash”. <Num n={warn.identical} what="identical pairs" open={() => pick("", "", { set: "warnings" })} /> of {warn.pairs} pairs
        were identical, and the back-translation check flagged <Num n={warn.backChecked.flagged} what="warnings flagged" open={() => list("warnings", "back")} /> of {warn.backChecked.checks} translations. In <Num n={warn.partial} what="warnings partly checked" open={() => list("warnings", "partial")} /> of {warn.checks},
        nothing was found but part of the sentence had no rule, so the verdict is Partly checked.
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>Language</th><th>Lost</th><th>Suspect</th><th>Partly checked</th><th>No loss found</th></tr></thead>
          <tbody>{warn.languages.map((l) => <tr key={l.lang}><td>{language(l.lang)?.name}</td>{verdictCells("warnings", l)}</tr>)}</tbody>
        </table>
      </div>

      <h2>Rewordings awaiting review</h2>
      <p>
        {w.needed} translations were marked Lost or Suspect. A wording that differs from its twins can still be a bad translation,
        so these counts are not counts of correct translations.
      </p>
      <ul className="outcomes">
        <li><b><Num n={w.confirmed} what="translations" open={() => list("items", "confirmed")} /></b> had a candidate with no difference flagged in the back-translation.</li>
        <li><b><Num n={w.unconfirmed} what="translations" open={() => list("items", "unconfirmed")} /></b> had a candidate without a meaning check. No reverse model was available.</li>
        <li><b><Num n={w.declined} what="translations" open={() => list("items", "declined")} /></b> got no wording. The tool declined.</li>
      </ul>
      <p>
        <strong>Read by a fluent reader: {read} of {sum((r) => r.listed)}.</strong>{" "}
        {read ? `${sum((r) => r.correct)} of those were judged correct.` : "So we cannot say how many are right. "}
        {" "}<a href="#review">Read one of these languages? Help check them.</a>
      </p>

      <h2>Label shorthand</h2>
      <p>
        A separate set of {lab.instructions} instructions is written the way labels often are, such as “Take 1 tab BID”.
        In <Num n={lab.leftInEnglish} what="translations with English in them" open={() => list("labels", "english")} /> of {lab.checks} translations, some English was left standing. Any instruction with shorthand is marked
        Suspect by rule, and a new wording always writes it out in full.
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>Language</th><th>Lost</th><th>Suspect</th><th>Partly checked</th><th>No loss found</th><th>English left in the translation</th></tr></thead>
          <tbody>{lab.languages.map((l) => <tr key={l.lang}><td>{language(l.lang)?.name}</td>{verdictCells("labels", l)}<td><Num n={l.leftInEnglish} what="translations with English in them" open={() => list("labels", "english", l.lang)} /> of {lab.instructions}</td></tr>)}</tbody>
        </table>
      </div>

      <h2>Verdicts by language</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Language</th><th>Lost</th><th>Suspect</th><th>Partly checked</th><th>No loss found</th><th>Back-translation check</th></tr></thead>
          <tbody>{s.languages.map((l) => <tr key={l.lang}><td>{language(l.lang)?.name}</td>{verdictCells("items", l)}<td>{language(l.lang)?.back ? "Yes" : "No model included"}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="hint">Languages without a back-translation model get fewer Suspect flags. That does not mean they do better.</p>

      <h2 id="translations">The translations</h2>
      <p>One entry for each instruction and language. Counts of translations on this page open here.</p>
      <div className="row">
        <label>Set<select value={tSet} onChange={(e) => { setTSet(e.target.value as SetName); setTMore(PAGE); }}>{Object.entries(SETS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Language<select value={tLang} onChange={(e) => { setTLang(e.target.value); setTMore(PAGE); }}><option value="">All</option>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
        <label>Show<select value={tShow} onChange={(e) => { setTShow(e.target.value as Show); setTMore(PAGE); }}>{Object.entries(SHOW).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <p aria-live="polite" className="t-count" data-n={found.length}>{found.length.toLocaleString("en")} {found.length === 1 ? "translation" : "translations"}</p>
      <ul className="pairs translations">
        {found.slice(0, tMore).map(({ lang: l, i }, n) => {
          const g = language(l)!, lost = i.twins.filter((t) => t.identical);
          return (
            <li key={n}>
              <small>{g.name}, {SHOW[i.verdict][0]}</small>
              <div><p>{i.source}</p><p lang={l} dir={g.dir}>{i.output}</p></div>
              <div>
                {i.back !== undefined && <p>Came back as: {i.back}</p>}
                {lost.length > 0 && <p className="why">Same translation as: {lost.map((t) => t.text).join(" / ")}</p>}
                {i.concerns.length > 0 && <p className="why">{i.concerns.map((c) => c.detail).join(". ")}.</p>}
                {i.unchecked.length > 0 && <p className="why">Not checked: {i.unchecked.join(", ")}</p>}
                {i.reword && <p className="why">{i.reword.text ? <>New wording: {i.reword.text} <span lang={l} dir={g.dir}>{i.reword.output}</span></> : `No wording offered after ${i.reword.tried} tries.`}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {found.length > tMore && <button onClick={() => setTMore(tMore + PAGE)}>Show more translations</button>}

      <h2 id="pairs">The sentence pairs</h2>
      <div className="row">
        <label>Set<select value={pairSet} onChange={(e) => reset(setPairSet)(e.target.value as SetName)}>{Object.entries(SETS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Language<select value={lang} onChange={(e) => reset(setLang)(e.target.value)}><option value="">All</option>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
        <label>Detail<select value={type} onChange={(e) => reset(setType)(e.target.value)}><option value="">All</option>{types.map((t) => <option key={t} value={t}>{FACT_LABEL[t]}</option>)}</select></label>
        <label className="tick"><input type="checkbox" checked={only} onChange={(e) => reset(setOnly)(e.target.checked)} /> Only identical</label>
        {words && <button onClick={() => reset(setWords)("")}>Only “{words.replace("|", "” and “")}” ✕</button>}
        <a href="results/pairs.csv" download>Download all pairs (CSV)</a>
      </div>
      <p aria-live="polite" className="p-count" data-n={rows.length}>{rows.length.toLocaleString("en")} {rows.length === 1 ? "pair" : "pairs"}</p>
      <ul className="pairs twins">
        {rows.slice(0, show).map(({ lang: l, source, output, t }, i) => {
          const g = language(l)!;
          return (
            <li key={i} className={t.identical ? "same" : ""}>
              <small>{g.name}, {FACT_LABEL[t.type].toLowerCase()}{t.identical ? ", identical" : ""}</small>
              <div><p>{source}</p><p lang={l} dir={g.dir}>{output}</p></div>
              <div><p>{t.text}</p><p lang={l} dir={g.dir}>{t.output}</p></div>
            </li>
          );
        })}
      </ul>
      {rows.length > show && <button onClick={() => setShow(show + PAGE)}>Show more</button>}

      <h2>How to read this</h2>
      <ul className="notes">
        <li>Identical translations prove that a detail was lost. They do not show which version is wrong.</li>
        <li>Different translations do not prove that either is right. Some wordings that passed may still be wrong.</li>
        <li>A back-translation can disagree because the reverse model is wrong, and can agree when a word has two meanings.</li>
        <li>The rate depends on the sentences we generated. It is not an estimate for real prescriptions.</li>
        <li>Results apply only to the models and settings used in each run.</li>
        <li>No patient data was used, and no clinician has reviewed these results.</li>
      </ul>
      <p>Reproduce it with <code>npm run benchmark</code>. It overwrites the files behind this page.</p>
    </>
  );
}
