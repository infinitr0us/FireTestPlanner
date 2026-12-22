/**
 * Screen-space labels via CSS2DRenderer.
 *
 * HTML rather than sprite textures: labels stay crisp at any zoom, cost nothing to
 * restyle, and the dimension callouts end up looking like a drawing instead of
 * blurry billboards.
 */

import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';

export type LabelKind = 'object' | 'dimension' | 'warning';

export function makeLabel(text: string, kind: LabelKind = 'object', color?: string): CSS2DObject {
  const el = document.createElement('div');
  el.className = `scene-label scene-label--${kind}`;
  el.textContent = text;
  if (color) el.style.setProperty('--label-accent', color);
  const label = new CSS2DObject(el);
  // Labels must never swallow clicks meant for the viewport behind them.
  el.style.pointerEvents = 'none';
  return label;
}

/** How far to move a label's box (px, from the view's top left corner) so that the view's
 *  edge does not cut it: it stays whole for as long as the point it names, or any of it, is in
 *  the view. Null when neither is. One too long for the view keeps its start. */
export function keepWhole([px, py]: readonly [number, number], box: { x: number; y: number; w: number; h: number }, width: number, height: number, margin = 3): [number, number] | null {
  const point = px >= 0 && px <= width && py >= 0 && py <= height;
  if (!point && !(box.x < width && box.y < height && box.x + box.w > 0 && box.y + box.h > 0)) return null;
  const move = (at: number, length: number, room: number): number => Math.max(margin - at, Math.min(0, room - margin - length - at));
  return [move(box.x, box.w, width), move(box.y, box.h, height)];
}

/** Free the DOM node behind a label; CSS2DObject does not do this on removal. */
export function disposeLabel(label: CSS2DObject): void {
  label.element.remove();
}
