import { fillTemplate, joinPath, type ThermalCamera } from '../core/flame-analysis';
import { readTemperature, type AnalysisSource } from '../io/flame-analysis-source';
import { resultRampRgb } from '../scene/fds-results';
import { h } from './dom';
import * as i18n from './i18n';

const celsius = (dK: number): number => (2 * dK - 5463) / 20;
const degrees = (c: number): string => i18n.formatQuantity(c, '°C');

export function thermalColour(dK: number, display: ThermalCamera['display']): [number, number, number, number] {
  if (!dK) return [0, 0, 0, 0];
  // Twentieths of a degree keep the exact 273.15 offset at decikelvin boundaries.
  const c = dK * 2 - 5463, min = display.min_C * 20, max = display.max_C * 20;
  const start = display.greyFrom_C === undefined ? min - 6000 : display.greyFrom_C * 20;
  if (c < min) {
    // Lift the cold end of the grey scale so ambient scene details stay visible.
    const grey = Math.round(255 * Math.sqrt(Math.max(0, (c - start) / (min - start))));
    return [grey, grey, grey, 255];
  }
  return [...resultRampRgb((c - min) / (max - min)), 255];
}

export function temperatureText(dK: number, range?: ThermalCamera['range_C']): string {
  if (!dK) return i18n.t("no value");
  const c = celsius(dK);
  if (range && c < range[0]) return i18n.t("below {p1}", { p1: degrees(range[0]) });
  if (range && c > range[1]) return i18n.t("above {p1}", { p1: degrees(range[1]) });
  return degrees(Math.round(c));
}

export function thermalCaption(relative: number, peak: number, range?: ThermalCamera['range_C']): string {
  const t = (relative > 0 ? '+' : '') + i18n.formatNumber(relative, 1);
  const raw = temperatureText(peak), calibrated = temperatureText(peak, range);
  return i18n.t("IR picture at {t} s · max {peak}", { t, peak: raw === calibrated ? raw : i18n.t("{p1} ({p2})", { p1: raw, p2: calibrated }) });
}

export const thermalTicks = ({ min_C, max_C }: ThermalCamera['display']): string[] =>
  [min_C, min_C / 2 + max_C / 2, max_C].map(c => i18n.formatNumber(c));

// Breakpoints of the shared scalar ramp. Linear interpolation between these colours is exact.
export const thermalStops = [0, 0.125, 0.375, 0.625, 0.875, 1].map(at =>
  ({ at, colour: `rgb(${resultRampRgb(at).join(',')})` }));

export function thermalBar(camera: ThermalCamera): HTMLElement {
  const ticks = thermalTicks(camera.display);
  const ramp = h('div', { class: 'fds-results__ramp' });
  ramp.style.background = `linear-gradient(90deg, ${thermalStops.map(s => s.colour + ' ' + s.at * 100 + '%').join(',')})`;
  return h('div', { class: 'flame-analysis__thermal-scale', title: i18n.t("Temperature (°C)") }, [
    ramp,
    h('div', { class: 'flame-analysis__thermal-ticks' }, ticks.map((v, i) => h('span', {}, [i === 2 ? v + i18n.unitSpace() + '°C' : v]))),
  ]);
}

/** Margin of an IR close-up around the event's hot region, as a share of the picture's longer side. */
const CLOSEUP_MARGIN = 1 / 8;

/**
 * The close-up of an IR camera, `[x, y, width, height]` in picture pixels: the region its
 * hot-region outlines cover over the whole event, widened by an eighth of the picture's
 * longer side so the scene just around the flame (the source, the ground) stays in view.
 * Null without outlines, or when the close-up would be nearly the whole picture. One region
 * for the event, so the tile does not move or rescale while the event plays.
 */
export function thermalCloseup(size: readonly number[], outlines: readonly (readonly Float32Array[])[] | undefined): [number, number, number, number] | null {
  const [width, height] = size;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const rings of outlines ?? []) for (const ring of rings) for (let i = 0; i < ring.length; i += 2) {
    x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]);
    y0 = Math.min(y0, ring[i + 1]); y1 = Math.max(y1, ring[i + 1]);
  }
  if (!(x1 >= x0 && y1 >= y0)) return null;
  const margin = Math.round(Math.max(width, height) * CLOSEUP_MARGIN);
  // Outline vertices are pixel centres: the pixels x0..x1 span x1 - x0 + 1 columns.
  const left = Math.max(0, Math.floor(x0) - margin), top = Math.max(0, Math.floor(y0) - margin);
  const right = Math.min(width, Math.ceil(x1) + 1 + margin), bottom = Math.min(height, Math.ceil(y1) + 1 + margin);
  const w = right - left, h = bottom - top;
  if (w <= 0 || h <= 0 || w * h > 0.9 * width * height) return null;
  return [left, top, w, h];
}

export interface ThermalPicture { canvas: HTMLCanvasElement; data: Uint16Array; peak: number }

/** Small camera-local cache. A cached canvas is immutable and remains drawable while a
 * dialog or a composition holds it, including after eviction. */
export class ThermalPictures {
  private cache = new Map<number, Promise<ThermalPicture>>();
  private colours: Uint32Array;

  constructor(readonly camera: ThermalCamera, private source: AnalysisSource, private folder: string) {
    const rgba = new Uint8Array(65536 * 4);
    for (let dk = 1; dk < 65536; dk++) rgba.set(thermalColour(dk, camera.display), dk * 4);
    this.colours = new Uint32Array(rgba.buffer);
  }

  get(index: number): Promise<ThermalPicture> {
    let pending = this.cache.get(index);
    if (pending) this.cache.delete(index);
    else {
      pending = this.decode(index);
      void pending.catch(() => { if (this.cache.get(index) === pending) this.cache.delete(index); });
    }
    this.cache.set(index, pending);
    if (this.cache.size > 3) this.cache.delete(this.cache.keys().next().value!);
    return pending;
  }

  private async decode(index: number): Promise<ThermalPicture> {
    const c = this.camera;
    const path = joinPath(this.folder, fillTemplate(c.files.temperature, undefined, c.instants.stem[index]));
    const data = await readTemperature(this.source, path, c.size_px);
    const [width, height] = c.size_px;
    const canvas = h('canvas', { width, height });
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(width, height), rgba = new Uint32Array(image.data.buffer);
    let peak = 0;
    for (let i = 0; i < data.length; i++) {
      rgba[i] = this.colours[data[i]];
      if (data[i] > peak) peak = data[i];
    }
    ctx.putImageData(image, 0, 0);
    return { canvas, data, peak };
  }
}

/** Canvas may be letterboxed by object-fit in the full-size dialog. `origin` is where the
 *  canvas's first pixel sits in the picture: a close-up shows only part of it. */
export function thermalPointer(canvas: HTMLCanvasElement, output: HTMLElement, current: () => ThermalPicture | undefined,
  range?: ThermalCamera['range_C'], origin: () => readonly [number, number] = () => [0, 0]): void {
  canvas.onpointermove = e => {
    const frame = current(), box = canvas.getBoundingClientRect();
    if (!frame || !box.width || !box.height) { output.textContent = ''; return; }
    const scale = Math.min(box.width / canvas.width, box.height / canvas.height);
    const x = Math.floor((e.clientX - box.left - (box.width - canvas.width * scale) / 2) / scale);
    const y = Math.floor((e.clientY - box.top - (box.height - canvas.height * scale) / 2) / scale);
    const [ox, oy] = origin();
    output.textContent = x >= 0 && x < canvas.width && y >= 0 && y < canvas.height
      ? temperatureText(frame.data[(y + oy) * frame.canvas.width + x + ox], range) : '';
  };
  canvas.onpointerenter = canvas.onpointermove;
  canvas.onpointerleave = () => { output.textContent = ''; };
}
