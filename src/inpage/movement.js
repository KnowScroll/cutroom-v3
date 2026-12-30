// Runs in the page, for src/movement.ts: whether a thing can be seen, by what lies on top where it
// is drawn, and how far the end of a line is from the thing it ends at. Our own, not HyperFrames'.
(() => {
  // A cover that no pointer can touch covers all the same.
  const touched = document.createElement('style');
  touched.textContent = '* { pointer-events: auto !important; }';

  const opacityOf = (element) => {
    if (getComputedStyle(element).visibility === 'hidden') return 0;
    let all = 1;
    for (let one = element; one instanceof Element; one = one.parentElement) {
      const { display, opacity } = getComputedStyle(one);
      all *= display === 'none' ? 0 : Number(opacity);
    }
    return all;
  };
  const isNone = (paint, opacity) =>
    paint === 'none' || /^rgba\(.*, 0\)$/.test(paint) || Number(opacity) === 0;
  const paints = (element) => {
    const style = getComputedStyle(element);
    if (element instanceof SVGSVGElement || element instanceof HTMLElement) {
      const isEmpty = isNone(style.backgroundColor, 1) && style.backgroundImage === 'none';
      if (isEmpty && !(element instanceof HTMLImageElement)) return false;
    } else if (element instanceof SVGGeometryElement) {
      const { fill, fillOpacity, stroke, strokeOpacity } = style;
      if (isNone(fill, fillOpacity) && isNone(stroke, strokeOpacity)) return false;
    }
    return opacityOf(element) > 0;
  };

  const DRAWN = 'path, rect, circle, ellipse, line, polygon, polyline, image, text, use';
  const shapesOf = (element) =>
    [element, ...element.querySelectorAll('*')].filter(
      (one) => one.matches(DRAWN) && !one.closest('defs, clipPath, mask, marker'),
    );
  /** Points spread over all that is seen of some shapes, in px of the frame. */
  const pointsOf = (shapes, count) =>
    shapes.filter(paints).flatMap((one) => {
      const [box, matrix] = [one.getBBox(), one.getScreenCTM()];
      if (!matrix) return [];
      const middle = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2);
      const long = one instanceof SVGGeometryElement ? one.getTotalLength() : 0;
      const along = Array.from({ length: long > 0 ? count : 0 }, (_, i) =>
        one.getPointAtLength((long * (i + 0.5)) / count),
      );
      return [middle, ...along].map(({ x, y }) => new DOMPoint(x, y).matrixTransform(matrix));
    });

  const nameOf = (element) => {
    const named = element.closest('[id]');
    const own = element.getAttribute('class')?.trim().split(/\s+/).join('.');
    if (named === element || !named?.closest('section > *')) {
      return element.id ? `#${element.id}` : `${element.localName}${own ? `.${own}` : ''}`;
    }
    return `#${named.id}`;
  };
  /** Whether the writer of this scene drew it, and neither the page nor another scene. */
  const isWriters = (element, scene) =>
    element.closest('section')?.id === scene &&
    !element.closest('.stage, .words, .tag, .formula, [id^="place-"]');

  const lookFor = (scene, selector, count) => {
    const element = document.querySelector(selector);
    const shapes = element ? shapesOf(element) : [];
    const points = pointsOf(shapes, count);
    const covers = new Map();
    let inside = 0;
    for (const { x, y } of points) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      inside += 1;
      const there = document.elementsFromPoint(x, y).filter(paints);
      // Where it is not among them it is not painted: a line that no pen has drawn yet.
      if (!there.some((one) => element.contains(one))) continue;
      const [top] = there;
      if (element.contains(top)) return { selector, on: 'top' };
      covers.set(top, (covers.get(top) ?? 0) + 1);
    }
    if (points.length === 0) {
      return { selector, on: shapes.some((one) => opacityOf(one) === 0) ? 'hidden' : 'nothing' };
    }
    if (inside === 0) return { selector, on: 'outside' };
    const [cover] = [...covers].sort(([, a], [, b]) => b - a)[0] ?? [];
    if (!cover) return { selector, on: 'hidden' };
    return { selector, on: 'under', cover: nameOf(cover), writers: isWriters(cover, scene) };
  };

  /** For each group how each of its things is seen; a group is done with the first that is on top. */
  window.__movementSeen = (scene, groups, count) => {
    document.head.append(touched);
    try {
      return groups.map((group) => {
        const all = [];
        for (const selector of group) {
          all.push(lookFor(scene, selector, count));
          if (all.at(-1).on === 'top') break;
        }
        return all;
      });
    } finally {
      touched.remove();
    }
  };

  let hidden = [];
  /** Takes some things out of the picture, or with none puts back what it took out. */
  window.__movementHide = (selectors) => {
    for (const [element, value, priority] of hidden) {
      element.style.setProperty('opacity', value, priority);
    }
    hidden = selectors.flatMap((selector) =>
      [...document.querySelectorAll(selector)].map((element) => {
        const { style } = element;
        const was = [style.getPropertyValue('opacity'), style.getPropertyPriority('opacity')];
        style.setProperty('opacity', '0', 'important');
        return [element, ...was];
      }),
    );
  };

  /** In px, from the end of a line to the middle of its thing; null when one of them is not there. */
  window.__movementGaps = (ties) =>
    ties.map(({ line, end, thing, middle }) => {
      const [path, own] = [document.querySelector(line), document.querySelector(thing)];
      const [from, to] = [path?.getScreenCTM?.(), own?.getScreenCTM?.()];
      // Chrome throws where a path is empty or not laid out, and that would end the run.
      const isThere = from && to && [path, own].every((one) => one.checkVisibility());
      const long = isThere ? path.getTotalLength() : 0;
      if (long === 0) return null;
      const { x, y } = path.getPointAtLength(end * long);
      const box = own.getBBox();
      const [a, b] = middle ?? [box.x + box.width / 2, box.y + box.height / 2];
      const [one, other] = [
        new DOMPoint(x, y).matrixTransform(from),
        new DOMPoint(a, b).matrixTransform(to),
      ];
      return Math.hypot(one.x - other.x, one.y - other.y);
    });
})();
