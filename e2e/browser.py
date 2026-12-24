"""A real Chromium (Qt WebEngine) driven from Python. Runs in one process, so it also works in locked-down sandboxes."""
import json, os, time

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
os.environ.setdefault("QTWEBENGINE_DISABLE_SANDBOX", "1")
os.environ.setdefault("QTWEBENGINE_CHROMIUM_FLAGS", "--single-process --in-process-gpu --disable-gpu --force-prefers-reduced-motion")

from PyQt6.QtCore import QEventLoop, QTimer, QUrl
from PyQt6.QtWebEngineCore import QWebEnginePage
from PyQt6.QtWebEngineWidgets import QWebEngineView
from PyQt6.QtWidgets import QApplication

app = QApplication(["e2e"])


class Page(QWebEnginePage):
    errors: list[str] = []

    def javaScriptConsoleMessage(self, level, message, line, source):
        if level == QWebEnginePage.JavaScriptConsoleMessageLevel.ErrorMessageLevel:
            self.errors.append(f"{message} ({source}:{line})")


class Browser:
    def __init__(self, width=1200, height=900):
        self.view = QWebEngineView()
        self.page = Page(self.view)
        self.view.setPage(self.page)
        self.view.resize(width, height)
        self.view.show()

    def pause(self, ms):
        loop = QEventLoop()
        QTimer.singleShot(ms, loop.quit)
        loop.exec()

    def open(self, url):
        loop, ok = QEventLoop(), []
        slot = lambda r: (ok.append(r), loop.quit())
        self.page.loadFinished.connect(slot)
        self.view.load(QUrl(url))
        QTimer.singleShot(20000, loop.quit)
        loop.exec()
        self.page.loadFinished.disconnect(slot)
        assert ok and ok[0], f"{url} did not load"

    def js(self, code):
        """Evaluates an expression and returns its JSON value."""
        # Chromium runs in this one process, so loading a 100 MB model on a busy machine can hold up a reply.
        loop, out, started = QEventLoop(), [], time.time()
        self.page.runJavaScript(f"JSON.stringify((() => ({code}))() ?? null)", lambda r: (out.append(r), loop.quit()))
        QTimer.singleShot(60000, loop.quit)
        loop.exec()
        if time.time() - started > 5:
            print(f"slow reply: {time.time() - started:.1f} s for {code[:80]}", flush=True)
        assert out and out[0], f"script failed: {code}"
        return json.loads(out[0])

    def wait(self, code, seconds=20):
        end = time.time() + seconds
        while time.time() < end:
            value = self.js(code)
            if value:
                return value
            self.pause(100)
        raise AssertionError(f"timed out after {seconds} s: {code}\npage: {self.text()[:1500]}")

    def text(self):
        return self.js("document.querySelector('main')?.innerText ?? ''")

    def click(self, label):
        """Clicks the visible link, button or summary whose text starts with the label."""
        found = """[...document.querySelectorAll('a,button,summary')].find(
            (e) => e.offsetParent && !e.disabled && e.innerText.trim().startsWith(%s))""" % json.dumps(label)
        self.wait(f"!!{found}")
        self.js(f"({found}.click(), true)")
        self.pause(50)

    def fill(self, label, value):
        """Types into the visible field whose label starts with the text, the way React expects."""
        self.wait("[...document.querySelectorAll('label')].some((x) => x.offsetParent && x.innerText.startsWith(%s))" % json.dumps(label))
        self.js("""(() => {
            const l = [...document.querySelectorAll('label')].find((x) => x.offsetParent && x.innerText.startsWith(%s));
            const e = l.querySelector('textarea,select');
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, %s);
            e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
            return true; })()""" % (json.dumps(label), json.dumps(value)))
        self.pause(50)

    def shot(self, path, full=True):
        if full:
            size = self.view.size()
            self.view.resize(size.width(), min(6000, int(self.js("document.documentElement.scrollHeight")) + 1))
            self.pause(400)
            self.view.grab().save(path)
            self.view.resize(size)
            self.pause(150)
        else:
            self.pause(300)
            self.view.grab().save(path)
