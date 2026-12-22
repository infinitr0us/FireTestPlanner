import { describe, expect, it } from 'vitest';
import { keepWhole } from './labels';

describe('a label at the edge of the view', () => {
  // A label over the middle of what it names, unless the point is given.
  const at = (x: number, y: number, w = 80, h = 18, point: [number, number] = [x + w / 2, y + h / 2]): [number, number] | null => keepWhole(point, { x, y, w, h }, 600, 400);
  it('stays where it is when it is whole', () => {
    expect(at(200, 100)).toEqual([0, 0]);
    expect(at(3, 379)).toEqual([0, 0]);
  });
  it('moves in by as much as an edge would cut, and no further', () => {
    expect(at(-30, 100)).toEqual([33, 0]);
    expect(at(570, 100)).toEqual([-53, 0]);
    expect(at(200, -10)).toEqual([0, 13]);
    expect(at(200, 395)).toEqual([0, -16]);
    expect(at(-79, 399)).toEqual([82, -20]);
  });
  it('is out of the view with what it names once none of it would show', () => {
    expect([at(-80, 100), at(600, 100), at(200, -18), at(200, 400), at(-500, -500)]).toEqual([null, null, null, null, null]);
  });
  it('shows for as long as what it names does, also when it hangs below or above that point', () => {
    expect(at(200, 402, 80, 18, [240, 398])).toEqual([0, -23]);
    expect(at(200, -25, 80, 18, [240, 2])).toEqual([0, 28]);
    expect(at(200, 406, 80, 18, [240, 402])).toBeNull();
  });
  it('shows its start when it is longer than the view is wide', () => {
    expect(at(-100, 100, 700)).toEqual([103, 0]);
    expect(at(50, 100, 700)).toEqual([-47, 0]);
  });
  it('is left alone in a view without a size yet', () => {
    expect(keepWhole([40, 9], { x: 0, y: 0, w: 80, h: 18 }, undefined as never, undefined as never)).toBeNull();
  });
});
