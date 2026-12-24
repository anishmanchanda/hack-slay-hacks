import { useEffect, useState } from "react";
import { LANGUAGES, language } from "../core/languages.ts";
import { KINDS, reviewRows, tally, toCsv, type Kind, type ReviewRow } from "../core/outside.ts";
import { EXAMPLES, loadRaw } from "./data.ts";
import { problem } from "./parts.tsx";

const ABOUT: Record<Kind, string> = {
  flagged: "Flagged by the back-translation check",
  "first page": "Example on the first page",
  rewording: "New wording that the tool offered",
};
type Answers = Record<string, "yes" | "no" | undefined>;
const key = (r: ReviewRow) => `${r.english}\n${r.translation}`;
const saved = (code: string): Answers => { try { return JSON.parse(localStorage.getItem(`review-${code}`) ?? "{}"); } catch { return {}; } };

/** A page to send to somebody who reads the language. Answers stay in their browser until they download the sheet. */
export function Review() {
  const [code, setCode] = useState("es");
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [answers, setAnswers] = useState<Answers>({});
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setRows([]); setError(""); setAnswers(saved(code));
    loadRaw(code).then((raw) => { if (live) setRows(reviewRows(raw, EXAMPLES.filter((e) => e.lang === code).map((e) => e.text))); }, (e) => setError(problem(e)));
    return () => { live = false; };
  }, [code]);
  const answer = (r: ReviewRow, a: "yes" | "no") => {
    const next = { ...answers, [key(r)]: answers[key(r)] === a ? undefined : a };
    setAnswers(next);
    try { localStorage.setItem(`review-${code}`, JSON.stringify(next)); } catch { /* private window: the answers last until the page closes */ }
  };
  const filled = rows.map((r) => ({ ...r, correct: answers[key(r)] ?? "" }));
  const counts = tally(code, filled), read = counts.reduce((n, c) => n + c.read, 0), lang = language(code)!;
  const csv = `data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${toCsv([["kind", "english", "translation", "correct", "note"], ...filled.map((r) => [r.kind, r.english, r.translation, r.correct, r.note])])}`)}`;
  return (
    <>
      <section className="intro">
        <h1>Do you read one of these languages?</h1>
        <p>For each line, say whether the translation gives the same instruction as the English. Answer as many as you like. Nothing is sent anywhere.</p>
      </section>
      <div className="row">
        <label>Language<select value={code} onChange={(e) => setCode(e.target.value)}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} ({l.own})</option>)}</select></label>
        <span className="hint" role="status">{read} of {rows.length} answered</span>
        {read > 0 && <a href={csv} download={`${code}.csv`}>Download the sheet</a>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {read > 0 && (
        <ul className="outcomes">
          {counts.filter((c) => c.read).map((c) => <li key={c.kind}>{ABOUT[c.kind]}: <b>{c.correct} of {c.read}</b> correct{c.kind === "flagged" && ", so those were false alarms"}.</li>)}
        </ul>
      )}
      {KINDS.map((k) => {
        const own = filled.filter((r) => r.kind === k);
        return own.length > 0 && (
          <section key={k}>
            <h2>{ABOUT[k]}</h2>
            <ul className="pairs">
              {own.map((r) => (
                <li key={key(r)}>
                  <div><p>{r.english}</p><p lang={code} dir={lang.dir}>{r.translation}</p></div>
                  <div className="row" role="group" aria-label={`Is this right? ${r.english}`}>
                    <button aria-pressed={r.correct === "yes"} onClick={() => answer(r, "yes")}>Same meaning</button>
                    <button aria-pressed={r.correct === "no"} onClick={() => answer(r, "no")}>Not the same</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="hint">To add your answers to the published counts, put the sheet in data/review and run “npm run review”.</p>
    </>
  );
}
