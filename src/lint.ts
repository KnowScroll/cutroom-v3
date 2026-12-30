// Written after packages/lint/src/rules/gsap.ts and core.ts of HyperFrames v0.8.34 (Apache-2.0,
// THIRD_PARTY.md): every rule of severity error for a fault that a page of ours can have, and two
// of its warnings, with its codes, severities and words. The tweens are read by `readTweens`, where
// HyperFrames has a parser.
import type { Raw } from './audit.ts';
import {
  isValues,
  onceOf,
  readMarkup,
  readTweens,
  stepsOf,
  type Tag,
  type Tween,
  type Values,
} from './refusals.ts';

type Found = Pick<Raw, 'code' | 'severity' | 'message' | 'selector' | 'fixHint'>;

/** One scene of the page, as if the page held no other. */
interface Page {
  scene: string;
  start: number;
  /** The seconds at which a scene starts, but for the first. */
  cuts: number[];
  /** The page's own rules, and those of the scene. */
  css: string;
  tags: Tag[];
  tweens: Tween[];
}

const between = (text: string, from: string, to: string) =>
  text.slice(text.indexOf(from) + from.length, text.indexOf(to));

/** An element and all it is in, from the inside out. */
const pathOf = (tag: Tag): Tag[] => [tag, ...(tag.parent ? pathOf(tag.parent) : [])];

/** The scenes of a joined page, and the css that is the page's own. */
function readPages(html: string): { own: string; pages: Page[] } {
  // No scene may write an @, so these lines are the page's.
  const [own = '', ...scopes] = between(html, '<style>', '</style>').split(
    /^@scope \(#(\w+)\) to .*\{$/m,
  );
  // The page's own frame is not a scene's html, so what `readMarkup` says of it does not count.
  const { tags } = readMarkup(between(html, '<body>', '<script'));
  // The calls are in the last script.
  const { tweens } = readTweens(html.slice(html.lastIndexOf('<script>')));
  const sections = tags.filter(({ name }) => name === 'section');
  const startOf = (tag: Tag) => Number(attribute(tag, 'data-start'));
  const cuts = sections.map(startOf).filter((at) => at > 0);
  const pages = sections.map((section) => {
    const scene = attribute(section, 'id');
    return {
      scene,
      start: startOf(section),
      cuts,
      css: own + (scopes[scopes.indexOf(scene) + 1] ?? '').replace(/\}\s*$/, ''),
      tags: tags.filter((tag) => pathOf(tag).includes(section)),
      tweens: tweens.filter(({ targets }) =>
        targets.some((one) => one.slice(1).startsWith(`${scene}-`)),
      ),
    };
  });
  return { own, pages };
}

const attribute = ({ attributes }: Tag, name: string) =>
  attributes.find(([key]) => key === name)?.[1] ?? '';
const tokensOf = (tag: Tag): string[] => [
  ...(attribute(tag, 'id') ? [`#${attribute(tag, 'id')}`] : []),
  ...attribute(tag, 'class')
    .split(/\s+/)
    .filter(Boolean)
    .map((name) => `.${name}`),
];

/** The ids and classes of what a selector means: those of its last part, in every group. */
const targeted = (selector: string): string[] =>
  selector.split(',').flatMap(
    (group) =>
      group
        .trim()
        .split(/[\s>+~]+/)
        .at(-1)
        ?.match(/[#.][\w-]+/g) ?? [],
  );

/** What a call is for, and the ids and classes by which it names that. */
function movedBy({ tags }: Page, tween: Tween): { things: Tag[]; names: string[] } {
  const wanted = targeted(selectorOf(tween));
  const things = tags.filter((tag) => tokensOf(tag).some((token) => wanted.includes(token)));
  const held = new Set(things.flatMap(tokensOf));
  return { things, names: wanted.filter((token) => held.has(token)) };
}

const methodOf = ({ call }: Tween) => /^tl\.(\w+)/.exec(call)?.[1] ?? '';
const selectorOf = ({ targets }: Tween) => targets.join(', ');
/** Its { }: of a tl.fromTo the one it goes to. */
const varsOf = ({ vars }: Tween): Values => vars.at(-1) ?? {};
/** The second a call ends at. As HyperFrames counts, its delay and stagger are left out. */
const endOf = (tween: Tween) =>
  methodOf(tween) === 'set'
    ? tween.at
    : tween.at + onceOf(varsOf(tween)) * (1 + Number(varsOf(tween)['repeat'] ?? 0));

const isZero = (vars: Values, name: string) => name in vars && Number(vars[name]) === 0;
const isHidden = (vars: Values) =>
  isZero(vars, 'opacity') || isZero(vars, 'autoAlpha') || vars['visibility'] === 'hidden';
const isShown = (vars: Values) => {
  const opacity = vars['opacity'] ?? vars['autoAlpha'];
  if (opacity !== undefined) return Number(opacity) > 0;
  return vars['visibility'] === 'visible' || vars['visibility'] === 'inherit';
};

/** The ids and classes that css makes see-through. */
function hiddenByCss({ css, tags }: Page): Set<string> {
  const seeThrough = (body: string) => /opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/.test(body);
  return new Set([
    ...[...css.matchAll(/([#.][\w-]+)\s*\{([^}]+)\}/g)].flatMap(([, token = '', body = '']) =>
      seeThrough(body) ? [token] : [],
    ),
    ...tags.filter((tag) => seeThrough(attribute(tag, 'style'))).flatMap(tokensOf),
  ]);
}

function undefinedVariables({ css, tags, tweens }: Page): Found[] {
  const sources = [css, ...tags.map((tag) => attribute(tag, 'style'))];
  const defined = new Set(
    sources.flatMap((source) =>
      [...source.matchAll(/(?:^|[;{])\s*(--[\w-]+)\s*:/gm)].map(([, name]) => name),
    ),
  );
  return tweens.flatMap((tween) =>
    tween.vars.flatMap((vars) =>
      Object.entries(vars).flatMap(([property, value]) => {
        if (!/color$|^(?:fill|stroke)$/i.test(property) || typeof value !== 'string') return [];
        const names = [...value.matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)]
          .filter(([, name, fallback]) => !fallback && !defined.has(name))
          .map(([, name = '']) => name);
        return names.map((name): Found => {
          const selector = selectorOf(tween);
          return {
            code: 'gsap_undefined_css_variable',
            severity: 'warning',
            message: `GSAP ${property} on "${selector}" uses ${name}, but no static CSS or composition-variable declaration defines it. The computed color may become invalid or transparent.`,
            selector,
            fixHint: `Define ${name} in applicable CSS, declare "${name.slice(2)}" in data-composition-variables, or add a var() fallback such as var(${name}, #fff).`,
          };
        });
      }),
    ),
  );
}

/** The calls for a transform that is written in css. */
function asCalls(transform: string): string {
  const number = '(-?[\\d.]+)(%|px)?';
  const read = (form: string) => new RegExp(form).exec(transform) ?? [];
  const given = (axis: string, value?: string, unit?: string) =>
    value === undefined ? [] : [`${axis}${unit === '%' ? 'Percent' : ''}: ${value}`];
  const [, x, xUnit, y, yUnit] = read(`translate\\(\\s*${number}\\s*,\\s*${number}\\s*\\)`);
  const [, onlyX, onlyXUnit] = read(`translateX\\(\\s*${number}\\s*\\)`);
  const [, onlyY, onlyYUnit] = read(`translateY\\(\\s*${number}\\s*\\)`);
  const [, scale] = read('scale\\(\\s*([\\d.]+)\\s*\\)');
  return [
    ...given('x', x, xUnit),
    ...given('y', y, yUnit),
    ...given('x', onlyX, onlyXUnit),
    ...given('y', onlyY, onlyYUnit),
    ...given('scale', scale),
  ].join(', ');
}

const MOVES = /^[xy](?:Percent)?$/;
const SCALES = /^scale[XY]?$/;

function cssTransforms(page: Page): Found[] {
  const { css, tags, tweens } = page;
  const written = [
    // Of two for one name the later one counts: the last rule, or else the first style attribute.
    ...tags.map((tag) => ({ tokens: tokensOf(tag), body: attribute(tag, 'style') })).reverse(),
    ...[...css.matchAll(/([#.][\w-]+)\s*\{([^}]+)\}/g)].map(([, one = '', body = '']) => ({
      tokens: [one],
      body,
    })),
  ].flatMap(({ tokens, body }) => {
    const transform = /transform\s*:\s*([^;]+)/.exec(body)?.[1]?.trim();
    return transform ? tokens.map((token) => ({ token, transform })) : [];
  });

  const conflicts = new Map<string, { transform: string; properties: Set<string> }>();
  for (const tween of tweens) {
    // These two say themselves where they start.
    if (/^from/.test(methodOf(tween))) continue;
    const selector = selectorOf(tween);
    const { names } = movedBy(page, tween);
    const clash = (properties: RegExp, form: RegExp) => {
      const moved = Object.keys(tween.vars[0] ?? {}).filter((name) => properties.test(name));
      const one = written.findLast(
        ({ token, transform }) => names.includes(token) && form.test(transform),
      );
      return moved.length > 0 && one ? { moved, transform: one.transform } : undefined;
    };
    const clashes = [clash(MOVES, /translate/i), clash(SCALES, /scale/i)].filter(
      (one) => one !== undefined,
    );
    if (clashes.length === 0) continue;
    const conflict = conflicts.get(selector) ?? {
      transform: clashes.map(({ transform }) => transform).join(' '),
      properties: new Set<string>(),
    };
    for (const name of clashes.flatMap(({ moved }) => moved)) conflict.properties.add(name);
    conflicts.set(selector, conflict);
  }
  return [...conflicts].map(([selector, { transform, properties }]) => {
    const calls = asCalls(transform);
    return {
      code: 'gsap_css_transform_conflict',
      severity: 'error',
      message: `"${selector}" has CSS \`transform: ${transform}\` and a GSAP tween animates ${[...properties].join('/')}. GSAP will overwrite the full CSS transform, discarding any translateX(-50%) centering or CSS scale value.`,
      selector,
      fixHint: calls
        ? `Remove \`transform: ${transform}\` from CSS and replace with GSAP properties: ${calls}. Example: tl.fromTo('${selector}', { ${calls} }, { ${calls}, ...yourAnimation }). tl.fromTo is exempt from this rule.`
        : `Remove the transform from CSS and use tl.fromTo('${selector}', { xPercent: -50, x: -1000 }, { xPercent: -50, x: 0 }) so GSAP owns the full transform state. tl.fromTo is exempt from this rule.`,
    };
  });
}

const isDashList = (value: unknown) =>
  typeof value === 'string' &&
  value
    .replace(/!important\s*$/i, '')
    .split(/[\s,]+/)
    .filter(Boolean).length >= 2;

function dashLists(page: Page): Found[] {
  const { css, tags, tweens } = page;
  const dashIn = (body: string) => /(?:^|;)\s*stroke-dasharray\s*:\s*([^;]+)/i.exec(body)?.[1];
  const dashed = new Set([
    // What a selector of several parts means depends on where a thing is, so those are left out.
    ...[...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
      .filter(([, , body = '']) => isDashList(dashIn(body)))
      .flatMap(([, selectors = '']) => selectors.split(','))
      .filter((selector) => !/[\s>+~]/.test(selector.trim()))
      .flatMap(targeted),
    ...tags.filter((tag) => isDashList(dashIn(attribute(tag, 'style')))).flatMap(tokensOf),
  ]);
  return tweens.flatMap((tween): Found[] => {
    // Nor does HyperFrames look at a call whose targets are a list.
    if (methodOf(tween) === 'from' || tween.targets.length > 1) return [];
    const dashOf = ({ strokeDasharray, attr }: Values) =>
      strokeDasharray ?? (isValues(attr) ? attr['stroke-dasharray'] : undefined);
    // After a first step with a list, GSAP keeps the list in all the others.
    const written = tween.vars.map((vars) =>
      [vars, ...stepsOf(vars)].map(dashOf).find((value) => value !== undefined),
    );
    if (written.every((value) => value === undefined || isDashList(value))) return [];
    const selector = selectorOf(tween);
    const { things, names } = movedBy(page, tween);
    const token = [...names, ...things.flatMap(tokensOf)].find((one) => dashed.has(one));
    if (token === undefined) return [];
    return [
      {
        code: 'svg_drawon_css_dasharray_conflict',
        severity: 'error',
        message: `GSAP writes strokeDasharray on "${selector}", but its CSS ("${token}") declares a multi-component stroke-dasharray. GSAP merges dash lists per component, so the CSS gap survives (e.g. "641.4px, 10px") — the draw-on hide only hides one gap's worth and the line stays visible the whole scene.`,
        selector,
        fixHint: `Remove the CSS stroke-dasharray from "${token}" (decorative dashes belong on a separate element), or set the full two-component value in GSAP: strokeDasharray: "\${len} \${len}".`,
      },
    ];
  });
}

const hides = (vars: Values) =>
  isHidden(vars) || isZero(vars, 'scale') || Boolean(Number(vars['strokeDashoffset']));

function hiddenAtZero(page: Page): Found[] {
  const { tweens } = page;
  const hidden = hiddenByCss(page);
  // HyperFrames takes a call without a duration for one that lasts no time.
  const instant = (tween: Tween) => {
    const { duration, keyframes } = varsOf(tween);
    return methodOf(tween) === 'set' || (methodOf(tween) !== 'from' && !duration && !keyframes);
  };
  const first = tweens.findIndex((tween) => !instant(tween));
  return tweens.slice(0, first < 0 ? undefined : first).flatMap((tween): Found[] => {
    const vars = varsOf(tween);
    const selector = selectorOf(tween);
    const { things, names } = movedBy(page, tween);
    // Of no thing at all this is true as well.
    const already =
      names.every((token) => hidden.has(token)) ||
      things.every((tag) => tokensOf(tag).some((token) => hidden.has(token)));
    if (tween.at !== 0 || vars['immediateRender'] === true || already || !hides(vars)) return [];
    return [
      {
        code: 'gsap_timeline_set_initial_hide',
        severity: 'warning',
        message: `Initial hidden state for "${selector}" is set via tl.set(...) at position 0 inside the paused timeline. A zero-duration set at 0 does not render while the playhead sits exactly at 0, so frame 0 shows the un-hidden state.`,
        selector,
        fixHint:
          'Use gsap.set(...) (immediate, outside the timeline) for initial states, or author the hidden state directly in CSS/attributes.',
      },
    ];
  });
}

/** Calls that leave a thing unseen which css hides. */
function neverShown(page: Page): Found[] {
  const hidden = hiddenByCss(page);
  return page.tweens.flatMap((tween): Found[] => {
    const selector = selectorOf(tween);
    if (!hidden.has(selector) || movedBy(page, tween).things.length === 0) return [];
    const [first = {}, last = {}] = tween.vars;
    if (
      methodOf(tween) === 'fromTo' &&
      isShown(first) &&
      !('opacity' in last || 'autoAlpha' in last)
    ) {
      return [
        {
          code: 'gsap_cold_seek_hidden_fromto_missing_reveal',
          severity: 'error',
          message: `"${selector}" starts hidden, but its gsap.fromTo() makes it visible only in the from-vars and omits opacity/autoAlpha from the destination. Cold render workers restore the hidden authored state, so the encoded element can stay invisible even when sequential snapshots look correct.`,
          selector,
          fixHint: `Add \`opacity: 1\` (or \`autoAlpha: 1\`) to the destination vars for "${selector}" so every seek path establishes the visible end state explicitly.`,
        },
      ];
    }
    if (methodOf(tween) !== 'from' || !isZero(first, 'opacity')) return [];
    return [
      {
        code: 'gsap_from_opacity_noop',
        severity: 'error',
        message: `"${selector}" has CSS \`opacity: 0\` and a gsap.from() that also sets opacity to 0. gsap.from() animates FROM the specified value TO the current CSS value — since CSS is already 0, the element animates from 0→0 and never becomes visible.`,
        selector,
        fixHint: `Remove \`opacity: 0\` from the CSS/inline style on "${selector}". Let gsap.from({opacity: 0}) handle the initial hidden state — it will animate FROM 0 TO the CSS value (1 by default).`,
      },
    ];
  });
}

/** Seconds that count as the same moment. */
const NEAR = 0.05;

/** The elements that are a clip: the sections, and what a scene gives their class. */
const clipsOf = (tags: Tag[]) => tags.filter((tag) => tokensOf(tag).includes('.clip'));

function exitsAtACut({ cuts, tags, tweens }: Page): Found[] {
  const clips = clipsOf(tags);
  return tweens.flatMap((tween): Found[] => {
    const vars = varsOf(tween);
    // Without a duration it counts as 0 s long here, as in HyperFrames.
    if (!('duration' in vars || 'keyframes' in vars)) return [];
    const end = endOf(tween);
    const cut = cuts.find((at) => Math.abs(end - at) <= NEAR);
    if (cut === undefined || end <= tween.at || !isHidden(vars)) return [];
    if (methodOf(tween) === 'from') return [];
    const selector = selectorOf(tween);
    const killed = tweens.some(
      (one) =>
        methodOf(one) === 'set' &&
        selectorOf(one) === selector &&
        Math.abs(one.at - cut) <= NEAR &&
        isHidden(varsOf(one)),
    );
    if (killed) return [];
    const name = ['autoAlpha', 'opacity'].find((one) => isZero(vars, one));
    const state = name ? `{ ${name}: 0 }` : '{ visibility: "hidden" }';
    const at = cut.toFixed(2);
    return [
      {
        code: 'gsap_exit_missing_hard_kill',
        severity: 'error',
        message: `GSAP exit on "${selector}" ends at the ${at}s clip start boundary without a matching tl.set hard kill. Non-linear seeking can land after the fade and leave stale visibility state.`,
        selector,
        fixHint: clips.some((tag) => tokensOf(tag).includes(selector))
          ? `"${selector}" is a clip element — the framework already manages its visibility. Wrap the scene's content in an inner non-clip <div>, move the exit tween and the hard kill (\`tl.set("<inner-selector>", ${state}, ${at})\`) onto that wrapper instead.`
          : `Add \`tl.set("${selector}", ${state}, ${at})\` after the exit tween.`,
      },
    ];
  });
}

function shownClips({ tags, tweens }: Page): Found[] {
  const clips = clipsOf(tags);
  return tweens.flatMap((tween): Found[] => {
    const selector = selectorOf(tween);
    const clip = clips.findLast((tag) => tokensOf(tag).includes(selector));
    const names = Object.keys(varsOf(tween)).filter((one) =>
      /^(?:visibility|autoAlpha)$/.test(one),
    );
    if (!clip || names.length === 0) return [];
    const id = attribute(clip, 'id');
    return [
      {
        code: 'gsap_animates_clip_element',
        severity: 'error',
        message: `GSAP animation sets ${names.join(', ')} on a clip element. Selector "${selector}" resolves to element <${clip.name}${id && ` id="${id}"`} class="${attribute(clip, 'class')}">. The framework manages clip visibility, and autoAlpha writes visibility as well as opacity — do not animate these properties on clip elements.`,
        selector,
        fixHint:
          'Remove the visibility/display/autoAlpha tween, or move the content into a child <div> and target that instead.',
      },
    ];
  });
}

function sheetsInFront({ start, css, tags, tweens }: Page): Found[] {
  const bodies = new Map<string, string>();
  for (const [, selectors = '', body = ''] of css.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    for (const token of selectors.split(',').map((one) => one.trim())) {
      bodies.set(token, `${bodies.get(token) ?? ''};${body}`);
    }
  }
  return tags.flatMap((tag): Found[] => {
    const own = tokensOf(tag);
    const style = [attribute(tag, 'style'), ...own.map((token) => bodies.get(token) ?? '')].join(
      ';',
    );
    const read = (name: string) =>
      new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(style)?.[1]?.trim() ?? '';
    const atEdge = (side: string) => /^0(?:\.0+)?(?:px|%|vw|vh|rem|em)?$/.test(read(side));
    const covers =
      /^(?:fixed|absolute)$/.test(read('position')) &&
      (atEdge('inset') || ['top', 'right', 'bottom', 'left'].every(atEdge)) &&
      !/^(?:|transparent|none)$/.test(read('background') || read('background-color'));
    const starts = { opacity: read('opacity') || 1, visibility: read('visibility') };
    if (!covers || isHidden(starts) || read('display') === 'none') return [];

    const calls = tweens.filter(
      (tween) =>
        targeted(selectorOf(tween)).some((token) => own.includes(token)) &&
        ['opacity', 'autoAlpha', 'visibility'].some((name) => name in varsOf(tween)),
    );
    if (calls.some(({ at, vars }) => at <= start + NEAR && vars.some(isHidden))) return [];
    // GSAP puts a thing at the start of its tl.fromTo as soon as the page is there. Of several, the
    // one written last counts.
    const waiting = calls.findLast(
      (tween) => methodOf(tween) === 'fromTo' && varsOf(tween)['immediateRender'] !== false,
    );
    if (isHidden(waiting?.vars[0] ?? {})) return [];
    const inTurn = calls.toSorted((a, b) => a.at - b.at);
    const first = inTurn.find(
      (tween) => isShown(varsOf(tween)) || (methodOf(tween) === 'from' && isHidden(varsOf(tween))),
    );
    if (!first) return [];
    // Without a later end it is no sheet that comes and goes: it may well be there from the start.
    const goes = calls.some(
      (tween) =>
        tween !== first &&
        methodOf(tween) !== 'from' &&
        tween.at >= first.at &&
        isHidden(varsOf(tween)),
    );
    if (!goes) return [];
    const selector = own.find((token) => targeted(selectorOf(first)).includes(token)) ?? '';
    return [
      {
        code: 'gsap_fullscreen_overlay_starts_visible',
        severity: 'error',
        message: `Full-frame overlay "${selector}" starts visible before its first GSAP opacity tween at ${first.at.toFixed(2)}s. It will cover earlier render frames, often as a blank/white video.`,
        selector,
        fixHint: `Add \`opacity: 0\` to "${selector}" in CSS/inline styles, or add \`tl.set("${selector}", { opacity: 0 }, ${String(start)})\` before the reveal tween.`,
      },
    ];
  });
}

function relativeValues(page: Page): Found[] {
  const { tweens } = page;
  const isRelative = (value: unknown) => typeof value === 'string' && /^\s*[+-]=/.test(value);
  return tweens.flatMap((tween) => {
    const vars = varsOf(tween);
    const relative = Object.keys(vars).filter((name) => isRelative(vars[name]));
    // These two take their values when they are written.
    if (relative.length === 0 || /^from/.test(methodOf(tween))) return [];
    const moved = new Set(movedBy(page, tween).things);
    const selector = selectorOf(tween);
    return tweens.flatMap((other): Found[] => {
      if (other === tween || other.at > tween.at || endOf(other) <= tween.at) return [];
      const names = relative.filter((name) => name in varsOf(other));
      if (names.length === 0 || !movedBy(page, other).things.some((tag) => moved.has(tag)))
        return [];
      const values = names.map((name) => `${name}: ${JSON.stringify(vars[name])}`).join(', ');
      const until = Math.min(endOf(tween), endOf(other)).toFixed(2);
      return [
        {
          code: 'gsap_relative_value_second_writer',
          severity: 'error',
          message: `Relative value(s) ${values} on "${selector}" start while another writer for the same propert${names.length > 1 ? 'ies' : 'y'} is active between ${tween.at.toFixed(2)}s and ${until}s. Relative tweens capture their base at tween init: the sequential path inits mid-flight of the other writer, a cold render worker landing later inits with its end state — the same frame renders at two different positions (snap at chunk boundaries).`,
          selector,
          fixHint: `Use absolute values for ${names.join(', ')}, or a fromTo() with explicit endpoints, so every seek path resolves the same state. Single-writer relative values are safe; the conflict is the second writer.`,
        },
      ];
    });
  });
}

/** An id that a selector wants inside itself. */
function repeatedId(selector: string): string | undefined {
  const parts = selector
    // Of the brackets only these two ask for the id in them.
    .replace(/:(?:is|where)\(([^(),\s>+~]*)\)/g, '$1')
    .replace(/\([^()]*\)/g, '')
    .split(/[\s>+~]+/)
    .map((part) => new Set(part.match(/#[\w-]+/g)));
  return parts
    .flatMap((ids, i) => [...ids].filter((id) => parts.slice(0, i).some((one) => one.has(id))))
    .at(0);
}

function cssFaults({ css }: Page): Found[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors = '', body = '']) => {
    // A browser drops both. HyperFrames names a line of the joined page, which its writer never saw.
    const unended = body.split(';').flatMap((one): Found[] => {
      const bare = one.replace(/"[^"]*"|'[^']*'/g, '');
      const next = /^\s*(?!--)[\w-]+\s*:[^:]*?([\w-]*)\s*:/.exec(bare)?.[1];
      if (next === undefined) return [];
      return [
        {
          code: 'css_parse_error',
          severity: 'error',
          message: 'CSS parse error: Missed semicolon',
          selector: selectors.trim(),
          fixHint: `Put a ";" before "${next}:".`,
        },
      ];
    });
    const repeated = (selectors.match(/(?:[^,(]|\([^()]*\))+/g) ?? []).flatMap((one): Found[] => {
      const selector = one.trim();
      const id = repeatedId(selector);
      if (id === undefined) return [];
      return [
        {
          code: 'repeated_id_descendant_selector',
          severity: 'error',
          message: `Selector "${selector}" requires ${id} to be nested inside another ${id}. IDs must be unique, so this selector cannot match a valid composition.`,
          selector,
          fixHint: `Remove the duplicate ancestor: change \`${id} ${id}\` to \`${id}\`.`,
        },
      ];
    });
    return [...unended, ...repeated];
  });
}

const RULES = [undefinedVariables, exitsAtACut, shownClips, relativeValues, cssFaults];
/** These ask what css does to a thing. */
const CSS_RULES = [cssTransforms, dashLists, hiddenAtZero, neverShown, sheetsInFront];

/** What the code of a joined page shows to be wrong, before a browser opens it. */
export function lintFindings(html: string): Raw[] {
  const { own, pages } = readPages(html);
  return pages.flatMap((page) => {
    // The rules of a scene do not reach its stage, its words and its formula.
    const apart = page.tags.filter((tag) =>
      pathOf(tag).some((one) =>
        tokensOf(one).some((name) => /^\.(?:stage|words|formula)$/.test(name)),
      ),
    );
    const reached = { ...page, tags: page.tags.filter((tag) => !apart.includes(tag)) };
    const found = [
      ...RULES.flatMap((rule) => rule(page)),
      ...CSS_RULES.flatMap((rule) => [
        ...rule(reached),
        ...rule({ ...page, css: own, tags: apart }),
      ]),
    ];
    const { scene } = page;
    return found.map((one) => ({ ...one, scene, containerSelector: '', text: '', time: 0 }));
  });
}
