import { useEffect, useMemo, useState } from "react";
import { FACT_LABEL, type FactType } from "../core/facts.ts";
import { LANGUAGES, language } from "../core/languages.ts";
import type { Raw, Summary } from "../core/summary.ts";
import { loadRaw, loadSummary } from "./data.ts";
import { problem } from "./parts.tsx";

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : "–");
const PAGE = 25;

export function Evidence() {
  const [s, setS] = useState<Summary | null>(null);
  const [raw, setRaw] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [lang, setLang] = useState("");
  const [type, setType] = useState("");
  const [only, setOnly] = useState(true);
  const [show, setShow] = useState(PAGE);
  useEffect(() => {
    loadSummary().then(setS, (e) => setError(problem(e)));
    Promise.all(LANGUAGES.map((l) => loadRaw(l.code))).then(setRaw, (e) => setError(problem(e)));
  }, []);
  const rows = useMemo(() => raw.filter((r) => !lang || r.lang === lang).flatMap((r) => r.items.flatMap((i) =>
    i.twins.filter((t) => (!type || t.type === type) && (!only || t.identical)).map((t) => ({ lang: r.lang, source: i.source, output: i.output, t })))), [raw, lang, type, only]);

  if (error) return <p role="alert" className="error">{error}. Run “npm run benchmark” to create the results.</p>;
  if (!s) return <p>Loading the saved results…</p>;
  const types = Object.keys(FACT_LABEL) as FactType[];
  const pick = (l: string, t: string) => {
    setLang(l); setType(t); setOnly(true); setShow(PAGE);
    document.getElementById("pairs")?.scrollIntoView({ behavior: "smooth" });
  };
  const top = s.phrases[0];
  const reset = <T,>(f: (v: T) => void) => (v: T) => { f(v); setShow(PAGE); };
  return (
    <>
      <section className="intro">
        <h1>What we measured</h1>
        <p>
          {s.instructions} made-up instructions, {s.languages.length} languages, one detail changed at a time. Saved results
          from a benchmark run with the same code and models as the live test.
        </p>
      </section>
      <section className="figures">
        <p><b>{s.identical} of {s.pairs.toLocaleString("en")}</b> pairs of different instructions came out identical ({pct(s.identical, s.pairs)}).</p>
        {top && <p><b>{top.identical} of {top.pairs}</b> were lost when “{top.a}” was swapped with “{top.b}” ({pct(top.identical, top.pairs)}).</p>}
        <p><b>{s.lostReworded} of {s.lost}</b> instructions with a lost detail got a new wording that passed the retest.</p>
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

      <h2>Verdicts by language</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Language</th><th>Lost</th><th>Suspect</th><th>No loss found</th><th>Back-translation check</th></tr></thead>
          <tbody>{s.languages.map((l) => <tr key={l.lang}><td>{language(l.lang)?.name}</td><td>{l.lost}</td><td>{l.suspect}</td><td>{l.clear}</td><td>{language(l.lang)?.back ? "Yes" : "No model included"}</td></tr>)}</tbody>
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
        <li>Different translations do not prove that either is right. Some that passed may still be wrong.</li>
        <li>The rate depends on the sentences we generated. It is not an estimate for real prescriptions.</li>
        <li>Results apply only to the Firefox Translations models used here, not to other translators.</li>
        <li>No patient data was used, and no clinician or fluent reader has reviewed these results.</li>
      </ul>
      <p>Reproduce it with <code>npm run benchmark</code>. It overwrites the files behind this page.</p>
    </>
  );
}
