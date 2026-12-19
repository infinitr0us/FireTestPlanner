// Ad-hoc probe: serve web/ with Vite, open one page in headless Chromium and evaluate a
// probe file (the body of an async function, with prelude.js in scope) in that page.
// Prints the probe's return value; see ../README.md, "Ad-hoc probes".
//
//   node browser-tests/probe/probe.mjs <probe.js> [--page /browser-tests/flame-analysis.html]
//     [--query "lang=fr"] [--ready "<expression>"] [--size 1440x1000] [--shot name.png]
//     [--out <folder>] [--gl swiftshader|disabled|hardware] [--timeout 180000]
import { spawn, spawnSync } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '../..');
const repo = resolve(web, '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : fallback; };
const probeFile = args[0] && !args[0].startsWith('--') ? resolve(args[0]) : undefined;
if (!probeFile) {
  console.log('usage: node browser-tests/probe/probe.mjs <probe.js> [--page ...] [--query ...] [--ready ...] [--size WxH] [--shot name.png] [--out folder] [--gl ...] [--timeout ms]');
  process.exit(2);
}
const BOARD_PAGE = '/browser-tests/flame-analysis.html';
const page = opt('page', BOARD_PAGE);
const query = opt('query', '');
// When the page counts as loaded: the board page publishes its workspace on window.
const ready = opt('ready', page === BOARD_PAGE ? '!!window.workspace && document.readyState === "complete"' : 'document.readyState === "complete"');
const [width, height] = opt('size', '1440x1000').split('x').map(Number);
const out = resolve(opt('out', join(repo, 'review', 'probes')));
const shot = opt('shot', '');
const TIMEOUT = Number(opt('timeout', '180000'));
// How the browser draws WebGL: SwiftShader, a software GPU (as the regression suite and
// CI do); no GPU at all; or hardware, which lets Chromium use a GPU when it can. The
// desktop app's engine is webview_probe.py.
const GL = { swiftshader: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'], disabled: ['--disable-gpu'], hardware: [] };
const gl = GL[opt('gl', 'swiftshader')];
if (!gl) throw new Error('--gl must be swiftshader, disabled or hardware');
// The page reaches the repository's fixtures through Vite's /@fs/ prefix (vite.config.ts
// allows the parent folder).
const repoFs = '/@fs' + (repo.startsWith('/') ? '' : '/') + repo.replace(/\\/g, '/') + '/';

const candidates = [
  process.env.BROWSER_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
].filter(Boolean);
let executable;
for (const candidate of candidates) {
  try { await access(candidate); executable = candidate; break; } catch {}
}
if (!executable) throw new Error('Set BROWSER_BIN to a Chromium, Chrome or Edge executable.');

// Vite resolves `?url` imports of fixtures against the working directory.
process.chdir(web);
const server = await createServer({ root: web, logLevel: 'error', server: { host: '127.0.0.1', port: 0, open: false } });
await server.listen();
const origin = 'http://127.0.0.1:' + server.httpServer.address().port;

const profileBase = join(repo, 'review');
await mkdir(profileBase, { recursive: true });
const profile = await mkdtemp(join(profileBase, 'fireplan-probe-'));
const browser = spawn(executable, [
  '--headless=new', '--no-first-run', '--no-default-browser-check', ...gl,
  '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
], { windowsHide: true, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let exitCode = 0;
const logs = [];
let evaluateRef, sendRef;
try {
  let portFile;
  for (let i = 0; i < 400 && !portFile; i++) { try { portFile = await readFile(join(profile, 'DevToolsActivePort'), 'utf8'); } catch { await sleep(50); } }
  if (!portFile) throw new Error('the browser did not start');
  const [port, path] = portFile.trim().split(/\r?\n/);
  const socket = new WebSocket('ws://127.0.0.1:' + port + path);
  await new Promise((opened, failed) => {
    const timer = setTimeout(() => failed(new Error('no DevTools connection')), Math.min(TIMEOUT, 30000));
    socket.addEventListener('open', () => { clearTimeout(timer); opened(); }, { once: true });
    socket.addEventListener('close', () => { clearTimeout(timer); failed(new Error('the DevTools connection closed')); }, { once: true });
  });
  let id = 0, sessionId;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); if (m.error) p.reject(new Error(JSON.stringify(m.error))); else p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.type.toUpperCase() + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(m.params.entry.level)) logs.push('LOG ' + m.params.entry.level + ': ' + m.params.entry.text);
  });
  const send = (method, params = {}, session = sessionId) => new Promise((resolveCall, reject) => {
    const n = ++id;
    pending.set(n, { resolve: resolveCall, reject });
    socket.send(JSON.stringify({ id: n, method, params, ...(session ? { sessionId: session } : {}) }));
    setTimeout(() => { if (pending.delete(n)) reject(new Error('DevTools timeout: ' + method)); }, TIMEOUT);
  });
  sendRef = send;
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
  ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }, null));
  await send('Runtime.enable'); await send('Page.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  evaluateRef = evaluate;
  await send('Page.navigate', { url: origin + page + (query ? '?' + query : '') });
  const started = Date.now();
  while (!(await evaluate(ready))) { if (Date.now() - started > TIMEOUT) throw new Error('the page did not load: ' + ready); await sleep(100); }
  const prelude = await readFile(join(here, 'prelude.js'), 'utf8');
  const body = await readFile(probeFile, 'utf8');
  const result = await evaluate(`(async () => { const REPO_FS = ${JSON.stringify(repoFs)};\n${prelude}\n${body}\n })()`);
  if (result && typeof result === 'object' && result.__files) {
    await mkdir(out, { recursive: true });
    for (const [name, base64] of Object.entries(result.__files)) {
      await writeFile(join(out, name), Buffer.from(base64, 'base64'));
      console.log('saved: ' + join(out, name));
    }
    delete result.__files;
  }
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 1));
  if (shot) {
    await mkdir(out, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(out, shot), Buffer.from(data, 'base64'));
    console.log('screenshot: ' + join(out, shot));
  }
  if (logs.length) console.log('--- page log ---\n' + [...new Set(logs)].slice(0, 30).join('\n'));
} catch (error) {
  console.log('PROBE FAILED: ' + (error.stack ?? error));
  try { console.log('page text: ' + await evaluateRef('document.body.innerText.slice(0, 600)')); } catch (e) { console.log('no page text: ' + e.message); }
  if (logs.length) console.log('--- page log ---\n' + [...new Set(logs)].slice(0, 30).join('\n'));
  exitCode = 1;
} finally {
  // Ask the browser to close itself, then make sure: killing only the launcher leaves
  // the browser and its software-GPU process running (and spinning) on Windows.
  const exited = new Promise((r) => browser.once('exit', r));
  try { await Promise.race([sendRef?.('Browser.close', {}, null), sleep(3000)]); } catch {}
  await Promise.race([exited, sleep(3000)]);
  if (browser.exitCode === null && browser.pid) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(browser.pid), '/T', '/F'], { stdio: 'ignore' });
    else browser.kill('SIGKILL');
  }
  await server.close();
  await sleep(300);
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
}
process.exit(exitCode);
