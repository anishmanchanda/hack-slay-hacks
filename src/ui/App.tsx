import { useEffect, useState } from "react";
import { AnyTranslator } from "./AnyTranslator.tsx";
import { Evidence } from "./Evidence.tsx";
import { Review } from "./Review.tsx";
import { Test } from "./Test.tsx";

const TABS = [["test", "Test"], ["any", "Other translators"], ["evidence", "Evidence"]] as const;
type Tab = (typeof TABS)[number][0] | "review";
const fromHash = (): Tab => location.hash === "#review" ? "review" : TABS.find(([id]) => `#${id}` === location.hash)?.[0] ?? "test";

export function App() {
  const [tab, setTab] = useState<Tab>(fromHash);
  useEffect(() => {
    const on = () => { setTab(fromHash()); scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#test"><span aria-hidden="true">=</span> Lost Dose</a>
          <nav aria-label="Main">
            {TABS.map(([id, label]) => (
              <a key={id} href={`#${id}`} aria-current={tab === id ? "page" : undefined}>{label}</a>
            ))}
          </nav>
        </div>
      </header>
      <main className="wrap">
        {/* Kept in the page so a result survives a visit to another tab. */}
        <div hidden={tab !== "test"}><Test /></div>
        <div hidden={tab !== "any"}><AnyTranslator /></div>
        {tab === "evidence" && <Evidence />}
        {tab === "review" && <Review />}
      </main>
      <footer className="wrap">
        <p>
          Lost Dose can prove that a detail was lost. It cannot certify a translation. Ask a pharmacist or a qualified
          translator before anyone relies on one. All sample instructions are made up.
        </p>
      </footer>
    </>
  );
}
