import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer, encodeVideo, latestMoment, videoFrames, type VideoOptions } from './flame-analysis-video';
import { deferred, fakeDocument, fakeEncoder, settle } from './flame-analysis-test-support';
import { qualityKey } from './flame-analysis-plots';
afterEach(() => vi.unstubAllGlobals());
const options: VideoOptions = { layout: 'board', width: 1280, from: 0, to: 0, speed: 1 };
const composer = (draw = async () => {}): any => ({ canvas: { width: 1280, height: 720 }, draw, frameTime: (i: number) => i, pixels: () => new Uint8ClampedArray(1280 * 720 * 4) });

describe('video timing and encoder contract (B11, B13, B17, B20)', () => {
  it.each([1, 0.5, 0.25])('holds source instants at every 30 Hz output sample and includes the endpoint at x%s', (speed) => {
    for (const [times, from, to] of [[[0, 0.11, 0.2], 0, 0.11], [[0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9], 0.3, 0.9]] as [number[], number, number][]) {
      const frames = videoFrames(times, { from, to, speed });
      expect(frames).toHaveLength(Math.round((to - from) / speed * 30) + 1);
      frames.forEach((index, k) => {
        const sourceTime = k === frames.length - 1 ? to : from + k / 30 * speed;
        expect(index).toBe(times.filter((t) => t <= sourceTime + 1e-6).length - 1);
      });
      expect(times[frames.at(-1)!]).toBe(to);
    }
  });
  it.each(['draw', 'flush'])('rejects cancellation during the last %s (reviewer R7)', async (stage) => {
    const stop = deferred<void>(), controller = new AbortController();
    const encoders = fakeEncoder({ flush: stage === 'flush' ? () => stop.promise : undefined });
    const pending = encodeVideo(composer(stage === 'draw' ? () => stop.promise : undefined), [0], options, () => {}, controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await settle(); controller.abort(); stop.resolve(); await rejected;
    expect(encoders[0].state).toBe('closed');
    if (stage === 'draw') expect(encoders[0].timestamps).toEqual([]);
  });
  it('redraws a thermal exposure and its expiry between two RGB instants', async () => {
    fakeEncoder();
    const times = [0, 0.3];
    const camera = { instants: { t_s: [0.07] }, hold_s: 0.08 };
    const c = Object.assign(Object.create(Composer.prototype), {
      source: { times, cameras: [{ thermal: { camera } }] }, canvas: { width: 16, height: 16 },
      draw: vi.fn(async () => {}), pixels: () => new Uint8ClampedArray(16 * 16 * 4),
    });
    await encodeVideo(c, times, { ...options, to: 0.3 }, () => {});
    expect(c.draw.mock.calls).toEqual([[0, 0], [0, 3 / 30], [0, 5 / 30], [1, 0.3]]);
  });
  it('fails on reordered encoder output without sorting it (reviewer R8)', async () => {
    fakeEncoder({ order: [0, 2, 1] });
    await expect(encodeVideo(composer(), [0, 1], { ...options, to: 2 / 30 }, () => {})).rejects.toThrow('encoder reordered frames');
  });
  it('accepts presentation order and preserves k/30 timestamps', async () => {
    const encoders = fakeEncoder();
    const result = await encodeVideo(composer(), [0, 1], { ...options, to: 2 / 30 }, () => {});
    expect(result.byteLength).toBeGreaterThan(100);
    expect(encoders[0].timestamps).toEqual([0, 33333, 66667]);
  });
  it('names the greatest prior key moment regardless of file order, within the event and 1.5 s window', () => {
    const moments = [{ t: 1, label: 'later' }, { t: 0.5, label: 'earlier' }, { t: 5, label: 'future' }];
    expect(latestMoment(moments, 1.2, [0, 4])?.label).toBe('later');
    expect(latestMoment(moments, 2.5, [0, 4])).toBeUndefined();
    expect(latestMoment([{ t: -1, label: 'outside' }], 0, [0, 4])).toBeUndefined();
  });
});

describe('composition evidence (B10, B19)', () => {
  function drawing(): any {
    fakeDocument();
    const ctx: any = new Proxy({ fillText: vi.fn(), drawImage: vi.fn(), measureText: (s: string) => ({ width: s.length * 7 }) }, {
      get: (target: any, p) => p in target ? target[p] : () => {}, set: (target: any, p, v) => { target[p] = v; return true; },
    });
    return Object.assign(Object.create(Composer.prototype), { ctx, scale: 1, k: { dim: 'dim', panel: 'panel', text: 'text' },
      layout: 'board', source: { title: 'test', eventLabel: 'event', onset: 0, timeBase: 'clock', times: [0],
        cameras: [{ id: 'C', label: 'Camera C', image: { size_px: [200, 100], display_px: [100, 50] } }],
        pictureMode: 'whole', picture: async () => { throw new Error('missing'); }, hull: null, outsideFrame: {}, outlines: null, scene: null,
        plots: { specs: [], bands: [], moments: [], window: [0, 1] } },
    });
  }
  it('draws visible missing-picture text and keeps the camera caption (reviewer R9)', async () => {
    const c = drawing(); await c.draw(0);
    const text = c.ctx.fillText.mock.calls.map((a: any[]) => a[0]);
    expect(text).toContain('Picture missing'); expect(text).toContain('Camera C');
  });
  it.each([false, true])('keeps all owned bitmaps alive through the entire draw and closes on failure=%s', async (failure) => {
    const c = drawing(), wait = deferred<void>(), bitmap = { close: vi.fn() };
    c.source.picture = async () => bitmap;
    c.source.scene = { prepareFrame: () => wait.promise };
    c.scene = () => { expect(bitmap.close).not.toHaveBeenCalled(); if (failure) throw new Error('render'); };
    const pending = c.draw(0);
    const outcome = failure ? expect(pending).rejects.toThrow('render') : expect(pending).resolves.toBeUndefined();
    await settle(); expect(bitmap.close).not.toHaveBeenCalled(); wait.resolve(); await outcome;
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
  it.each([1280, 1920])('reserves text-key and camera-coverage space at %s', async (width) => {
    const c = drawing(); c.scale = width / 1920;
    c.source.hull = () => null;
    c.source.plots.bands = [{ kind: 'noHull', from: 0, to: 1 }, { kind: 'outsideFrame', from: 0, to: 1 }];
    c.source.plots.specs = [{ lines: [] }];
    c.plot = vi.fn();
    await c.draw(0);
    const text = c.ctx.fillText.mock.calls.map((a: any[]) => a[0]);
    expect(text).toContain(qualityKey('noHull').text); expect(text).toContain(qualityKey('outsideFrame').text);
    expect(text).toContain('3-D flame coverage unavailable');
    const plotBottom = c.plot.mock.calls[0][0].y + c.plot.mock.calls[0][0].h;
    const keyY = c.ctx.fillText.mock.calls.find((a: any[]) => a[0] === qualityKey('noHull').text)[2];
    expect(keyY).toBeGreaterThan(plotBottom);
  });
  it('keeps the names in the 3-D view whole inside its panel, and leaves out those out of view', () => {
    const c = drawing(), label = (text: string, x: number, y = 200): any => ({ text, x, y, below: false, pressed: false });
    c.panel = () => ({ x: 100, y: 50, w: 600, h: 400 });
    c.ctx.roundRect = vi.fn();
    c.source.scene = { setFrame: () => {}, renderTo: () => null,
      labelsAt: () => [label('inside', 300), label('at the left edge', 4), label('just outside', 610), label('top', 300, 2), label('gone', 900)] };
    c.scene({ x: 0, y: 0, w: 0, h: 0 }, 0);
    const boxes = c.ctx.roundRect.mock.calls;
    expect(c.ctx.fillText.mock.calls.map((a: any[]) => a[0])).toEqual(['inside', 'at the left edge', 'just outside', 'top']);
    expect(boxes[0].slice(0, 2)).toEqual([100 + 300 - ('inside'.length * 7 + 14) / 2, 50 + 200 - 16 - 11]);
    for (const [x, y, w, h] of boxes) {
      expect(x).toBeGreaterThanOrEqual(100); expect(x + w).toBeLessThanOrEqual(700);
      expect(y).toBeGreaterThanOrEqual(50); expect(y + h).toBeLessThanOrEqual(450);
    }
  });
  it('takes the coverage the board already worked out instead of measuring it again', async () => {
    const c = drawing(), hull = vi.fn(() => null), share = vi.fn(() => 0.42);
    c.source.hull = hull; c.source.coverage = share;
    await c.draw(0);
    expect(share).toHaveBeenCalledExactlyOnceWith('C', 0);
    expect(c.ctx.fillText.mock.calls.map((a: any[]) => a[0])).toContain('3-D flame covers 42 % of the outline');
  });
  describe('plots under a long legend', () => {
    const line = (label: string, v = [1, 2]): any => ({ label, role: 'measured', nth: 0, t: new Float64Array([0, 1]), v: new Float64Array(v) });
    // The real plot drawing, recording whether each plot drew its curve.
    const composer = (rows: number): any => {
      const c = drawing();
      c.k = { ...c.k, primary: '#65caff', secondary: '#ffbe66', planned: '#e2e8f0', grid: 'grid', cursor: 'cursor', warn: 'warn' };
      c.source.plots.bands = [{ kind: 'noHull', from: 0, to: 1 }, { kind: 'outsideFrame', from: 0, to: 1 }];
      // Six plots; the first has `rows` lines whose labels each take a legend row of their own.
      c.source.plots.specs = [
        { title: 'Heat release rate', unit: 'kW', lines: Array.from({ length: rows }, (_, i) => line(String.fromCharCode(97 + i).repeat(60))) },
        ...Array.from({ length: 5 }, (_, i) => ({ title: `Plot ${i}`, unit: 'm', lines: [line('short')] })),
      ];
      const real = Composer.prototype['plot' as keyof Composer] as any;
      c.plot = vi.fn((...a: any[]) => real.apply(c, a));
      return c;
    };
    it('gives every plot one drawing height whatever its legend, so a long legend keeps its curve', () => {
      const c = composer(4);
      c.plots({ x: 0, y: 0, w: 800, h: 900 }, 0);
      // Equal blocks left the first plot 6 px under its four legend rows: no curve.
      expect(c.plot.mock.results.map((r: any) => r.value)).toEqual([true, true, true, true, true, true]);
    });
    it('shares the panel equally when a legend would leave no plot room for a curve, so the others keep theirs', () => {
      const c = composer(13);
      c.plots({ x: 0, y: 0, w: 800, h: 900 }, 0);
      expect(c.plot.mock.results.map((r: any) => r.value)).toEqual([false, true, true, true, true, true]);
      // The crowded legend stays in its block and says how many entries it leaves out.
      const nextTop = c.plot.mock.calls[1][0].y;
      const entries = c.ctx.fillText.mock.calls.filter((a: any[]) => /^([a-m])\1{59} /.test(a[0]));
      expect(entries.length).toBeGreaterThan(0);
      expect(entries.length).toBeLessThan(13);
      expect(Math.max(...entries.map((a: any[]) => a[2]))).toBeLessThan(nextTop);
      expect(c.ctx.fillText.mock.calls.map((a: any[]) => a[0])).toContain(`${13 - entries.length} more not shown`);
    });
    it('makes room in the legend for a reading that starts missing', () => {
      // An empty first cell (a gap at the event's start) reads '–'; the entry is still as
      // wide as its widest number, so the next entry does not run into it.
      const c = composer(2);
      c.source.plots.specs[0].lines = [line('a'.repeat(10), [NaN, 10000]), line('b'.repeat(10))];
      c.plots({ x: 0, y: 0, w: 800, h: 900 }, 1);
      const [a, b] = ['a', 'b'].map((ch) => c.ctx.fillText.mock.calls.find((x: any[]) => x[0].startsWith(ch.repeat(10))));
      expect(b[2] !== a[2] || b[1] - 30 >= a[1] + a[0].length * 7).toBe(true);
    });
    it('keeps the legend in place while its readings grow during playback', () => {
      // At 7 px a character, the second entry fits beside the first while it reads 1 and
      // would wrap once it reads 10000: laid out per frame, it would jump a row.
      const c = composer(2);
      c.source.plots.specs[0].lines = [line('a'.repeat(30)), line('b'.repeat(60), [1, 10000])];
      const legend = (time: number): number[][] => {
        c.ctx.fillText.mockClear();
        c.plots({ x: 0, y: 0, w: 800, h: 900 }, time);
        return c.ctx.fillText.mock.calls.filter((a: any[]) => /^(a{30}|b{60}) /.test(a[0])).map((a: any[]) => [a[1], a[2]]);
      };
      const before = legend(0), after = legend(1);
      expect(before).toHaveLength(2);
      expect(after).toEqual(before);
    });
  });
  it('draws a reference line with measured colour, measured width and its scaled dash', () => {
    const c = drawing();
    c.k = { ...c.k, primary: '#65caff', secondary: '#ffbe66', planned: '#e2e8f0' };
    c.ctx.setLineDash = vi.fn();
    c.lineStyle({ label: 'Ref', role: 'reference', nth: 1, t: new Float64Array(), v: new Float64Array() });
    expect(c.ctx.strokeStyle).toBe('#65caff');
    expect(c.ctx.lineWidth).toBe(2.5);
    expect(c.ctx.setLineDash).toHaveBeenCalledWith([1.5 * 1.4, 2.5 * 1.4]);
    c.lineStyle({ label: 'Est', role: 'estimated', nth: 0, t: new Float64Array(), v: new Float64Array() });
    expect(c.ctx.lineWidth).toBe(2);
  });
});

describe('the colour of the video', () => {
  it('hands the encoder limited-range BT.709 frames, one conversion per instant, and states the colour in the file', async () => {
    const colorSpace = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false };
    fakeEncoder({ colorSpace });
    // Like the real constructor, the frame copies what it is given: the export reuses one buffer.
    const made: { data: Uint8Array; init: any; closed: boolean }[] = [];
    vi.stubGlobal('VideoFrame', class {
      timestamp: number;
      private record: { data: Uint8Array; init: any; closed: boolean };
      constructor(data: Uint8Array, init: any) { this.timestamp = init.timestamp; this.record = { data: data.slice(), init, closed: false }; made.push(this.record); }
      close() { this.record.closed = true; }
    });
    // A white picture at the first instant, a black one at the second.
    let drawn = -1;
    const pixels = vi.fn(() => new Uint8ClampedArray(1280 * 720 * 4).fill(drawn === 0 ? 255 : 0));
    const bytes = await encodeVideo({ canvas: { width: 1280, height: 720 }, frameTime: (i: number) => i, draw: async (index: number) => { drawn = index; }, pixels } as any,
      [0, 1], { ...options, to: 1 }, () => {});
    expect(made).toHaveLength(31);
    expect(pixels).toHaveBeenCalledTimes(2); // two instants, however many frames hold them
    for (const frame of made) {
      expect(frame.init).toMatchObject({ format: 'I420', codedWidth: 1280, codedHeight: 720, colorSpace });
      expect(frame.data).toHaveLength(1280 * 720 * 1.5);
      expect(frame.data.at(-1)).toBe(128);
      expect(frame.closed).toBe(true);
    }
    // White is 235 and black 16 in limited range; the frames that hold the first
    // instant keep it after the buffer is reused for the second.
    expect(made.slice(0, 30).every((frame) => frame.data[0] === 235)).toBe(true);
    expect(made[30].data[0]).toBe(16);
    const text = String.fromCharCode(...bytes.subarray(0, 1200));
    const at = text.indexOf('colrnclx');
    expect(at).toBeGreaterThan(0);
    expect([...bytes.subarray(at + 8, at + 15)]).toEqual([0, 1, 0, 1, 0, 1, 0]);
  });
  it('writes no colour box when the encoder reports none', async () => {
    fakeEncoder();
    const bytes = await encodeVideo(composer(), [0], options, () => {});
    expect(String.fromCharCode(...bytes.subarray(0, 1200))).not.toContain('colr');
  });
});
