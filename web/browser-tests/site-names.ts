// The names in the boards' 3-D site view: does its edge cut one?
interface SiteView {
  readonly renderer: { domElement: HTMLElement };
  readonly camera: { position: { x: number; y: number; z: number; set(x: number, y: number, z: number): void }; lookAt(v: unknown): void };
  readonly controls: { target: { x: number; y: number; z: number } };
  render(): void;
}

/** The names showing now, and whether each is whole inside the view. Less than a pixel is not
 *  showing: the page rounds sizes, so a name just outside can reach in by a hair. */
export function namesInView(view: SiteView): { text: string; whole: boolean }[] {
  const host = view.renderer.domElement.parentElement!, h = host.getBoundingClientRect();
  return [...host.querySelectorAll<HTMLElement>('.scene-label')].filter((e) => e.style.display !== 'none').map((e) => ({ text: e.textContent!, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.right > h.left + 1 && r.left < h.right - 1 && r.bottom > h.top + 1 && r.top < h.bottom - 1)
    .map(({ text, r }) => ({ text, whole: r.left >= h.left && r.right <= h.right && r.top >= h.top && r.bottom <= h.bottom }));
}

/** Once round the site in steps of 5 degrees: names seen, names cut, and names an edge moved in. Puts the view back. */
export function namesAllRound(view: SiteView): { seen: number; cut: string[]; moved: number } {
  const { x: tx, y: ty } = view.controls.target, { x, y, z } = view.camera.position;
  const out = { seen: 0, cut: [] as string[], moved: 0 };
  const look = (a: number): void => {
    view.camera.position.set(tx + (x - tx) * Math.cos(a) - (y - ty) * Math.sin(a), ty + (x - tx) * Math.sin(a) + (y - ty) * Math.cos(a), z);
    view.camera.lookAt(view.controls.target);
    view.render();
  };
  for (let i = 1; i <= 72; i++) {
    look((i * 5 * Math.PI) / 180);
    const names = namesInView(view);
    out.seen += names.length;
    out.cut.push(...names.filter((n) => !n.whole).map((n) => n.text));
    out.moved += [...view.renderer.domElement.parentElement!.querySelectorAll<HTMLElement>('.scene-label')]
      .filter((e) => e.style.display !== 'none' && !['', '0px', '0px 0px'].includes(e.style.translate)).length;
  }
  view.camera.position.set(x, y, z);
  view.camera.lookAt(view.controls.target);
  view.render();
  return out;
}
