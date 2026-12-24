import { BatchResult } from "./Batch.tsx";
import { useEffect, useMemo, useState } from "react";
import { FACT_LABEL, type FactType } from "../core/facts.ts";
import { LANGUAGES, language } from "../core/languages.ts";
import { distinctPairs, type Raw, type Summary } from "../core/summary.ts";
import type { Outside, Review } from "../core/outside.ts";
import type { UnseenScore } from "../core/unseen.ts";
import { loadOutside, loadRaw, loadReview, loadSummary, loadUnseen } from "./data.ts";
import { problem } from "./parts.tsx";

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "–");
const PAGE = 25;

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
  useEffect(() => {
    Promise.all([loadSummary().then(setS), loadOutside().then(setOutside), loadReview().then(setReview), loadUnseen().then(setUnseen)]).catch((e) => setError(problem(e)));
    Promise.all(LANGUAGES.map((l) => loadRaw(l.code))).then(setRaw, (e) => setError(problem(e)));
  }, []);
  const rows = useMemo(() => raw.filter((r) => !lang || r.lang === lang).flatMap((r) => distinctPairs(r.items)
    .filter(({ t }) => (!type || t.type === type) && (!only || t.identical)).map((p) => ({ lang: r.lang, ...p }))), [raw, lang, type, only]);

  if (error) return <p role="alert" className="error">{error}. Run “npm run benchmark” to create the results.</p>;
  if (!s) return <p>Loading the saved results…</p>;
  const types = Object.keys(FACT_LABEL) as FactType[];
  const pick = (l: string, t: string) => {
    setLang(l); setType(t); setOnly(true); setShow(PAGE);
    document.getElementById("pairs")?.scrollIntoView({ behavior: "smooth" });
  };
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
        <p><b>{s.identical} of {s.pairs.toLocaleString("en")}</b> pairs of different instructions came out identical ({pct(s.identical, s.pairs)}).</p>
        {top && <p><b>{top.identical} of {top.pairs}</b> were lost when “{top.a}” was swapped with “{top.b}” ({pct(top.identical, top.pairs)}).</p>}
        <p><b>{s.backChecked.flagged} of {s.backChecked.checks}</b> translations were flagged because the English that came back did not match. {s.backChecked.flaggedNotLost} of these had no identical pair. Some may be false alarms.</p>
      </section>

      <h2>Where details were lost</h2>
      <p>Identical pairs out of pairs tested. Select a cell to read them.</p>
      <div className="scroll">
        <table className="matrix">
          <thead><tr><th>Detail</th>{s.languages.map((l) => <th key={l.lang}>{language(l.lang)?.name}</th>)}<th>All</th></tr></thead>
          <tbody>
            {types.map((t) => (
              <tr key={t}>
                <th scope="row">{FACT_LABEL[t]}</th>
                {s.languages.map((l) => {
                  const c = l.byType[t] ?? { pairs: 0, identical: 0 };
                  return <td key={l.lang}>{c.identical
                    ? <button onClick={() => pick(l.lang, t)} style={{ "--heat": Math.min(1, 0.25 + (c.identical / c.pairs) * 6) } as React.CSSProperties} aria-label={`${language(l.lang)?.name}, ${FACT_LABEL[t]}: ${c.identical} of ${c.pairs} identical`}>{c.identical}<small>/{c.pairs}</small></button>
                    : <span>0<small>/{c.pairs}</small></span>}</td>;
                })}
                <td><strong>{s.byType[t]?.identical ?? 0}</strong><small>/{s.byType[t]?.pairs ?? 0}</small></td>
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
            <span>{p.identical} of {p.pairs}</span>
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
        {unseen && <li><b>{unseen.falseAlarms} of {unseen.same}</b> false alarms on new sentences whose meaning came back intact.</li>}
        {unseen && <li><b>{unseen.caught} of {unseen.different}</b> new sentences whose meaning did change were flagged.</li>}
        <li><b>{plant.caught} of {plant.planted}</b> planted errors were flagged. We gave it the translation of the changed version in place of the right one.</li>
      </ul>
      {unseen && <>
        <p>The new sentences are {unseen.instructions} instructions written after the last change to the rules, giving {unseen.checks} translations.
          Whether the English that came back means the same was judged by {unseen.judge}, before seeing the flags. You can check it, because both sides are in English.
          It says nothing about errors that only show in the other language. The planted errors are the kinds the rules know, so that rate is a best case.</p>
        <details>
          <summary>All {unseen.checks} judgements</summary>
          <div className="scroll"><table>
            <thead><tr><th>Language</th><th>English</th><th>Came back as</th><th>Judged</th><th>Flagged</th></tr></thead>
            <tbody>{[...unseen.rows].sort((a, b) => Number(a.same) - Number(b.same) || Number(!!b.flagged) - Number(!!a.flagged)).map((r) => (
              <tr key={r.lang + r.source}><td>{language(r.lang)?.name}</td><td>{r.source}</td><td>{r.back}</td>
                <td>{r.same ? "Same" : <b className="lost-text">Different</b>}{r.why && <small className="why">{r.why}</small>}</td>
                <td>{r.flagged ? "Yes" : "No"}{!!r.flagged === r.same && <small className="why">{r.same ? "False alarm" : "Missed"}</small>}</td></tr>))}</tbody>
          </table></div>
        </details>
      </>}

      <h2>Warnings and stop-if sentences</h2>
      <p>
        A separate set of {warn.instructions} sentences such as “Stop taking this medicine if you get a rash”. {warn.identical} of {warn.pairs} pairs
        were identical, and the back-translation check flagged {warn.backChecked.flagged} of {warn.backChecked.checks} translations. In {warn.partial} of {warn.checks},
        nothing was found but part of the sentence had no rule, so the verdict is Partly checked.
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>Language</th><th>Lost</th><th>Suspect</th><th>Partly checked</th><th>No loss found</th></tr></thead>
          <tbody>{warn.languages.map((l) => <tr key={l.lang}><td>{language(l.lang)?.name}</td><td>{l.lost}</td><td>{l.suspect}</td><td>{l.partial}</td><td>{l.clear}</td></tr>)}</tbody>
        </table>
      </div>

      <h2>Rewordings awaiting review</h2>
      <p>
        {w.needed} translations were marked Lost or Suspect. A wording that differs from its twins can still be a bad translation,
        so these counts are not counts of correct translations.
      </p>
      <ul className="outcomes">
        <li><b>{w.confirmed}</b> had a candidate with no difference flagged in the back-translation.</li>
        <li><b>{w.unconfirmed}</b> had a candidate without a meaning check. No reverse model was available.</li>
        <li><b>{w.declined}</b> got no wording. The tool declined.</li>
      </ul>
      <p>
        <strong>Read by a fluent reader: {read} of {sum((r) => r.listed)}.</strong>{" "}
        {read ? `${sum((r) => r.correct)} of those were judged correct.` : "So we cannot say how many are right. "}
        {" "}<a href="#review">Read one of these languages? Help check them.</a>
      </p>

      <h2>Label shorthand</h2>
      <p>
        A separate set of {lab.instructions} instructions is written the way labels often are, such as “Take 1 tab BID”.
        In {lab.leftInEnglish} of {lab.checks} translations, some English was left standing. Any instruction with shorthand is marked
        Suspect by rule, and a new wording always writes it out in full.
      </p>
      <div className="scroll">
        <table>
          <thead><tr><th>Language</th><th>Lost</th><th>Suspect</th><th>Partly checked</th><th>No loss found</th><th>English left in the translation</th></tr></thead>
          <tbody>{lab.languages.map((l) => <tr key={l.lang}><td>{language(l.lang)?.name}</td><td>{l.lost}</td><td>{l.suspect}</td><td>{l.partial}</td><td>{l.clear}</td><td>{l.leftInEnglish} of {lab.instructions}</td></tr>)}</tbody>
        </table>
      </div>

      <h2>Verdicts by language</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Language</th><th>Lost</th><th>Suspect</th><th>Partly checked</th><th>No loss found</th><th>Back-translation check</th></tr></thead>
          <tbody>{s.languages.map((l) => <tr key={l.lang}><td>{language(l.lang)?.name}</td><td>{l.lost}</td><td>{l.suspect}</td><td>{l.partial}</td><td>{l.clear}</td><td>{language(l.lang)?.back ? "Yes" : "No model included"}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="hint">Languages without a back-translation model get fewer Suspect flags. That does not mean they do better.</p>

      <h2 id="pairs">The sentence pairs</h2>
      <div className="row">
        <label>Language<select value={lang} onChange={(e) => reset(setLang)(e.target.value)}><option value="">All</option>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
        <label>Detail<select value={type} onChange={(e) => reset(setType)(e.target.value)}><option value="">All</option>{types.map((t) => <option key={t} value={t}>{FACT_LABEL[t]}</option>)}</select></label>
        <label className="tick"><input type="checkbox" checked={only} onChange={(e) => reset(setOnly)(e.target.checked)} /> Only identical</label>
        <a href="results/pairs.csv" download>Download all pairs (CSV)</a>
      </div>
      <p aria-live="polite">{rows.length.toLocaleString("en")} {rows.length === 1 ? "pair" : "pairs"}</p>
      <ul className="pairs">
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
