/**
 * Video and PNG export of the flame analysis board (docs/flame-analysis-board-design.md
 * section 7): a fixed 16:9 composition drawn for a slide, not a capture of the window,
 * encoded frame by frame with the browser engine's own H.264 encoder (WebCodecs) and
 * written as MP4 by `core/mp4.ts`. No ffmpeg, nothing to install.
 *
 * The composition uses the board's own data and the root palette: the pictures as the
 * board shows them (close-up or whole, outline on or off), the 3-D view from the
 * board's camera, and the board's plots redrawn on canvas with the same scales,
 * dashes, bands and key moments. Instants are held, never interpolated.
 *
 * Frames go to the encoder as limited-range BT.709 (`core/yuv.ts`), the colour every
 * player assumes for HD video, and the file states it. An engine that draws without
 * a graphics processor encodes a frame taken straight from the canvas as full range
 * with nothing in the stream to say so, which plays darker and harsher than the
 * board; with one it encodes limited range. Converting first gives one result.
 */

import { instantAt, pictureTime, thermalHullInstant, thermalInstant, type EventImage, type HullProjection } from '../core/flame-analysis';
import { mp4Colour, muxMp4, type Mp4Colour, type Mp4Sample } from '../core/mp4';
import { I420_COLOUR, rgbaToI420 } from '../core/yuv';
import { thermalCaption, thermalStops, thermalTicks, type ThermalPictures, type ThermalPicture } from './flame-analysis-thermal';
import type { AnalysisScene } from '../scene/flame-analysis';
import { keepWhole } from '../scene/labels';
import { coverage, coverageCaption, drawOutline, hullSquares, packTiles, placement, rowHeights, type PictureMode } from './flame-analysis-cameras';
import {
  colourOf, dashOf, qualityKey, readoutDecimals, readoutText, type Band, type Moment, type PlotLine, type PlotSpec,
} from './flame-analysis-plots';
import * as i18n from './i18n';
import { fmt, niceTicks, runs, valueAt, valueExtent } from './plot-svg';

export type VideoLayout = 'board' | 'cameras' | 'plots';
export interface VideoOptions {
  layout: VideoLayout;
  /** 1920 (1920 x 1080) or 1280 (1280 x 720). */
  width: 1920 | 1280;
  /** Seconds on the test's time base; the video runs from `from` to `to`. */
  from: number;
  to: number;
  /** 1 is real time; 0.5 and 0.25 slow it down. */
  speed: number;
}
export const VIDEO_FPS = 30;

export interface CompositionSource {
  title: string;
  eventLabel: string;
  onset: number;
  timeBase: string;
  times: number[];
  cameras: { id: string; label: string; image: EventImage; thermal?: ThermalPictures }[];
  pictureMode: PictureMode;
  /** Outlines per camera, or null when the board hides them. */
  outlines: Map<string, Float32Array[][]> | null;
  /** Coverage uses outlines even when the visible outline overlay is off. */
  coverageOutlines?: Map<string, Float32Array[][]>;
  outsideFrame: Record<string, number[]>;
  /** Transfers bitmap ownership to the composer, which closes it after the draw. */
  picture(camera: string, index: number): Promise<ImageBitmap>;
  /** The hull check (the 3-D flame through each camera), or null when the board hides it. */
  hull: ((camera: string, index: number) => HullProjection | null) | null;
  /** The share of a camera's outline the 3-D flame covers at an instant, as the
   *  board's tiles have it (kept per camera and instant); computed here when absent. */
  coverage?: (camera: string, index: number) => number | null;
  scene: AnalysisScene | null;
  /** A 3-D label's text at an instant, where it changes with time (a gauge's reading);
   *  otherwise the label is drawn as the board shows it. */
  labelText?: (id: string, index: number) => string | undefined;
  /** `reveal`: each line ends at the frame's time, as the board draws it with Draw as it plays. */
  plots: { specs: PlotSpec[]; bands: Band[]; moments: Moment[]; window: [number, number]; reveal?: boolean };
}

interface ComposedPicture {
  index: number; // index on this camera's timeline
  bitmap?: ImageBitmap;
  thermal?: ThermalPicture;
}
interface Rect { x: number; y: number; w: number; h: number }
const W = 1920, H = 1080, M = 32, TOP = 104;

/** Space between pictures, and the text under each row of them (more with the hull check's coverage line). */
const PICTURE_GAP = 12;
const pictureCaption = (source: CompositionSource): number => (source.hull ? 68 : 46) + (source.cameras.some(c => c.thermal) ? 58 : 0);

function layoutRects(layout: VideoLayout, aspects: number[], caption: number): { cameras?: Rect; scene?: Rect; plots?: Rect } {
  const left: Rect = { x: M, y: TOP, w: 1080, h: H - TOP - M };
  const right: Rect = { x: M + 1080 + 32, y: TOP, w: W - 2 * M - 1080 - 32, h: H - TOP - M };
  if (layout === 'cameras') {
    // The cameras beside the 3-D view, as the board shows them without its plots: the
    // pictures in rows as large as the height allows (a panel's insides are 24 px
    // narrower and 52 px lower), the 3-D view taking the rest of the width.
    const full = W - 2 * M, h = H - TOP - M;
    const w = packTiles(aspects, Math.floor((full - 32) * 0.55) - 24, h - 52, caption, PICTURE_GAP).width + 24;
    return { cameras: { x: M, y: TOP, w, h }, scene: { x: M + w + 32, y: TOP, w: full - w - 32, h } };
  }
  if (layout === 'plots') return { scene: left, plots: right };
  return { cameras: { ...left, h: 420 }, scene: { ...left, y: TOP + 440, h: left.h - 440 }, plots: right };
}

function tokens() {
  const style = getComputedStyle(document.documentElement);
  const t = (name: string) => style.getPropertyValue(name).trim();
  return {
    bg: t('--bg'), panel: t('--bg-panel'), border: t('--border'), text: t('--text'), dim: t('--text-dim'),
    faint: t('--text-faint'), grid: t('--plot-grid'), cursor: t('--plot-cursor'), warn: t('--warn'),
    label: t('--bg-label'), primary: t('--plot-primary'), secondary: t('--plot-secondary'), font: t('--font'),
    planned: t('--plot-planned'), hull: t('--hull-check'), accent: t('--accent'),
  };
}
type Tokens = ReturnType<typeof tokens>;
/** `var(--plot-primary)` and friends, resolved for a canvas. */
const resolve = (colour: string, k: Tokens): string =>
  ({ 'var(--plot-secondary)': k.secondary, 'var(--plot-primary)': k.primary, 'var(--plot-planned)': k.planned } as Record<string, string>)[colour] ?? colour;
const dash = (pattern: string): number[] => (pattern ? pattern.split(/\s+/).map(Number) : []);

/** Draws the composition for an instant onto its own canvas. */
export class Composer {
  readonly canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private k = tokens();
  readonly scale: number;

  constructor(private source: CompositionSource, readonly layout: VideoLayout, width: 1920 | 1280) {
    this.scale = width / W;
    this.canvas.width = width;
    this.canvas.height = Math.round(H * this.scale);
    // Read back once per instant for the encoder, so kept in memory.
    this.ctx = this.canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
  }

  private font(size: number, weight = 400): string { return `${weight} ${size}px ${this.k.font}`; }

  /** The composition's pixels as drawn, RGBA rows. */
  pixels(): Uint8ClampedArray { return this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data; }

  private aspects(): number[] {
    return this.source.cameras.map((c) => { const p = placement(c.image, this.source.pictureMode); return p.width / p.height; });
  }

  frameTime(index: number, clock: number): number {
    return pictureTime(this.source.times[index], clock, this.source.cameras.flatMap(c => c.thermal ? [c.thermal.camera] : []));
  }

  async draw(index: number, time = this.source.times[index]): Promise<void> {
    const { ctx, k, source } = this;
    const rects = layoutRects(this.layout, this.aspects(), pictureCaption(source));
    const pictures = rects.cameras
      ? await Promise.all(source.cameras.map(async (c): Promise<ComposedPicture> => {
        if (c.thermal) {
          const i = thermalInstant(c.thermal.camera, time);
          return { index: i, thermal: i < 0 ? undefined : await c.thermal.get(i).catch(() => undefined) };
        }
        return { index, bitmap: await source.picture(c.id, index).catch(() => undefined) };
      }))
      : [];
    try {
      if (rects.scene && source.scene) await source.scene.prepareFrame(index);
      ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      ctx.fillStyle = k.panel;
      ctx.fillRect(0, 0, W, H);
      const shownTime = this.frameTime(index, time);
      this.header(shownTime);
      if (rects.cameras) this.cameras(rects.cameras, index, pictures);
      if (rects.scene) this.scene(rects.scene, index);
      if (rects.plots) this.plots(rects.plots, shownTime);
    } finally {
      for (const picture of pictures) picture.bitmap?.close();
    }
  }

  private header(t: number): void {
    const { ctx, k, source } = this;
    const relative = t - source.onset;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = k.text;
    ctx.font = this.font(30, 600);
    ctx.fillText(source.title, M, 48, 1200);
    ctx.fillStyle = k.dim;
    ctx.font = this.font(20);
    const moment = latestMoment(source.plots.moments, t, source.plots.window);
    ctx.fillText(source.eventLabel + (moment ? `  ·  ${moment.label}` : ''), M, 80, 1200);
    ctx.textAlign = 'right';
    ctx.fillStyle = k.text;
    ctx.font = this.font(36, 600);
    ctx.fillText(i18n.t("{p1} s", { p1: `${relative > 0 ? '+' : ''}${i18n.formatNumber(relative, 1)}` }), W - M, 50);
    ctx.fillStyle = k.dim;
    ctx.font = this.font(18);
    ctx.fillText(i18n.t("from the onset · {p1} {p2} s", { p1: source.timeBase, p2: i18n.formatNumber(t, 2) }), W - M, 80);
  }

  private panel(r: Rect, title: string): Rect {
    const { ctx, k } = this;
    ctx.fillStyle = k.bg;
    ctx.strokeStyle = k.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = k.text;
    ctx.font = this.font(18, 600);
    ctx.textAlign = 'left';
    ctx.fillText(title, r.x + 14, r.y + 28);
    return { x: r.x + 12, y: r.y + 40, w: r.w - 24, h: r.h - 52 };
  }

  private cameras(r: Rect, index: number, pictures: ComposedPicture[]): void {
    const { ctx, k, source } = this;
    const inner = this.panel(r, i18n.t("Cameras"));
    const caption = pictureCaption(source), gap = PICTURE_GAP;
    const aspects = this.aspects();
    // In rows of one height, as large as the panel allows (one row on the full board).
    const { height: rowHeight, perRow } = packTiles(aspects, inner.w, inner.h, caption, gap);
    // In one row, as on the board, an upright IR picture may stand taller than the
    // cameras' pictures (`rowHeights`); the captions share one line under the row, and
    // the shorter pictures sit centred above it.
    const single = perRow >= aspects.length && source.cameras.some((c) => c.thermal);
    const heights = single
      ? rowHeights(aspects, source.cameras.map((c) => !!c.thermal), inner.w - gap * (aspects.length - 1), inner.h, caption, caption)
      : aspects.map(() => rowHeight);
    const height = single ? Math.max(...heights) : rowHeight;
    let x = 0, y = inner.y;
    source.cameras.forEach((camera, n) => {
      if (n % perRow === 0) {
        if (n) y += height + caption + gap;
        const row = aspects.slice(n, n + perRow);
        x = inner.x + (inner.w - (row.reduce((a, b, j) => a + b * heights[n + j], 0) + gap * (row.length - 1))) / 2;
      }
      const w = aspects[n] * heights[n], py = y + (height - heights[n]) / 2;
      const picture = pictures[n], i = picture.index, thermal = camera.thermal?.camera;
      const bitmap = picture.bitmap ?? picture.thermal?.canvas;
      const hullIndex = thermal ? thermalHullInstant(source.times, thermal.instants.t_s[i]) : index;
      const place = placement(camera.image, source.pictureMode);
      ctx.fillStyle = k.panel;
      ctx.fillRect(x, py, w, heights[n]);
      if (bitmap) {
        // An IR picture is the whole temperature picture: draw the part the tile shows.
        if (thermal) ctx.drawImage(bitmap, place.x, place.y, place.width, place.height, x, py, w, heights[n]);
        else ctx.drawImage(bitmap, x, py, w, heights[n]);
        const projection = hullIndex >= 0 ? source.hull?.(camera.id, hullIndex) : null;
        if (projection?.uv.length) this.hull(projection, place, x, py, w, heights[n]);
        const rings = source.outlines?.get(camera.id)?.[i];
        if (rings?.length) {
          ctx.save();
          ctx.translate(x, py);
          drawOutline(ctx, rings, place, w / place.width, 2.5);
          ctx.restore();
        }
      } else {
        ctx.fillStyle = k.text;
        ctx.font = this.font(18, 600);
        ctx.textAlign = 'center';
        ctx.fillText(thermal && i < 0 ? i18n.t("No IR picture") : i18n.t("Picture missing"), x + w / 2, py + heights[n] / 2, w - 12);
      }
      ctx.fillStyle = k.dim;
      ctx.font = this.font(16);
      ctx.textAlign = 'left';
      ctx.fillText(camera.label, x, y + height + 19, w);
      if ((thermal?.quality?.outsideFrame ?? source.outsideFrame[camera.id])?.includes(i)) {
        ctx.fillStyle = k.warn;
        ctx.fillText(i18n.t("flame at the picture's edge"), x, y + height + 39, w);
      }
      if (source.hull && (!thermal || bitmap)) {
        let share: number | null;
        if (source.coverage) share = source.coverage(camera.id, i);
        else {
          const projection = hullIndex >= 0 ? source.hull(camera.id, hullIndex) : null;
          const rings = (source.coverageOutlines ?? source.outlines)?.get(camera.id)?.[i] ?? [];
          share = projection ? coverage(rings, projection) : null;
        }
        ctx.fillStyle = k.dim;
        ctx.fillText(coverageCaption(share), x, y + height + 59, w);
      }
      if (thermal) {
        const top = y + height + (source.hull ? 68 : 46);
        const gradient = ctx.createLinearGradient(x, 0, x + w, 0);
        for (const stop of thermalStops) gradient.addColorStop(stop.at, stop.colour);
        ctx.fillStyle = gradient;
        ctx.fillRect(x, top, w, 7);
        ctx.font = this.font(14);
        ctx.fillStyle = k.text;
        thermalTicks(thermal.display).forEach((tick, n) => {
          ctx.textAlign = n === 0 ? 'left' : n === 1 ? 'center' : 'right';
          ctx.fillText(n === 2 ? tick + i18n.unitSpace() + '°C' : tick, x + n * w / 2, top + 24, w / 3);
        });
        ctx.textAlign = 'left';
        if (picture.thermal) ctx.fillText(thermalCaption(thermal.instants.t_s[i] - source.onset, picture.thermal.peak, thermal.range_C), x, top + 46, w);
      }
      x += w + gap;
    });
  }

  /** The hull check over one picture: drawn opaque on a scratch canvas at the
   *  output's pixel size, then laid over at 50 % as on the board. */
  private hull(projection: HullProjection, place: ReturnType<typeof placement>, x: number, y: number, w: number, h: number): void {
    const pw = Math.max(1, Math.round(w * this.scale)), ph = Math.max(1, Math.round(h * this.scale));
    this.scratch ??= document.createElement('canvas');
    this.scratch.width = pw;
    this.scratch.height = ph;
    const g = this.scratch.getContext('2d')!;
    g.fillStyle = this.k.hull;
    hullSquares(g, projection, place, pw / place.width);
    this.ctx.save();
    this.ctx.globalAlpha = 0.5;
    this.ctx.drawImage(this.scratch, x, y, w, h);
    this.ctx.restore();
  }
  private scratch?: HTMLCanvasElement;

  private scene(r: Rect, index: number): void {
    const { ctx, k, source } = this;
    const inner = this.panel(r, i18n.t("3-D flame in the site"));
    const scene = source.scene;
    if (!scene) return;
    scene.setFrame(index);
    const pw = Math.round(inner.w * this.scale), ph = Math.round(inner.h * this.scale);
    const rendered = scene.renderTo(pw, ph);
    ctx.drawImage(rendered, inner.x, inner.y, inner.w, inner.h);
    ctx.font = this.font(14);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    for (const label of scene.labelsAt(pw, ph)) {
      const text = (label.id ? source.labelText?.(label.id, index) : undefined) ?? label.text;
      const w = ctx.measureText(text).width + 14;
      // Above its point, or (the fire's) hanging below it, and whole at the panel's edge, as on the board.
      const px = label.x / this.scale, py = label.y / this.scale, middle = py + (label.below ? 16 : -16);
      const by = keepWhole([px, py], { x: px - w / 2, y: middle - 11, w, h: 22 }, inner.w, inner.h);
      if (!by) continue;
      const x = inner.x + px + by[0], y = inner.y + middle + by[1];
      ctx.fillStyle = k.label;
      // A gauge whose plot is shown keeps its pressed outline, as on the board.
      ctx.strokeStyle = label.pressed ? k.accent : k.border;
      ctx.beginPath();
      ctx.roundRect(x - w / 2, y - 11, w, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = k.text;
      ctx.fillText(text, x - w / 2 + 7, y + 1);
    }
    ctx.textBaseline = 'alphabetic';
  }

  private plots(r: Rect, time: number): void {
    const { specs, bands, moments, window } = this.source.plots;
    const inner = this.panel(r, i18n.t("Plots"));
    if (!specs.length) return;
    const keys = (['noHull', 'outsideFrame'] as const).filter((kind) => bands.some((b) => b.kind === kind));
    const reserved = keys.length * 24 + (keys.length ? 8 : 0);
    // Each plot is as tall as its title and legend and one drawing height shared by all,
    // so a plot with a longer legend keeps its curve. Where that would leave no plot room
    // for a curve (legends of a dozen rows), the plots share the panel equally as before:
    // the plots with short legends keep theirs.
    const last = specs.length - 1;
    const layouts = specs.map((spec) => this.legendLayout(spec, inner.w, window));
    const around = layouts.map((l, n) => 50 + 20 * (l.rows - 1) + (n === last ? 36 : 8) + 8);
    const drawing = (inner.h - reserved - around.reduce((a, b) => a + b, 0)) / specs.length;
    const equal = drawing < 30;
    let top = inner.y;
    specs.forEach((spec, n) => {
      const h = equal ? (inner.h - reserved) / specs.length : around[n] + drawing;
      this.plot({ x: inner.x, y: top, w: inner.w, h: h - 8 }, spec, layouts[n], bands, moments, window, time, n === 0, n === last);
      top += h;
    });
    const { ctx } = this;
    keys.forEach((kind, n) => {
      const key = qualityKey(kind), y = inner.y + inner.h - reserved + 12 + n * 24;
      const colour = getComputedStyle(document.documentElement).getPropertyValue(key.token).trim();
      ctx.fillStyle = colour;
      ctx.globalAlpha = kind === 'noHull' ? 0.4 : 0.45;
      ctx.fillRect(inner.x, y - 10, 16, 14);
      ctx.globalAlpha = 1;
      ctx.font = this.font(14); ctx.textAlign = 'left'; ctx.fillStyle = this.k.dim;
      ctx.fillText(key.text, inner.x + 24, y + 2, inner.w - 24);
    });
  }

  /** Where each legend entry of a plot sits (its row and its offset in the row) at
   *  `width`, laid out once for the event: each entry as wide as its widest reading over
   *  the event (the value held at its start included), so neither the legend nor the
   *  curve below it moves from frame to frame. */
  private legendLayout(spec: PlotSpec, width: number, window: [number, number]): { rows: number; at: { x: number; row: number }[] } {
    const { ctx } = this;
    const scale = spec.scale ?? 1;
    const decimals = readoutDecimals(spec, window);
    ctx.font = this.font(14);
    const at: { x: number; row: number }[] = [];
    let row = 0, lx = 0;
    for (const line of spec.lines) {
      // A missing sample (an empty cell) reads '–', measured with null below.
      const start = valueAt(line.t, line.v, window[0]);
      let hi = 0, lo = 0;
      if (start !== null && Number.isFinite(start)) { hi = Math.max(hi, start); lo = Math.min(lo, start); }
      for (let i = 0; i < line.t.length; i++) {
        if (line.t[i] < window[0] || line.t[i] > window[1] || !Number.isFinite(line.v[i])) continue;
        hi = Math.max(hi, line.v[i]); lo = Math.min(lo, line.v[i]);
      }
      const reading = Math.max(...[hi * scale, lo * scale, null].map((v) => ctx.measureText(`${line.label}  ${readoutText(v, decimals)}`).width));
      const w = 30 + reading + 18;
      if (lx + w > width && lx > 0) { lx = 0; row++; }
      at.push({ x: lx, row });
      lx += w;
    }
    return { rows: row + 1, at };
  }

  private plot(r: Rect, spec: PlotSpec, layout: { rows: number; at: { x: number; row: number }[] }, bands: Band[],
    moments: Moment[], window: [number, number], time: number, first: boolean, last: boolean): boolean {
    const { ctx, k, source } = this;
    const scale = spec.scale ?? 1;
    const [t0, t1] = window;
    // Title and the legend, which reads the values at the playback time.
    ctx.textAlign = 'left';
    ctx.fillStyle = k.text;
    ctx.font = this.font(16, 600);
    ctx.fillText(`${spec.title} (${spec.unit})`, r.x, r.y + 16);
    ctx.font = this.font(14);
    const decimals = readoutDecimals(spec, window);
    // A legend never runs into the next plot: rows past this block are left out, and the
    // title says how many entries that leaves out.
    const lastRow = Math.max(0, Math.floor((r.h - 38 + 4) / 20));
    const omitted = layout.at.filter((a) => a.row > lastRow).length;
    if (omitted) {
      ctx.textAlign = 'right';
      ctx.fillText(i18n.t("{p1} more not shown", { p1: omitted }), r.x + r.w, r.y + 16);
      ctx.textAlign = 'left';
    }
    spec.lines.forEach((line, n) => {
      if (layout.at[n].row > lastRow) return;
      const value = valueAt(line.t, line.v, time);
      const text = `${line.label}  ${readoutText(value === null ? null : value * scale, decimals)}`;
      const lx = r.x + layout.at[n].x, ly = r.y + 38 + 20 * layout.at[n].row;
      this.lineStyle(line);
      ctx.beginPath(); ctx.moveTo(lx, ly - 5); ctx.lineTo(lx + 24, ly - 5); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = k.dim;
      ctx.fillText(text, lx + 30, ly);
    });
    const X0 = r.x + 58, X1 = r.x + r.w - 8, Y0 = r.y + 38 + 20 * (layout.rows - 1) + 12, Y1 = r.y + r.h - (last ? 36 : 8);
    if (Y1 - Y0 < 30) return false;
    const x = (t: number) => X0 + ((t - t0) / Math.max(t1 - t0, 1e-9)) * (X1 - X0);
    let hi = -Infinity, lo = 0;
    for (const line of spec.lines) for (let i = 0; i < line.t.length; i++) {
      if (line.t[i] < t0 || line.t[i] > t1 || !Number.isFinite(line.v[i])) continue;
      hi = Math.max(hi, line.v[i] * scale); lo = Math.min(lo, line.v[i] * scale);
    }
    const extent = valueExtent(lo, Number.isFinite(hi) ? hi : 1, Math.max(2, Math.round((Y1 - Y0) / 34)));
    const y = (v: number) => Y1 - ((v - extent.lo) / Math.max(extent.hi - extent.lo, 1e-12)) * (Y1 - Y0);
    // Lines and bands end at the frame's time when the board draws them as the event plays.
    const end = this.source.plots.reveal ? Math.min(Math.max(x(time), X0), X1) : X1;
    for (const band of bands) {
      const a = Math.max(x(band.from), X0), b = Math.min(x(band.to), end);
      if (b <= a) continue;
      ctx.fillStyle = band.kind === 'noHull' ? k.warn : k.dim;
      ctx.globalAlpha = band.kind === 'noHull' ? 0.16 : 0.2;
      ctx.fillRect(a, Y0, Math.max(b - a, 2), Y1 - Y0);
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = k.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = k.dim;
    ctx.font = this.font(13);
    ctx.textAlign = 'right';
    for (const tick of extent.ticks) {
      ctx.beginPath(); ctx.moveTo(X0, y(tick)); ctx.lineTo(X1, y(tick)); ctx.stroke();
      ctx.fillText(fmt(tick), X0 - 6, y(tick) + 4);
    }
    ctx.textAlign = 'center';
    for (const tick of niceTicks(t0 - source.onset, t1 - source.onset, Math.max(3, Math.round((X1 - X0) / 90)))) {
      const px = x(tick + source.onset);
      ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.moveTo(px, Y0); ctx.lineTo(px, Y1); ctx.stroke();
      ctx.globalAlpha = 1;
      if (last) ctx.fillText((tick > 0 ? '+' : '') + fmt(tick), px, Y1 + 17);
    }
    if (last) { ctx.textAlign = 'right'; ctx.fillText(i18n.t("Time from the onset (s)"), X1, Y1 + 34); }
    const marks = moments.some((m) => Math.abs(m.t - source.onset) < 1e-6) ? moments : [{ t: source.onset, label: i18n.t("Onset") }, ...moments];
    ctx.strokeStyle = k.faint;
    ctx.setLineDash([2, 4]);
    let labelEnd = -Infinity, row = 0;
    for (const m of [...marks].sort((a, b) => a.t - b.t)) {
      if (m.t < t0 || m.t > t1) continue;
      const px = x(m.t);
      ctx.beginPath(); ctx.moveTo(px, Y0); ctx.lineTo(px, Y1); ctx.stroke();
      if (first) {
        ctx.fillStyle = k.dim;
        ctx.font = this.font(12);
        // Right of its line, or left of it where it would run past the plot's edge.
        const width = ctx.measureText(m.label).width, before = px + 4 + width > X1;
        const start = before ? px - 4 - width : px + 4;
        row = start < labelEnd ? row + 1 : 0;
        ctx.textAlign = before ? 'right' : 'left';
        ctx.fillText(m.label, before ? px - 4 : px + 4, Y0 + 12 + row * 14);
        labelEnd = start + width + 4;
      }
    }
    ctx.setLineDash([]);
    ctx.save();
    ctx.beginPath(); ctx.rect(X0 - 2, Y0 - 2, end - X0 + (end < X1 ? 2 : 4), Y1 - Y0 + 4); ctx.clip();
    for (const line of spec.lines) {
      this.lineStyle(line);
      ctx.beginPath();
      for (const [a, b] of runs(line.t)) {
        let pen = false;
        for (let i = a; i < b; i++) {
          if (line.t[i] < t0 - 1 || line.t[i] > t1 + 1 || !Number.isFinite(line.v[i])) { pen = false; continue; }
          if (pen) ctx.lineTo(x(line.t[i]), y(line.v[i] * scale)); else ctx.moveTo(x(line.t[i]), y(line.v[i] * scale));
          pen = true;
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.strokeStyle = k.cursor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(x(time), Y0); ctx.lineTo(x(time), Y1); ctx.stroke();
    ctx.setLineDash([]);
    return true;
  }

  private lineStyle(line: PlotLine): void {
    const { ctx, k } = this;
    ctx.strokeStyle = resolve(colourOf(line), k);
    ctx.lineWidth = line.thin ? 1 : line.role === 'measured' || line.role === 'reference' || line.role === 'reconstructed' ? 2.5 : 2;
    ctx.globalAlpha = line.thin ? 0.5 : 1;
    ctx.setLineDash(dash(dashOf(line)).map((d) => d * 1.4));
    ctx.lineJoin = 'round';
  }
}

/** An H.264 codec string the engine encodes at this size, best profile first. */
async function pickCodec(width: number, height: number, bitrate: number): Promise<string> {
  if (typeof VideoEncoder === 'undefined') throw new Error(i18n.t("This browser engine cannot encode video (no WebCodecs)."));
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.420028']) {
    const { supported } = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate: VIDEO_FPS, avc: { format: 'avc' } });
    if (supported) return codec;
  }
  throw new Error(i18n.t("This browser engine cannot encode H.264 video at {p1} x {p2}.", { p1: width, p2: height }));
}

/** The instants a video shows, one per output frame. */
export function videoFrames(times: number[], options: Pick<VideoOptions, 'from' | 'to' | 'speed'>): number[] {
  const duration = Math.max(0, (options.to - options.from) / options.speed);
  const count = Math.max(1, Math.round(duration * VIDEO_FPS) + 1);
  return Array.from({ length: count }, (_, k) => Math.max(0,
    instantAt(times, (k === count - 1 ? options.to : options.from + (k / VIDEO_FPS) * options.speed) + 1e-6)));
}

export function latestMoment(moments: Moment[], t: number, window: [number, number]): Moment | undefined {
  return moments.filter((m) => m.t >= window[0] && m.t <= window[1] && m.t <= t && t - m.t < 1.5)
    .reduce<Moment | undefined>((best, m) => !best || m.t > best.t ? m : best, undefined);
}

export function checkExportSignal(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException(i18n.t("The export was cancelled."), 'AbortError');
}

/**
 * Encode the composition from `from` to `to` as an MP4. Each instant is drawn once
 * and held for as many frames as the speed gives it.
 */
export async function encodeVideo(
  composer: Composer, times: number[], options: VideoOptions,
  progress: (done: number, total: number) => void, signal?: AbortSignal,
): Promise<Uint8Array> {
  const { width, height } = composer.canvas;
  const bitrate = width >= 1920 ? 10_000_000 : 5_000_000;
  const codec = await pickCodec(width, height, bitrate);
  checkExportSignal(signal);
  const frames = videoFrames(times, options);
  const samples: Mp4Sample[] = [];
  let avcC: Uint8Array | null = null;
  let colour: Mp4Colour | undefined;
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (samples.length && chunk.timestamp <= samples[samples.length - 1].timestamp_us) {
        failure = new Error(i18n.t("The video encoder reordered frames. This export cannot be written as a playable MP4."));
        return;
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, timestamp_us: chunk.timestamp, key: chunk.type === 'key' });
      const description = meta?.decoderConfig?.description;
      if (description && !avcC) {
        avcC = description instanceof ArrayBuffer ? new Uint8Array(description.slice(0))
          : new Uint8Array((description as ArrayBufferView).buffer.slice((description as ArrayBufferView).byteOffset,
            (description as ArrayBufferView).byteOffset + (description as ArrayBufferView).byteLength));
      }
      colour ??= mp4Colour(meta?.decoderConfig?.colorSpace);
    },
    error: (e) => { failure = e instanceof Error ? e : new Error(String(e)); },
  });
  encoder.configure({ codec, width, height, bitrate, framerate: VIDEO_FPS, avc: { format: 'avc' }, latencyMode: 'quality' });
  try {
    let drawn = -1, lastTime = NaN;
    let planes: Uint8Array | undefined;
    for (let k = 0; k < frames.length; k++) {
      checkExportSignal(signal);
      if (failure) throw failure;
      // An instant is drawn and converted once, however many frames hold it.
      const time = k === frames.length - 1 ? options.to : options.from + k / VIDEO_FPS * options.speed;
      const shownTime = composer.frameTime(frames[k], time);
      if (frames[k] !== drawn || shownTime !== lastTime || !planes) {
        await composer.draw(frames[k], time);
        lastTime = shownTime;
        drawn = frames[k];
        planes = rgbaToI420(composer.pixels(), width, height, planes);
      }
      checkExportSignal(signal);
      const frame = new VideoFrame(planes, {
        format: 'I420', codedWidth: width, codedHeight: height, colorSpace: I420_COLOUR,
        timestamp: Math.round((k * 1e6) / VIDEO_FPS), duration: Math.round(1e6 / VIDEO_FPS),
      });
      try { encoder.encode(frame, { keyFrame: k % (2 * VIDEO_FPS) === 0 }); }
      finally { frame.close(); }
      while (encoder.encodeQueueSize > 6) {
        await new Promise((r) => setTimeout(r, 2));
        checkExportSignal(signal);
        if (failure) throw failure;
      }
      progress(k + 1, frames.length);
    }
    await encoder.flush();
    checkExportSignal(signal);
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (failure) throw failure;
  if (!avcC) throw new Error(i18n.t("The video encoder gave no decoder configuration."));
  const bytes = muxMp4({ width, height, avcC, fps: VIDEO_FPS, samples, colour });
  checkExportSignal(signal);
  return bytes;
}

export async function encodePng(composer: Composer, index: number, signal?: AbortSignal, time?: number): Promise<Blob> {
  checkExportSignal(signal);
  await composer.draw(index, time);
  checkExportSignal(signal);
  const blob = await new Promise<Blob>((resolve, reject) => composer.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG'))), 'image/png'));
  checkExportSignal(signal);
  return blob;
}
