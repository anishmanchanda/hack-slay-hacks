import { useEffect, useRef, useState } from "react";
import type { Result, Rewording } from "../core/check.ts";
import { LANGUAGES, language } from "../core/languages.ts";
import { EXAMPLES, loadRaw, MODEL_MB, savedResult } from "./data.ts";
import { ask, type Progress } from "./engine-client.ts";
import { Badge, Facts, headline, problem, Proof, TwinTable } from "./parts.tsx";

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

  async function example(i: number) {
    const e = EXAMPLES[i], mine = ++run.current;
    setText(e.text); setLang(e.lang); clear(); setBusy(null);
    try {
      const item = (await loadRaw(e.lang)).items.find((x) => x.source === e.text);
      if (item && mine === run.current) setShown({ result: savedResult(item), lang: e.lang, live: false });
    } catch (err) { if (mine === run.current) setError(problem(err)); }
  }
  useEffect(() => { void example(0); }, []);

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
        {EXAMPLES.map((e, i) => <button key={e.text} type="button" onClick={() => void example(i)} aria-pressed={text === e.text && lang === e.lang}>{e.label}</button>)}
      </div>

      <div role="status" className="status">
        {busy && <Bar progress={progress} what={busy === "check" ? "Checking" : "Trying new wordings"} />}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {shown && !(busy === "check") && (
        <section className={`result ${stale ? "stale" : ""}`} ref={resultRef} aria-label="Result">
          <ResultView shown={shown} />
          {shown.result.verdict !== "clear" && shown.result.twins.length > 0 && (
            <div className="reword">
              {!rewording && <button className="primary" onClick={() => void reword()} disabled={!!busy}>{busy === "reword" ? "Trying…" : "Reword and retest"}</button>}
              {!rewording && <p className="hint">Tries simpler wordings of the same instruction, live, and offers one only if it passes every test.</p>}
              {rewording && <RewordView r={rewording} lang={shown.lang} onUse={(t) => void check(t, shown.lang)} />}
            </div>
          )}
        </section>
      )}
    </>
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
        <p>The rules found no dose, frequency, duration, timing, limit, negation or body side in this text. That is not a sign that it is safe.</p>
        <Facts parsed={r.parsed} />
      </>
    );
  }
  const lost = r.twins.filter((t) => t.identical);
  return (
    <>
      <p className="meta"><Badge v={r.verdict} /> <span>{live ? `Live result, ${(ms! / 1000).toFixed(1)} s` : "Saved benchmark result. Press “Check live” to run it here."}</span></p>
      <h2>{headline(r, lang)}</h2>
      {(lost.length ? lost : r.twins.slice(0, 1)).map((t) => <Proof key={t.text} result={r} twin={t} lang={lang} />)}
      {r.concerns.length > 0 && (
        <div className="concerns">
          <h3>{lost.length ? "Also worth a look" : "Why this is suspect"}</h3>
          <ul>{r.concerns.map((c) => <li key={c.detail}>{c.detail}.</li>)}</ul>
        </div>
      )}
      {r.back && <p className="back"><strong>Translated back into English:</strong> {r.back}</p>}
      {!lang?.back && <p className="back">No {lang?.name}-to-English model is included, so there is no back-translation check here.</p>}
      <h3>What was checked</h3>
      <Facts parsed={r.parsed} />
      <details>
        <summary>All {r.twins.length} changes tried</summary>
        <TwinTable twins={r.twins} lang={lang} />
      </details>
    </>
  );
}

function RewordView({ r, lang: code, onUse }: { r: Rewording; lang: string; onUse: (t: string) => void }) {
  const lang = language(code);
  const [copied, setCopied] = useState(false);
  return (
    <div aria-live="polite">
      {r.found ? (
        <>
          <h3>This wording passed</h3>
          <blockquote>
            <p>{r.found.text}</p>
            <p lang={code} dir={lang?.dir}>{r.found.output}</p>
          </blockquote>
          <p>
            All {r.found.twins.length} changed versions now translate differently, and the numbers are still there.
            {r.found.back !== undefined && <> Translated back: “{r.found.back}”</>} This is not proof that the translation is correct. Have a qualified person read it.
          </p>
          <p className="actions">
            <button onClick={() => { navigator.clipboard?.writeText(r.found!.text).then(() => setCopied(true), () => {}); }}>{copied ? "Copied" : "Copy wording"}</button>
            <button onClick={() => onUse(r.found!.text)}>Check this wording</button>
          </p>
        </>
      ) : (
        <>
          <h3>No safe wording found</h3>
          <p>All {r.attempts.length} wordings we tried failed. Do not use this translation. Ask a pharmacist or a qualified translator.</p>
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
