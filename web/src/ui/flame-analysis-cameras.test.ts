import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraTiles, packTiles, placement, rowHeights } from './flame-analysis-cameras';
import { deferred, fakeDocument, settle } from './flame-analysis-test-support';
import { thermalColour, temperatureText, thermalCaption, thermalCloseup } from './flame-analysis-thermal';
import { resultRampRgb } from '../scene/fds-results';
import { setLanguage } from './i18n';
import { pictureTime, thermalInstant, thermalHullInstant, type ThermalCamera, type EventManifest } from '../core/flame-analysis';

afterEach(() => vi.unstubAllGlobals());
function tiles() {
  fakeDocument();
  const event = {
    onset_s: 0, cameras: ['C'], instants: { t_s: [0, 1], stem: ['a', 'b'] },
    files: { display: 'whole/{cam}/{stem}', closeup: 'crop/{cam}/{stem}' },
    images: { C: { size_px: [200, 100], display_px: [100, 50], closeup: { rect_px: [20, 10, 40, 20], display_px: [80, 40] } } },
    quality: { outsideFrame: { C: [1] } },
  } as unknown as EventManifest;
  const source: any = { blob: vi.fn(async () => new Blob()) };
  const w: any = new CameraTiles(source, event, '', [{ id: 'C', label: 'Camera C' }], new Map(), () => {});
  return { w, tile: w.tiles.get('C'), event, source };
}
describe('camera draw ownership (B8, B9, reviewer R3/R4)', () => {
  it.each([true, false])('accepts only the current mode/path in either completion order: crop first %s', async (cropFirst) => {
    const { w, tile, event } = tiles(), crop = deferred(), whole = deferred();
    const cropped = { width: 80, height: 40 }, full = { width: 100, height: 50 };
    w.bitmap = (path: string) => path.startsWith('crop') ? crop.promise : whole.promise;
    const draw = vi.spyOn(w, 'draw');
    w.show(0); w.setMode('whole');
    if (cropFirst) { crop.resolve(cropped); await settle(); whole.resolve(full); }
    else { whole.resolve(full); await settle(); crop.resolve(cropped); }
    await settle();
    expect(draw).toHaveBeenCalledExactlyOnceWith('C', 0, full, placement(event.images.C, 'whole'));
    expect(tile.drawnPath).toBe('whole/C/a');
    expect(tile.canvas.width).toBe(100);
  });
  it('keeps actual drawn time and edge flag while loading, then updates them atomically', async () => {
    const { w, tile } = tiles(), next = deferred();
    w.bitmap = (path: string) => path.endsWith('/a') ? Promise.resolve({ width: 80, height: 40 }) : next.promise;
    w.show(0); await settle();
    w.show(1);
    expect(tile.drawn).toBe(0);
    expect(tile.canvas.getAttribute('aria-label')).toBe('Camera C at 0.0 s from the onset');
    expect(tile.flag.textContent).toBe('');
    expect(tile.caption.textContent).toContain('0.0 s'); expect(tile.caption.textContent).toContain('loading');
    next.resolve({ width: 80, height: 40 }); await settle();
    expect(tile.canvas.getAttribute('aria-label')).toBe('Camera C at 1.0 s from the onset');
    expect(tile.flag.textContent).toBe("flame at the picture's edge");
    expect(tile.caption.textContent).toBe('Camera C'); // the readout gives a current picture's time
  });
  it('does not show an obsolete read failure over the currently drawn picture', async () => {
    const { w, tile } = tiles(), old = deferred();
    w.bitmap = (path: string) => path.endsWith('/a') ? old.promise : Promise.resolve({ width: 80, height: 40 });
    w.show(0); w.show(1); await settle(); old.reject(new Error('old path')); await settle();
    expect(tile.caption.textContent).not.toContain('old path');
    expect(tile.drawn).toBe(1);
  });
  it('export bitmaps belong to their caller and survive tile disposal (B10)', async () => {
    const { w } = tiles(), bitmap = { close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    const exported = await w.picture('C', 0, 'whole');
    w.dispose(); w.dispose();
    expect(exported).toBe(bitmap); expect(bitmap.close).not.toHaveBeenCalled();
    exported.close(); expect(bitmap.close).toHaveBeenCalledOnce();
  });
});

describe('the picture cache with many cameras', () => {
  function many(count: number) {
    fakeDocument();
    const cameras = Array.from({ length: count }, (_, i) => ({ id: `C${i}`, label: `Camera ${i}` }));
    const event = {
      onset_s: 0, cameras: cameras.map((c) => c.id),
      instants: { t_s: Array.from({ length: 12 }, (_, i) => i / 10), stem: Array.from({ length: 12 }, (_, i) => `s${i}`) },
      files: { display: 'whole/{cam}/{stem}' },
      images: Object.fromEntries(cameras.map((c) => [c.id, { size_px: [200, 100], display_px: [100, 50] }])),
    } as unknown as EventManifest;
    const made: { path: string; close: ReturnType<typeof vi.fn> }[] = [];
    const source: any = { blob: async (path: string) => ({ path }) };
    vi.stubGlobal('createImageBitmap', async (blob: { path: string }) => {
      const bitmap = { width: 100, height: 50, path: blob.path, close: vi.fn() };
      made.push(bitmap);
      return bitmap;
    });
    const w: any = new CameraTiles(source, event, '', cameras, new Map(), () => {});
    return { w, made, cameras };
  }
  // The board shows an instant and reads the next eight ahead in the same turn.
  it.each([4, 6, 8])('%s cameras: every tile draws the instant on screen while the clock reads ahead', async (count) => {
    const { w, made } = many(count);
    for (const index of [0, 1, 2, 3]) {
      w.show(index);
      w.prefetch(Array.from({ length: 8 }, (_, k) => index + k + 1));
      await settle();
      const tiles = [...w.tiles.values()] as any[];
      expect(tiles.map((t) => t.drawn)).toEqual(new Array(count).fill(index));
      expect(tiles.every((t) => !t.caption.textContent.includes('·'))).toBe(true); // no loading or error marker left
      const shown = made.filter((b) => b.path.endsWith(`/s${index}`));
      expect(shown).toHaveLength(count);
      expect(shown.every((b) => b.close.mock.calls.length === 0)).toBe(true);
    }
    expect(w.cache.size).toBeLessThanOrEqual(48);
  });
  it('keeps the pictures on screen when what is read ahead outgrows the cache', async () => {
    const { w, made } = many(8);
    w.show(0);
    // Two rounds of reading ahead before anything is drawn: 8 + 40 + 40 pictures for a cache of 48.
    w.prefetch([1, 2, 3, 4, 5]); w.prefetch([6, 7, 8, 9, 10]);
    await settle();
    const shown = made.filter((b) => b.path.endsWith('/s0'));
    expect(shown).toHaveLength(8);
    expect(shown.every((b) => b.close.mock.calls.length === 0)).toBe(true);
    expect(([...w.tiles.values()] as any[]).map((t) => t.drawn)).toEqual(new Array(8).fill(0));
    expect(w.cache.size).toBeLessThanOrEqual(48);
    // The pictures read first, and no longer wanted, made room.
    expect(made.filter((b) => b.path.endsWith('/s1')).every((b) => b.close.mock.calls.length === 1)).toBe(true);
  });
  it('reads less far ahead with more cameras, so the cache holds what is on screen and what comes next', async () => {
    const { w, made } = many(8);
    w.show(0); w.prefetch([1, 2, 3, 4, 5, 6, 7, 8]); await settle();
    expect(new Set(made.map((b) => b.path.split('/').pop())).size).toBe(6); // the instant shown and five ahead
  });
});

describe('the hull check share', () => {
  it('is worked out once per camera and instant, and again for another projection', () => {
    const { w } = tiles(), first = vi.fn(() => ({ uv: new Float32Array(0), size: 0 })), second = vi.fn(() => null);
    w.setHullCheck(first);
    first.mockClear(); // setting it redraws nothing yet: no instant is shown
    expect(w.coverageAt('C', 0)).toBeNull(); // no outline at this instant
    w.coverageAt('C', 0); w.coverageAt('C', 1); w.coverageAt('C', 1);
    expect(first).toHaveBeenCalledTimes(2);
    w.setHullCheck(second);
    w.coverageAt('C', 0);
    expect(second).toHaveBeenCalledOnce();
    w.setHullCheck(null);
    expect(w.coverageAt('C', 0)).toBeNull();
  });
  const ELLIPSIS = '3-D flame covers … of the outline', UNAVAILABLE = '3-D flame coverage unavailable';
  it('is not measured while the clock moves on, only once a picture has rested 120 ms', async () => {
    vi.useFakeTimers();
    try {
      const { w, tile } = tiles(), hull = vi.fn(() => null);
      w.bitmap = () => Promise.resolve({ width: 80, height: 40 });
      w.setHullCheck(hull);
      const share = vi.spyOn(w, 'coverageAt');
      w.show(0); await settle();
      expect(tile.agreement.textContent).toBe(ELLIPSIS); // the caption holds its place
      await vi.advanceTimersByTimeAsync(100);
      w.show(1); await settle(); // the clock moved on within the delay: the wait starts again
      await vi.advanceTimersByTimeAsync(119);
      expect(share).not.toHaveBeenCalled();
      expect(tile.agreement.textContent).toBe(ELLIPSIS);
      await vi.advanceTimersByTimeAsync(1);
      expect(share).toHaveBeenCalledExactlyOnceWith('C', 1);
      expect(tile.agreement.textContent).toBe(UNAVAILABLE);
      // Known now: shown at once when the instant comes round again.
      share.mockClear();
      w.show(0); await settle(); w.show(1); await settle();
      expect(tile.agreement.textContent).toBe(UNAVAILABLE);
      expect(share).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it('settles the caption of a held picture when the next picture never arrives', async () => {
    vi.useFakeTimers();
    try {
      const { w, tile } = tiles();
      w.bitmap = (path: string) => path.endsWith('/a') ? Promise.resolve({ width: 80, height: 40 }) : Promise.reject(new Error('Missing file'));
      w.setHullCheck(() => null);
      w.show(0); await settle();
      await vi.advanceTimersByTimeAsync(50);
      w.show(1); await settle(); // the next picture fails within the delay
      await vi.advanceTimersByTimeAsync(500);
      expect(tile.drawn).toBe(0);
      expect(tile.caption.textContent).toContain('Missing file'); // which picture is held, and why
      expect(tile.agreement.textContent).toBe(UNAVAILABLE); // not an ellipsis for good
    } finally { vi.useRealTimers(); }
  });
  it('measures nothing after the tiles are gone', async () => {
    vi.useFakeTimers();
    try {
      const { w } = tiles();
      w.bitmap = () => Promise.resolve({ width: 80, height: 40 });
      w.setHullCheck(() => null);
      const share = vi.spyOn(w, 'coverageAt');
      w.show(0); await settle();
      w.dispose();
      await vi.advanceTimersByTimeAsync(1000);
      expect(share).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
});

describe('pictures in rows of one height (the board without its plots)', () => {
  // The first delivery's close-ups: three at 3:4 and a wider one third.
  const four = [0.75, 0.75, 0.907, 0.75];
  it('puts four portrait pictures two and two where the height allows, with the column only as wide as the rows', () => {
    const fit = packTiles(four, 1000, 774, 20, 6);
    expect(fit.perRow).toBe(2);
    expect(fit.height).toBe(364); // (774 - 6) / 2 - 20, the height binds
    expect(fit.width).toBe(Math.ceil((0.907 + 0.75) * 364 + 6)); // the second row is the wider
  });
  it('keeps one row on a low screen, where two rows would make the pictures smaller', () => {
    const fit = packTiles(four, 650, 394, 20, 6);
    expect(fit.perRow).toBe(4);
    expect(fit.height).toBe(Math.floor((650 - 18) / 3.157));
  });
  it('balances the rows, leaves the last one shorter, and handles one picture', () => {
    expect(packTiles([1, 1, 1], 300, 1000, 0, 0).perRow).toBe(1);
    expect(packTiles([0.75, 0.75, 0.75], 500, 700, 20, 6).perRow).toBe(2);
    const one = packTiles([1.5], 600, 300, 20, 6);
    expect([one.perRow, one.height, one.width]).toEqual([1, 280, 420]);
    expect(packTiles([], 600, 300, 20, 6).height).toBe(0);
  });
});

describe('an upright IR picture in the shared row (the board with its plots)', () => {
  // Three 3:4 camera pictures and an upright 9:16 IR picture with a longer caption.
  const aspects = [0.75, 0.75, 0.75, 0.5625], thermal = [false, false, false, true];
  const fits = (heights: number[], width: number): boolean => aspects.reduce((s, a, i) => s + a * heights[i], 0) <= width;
  it('lets the IR picture stand taller where the width limits the row, up to a quarter taller than the cameras', () => {
    const heights = rowHeights(aspects, thermal, 700, 400, 20, 70);
    const [h, , , t] = heights;
    expect(h).toBe(Math.floor(700 / (2.25 + 1.25 * 0.5625)));
    expect(t).toBe(Math.floor(1.25 * (700 / (2.25 + 1.25 * 0.5625))));
    expect(t).toBeLessThanOrEqual(400 - 70);
    expect(fits(heights, 700)).toBe(true);
  });
  it('stops at the height its own caption leaves', () => {
    const heights = rowHeights(aspects, thermal, 760, 330, 20, 70);
    expect(heights[3]).toBe(260); // 330 - 70
    expect(heights[0]).toBe(Math.floor((760 - 0.5625 * 260) / 2.25));
    expect(heights[3]).toBeLessThanOrEqual(1.25 * heights[0]);
    expect(fits(heights, 760)).toBe(true);
  });
  it('gives every picture the height its caption leaves when the row has width to spare', () => {
    expect(rowHeights(aspects, thermal, 2000, 300, 20, 70)).toEqual([280, 280, 280, 230]);
  });
  it('is one height without an IR picture, and works for IR pictures alone', () => {
    expect(rowHeights([0.75, 0.75], [false, false], 300, 400, 20, 70)).toEqual([200, 200]);
    expect(rowHeights([0.5625], [true], 300, 400, 20, 70)).toEqual([330]);
  });
});

describe('the close-up of an IR picture', () => {
  const ring = (...points: number[]): Float32Array => new Float32Array(points);
  it('is the event-wide hot region, widened by an eighth of the longer side and kept inside the picture', () => {
    // 240 x 320: the margin is 40 pixels; outline vertices are pixel centres.
    const outlines = [[], [ring(100, 100, 140, 100, 140, 200, 100, 200)], [ring(120, 150, 150, 150, 150, 230)]];
    expect(thermalCloseup([240, 320], outlines)).toEqual([60, 60, 131, 211]);
    expect(thermalCloseup([240, 320], [[ring(5, 290, 30, 290, 30, 315)]])).toEqual([0, 250, 71, 70]);
  });
  it('is none without outlines, or where it would be nearly the whole picture', () => {
    expect(thermalCloseup([240, 320], undefined)).toBeNull();
    expect(thermalCloseup([240, 320], [[], []])).toBeNull();
    expect(thermalCloseup([240, 320], [[ring(30, 30, 210, 30, 210, 290)]])).toBeNull();
  });
});

describe('thermal clock, colours and readouts', () => {
  it('replaces exposures on their own clock and expires them at hold_s', () => {
    const camera = { hold_s: 0.5, instants: { t_s: [0.02, 0.42, 1.6] } } as ThermalCamera;
    expect([0, 0.02, 0.4, 0.42, 0.919, 0.92, 1.599, 1.6, 2.1].map(t => thermalInstant(camera, t)))
      .toEqual([-1, 0, 0, 1, 1, -1, -1, 2, -1]);
    expect(thermalInstant({ ...camera, hold_s: 0.2, instants: { t_s: [0.1], stem: ['a'] } }, 0.3)).toBe(-1);
    const times = [0, 0.1, 0.2, 0.3, 0.4, 0.5];
    expect(pictureTime(0.4, 0.445, [camera])).toBe(0.42);
    expect(pictureTime(0.9, 0.93, [camera])).toBeCloseTo(0.92);
    const shown = thermalInstant(camera, 0.51);
    expect(thermalHullInstant(times, camera.instants.t_s[shown])).toBe(4);
    expect(thermalHullInstant(times, 0.06)).toBe(1);
    expect(thermalHullInstant(times, 0.05)).toBe(0);
    expect(thermalHullInstant(times, -0.05)).toBe(0);
    expect(thermalHullInstant(times, 0.551)).toBe(-1);
    expect(thermalHullInstant([1], 1.001)).toBe(-1);
    expect(thermalHullInstant([0, 1, 1.1, 1.2], 0.5)).toBe(-1);
  });
  it('maps exact decikelvin samples onto the scalar ramp, greys or the transparent background', () => {
    const display = { min_C: 300.05, max_C: 1100.05, greyFrom_C: 0.05 };
    expect(thermalColour(5732, display)).toEqual([...resultRampRgb(0), 255]);
    expect(thermalColour(9732, display)).toEqual([...resultRampRgb(0.5), 255]);
    expect(thermalColour(13732, display)).toEqual([...resultRampRgb(1), 255]);
    expect(thermalColour(65535, display)).toEqual([...resultRampRgb(1), 255]);
    expect(thermalColour(2732, display)).toEqual([0, 0, 0, 255]);
    expect(thermalColour(1, display)).toEqual([0, 0, 0, 255]);
    expect(thermalColour(4232, display)).toEqual([180, 180, 180, 255]);
    expect(thermalColour(4232, {min_C: 300.05, max_C: 1100.05})).toEqual([180, 180, 180, 255]);
    expect(thermalColour(0, display)).toEqual([0, 0, 0, 0]);
  });
  it('checks the unrounded reading against the range and keeps the extrapolated peak in the caption', () => {
    const range: [number, number] = [250, 1200];
    expect([10852, 5231, 14732, 0].map(dk => temperatureText(dk, range)))
      .toEqual(['812 °C', 'below 250 °C', 'above 1200 °C', 'no value']);
    expect(thermalCaption(1, 15000, range)).toContain('1227 °C (above 1200 °C)');
    setLanguage('fr');
    try {
      expect(thermalCaption(0.5, 0, range)).toBe('Image IR à +0,5 s · max. aucune valeur');
      expect(temperatureText(5231, range)).toBe('sous 250 °C');
    } finally { setLanguage('en'); }
  });
});
