// Example probe for the flame analysis board page: what the board shows for the
// synthetic test, then the same folder with E1's key moments removed through a
// source hook, and the first camera picture saved as a PNG.
await boardReady();
const shown = () => ({
  title: $('.flame-analysis__title')?.textContent,
  events: $$('.flame-analysis__event option').map((o) => o.textContent),
  tiles: $$('.flame-analysis__tile').length,
  plots: $$('.flame-analysis__plot-svg').length,
  keyMoments: $$('.flame-analysis__moments button').length,
});
const before = shown();

await workspace.load(mkSource(FIXTURE, {
  text: (path, text) => {
    if (path !== 'E1/event.json') return text;
    const event = JSON.parse(text);
    event.keyMoments = [];
    return JSON.stringify(event);
  },
}));
await boardReady();
const picture = $('.flame-analysis__picture');
const png = await new Promise((r) => picture.toBlob(r, 'image/png'));
return { before, afterHook: shown(), __files: { 'board-first-picture.png': await toBase64(png) } };
