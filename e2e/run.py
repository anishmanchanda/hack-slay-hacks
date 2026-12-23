"""Browser tests against a running server. Usage: python e2e/run.py saved|live|refusal|shots http://127.0.0.1:PORT/"""
import json, os, sys, urllib.request
from browser import Browser

name, base = sys.argv[1:3]


def has(b, *texts, seconds=20):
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
    has(b, "Each change we tried gave a different translation", "That does not show that either one is right")

    b.click("Other translators")
    b.click("Fill in a sample")
    has(b, "4 of 4 lines")
    b.click("Compare")
    has(b, "come out the same in Bengali", "Wordings to try next")
    b.fill("Paste the translations", "only one line")
    b.click("Compare")
    has(b, "Expected 4 lines")

    b.click("Evidence")
    has(b, f"{summary['identical']} of {summary['pairs']:,}", f"{summary['lostReworded']} of {summary['lost']}", f"{summary['identical']} pairs")
    b.js("(document.querySelector('.matrix button').click(), true)")
    b.wait("document.querySelectorAll('.pairs li').length > 0 && document.querySelectorAll('.pairs li:not(.same)').length === 0")

    b.view.resize(390, 800)
    for tab in ("test", "any", "evidence"):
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
    has(b, "This wording passed", "once every 2 days", "not proof that the translation is correct", seconds=60)
    b.click("Check this wording")
    has(b, "No loss found", seconds=60)
    b.fill("Instruction in English", "Take 1 tab BID prn.")
    b.click("Check live")
    has(b, "No detail here that Lost Dose can test", "not a sign that it is safe", "Not checked", seconds=60)
    lacks(b, "No loss found")
    clean(b)


def refusal():
    """Switches model, and declines when no wording passes."""
    b = Browser()
    b.open(base)
    b.click("Weekly teaspoon, Chinese")
    has(b, "come out the same in Chinese")
    b.click("Reword and retest")
    has(b, "No safe wording found", "Ask a pharmacist", seconds=110)
    lacks(b, "This wording passed")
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
    has(b, "This wording passed", seconds=60)
    b.shot(path("2-reworded.png"))
    b.click("Weekly teaspoon, Chinese")
    has(b, "come out the same in Chinese")
    b.click("Reword and retest")
    has(b, "No safe wording found", seconds=110)
    b.shot(path("3-declined.png"))
    b.click("Other translators")
    b.click("Fill in a sample")
    has(b, "4 of 4 lines")
    b.click("Compare")
    has(b, "come out the same in Bengali")
    b.shot(path("4-any-translator.png"))
    b.click("Evidence")
    has(b, "Which words were confused", "30 pairs")
    b.shot(path("5-evidence.png"))
    b.view.resize(390, 800)
    b.js("(location.hash = 'test', true)")
    b.click("Every other day")
    has(b, "come out the same in Vietnamese")
    b.shot(path("6-phone.png"))


{"saved": saved, "live": live, "refusal": refusal, "shots": shots}[name]()
print(f"{name}: ok", flush=True)
os._exit(0)  # Qt WebEngine in single-process mode can hang while shutting down
