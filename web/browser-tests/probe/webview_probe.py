"""Run one probe inside a real WebView2 window, the desktop app's browser engine.

The same probes as probe.mjs (prelude.js plus one probe body), but in pywebview's
window on this machine's GPU rather than headless Chromium with a software GPU, so
rendering, colour, encoding and speed can be compared with what the exe shows. It
serves web/ with Vite and opens a page in the window. It is not the desktop shell:
no bridge route and no native dialog is exercised. See ../README.md, "Ad-hoc probes".

From the repository root, with the desktop shell's venv (it has pywebview):

    python\\shell\\.venv\\Scripts\\python.exe web\\browser-tests\\probe\\webview_probe.py <probe.js>
        [--page /browser-tests/flame-analysis.html] [--query lang=fr] [--ready <expression>]
        [--size 1500x1040] [--out <folder>] [--timeout 420]

Set PROBE_WEB to another checkout's web/ folder to run the probe against that code.
"""
import argparse
import base64
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

import webview

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.abspath(os.environ.get("PROBE_WEB") or os.path.join(HERE, "..", ".."))
REPO = os.path.dirname(WEB)
BOARD_PAGE = "/browser-tests/flame-analysis.html"

parser = argparse.ArgumentParser(description="Run a probe file in a WebView2 window.")
parser.add_argument("probe", help="probe file: the body of an async function")
parser.add_argument("--page", default=BOARD_PAGE, help="page under web/ to open")
parser.add_argument("--query", default="", help="query string for the page, without '?'")
parser.add_argument("--ready", default=None, help="JavaScript expression that is true once the page has loaded")
parser.add_argument("--size", default="1500x1040", help="window size, WxH")
parser.add_argument("--out", default=os.path.join(REPO, "review", "probes"), help="folder for files the probe returns")
parser.add_argument("--timeout", type=float, default=420, help="seconds for the page and the probe")
args = parser.parse_args()
width, height = (int(v) for v in args.size.lower().split("x"))
ready = args.ready or ("!!window.workspace && document.readyState === 'complete'" if args.page == BOARD_PAGE
                       else "document.readyState === 'complete'")
repo_fs = "/@fs" + ("" if REPO.startswith("/") else "/") + REPO.replace("\\", "/") + "/"


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


port = free_port()
server = subprocess.Popen(
    ["node", "node_modules/vite/bin/vite.js", "--port", str(port), "--strictPort", "--host", "127.0.0.1",
     "--logLevel", "error"],
    cwd=WEB, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
result = {}
try:
    url = "http://127.0.0.1:{}/".format(port)
    for _ in range(300):
        try:
            urllib.request.urlopen(url, timeout=1).close()
            break
        except OSError:
            time.sleep(0.1)
    else:
        raise RuntimeError("the dev server did not start")
    page = url + args.page.lstrip("/") + ("?" + args.query if args.query else "")
    window = webview.create_window("Probe (closes by itself)", page, width=width, height=height)
    body = ("const REPO_FS = " + json.dumps(repo_fs) + ";\n" + read(os.path.join(HERE, "prelude.js"))
            + "\n" + read(args.probe))
    script = (
        "window.__probe = null; (async () => { " + body + "\n })()"
        ".then((r) => { window.__probe = JSON.stringify({ ok: r, agent: navigator.userAgent }); })"
        ".catch((e) => { window.__probe = JSON.stringify({ error: String((e && e.stack) || e), agent: navigator.userAgent }); }); true"
    )

    def run():
        try:
            deadline = time.time() + args.timeout
            while time.time() < deadline:
                if window.evaluate_js(ready):
                    break
                time.sleep(0.2)
            else:
                result["error"] = "the page did not load: " + ready
                return
            window.evaluate_js(script)
            while time.time() < deadline:
                value = window.evaluate_js("window.__probe")
                if value:
                    result.update(json.loads(value))
                    return
                time.sleep(0.25)
            result["error"] = "the probe did not finish in {} s".format(args.timeout)
        except Exception as exc:  # noqa: BLE001 - report whatever the window says
            result["error"] = "{}: {}".format(type(exc).__name__, exc)
        finally:
            window.destroy()

    webview.start(run)
finally:
    # The dev server is a tree (node and its workers): end all of it.
    if sys.platform == "win32":
        subprocess.run(["taskkill", "/PID", str(server.pid), "/T", "/F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        server.kill()

ok = result.get("ok")
files = ok.pop("__files", None) if isinstance(ok, dict) else None
if files:
    os.makedirs(args.out, exist_ok=True)
    for name, data in files.items():
        path = os.path.join(args.out, "webview-" + name)
        with open(path, "wb") as fh:
            fh.write(base64.b64decode(data))
        print("saved: " + path)
print(json.dumps(result, indent=1, ensure_ascii=True))
sys.exit(1 if "error" in result else 0)
