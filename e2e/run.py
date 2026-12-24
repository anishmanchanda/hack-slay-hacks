"""Browser tests against a running server. Usage: python e2e/run.py saved|live|refusal|shots http://127.0.0.1:PORT/"""
import json, os, sys, urllib.request
from browser import Browser

name, base = sys.argv[1:3]


def has(b, *texts, seconds=60):
    for t in texts:
        b.wait(f"document.querySelector('main')?.innerText.includes({json.dumps(t)})", seconds)


def lacks(b, text):
    assert text not in b.text(), f"should not show: {text}"


def clean(b):
    assert not b.page.errors, b.page.errors
    outside = b.js("performance.getEntriesByType('resource').map((r) => r.name).filter((n) => !n.startsWith(location.origin) && !n.startsWith('data:') && !n.startsWith('blob:'))")
    assert outside == [], f"requests left this computer: {outside}"


def saved():
    """Everything that works without the translation engine."""
    summary = json.load(urllib.request.urlopen(base + "results/summary.json"))
    b = Browser()
    b.open(base)
    has(b, "Saved benchmark result", "come out the same in Vietnamese", "The translations are identical")
    b.click("Daily maximum, Spanish")
    has(b, "Each change we tried gave a different translation", "That does not show that either one is right", "You wrote", "Compare them yourself too")
    b.click("Twice a week, Chinese")
    has(b, "These do not match", next(i["back"] for i in json.load(urllib.request.urlopen(base + "results/zh.json"))["items"] if i["source"] == "Take one tablet twice a week without food."))
    b.click("Label shorthand, Spanish")
    has(b, "This shorthand may not survive in Spanish")
    b.click("Teaspoon, Hindi")
    has(b, "Nothing here checks the meaning")

    b.click("Swallow whole, Chinese")
    has(b, "Suspect", "平板电脑", "“Tablet” may have been misread in Chinese")
    b.click("Call your doctor, Hindi")
    has(b, "Partly checked", "part of this was not checked", "lasts", "Where this fits")
    lacks(b, "Reword and retest")
    b.click("Note for the person who checks it")
    has(b, "Not tested: \"lasts\"")

    b.click("Other translators")
    b.click("Fill in a sample")
    has(b, "4 of 4 lines")
    b.click("Compare")
    has(b, "come out the same in Bengali", "Wordings to try next")
    b.fill("Paste the translations", "only one line")
    b.click("Compare")
    has(b, "Expected 4 lines")

    outside = json.load(urllib.request.urlopen(base + "results/outside.json"))
    q = next(x for x in outside if x["translator"].startswith("Qwen3-"))
    b.click("Test the full benchmark")
    b.click("Load Qwen responses")
    has(b, f"{len(q['outputs'])} of {len(q['outputs'])} lines")
    b.click("Score benchmark")
    has(b, f"{q['identical']} of {q['pairs']} pairs collided", f"{q['noHan']} of {len(q['outputs'])} responses")
    b.click("Inspect")
    has(b, q["examples"][0]["a"], q["examples"][0]["output"])
    b.click("Evidence")
    has(b, q["translator"])
    has(b, f"{summary['identical']} of {summary['pairs']:,}", f"{summary['backChecked']['flagged']} of {summary['backChecked']['checks']}", "Read by a fluent reader", f"{summary['identical']} pairs")
    unseen = json.load(urllib.request.urlopen(base + "results/unseen.json"))
    has(b, f"{unseen['falseAlarms']} of {unseen['same']}", f"{unseen['caught']} of {unseen['different']}", f"{summary['planted']['caught']} of {summary['planted']['planted']}")
    b.js("(document.querySelector('.matrix button').click(), true)")
    b.wait("document.querySelectorAll('.twins li').length > 0 && document.querySelectorAll('.twins li:not(.same)').length === 0")

    # Every count on the page opens exactly that many sentences.
    wrong = b.js("""(async () => {
      const tick = () => new Promise((r) => setTimeout(r, 0)), out = []; let n = 0;
      for (const x of document.querySelectorAll('button[data-n]')) {
        const name = x.getAttribute('aria-label'), want = Number(x.dataset.n), judged = /^\\d+ (false alarms|caught)/.test(name);
        x.click(); await tick(); await tick(); n++;
        const got = judged ? [document.querySelectorAll('#judgements tbody tr').length]
          : [document.querySelector('.p-count').dataset.n, document.querySelector('.t-count').dataset.n].map(Number);
        if (!got.includes(want)) out.push(name + ' opened ' + got);
      }
      window.drill = JSON.stringify([n, out]);
    })(), true""")
    b.wait("window.drill")
    tried, wrong = json.loads(b.js("window.drill"))
    assert tried > 150 and wrong == [], (tried, wrong[:5])

    b.js("(location.hash = 'review', true)")
    has(b, "Do you read one of these languages?", "0 of ")
    b.click("Same meaning")
    has(b, "1 of ", "1 of 1 correct, so those were false alarms", "Download the sheet")
    b.click("Same meaning")  # pressing it again takes the answer back
    b.wait("!document.querySelector('main').innerText.includes('Download the sheet')")

    b.view.resize(390, 800)
    for tab in ("test", "any", "evidence", "review"):
        b.js(f"(location.hash = '{tab}', true)")
        b.pause(400)
        wide = b.js("document.documentElement.scrollWidth - innerWidth")
        assert wide <= 0, f"#{tab} is {wide}px too wide on a phone"
    clean(b)


def live():
    """The real model, in the browser: check, reword, check the new wording, then odd input."""
    b = Browser()
    b.open(base)
    has(b, "Saved benchmark result")
    b.click("Check live")
    has(b, "Live result", "come out the same in Vietnamese", seconds=90)
    b.click("Reword and retest")
    has(b, "Candidate for review · the translations differ", "once every 2 days", "Nothing here checks the meaning", "not proof that the translation is correct", seconds=60)
    b.click("Check this wording")
    has(b, "No loss found", seconds=60)
    b.fill("Instruction in English", "Dispense as directed.")
    b.click("Check live")
    has(b, "No detail here that Lost Dose can test", "not a sign that it is safe", "Not checked", seconds=60)
    lacks(b, "No loss found")
    b.fill("Instruction in English", "Take 1-2 tabs q4h prn.")
    b.click("Check live")
    has(b, "“q4h” ", "Suspect", seconds=60)
    b.click("Reword and retest")
    has(b, "Take 1 to 2 tablets every 4 hours as needed.", seconds=60)
    clean(b)


def refusal():
    """Switches model, declines when no wording passes, and shows a wording that the reverse model confirms."""
    b = Browser()
    b.open(base)
    b.fill("Instruction in English", "Give 5 ml twice a day after food.")
    b.fill("Translate to", "zh")
    b.click("Check live")
    has(b, "Live result", "Suspect", "5 ml of food", "after food” did not come back", seconds=110)
    b.click("5 ml without food, Chinese")
    has(b, "every 6 hours without food", "These do not match", "5 ml of food")
    b.click("Reword and retest")
    has(b, "No candidate found", "Ask a pharmacist", seconds=110)
    lacks(b, "Candidate for review")
    b.click("Twice a week, Chinese")
    b.click("Reword and retest")
    has(b, "Candidate for review · no change flagged on return", "The rules see no difference", seconds=110)
    lacks(b, "服用1片不含食物。 每周做两次。")
    b.click("Swallow whole, Chinese")
    b.click("Reword and retest")
    has(b, "Swallow the pill whole.", "Candidate for review", seconds=110)
    # Puffs from an inhaler that become cream puffs must never be offered, even though they come back as "puffs".
    b.fill("Instruction in English", "Take 1-2 puffs only when you need it.")
    b.click("Check live")
    has(b, "Live result", "泡芙", "“Puff” may have been misread in Chinese", seconds=110)
    b.click("Reword and retest")
    has(b, "No candidate found", seconds=110)
    clean(b)


def shots():
    """Writes docs/screenshots."""
    out = os.path.join(os.path.dirname(__file__), "..", "docs", "screenshots")
    os.makedirs(out, exist_ok=True)
    path = lambda n: os.path.join(out, n)
    b = Browser()
    b.open(base)
    b.click("Check live")
    has(b, "Live result", seconds=90)
    b.shot(path("1-lost.png"))
    b.click("Reword and retest")
    has(b, "Candidate for review · the translations differ", seconds=60)
    b.shot(path("2-reworded.png"))
    b.click("5 ml without food, Chinese")
    has(b, "These do not match")
    b.click("Reword and retest")
    has(b, "No candidate found", seconds=110)
    b.shot(path("3-declined.png"))
    b.click("Other translators")
    b.click("Fill in a sample")
    has(b, "4 of 4 lines")
    b.click("Compare")
    has(b, "come out the same in Bengali")
    b.shot(path("4-any-translator.png"))
    b.click("Evidence")
    has(b, "Which words were confused")
    b.shot(path("5-evidence.png"))
    b.js("(location.hash = 'test', true)")
    b.click("Twice a week, Chinese")
    has(b, "These do not match")
    b.shot(path("7-back-translation.png"))
    b.click("Swallow whole, Chinese")
    b.click("Reword and retest")
    has(b, "Swallow the pill whole.", seconds=110)
    b.shot(path("8-tablet.png"))
    b.click("Skin patch, Chinese")
    b.click("Reword and retest")
    has(b, "“Patch” may have been misread in Chinese", "Use at most 2 skin patches a week.", seconds=110)
    b.shot(path("11-patch.png"))
    b.click("Call your doctor, Hindi")
    has(b, "Partly checked")
    b.shot(path("9-partly-checked.png"))
    b.js("(location.hash = 'review', true)")
    b.wait("document.querySelectorAll('.pairs li').length > 0")
    b.view.resize(b.view.width(), 900)
    b.shot(path("10-review.png"), full=False)
    b.js("(location.hash = 'test', true)")
    b.view.resize(390, 800)
    b.click("Every other day")
    has(b, "come out the same in Vietnamese")
    b.shot(path("6-phone.png"))


{"saved": saved, "live": live, "refusal": refusal, "shots": shots}[name]()
print(f"{name}: ok", flush=True)
os._exit(0)  # Qt WebEngine in single-process mode can hang while shutting down
