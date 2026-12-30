// Runs in the page, for src/movement.ts: whether a thing can be seen, by what lies on top where it
// is drawn, how far the end of a line is from the thing it ends at, and what jumps from one moment
// to the next. Our own, not HyperFrames'.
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
  const takeOut = (elements) => {
    for (const [element, value, priority] of hidden) {
      element.style.setProperty('opacity', value, priority);
    }
    hidden = elements.map((element) => {
      const { style } = element;
      const was = [style.getPropertyValue('opacity'), style.getPropertyPriority('opacity')];
      style.setProperty('opacity', '0', 'important');
      return [element, ...was];
    });
  };
  /** Takes some things out of the picture, or with none puts back what was taken out. */
  window.__movementHide = (selectors) =>
    takeOut(selectors.flatMap((selector) => [...document.querySelectorAll(selector)]));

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

  /** The words and names are the page's own, and a face changes at once. */
  const LEFT = '.words, .tag, .formula, defs, [data-mood], [data-lent]';
  /** What moves, and from when to when. Of a stagger each has a time of its own. */
  const spansOf = (tween, from = 0) => {
    const at = from + tween.startTime();
    if (tween.timeline && !tween.vars.keyframes) {
      return tween.timeline.getChildren(true, true, false).flatMap((one) => spansOf(one, at));
    }
    const targets = tween
      .targets()
      .filter((one) => one instanceof Element && one.parentElement?.closest('section'))
      // The page carries a thing into the next picture by the group with `data-way`.
      .filter((one) => !one.closest(LEFT) && !one.matches('[data-way]'));
    return [{ targets, at, end: at + tween.totalDuration(), once: tween.duration() }];
  };
  const spans = () =>
    window.__timelines.main.getChildren(true, true, false).flatMap((one) => spansOf(one));
  const seek = (time) => window.__timelines.main.totalTime(time, true);
  /**
   * In seconds, to both sides of a moment: two of the steps that GSAP counts in. What only goes on
   * moving, and is not fast, is then in the same place on both: GSAP rounds that to 0.0001 px.
   */
  const BESIDE = 2e-7;

  const matrixOf = (element) => DOMMatrix.fromMatrix(element.getScreenCTM());
  const corners = (x, y, width, height) => [
    new DOMPoint(x, y),
    new DOMPoint(x + width, y),
    new DOMPoint(x + width, y + height),
    new DOMPoint(x, y + height),
  ];
  /** Points along a shape, or around its box, in its own numbers. */
  const outlineOf = (shape) => {
    const long = shape instanceof SVGGeometryElement ? shape.getTotalLength() : 0;
    if (long > 0) {
      return Array.from({ length: 25 }, (_, i) => shape.getPointAtLength((long * i) / 24));
    }
    const { x, y, width, height } = shape.getBBox();
    return corners(x, y, width, height);
  };
  const through = (lines, matrix) =>
    lines.map((line) =>
      line.map((point) => new DOMPoint(point.x, point.y).matrixTransform(matrix)),
    );
  const gapTo = ({ x, y }, line) =>
    Math.min(
      ...line.map((from, i) => {
        const to = line[i + 1] ?? from;
        const [right, down] = [to.x - from.x, to.y - from.y];
        const along = ((x - from.x) * right + (y - from.y) * down) / (right ** 2 + down ** 2 || 1);
        const share = Math.max(0, Math.min(1, along));
        return Math.hypot(x - from.x - share * right, y - from.y - share * down);
      }),
    );
  /**
   * How far apart two pictures of the same lines are: the longest way from a point of one to the
   * line of the other, so that a disc that has turned is where it was.
   */
  const apart = (from, to, limit) =>
    Math.max(
      0,
      ...from.map((line, i) => {
        const other = to[i];
        const ways = line.map(({ x, y }, k) =>
          other[k] ? Math.hypot(x - other[k].x, y - other[k].y) : Infinity,
        );
        if (Math.max(...ways) <= limit) return Math.max(...ways);
        return Math.max(...line.map((a) => gapTo(a, other)), ...other.map((a) => gapTo(a, line)));
      }),
    );
  const sidesOf = (lines) => {
    const [xs, ys] = ['x', 'y'].map((key) => lines.flat().map((point) => point[key]));
    return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  };
  /** Further in the frame than the limit: what flies in begins at its very edge. */
  const isInside = (lines, limit) => {
    const [left, right, top, bottom] = sidesOf(lines);
    const [wide, high] = [innerWidth - limit, innerHeight - limit];
    return right > limit && bottom > limit && left < wide && top < high;
  };
  const isLarge = (lines, limit) => {
    const [left, right, top, bottom] = sidesOf(lines);
    return Math.max(right - left, bottom - top) > limit;
  };
  /** What a viewer sees happen at once between two moments; undefined where nothing does. */
  const jumpOf = (from, to, [was, is], limit, pop) => {
    if (Math.abs(is - was) >= pop) {
      const seen = is > was ? to : from;
      // Nobody misses what is as small as a way that nobody sees.
      if (!isInside(seen, limit) || !isLarge(seen, limit)) return undefined;
      return { px: 0, pops: is > was ? 'in' : 'out', box: sidesOf(seen) };
    }
    // What is fainter nobody sees go.
    if (Math.min(was, is) < 0.2 || ![from, to].some((one) => isInside(one, limit))) {
      return undefined;
    }
    const px = apart(from, to, limit);
    return px > limit ? { px, pops: '' } : undefined;
  };

  /** Who moves it. A part of a figure can be moved by the page's acting and by the writer. */
  const moverOf = (element) => {
    const scene = element.closest('section').id;
    const isNamed = element.closest('[id]').id.startsWith(`${scene}-`);
    const isLayer = element.matches('[id^="camera-"], [id^="place-"], [data-free]');
    let by = element.closest('[id^="act-"]') ? 'figure' : 'writer';
    if (element.closest('.stage') ? !isNamed : isLayer) by = 'page';
    return { selector: nameOf(element), by };
  };
  const sideOf = (element) => {
    const mover = moverOf(element);
    return { scene: element.closest('section').id, selector: mover.selector, movers: [mover] };
  };
  /** How it stands in what is around it, whatever that does meanwhile; an html thing by its box. */
  const standingOf = (element) => {
    const { opacity, visibility } = getComputedStyle(element);
    const own = visibility === 'hidden' ? 0 : Number(opacity);
    const all = { own, around: opacityOf(element.parentElement), up: new DOMMatrix() };
    if (!element.getScreenCTM) {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { ...all, by: new DOMMatrix([width, 0, 0, height, left, top]) };
    }
    if (element.parentElement.getScreenCTM) all.up = matrixOf(element.parentElement);
    return { ...all, by: all.up.inverse().multiply(matrixOf(element)) };
  };
  /** What is seen of it now, in the numbers that `by` moves; none while it is shrunk to nothing. */
  const linesIn = (element) => {
    if (!element.getScreenCTM) return [corners(0, 0, 1, 1)];
    const back = matrixOf(element).inverse();
    const shapes = Number.isNaN(back.a) ? [] : shapesOf(element).filter(paints);
    return shapes.flatMap((one) => through([outlineOf(one)], back.multiply(matrixOf(one))));
  };
  /** Far below any limit: most calls begin and end like this, and their lines are not looked at. */
  const isAsBefore = (a, b, pop) =>
    Math.abs(a.own - b.own) < pop &&
    ['a', 'b', 'c', 'd'].every((key) => Math.abs(a.by[key] - b.by[key]) < 0.002) &&
    ['e', 'f'].every((key) => Math.abs(a.by[key] - b.by[key]) < 1);

  // Each scene is asked while the next one is on the page.
  const shown = document.createElement('style');
  shown.textContent = 'section { visibility: visible !important; }';
  const withAll = (asks) => {
    document.head.append(shown);
    try {
      return asks();
    } finally {
      shown.remove();
    }
  };

  const areaOf = ([left, right, top, bottom]) =>
    Math.max(0, right - left) * Math.max(0, bottom - top);
  /** Whether one takes the place of the other: both lie mostly on what they share. */
  const isSwap = (one, other) => {
    if (one.pops + other.pops !== 'inout' && one.pops + other.pops !== 'outin') return false;
    const shared = one.box.map((side, i) => Math[i % 2 ? 'min' : 'max'](side, other.box[i]));
    return 2 * areaOf(shared) > Math.max(areaOf(one.box), areaOf(other.box));
  };
  /** The jumps that were told last, for a look at each. */
  let jumped = [];
  /** The page just before or just after one of them, whole or with nothing but the thing itself. */
  window.__movementBeside = (nr, side, alone) => {
    const { element, time } = jumped[nr];
    takeOut([]);
    seek(time + side * BESIDE);
    for (const one of document.querySelectorAll('[data-start]')) {
      const since = time - one.dataset.start;
      one.style.visibility = since >= 0 && since < one.dataset.duration ? 'visible' : 'hidden';
    }
    const others = [];
    for (let one = element; alone && one !== document.body; one = one.parentElement) {
      others.push(...[...one.parentElement.children].filter((other) => other !== one));
    }
    takeOut(others.filter((one) => one.style));
  };
  /** What jumps, comes or goes at once within a scene, as a call on it starts or ends. */
  window.__movementJumps = (limit, pop) =>
    withAll(() => {
      const times = new Map();
      for (const { targets, at, end } of spans()) {
        for (const time of [at, end].map((one) => Math.round(one * 1e7) / 1e7)) {
          const there = targets.filter((one) => {
            const { start, duration } = one.closest('section').dataset;
            return time - start > 0.01 && time - start < duration - 0.01;
          });
          if (there.length > 0) times.set(time, new Set([...(times.get(time) ?? []), ...there]));
        }
      }
      jumped = [...times]
        .sort(([a], [b]) => a - b)
        .flatMap(([time, targets]) => {
          seek(time - BESIDE);
          const before = new Map([...targets].map((one) => [one, standingOf(one)]));
          seek(time + BESIDE);
          const changed = [...before].flatMap(([element, a]) => {
            const b = standingOf(element);
            return isAsBefore(a, b, pop) ? [] : [{ element, a, b, lines: linesIn(element) }];
          });
          const unknown = changed.filter(({ lines }) => lines.length === 0);
          if (unknown.length > 0) seek(time - BESIDE);
          for (const one of unknown) one.lines = linesIn(one.element);
          const jumps = changed.flatMap(({ element, a, b, lines }) => {
            if (lines.length === 0) return [];
            const [from, to] = [a, b].map(({ by }) => through(lines, a.up.multiply(by)));
            const seen = [a, b].map(({ own }) => own * Math.min(a.around, b.around));
            const jump = jumpOf(from, to, seen, limit, pop);
            return jump ? [{ ...jump, element, time }] : [];
          });
          return jumps.filter((one) => !jumps.some((other) => isSwap(one, other)));
        });
      return jumped.map(({ element, ...jump }) => ({ ...jump, sides: [sideOf(element)] }));
    });

  const isMoved = (element) => {
    const is = (key) => Number(gsap.getProperty(element, key));
    const off = [is('x'), is('y'), is('rotation') % 360, is('scaleX') - 1, is('scaleY') - 1];
    return off.some((one) => Math.abs(one) > 0.001) || is('opacity') !== 1;
  };
  /** What is not where the scene before has left it, of things that stay as they are by the script. */
  window.__movementCuts = (cuts, limit, pop) =>
    withAll(() => {
      const targets = [...new Set(spans().flatMap((one) => one.targets))];
      const read = (scene, thing) => {
        const own = document.getElementById(`${scene}-${thing}`);
        if (!own) return undefined;
        // In the numbers of the stage: where the camera is, is not asked here.
        const back = matrixOf(own.ownerSVGElement).inverse();
        const moved = targets.filter((one) => own.contains(one) && isMoved(one));
        const shapes = shapesOf(own).map((shape) => {
          const movers = moved.filter((one) => one.contains(shape)).map(moverOf);
          // What is not on the page has no outline to ask for.
          if (!paints(shape)) return { shape, movers, seen: 0, lines: [] };
          const lines = through([outlineOf(shape)], back.multiply(matrixOf(shape)));
          return { shape, movers, seen: opacityOf(shape), lines };
        });
        return { own, shapes };
      };
      return cuts.flatMap(({ scene, before, time, things }) => {
        seek(time - BESIDE);
        const old = things.map((thing) => read(before, thing));
        seek(time + BESIDE);
        return things.flatMap((thing, i) => {
          const [was, is] = [old[i], read(scene, thing)];
          if (!was || !is || was.shapes.length !== is.shapes.length) return [];
          const pairs = is.shapes.map((now, k) => [was.shapes[k], now]);
          const jumps = pairs.flatMap(([a, b]) => {
            const jump = jumpOf(a.lines, b.lines, [a.seen, b.seen], limit, pop);
            return jump ? [{ ...jump, a, b }] : [];
          });
          const [worst] = jumps.sort((one, other) => other.px - one.px);
          if (!worst) return [];
          const { a, b, ...jump } = worst;
          const isStill = ([{ lines, seen }, now]) =>
            Math.min(seen, now.seen) > 0 && apart(lines, now.lines, limit) <= limit;
          const isPart = pairs.some(isStill);
          const side = (scene, own, { shape, movers }) => ({
            ...{ scene, movers, selector: nameOf(isPart ? shape : own) },
          });
          return [{ ...jump, time, sides: [side(scene, is.own, b), side(before, was.own, a)] }];
        });
      });
    });

  /**
   * How far the joint of a part is moved from where it is fixed, other than by an x or a y. Asked
   * from a turn of `least` degrees on, and with a tenth of its size allowed, as HyperFrames does.
   */
  window.__movementJoints = (limit, least) =>
    withAll(() => {
      const found = new Map();
      for (const { targets, at, once } of spans()) {
        for (const element of targets.filter((one) => one.dataset.joint)) {
          const [x, y] = element.dataset.joint.split(' ').map(Number);
          let from;
          for (const share of [0, 0.25, 0.5, 0.75, 1]) {
            const time = at + share * once;
            seek(time);
            const now = Number(gsap.getProperty(element, 'rotation'));
            from ??= now;
            if (Math.abs(now - from) < least) continue;
            const up = matrixOf(element.parentElement);
            const there = new DOMPoint(x, y).matrixTransform(
              up.inverse().multiply(matrixOf(element)),
            );
            const [right, down] = ['x', 'y'].map((key) => Number(gsap.getProperty(element, key)));
            const [[is, was]] = through(
              [
                [
                  { x: there.x - right, y: there.y - down },
                  { x, y },
                ],
              ],
              up,
            );
            const px = Math.hypot(is.x - was.x, is.y - was.y);
            const { width, height } = element.getBoundingClientRect();
            const most = Math.max(limit, 0.1 * width, 0.1 * height, found.get(element)?.px ?? 0);
            // Not a number while what holds it is shrunk to nothing.
            if (!(px > most)) continue;
            const { joint } = element.dataset;
            found.set(element, { px, time, joint, sides: [sideOf(element)] });
          }
        }
      }
      return [...found.values()];
    });
})();
