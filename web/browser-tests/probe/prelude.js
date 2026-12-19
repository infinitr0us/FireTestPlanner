// Helpers in scope for every probe; the harness runs this inside the page, after
// defining REPO_FS (the repository root as a Vite /@fs/ URL ending in '/').
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (test, label, timeout = 60000) => {
  const start = performance.now();
  while (!(await test())) {
    if (performance.now() - start > timeout) throw new Error('timed out: ' + label);
    await sleep(50);
  }
};
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
// A file as base64, for returning in { __files: { 'name.png': base64 } }: the harness
// saves each one in its output folder.
const toBase64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

// Flame analysis board page (/browser-tests/flame-analysis.html) only.
const workspace = window.workspace;
const FIXTURE = REPO_FS + 'fixtures/flame-analysis/';
// An analysis source over a served folder, with hooks to vary it without touching the
// files: map(path) -> another path; text(path, text) -> text (JSON and CSV only);
// fail(path) -> an Error to throw, or undefined.
const mkSource = (base = FIXTURE, hooks = {}) => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const fetchBlob = async (path) => {
    const failure = hooks.fail?.(path);
    if (failure) throw failure;
    const real = hooks.map?.(path) ?? path;
    const response = await fetch(base + real);
    if (!response.ok) throw new Error('Missing file: ' + path + ' (HTTP ' + response.status + ')');
    let blob = await response.blob();
    if (hooks.text && /\.(json|csv)$/.test(path)) {
      const replaced = hooks.text(path, dec.decode(await blob.arrayBuffer()));
      blob = new Blob([enc.encode(replaced)]);
    }
    return blob;
  };
  return { name: 'probe', read: async (p) => new Uint8Array(await (await fetchBlob(p)).arrayBuffer()), blob: fetchBlob, close() {} };
};
// A tile's canvas keeps the default 300 x 150 until the board draws its first picture
// into it, which also sets the canvas to the picture's size.
const boardReady = () => waitFor(() => $$('.flame-analysis__tile').length > 0
  && $$('.flame-analysis__picture').every((c) => c.width > 1 && !(c.width === 300 && c.height === 150)), 'board');
