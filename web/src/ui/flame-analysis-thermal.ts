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

/** Canvas may be letterboxed by object-fit in the full-size dialog. */
export function thermalPointer(canvas: HTMLCanvasElement, output: HTMLElement, current: () => ThermalPicture | undefined,
  range?: ThermalCamera['range_C']): void {
  canvas.onpointermove = e => {
    const frame = current(), box = canvas.getBoundingClientRect();
    if (!frame || !box.width || !box.height) { output.textContent = ''; return; }
    const scale = Math.min(box.width / canvas.width, box.height / canvas.height);
    const x = Math.floor((e.clientX - box.left - (box.width - canvas.width * scale) / 2) / scale);
    const y = Math.floor((e.clientY - box.top - (box.height - canvas.height * scale) / 2) / scale);
    output.textContent = x >= 0 && x < canvas.width && y >= 0 && y < canvas.height
      ? temperatureText(frame.data[y * canvas.width + x], range) : '';
  };
  canvas.onpointerenter = canvas.onpointermove;
  canvas.onpointerleave = () => { output.textContent = ''; };
}
