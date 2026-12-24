import { useEffect, useRef, useState } from "react";
import { inTrouble, type Result, type Rewording } from "../core/check.ts";
import { noteFor } from "../core/note.ts";
import { LANGUAGES, language } from "../core/languages.ts";
import { EXAMPLES, loadRaw, MODEL_MB, savedItem, savedResult } from "./data.ts";
import { ask, type Progress } from "./engine-client.ts";
import { Badge, Facts, headline, NotChecked, problem, Proof, RoundTrip, TwinTable } from "./parts.tsx";

interface Shown { result: Result; lang: string; live: boolean; ms?: number }

export function Test() {
  const [text, setText] = useState(EXAMPLES[0].text);
  const [lang, setLang] = useState(EXAMPLES[0].lang);
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState<"check" | "reword" | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState("");
  const [rewording, setRewording] = useState<Rewording | null>(null);
  const run = useRef(0);
  const resultRef = useRef<HTMLElement>(null);

  const clear = () => { setError(""); setRewording(null); setProgress(null); };

  function example(i: number) {
    setText(EXAMPLES[i].text); setLang(EXAMPLES[i].lang); clear(); setBusy(null);
    void showSaved(i);
  }
  async function showSaved(i: number) {
    const e = EXAMPLES[i], mine = ++run.current;
    try {
      const item = savedItem(await loadRaw(e.lang), e.text);
      if (item && mine === run.current) setShown({ result: savedResult(item), lang: e.lang, live: false });
    } catch (err) { if (mine === run.current) setError(problem(err)); }
  }
  // The fields already hold the first example. Setting them again here could wipe out early typing.
  useEffect(() => { void showSaved(0); }, []);

  async function check(source = text, code = lang) {
    const mine = ++run.current;
    clear(); setBusy("check"); setText(source);
    try {
      const started = performance.now();
      const { result } = await ask({ op: "check", lang: code, text: source.trim() }, "checked", (p) => mine === run.current && setProgress(p));
      if (mine !== run.current) return;
      setShown({ result, lang: code, live: true, ms: performance.now() - started });
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    } catch (e) {
      if (mine === run.current) setError(`${problem(e)}. The saved examples and the other tabs still work.`);
    } finally { if (mine === run.current) { setBusy(null); setProgress(null); } }
  }

  async function reword() {
    if (!shown) return;
    const mine = ++run.current;
    clear(); setBusy("reword");
    try {
      const { rewording: r } = await ask({ op: "reword", lang: shown.lang, result: shown.result }, "reworded", (p) => mine === run.current && setProgress(p));
      if (mine === run.current) setRewording(r);
    } catch (e) {
      if (mine === run.current) setError(`${problem(e)}. Rewording needs the live translation engine.`);
    } finally { if (mine === run.current) { setBusy(null); setProgress(null); } }
  }

  const stale = shown && (shown.result.source !== text.trim() || shown.lang !== lang);
  return (
    <>
      <section className="intro">
        <h1>Did the translation keep the dose?</h1>
        <p>
          Lost Dose changes one detail in a medicine instruction and translates both versions. If the two translations are
          identical, the detail is gone. You can see that without reading the language.
        </p>
      </section>

      <form className="ask" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !busy) void check(); }}>
        <label className="grow">Instruction in English
          <textarea rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <label>Translate to
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.name} ({l.own})</option>)}
          </select>
        </label>
        <button className="primary" disabled={!text.trim() || !!busy}>{busy === "check" ? "Checking…" : "Check live"}</button>
        <p className="hint">Runs in this browser, so your text stays on this device. The first {language(lang)!.name} check loads a {MODEL_MB[lang]} MB model.</p>
      </form>
      <div className="examples"><span>Try:</span>
        {EXAMPLES.map((e, i) => <button key={e.text} type="button" onClick={() => example(i)} aria-pressed={text === e.text && lang === e.lang}>{e.label}</button>)}
      </div>

      <div role="status" className="status">
        {busy && <Bar progress={progress} what={busy === "check" ? "Checking" : "Trying new wordings"} />}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {shown && !(busy === "check") && (
        <section className={`result ${stale ? "stale" : ""}`} ref={resultRef} aria-label="Result">
          <ResultView shown={shown} />
          {inTrouble(shown.result.verdict) && shown.result.twins.length > 0 && (
            <div className="reword">
              {!rewording && <button className="primary" onClick={() => void reword()} disabled={!!busy}>{busy === "reword" ? "Trying…" : "Reword and retest"}</button>}
              {!rewording && <p className="hint">Tests new wording against its twins and looks for missing numbers. The number check skips one and half.{" "}
                {language(shown.lang)?.back ? "A reverse model also checks for changes the rules can spot." : "This language has no reverse model. Meaning is unchecked."} A qualified reader must review any candidate.</p>}
              {rewording && <RewordView r={rewording} lang={shown.lang} unchecked={shown.result.parsed.unchecked} onUse={(t) => void check(t, shown.lang)} />}
            </div>
          )}
          {shown.result.twins.length > 0 && <Note text={noteFor(shown.result, language(shown.lang), rewording)} />}
        </section>
      )}
      <section className="use">
        <h2>Where this fits</h2>
        <p>For staff who hand out written instructions and use machine translation when no interpreter is there: a clinic
          nurse, a community pharmacist, a carer.</p>
        <ol>
          <li><b>Before printing or sending,</b> check each English sentence on its own.</li>
          <li><b>Lost or Suspect:</b> do not use the translation. Try the new wording, or stop here if none is offered.</li>
          <li><b>In every case,</b> copy the note and send it to an interpreter, a bilingual colleague or a pharmacist. They decide.</li>
        </ol>
        <p className="hint">This is our proposal. No clinic, pharmacist or carer has tried it yet.</p>
      </section>
    </>
  );
}

function Note({ text }: { text: string }) {
  const [copied, setCopied] = useState("");
  return (
    <details className="note">
      <summary>Note for the person who checks it</summary>
      <pre>{text}</pre>
      <button onClick={() => { navigator.clipboard?.writeText(text).then(() => setCopied(text), () => {}); }}>{copied === text ? "Copied" : "Copy note"}</button>
    </details>
  );
}

function Bar({ progress, what }: { progress: Progress | null; what: string }) {
  const loading = !progress || progress.kind === "loading";
  const f = !progress ? 0 : progress.kind === "loading" ? progress.fraction : progress.done / progress.total;
  return (
    <div className="bar">
      <span>{loading ? `Loading the translation model: ${Math.round(f * 100)}%` : `${what}: ${progress.done} of ${progress.total}`}</span>
      <progress value={f} max={1} />
    </div>
  );
}

function ResultView({ shown: { result: r, lang: code, live, ms } }: { shown: Shown }) {
  const lang = language(code);
  if (!r.twins.length) {
    return (
      <>
        <h2>No detail here that Lost Dose can test</h2>
        <p>The rules found no dose, frequency, duration, timing, limit, negation, body side or warning in this text. That is not a sign that it is safe.</p>
        <Facts parsed={r.parsed} />
      </>
    );
  }
  const lost = r.twins.filter((t) => t.identical);
  const trip = <RoundTrip source={r.source} back={r.back} different={r.concerns.some((c) => c.kind === "back")} lang={lang} />;
  const worries = r.concerns.length > 0 && (
    <div className="concerns">
      <h3>{lost.length ? "Also worth a look" : "Why this is suspect"}</h3>
      <ul>{r.concerns.map((c) => <li key={c.detail}>{c.detail}.</li>)}</ul>
    </div>
  );
  return (
    <>
      <p className="meta"><Badge v={r.verdict} /> <span>{live ? `Live result, ${(ms! / 1000).toFixed(1)} s` : "Saved benchmark result. Press “Check live” to run it here."}</span></p>
      <h2>{headline(r, lang)}</h2>
      {r.verdict === "partial" && <NotChecked parsed={r.parsed} />}
      {!lost.length && trip}
      {!lost.length && worries}
      {(lost.length ? lost : r.twins.slice(0, 1)).map((t) => <Proof key={t.text} result={r} twin={t} lang={lang} />)}
      {lost.length > 0 && trip}
      {lost.length > 0 && worries}
      <h3>What was checked</h3>
      <Facts parsed={r.parsed} brief={r.verdict === "partial"} />
      <details>
        <summary>{r.twins.length === 1 ? "The one change tried" : `All ${r.twins.length} changes tried`}</summary>
        <TwinTable twins={r.twins} lang={lang} />
      </details>
    </>
  );
}

function RewordView({ r, lang: code, unchecked, onUse }: { r: Rewording; lang: string; unchecked: string[]; onUse: (t: string) => void }) {
  const lang = language(code);
  const [copied, setCopied] = useState(false);
  return (
    <div aria-live="polite">
      {r.found ? (
        <>
          <h3>{r.found.confirmed ? "Candidate for review · no change flagged on return" : "Candidate for review · the translations differ"}</h3>
          <blockquote>
            <p>{r.found.text}</p>
            <p lang={code} dir={lang?.dir}>{r.found.output}</p>
          </blockquote>
          <p>
            {r.found.twins.length === 1 ? "The changed version differs" : `All ${r.found.twins.length} changed versions differ`} from this translation. The number check raised no flags.
            {" "}This is not proof that the translation is correct. Have a qualified person read it.
          </p>
          {unchecked.length > 0 && <p className="unchecked"><strong>Still not checked:</strong> {unchecked.map((u) => `“${u}”`).join(", ")}.</p>}
          <RoundTrip source={r.found.text} back={r.found.back} different={false} lang={lang} />
          <p className="actions">
            <button onClick={() => { navigator.clipboard?.writeText(r.found!.text).then(() => setCopied(true), () => {}); }}>{copied ? "Copied" : "Copy English for review"}</button>
            <button onClick={() => onUse(r.found!.text)}>Check this wording</button>
          </p>
        </>
      ) : (
        <>
          <h3>No candidate found</h3>
          <p>{r.attempts.length ? `All ${r.attempts.length} wordings we tried failed.` : "There is no other wording to try."} Do not use this translation. Ask a pharmacist or a qualified translator.</p>
        </>
      )}
      {r.attempts.some((a) => a.rejected) && (
        <details open={!r.found}>
          <summary>{r.attempts.filter((a) => a.rejected).length} rejected</summary>
          <ul className="attempts">{r.attempts.filter((a) => a.rejected).map((a) => <li key={a.text}><b>{a.text}</b><span lang={code} dir={lang?.dir}>{a.output}</span><em>{a.rejected}</em></li>)}</ul>
        </details>
      )}
    </div>
  );
}
