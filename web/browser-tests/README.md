# Browser regression checks

From `web/`, run `npm run test:browser`. It builds the single-file app, starts a
local Vite server on an available port, and runs a temporary headless Chromium
profile with software WebGL. No additional automation package is required; the
runner uses Node's built-in WebSocket and Chromium's DevTools protocol.

Chrome and Edge are detected in their usual Windows locations; Chrome on macOS
and common Linux Chromium locations are also checked. Set `BROWSER_BIN` to an
executable path if needed. Node 22.12 or later is required. The browser must be
allowed to launch renderer/GPU subprocesses.

## Waits, output and scope

- **Default wait:** 15 s for every wait and DevTools call (`BROWSER_TEST_TIMEOUT_MS`,
  default `15000`).
- **Longer waits:** the flame analysis board load and checks wait at least 60 s,
  and MP4 video export waits at least 120 s (each uses `max(BROWSER_TEST_TIMEOUT_MS, ...)`).
- **CI setting:** GitHub Actions runs on Windows with `BROWSER_TEST_TIMEOUT_MS=90000`
  because software WebGL runs on few cores.
- **Partial run:** set `BROWSER_TEST_PHASE=a11y` to run only the accessibility suite
  (`accessibility.mjs`).
- **Reports and screenshots:** set `BROWSER_TEST_OUTPUT` to a JSON file path (for
  example under the ignored `review/` directory) to save the report and every PNG
  screenshot captured during the run in that same folder. The temporary browser
  profile is removed after the run; download fallbacks during accessibility checks
  land in `review/accessibility-downloads/`.
- **Manual inspection:** run `npm run dev -- --host 127.0.0.1` and open
  `/browser-tests/visual-consistency.html?interactive=1` to leave the three-frame
  `room_corner` FDS results fixture open after its checks.

## Pages and phases (`run.mjs`)

| Page | Phases and checks |
|---|---|
| `/browser-tests/instruments17.html` | Velocity probe opening-normal alignment, undo, distant-opening disable state and mapped gas unit readout. |
| `/browser-tests/hrr.html` | HRR curve inspector, drawing, remove/undo/redo, save/reload persistence and FDS ramp import preview. |
| `/browser-tests/visual-consistency.html?interactive=1` | Form-key guards, detached-host theme access, glyphs, `room_corner` FDS results playback (temperature, probes, overlap picking, cutaways, stepping, cancellation, looping, scale checks, transport keys) and `thermocouple-view` readouts in EN and FR. |
| `/browser-tests/flame-analysis.html` (`?check=1`, plain, `?lang=fr`) | Flame analysis board checks on `fixtures/flame-analysis/` (E1/E2, playback, stepping, drawer, full-res zoom, WebCodecs MP4 video export, PNG export, layout checks in English and French at 1280 × 720). |
| `/dist/index.html` (built single-file editor) | Example flame playback; FDS device export; inspector editing; lens choice (A8303sc and A700); camera roll and burner flame height; as-built camera survey; `ft-in` editing and drawing; laptop left-rail layout (1280 × 720); format 1.7 instrument palette, fields, undo and focus after rebuild; test data sources (`logger-export.xlsx`, `room-test_devc.csv`), mapping, instrument plots, dangling warnings, planned curves and curves from test data; HRR curve editor (`t²`, table) and fire clock; Next test browser download and adoption; French interface at 1280 × 720 and preference persistence. |
| `accessibility.mjs` (`/dist/index.html`, `visual-consistency.html?interactive=1`, `flame-analysis.html`) | `axe-core` WCAG 2.1 A/AA scans (no rule exclusions; fails on serious or critical violations) across Example EN/FR, FDS menu, every object inspector, HRR curve table, Export/Import FDS, Drawing, FDS results empty/loaded, `instruments17`, test data sources/mapping and flame analysis empty/loaded/export; plus keyboard navigation, live regions, `forced-colors` and `prefers-reduced-motion`. |

## Ad-hoc probes (`probe/`)

To look at one behaviour without writing a regression first (while reviewing or
debugging), write a *probe*: the body of an async function that runs in a page and
returns what it found (anything JSON can hold). From `web/`:

```
node browser-tests/probe/probe.mjs browser-tests/probe/examples/board-summary.js
```

`probe.mjs` serves `web/` with Vite on a free port, opens the page in headless
Chromium (WebGL on SwiftShader, the software GPU the regression suite and CI use;
`--gl hardware` lets Chromium use a hardware GPU when it can, `--gl disabled` none), waits
until the page has loaded, evaluates `prelude.js` and the probe, prints the result
and the page's errors and warnings, and closes the browser and the server. Options:

| Option | Default |
|---|---|
| `--page` | `/browser-tests/flame-analysis.html`; any page Vite serves from `web/` |
| `--query` | none (for example `lang=fr`) |
| `--ready` | an expression that is true once the page has loaded; on the board page it also waits for `window.workspace` |
| `--size` | `1440x1000` |
| `--shot` | none; a file name for a screenshot after the probe |
| `--out` | `review/probes/` at the repository root (ignored by git) |
| `--timeout` | `180000` ms for the page and each DevTools call |

`prelude.js` gives every probe `sleep`, `waitFor`, `$`, `$$`, `toBase64` and
`REPO_FS` (the repository root as a `/@fs/` URL, so a probe can fetch any fixture). On
the board page it also gives `workspace`, `FIXTURE`, `boardReady()` and
`mkSource(base, hooks)`, an analysis source over a served folder whose hooks can
rename, rewrite or fail single files, so a probe can vary the synthetic test without
copying it. A probe that returns `{ __files: { 'name.png': base64 } }` has those files
saved in the output folder.

`webview_probe.py` runs the same probe in a WebView2 window, the desktop app's
engine, which draws on this machine's GPU. Run it from the repository root in
Command Prompt or PowerShell with the desktop shell's venv:
`python\shell\.venv\Scripts\python.exe web\browser-tests\probe\webview_probe.py <probe.js>`.
It takes `--page`, `--query`, `--ready`, `--size` (default `1500x1040`) and `--out`,
and `--timeout` in seconds (default 420, one budget for the page and the probe); it
has no `--shot` or `--gl`, and prefixes saved files with `webview-`. Set `PROBE_WEB`
to another checkout's `web/` to compare two versions. If the page stops responding,
the window can wait past the timeout: close it to end the run. Check findings about
rendering, colour, video encoding or speed in WebView2 before calling them defects of
the exe, since the headless default draws in software. Neither harness exercises the
shell's bridge routes or native dialogs.

Probes are for looking; once a probe shows a behaviour that should hold, turn it into
a check in `run.mjs` or a unit test. Keep probe files for a review with that review
under `review/`; only reusable examples belong in `probe/examples/`. From Git Bash,
set `MSYS_NO_PATHCONV=1` before passing an argument that starts with `/` (such as
`--page`), or Git Bash rewrites it as a Windows path.

## Outside this harness

This harness does not run inside the desktop WebView2 runtime, does not open native
OS file dialogs and does not contact external services. Verify desktop packaging
with `build.bat` (`--selftest`) and the native close prompt with
`python/shell/check_close_prompt.py`, and run `npm test` in `web/` for Node-based
unit regressions.
