// What model-written page code may hold. Each reader knows only the forms listed here and refuses
// the rest with its exact text. So what is accepted is read by a browser the same way as here, and
// a new way to load a file or to move without the timeline is refused without being listed.
import { FRAME, show, VIEW_BOX } from './plan.ts';

const set = (words: string) => new Set(words.split(/\s+/));

const FUNCTIONS =
  set(`var url calc min max clamp translate translateX translateY scale scaleX scaleY
  rotate skewX skewY matrix linear-gradient radial-gradient conic-gradient repeating-linear-gradient
  repeating-radial-gradient color-mix drop-shadow blur brightness contrast saturate hue-rotate opacity
  circle ellipse polygon inset path repeat minmax`);
const COLOURED =
  /^--|color|fill|stroke|background|border|outline|shadow|filter|decoration|emphasis|rule/i;
/** Every word but these is taken for a colour's name where a colour may stand. */
const NO_COLOUR = set(`none transparent currentColor currentcolor inherit initial unset auto normal
  hidden solid dashed dotted double inset round square butt bevel miter evenodd nonzero repeat
  no-repeat repeat-x repeat-y cover contain fixed local border-box padding-box content-box text to at
  in from left right top bottom center circle ellipse closest-side closest-corner farthest-side
  farthest-corner srgb oklab oklch multiply screen overlay underline overline line-through important`);

/**
 * What HyperFrames takes for code of its own or of a library, even in a text. It then ends its
 * check with an error that says nothing of where. The second list counts only in a script.
 */
const CODE = /\/\*|__timelines|hf-texture-|\bsrc\s*=\s*["']data:/;
const SCRIPT = /\bTHREE\.|\blottie\.|\bforEach\b/;
const codeFindings = (text: string, ...forms: RegExp[]) =>
  forms.flatMap((form) =>
    (form.exec(text) ?? []).map((one) => `"${one}" is taken for code: write it another way`),
  );

/** The value of an attribute, of a css property or of what a tween changes. */
function valueFindings(property: string, value: string): string[] {
  if (/^font(-family)?$/.test(property)) {
    return [`${property} may not be set: the page has one typeface; set font-size or font-weight`];
  }
  const found: string[] = [];
  // The lookahead leaves the inside of the brackets to be read for functions of its own.
  for (const [, name = '', first = ''] of value.matchAll(/([\w-]+)\((?=\s*["']?([^\s"')]*))/g)) {
    if (name === 'url' && !first.startsWith('#')) {
      found.push(`"${first}" is outside the page: nothing may be loaded`);
    } else if (!FUNCTIONS.has(name)) {
      const why = COLOURED.test(property)
        ? ': write a colour as var(--name), never typed'
        : ': give the value itself';
      found.push(`${property} may not have ${name}()${why}`);
    }
  }
  if (!COLOURED.test(property)) return found;
  const words = value
    .replace(/var\(--[\w-]+\)|url\([^)]*\)|"[^"]*"|'[^']*'|[\w-]+\(/g, ' ')
    .match(/#[\w-]*|(?<![\w.-])[a-z][\w-]*/gi);
  const typed = (words ?? []).filter((word) => !NO_COLOUR.has(word));
  return [
    ...found,
    ...typed.map((word) => `${property} has "${word}": write a colour as var(--name), never typed`),
  ];
}

/** Reads a text to its end by one form. What does not fit is told, and reading goes on after it. */
function readAll(text: string, form: RegExp, skip: RegExp, broken: (rest: string) => void) {
  const parts: RegExpExecArray[] = [];
  for (let at = 0; at < text.length;) {
    form.lastIndex = skip.lastIndex = at;
    const part = form.exec(text);
    if (part) parts.push(part);
    else broken(text.slice(at, at + 60).split('\n')[0] ?? '');
    at += part?.[0].length ?? skip.exec(text)?.[0].length ?? text.length;
  }
  return parts;
}

const HTML = set('div p h1 h2 h3 span b strong em i br');
const SVG = set(`svg g defs path line circle ellipse rect polygon polyline text tspan marker
  linearGradient radialGradient stop clipPath mask pattern use`);
const ATTRIBUTES =
  set(`xmlns viewBox preserveAspectRatio d points pathLength transform x y x1 y1 x2 y2
  cx cy r rx ry fx fy dx dy width height offset opacity color filter mask clip-path gradientUnits
  gradientTransform spreadMethod patternUnits patternContentUnits patternTransform clipPathUnits
  maskUnits maskContentUnits markerWidth markerHeight markerUnits marker-start marker-mid marker-end
  refX refY orient`);
const ATTRIBUTE_FAMILY =
  /^(?:(?:fill|stroke|stop|flood|text|font|letter|word|dominant|paint|vector|shape|aria|data-layout)(?:-[a-z]+)*)$/;
const drawable = (name: string) => ATTRIBUTES.has(name) || ATTRIBUTE_FAMILY.test(name);

const TAG =
  /[^<]+|<(\/?)([a-z][a-z\d]*)((?:[ \t\r\n]+[a-z][\w:-]*(?:="[^"<>&\\]*"|='[^'<>&\\]*')?)*)[ \t\r\n]*(\/?)>/iy;

export interface Tag {
  name: string;
  /** The element it is in. */
  parent: Tag | undefined;
  attributes: [string, string][];
}

/** The elements of a piece of markup, and what is wrong with it. */
export function readMarkup(html: string): { tags: Tag[]; findings: string[] } {
  const findings = codeFindings(html, CODE);
  const tags: Tag[] = [];
  const open: Tag[] = [];
  const parts = readAll(html, TAG, /</y, (rest) => {
    findings.push(
      `the html cannot be read at "${rest}": it holds only text and plain tags, values in quotes and without & or \\, no comments`,
    );
  });
  for (const [, slash, name, rest = '', single] of parts) {
    if (name === undefined) continue;
    const parent = open.at(-1);
    if (slash) {
      if (parent?.name === name) open.pop();
      else findings.push(`</${name}> closes ${parent ? `<${parent.name}>` : 'nothing'}`);
      continue;
    }
    const inside = open.some((one) => one.name === 'svg');
    if (!HTML.has(name) && !SVG.has(name)) findings.push(`<${name}> is not allowed in the html`);
    else if (name !== 'svg' && !(inside ? SVG : HTML).has(name)) {
      findings.push(`<${name}> is not allowed ${inside ? 'inside' : 'outside'} an <svg>`);
    }
    // A browser ends a <p> or a heading where one of these starts.
    if (/^(div|p|h\d)$/.test(name) && open.some((one) => /^(p|h\d)$/.test(one.name))) {
      findings.push(`<${name}> is not allowed inside <${String(parent?.name)}>`);
    }

    const attributes = [...rest.matchAll(/([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/g)].map(
      ([, key = '', double, quoted]): [string, string] => [key, double ?? quoted ?? ''],
    );
    for (const [key, value] of attributes) {
      if (key === 'style') findings.push(...declarationFindings(value));
      else if (key === 'href') {
        if (!value.startsWith('#')) {
          findings.push(`"${value}" is outside the page: nothing may be loaded`);
        }
      } else if (drawable(key)) findings.push(...valueFindings(key, value));
      else if (key !== 'id' && key !== 'class' && key !== 'data-part') {
        findings.push(`${key}="${value}" is not allowed on <${name}>`);
      }
    }
    const tag = { name, parent, attributes };
    tags.push(tag);
    // In html only <br> has no end; a browser would leave any other open.
    if (name !== 'br' && !(single && inside)) open.push(tag);
  }
  if (open.length > 0) {
    findings.push(`<${open.map((one) => one.name).join('>, <')}> is not closed`);
  }
  return { tags, findings };
}

const valuesOf = (tags: Tag[], attribute: string) =>
  tags.flatMap(({ attributes }) =>
    attributes.flatMap(([key, value]) => (key === attribute ? [value] : [])),
  );

const RULE =
  /\s+|([\w\s.#>+~*:(),-]+)\{((?:"[^"\\\r\n\f<{};]*"|'[^'\\\r\n\f<{};]*'|[^{}<>[\]@\\"'/]|\/(?!\*))*)\}/y;
const PROPERTY =
  /^(?:--[\w-]+|position|inset|left|right|top|bottom|width|height|display|gap|color|opacity|visibility|isolation|order|content|filter|rotate|scale|translate|(?:-webkit-)?(?:min|max|margin|padding|border|background|outline|font|text|flex|grid|align|justify|place|overflow|stroke|fill|stop|transform|mask|clip|column|row|line|letter|word|white|box|vertical|mix|paint|vector|aspect|z)(?:-[a-z]+)*)$/;

/** Brackets inside "" are refused: a browser does not count those, or ends a url( at them. */
function balanced(text: string): boolean {
  if ([...text.matchAll(/"[^"]*"|'[^']*'/g)].some(([quoted]) => /[()]/.test(quoted))) return false;
  let depth = 0;
  for (const [bracket] of text.matchAll(/[()]/g)) {
    depth += bracket === '(' ? 1 : -1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

/** For the inside of a rule and for a style attribute. */
function declarationFindings(text: string): string[] {
  return text.split(';').flatMap((one) => {
    if (one.trim() === '') return [];
    const [, property = '', value = ''] = /^\s*([\w-]+)\s*:([^\\]+)$/.exec(one) ?? [];
    // An open bracket would swallow what comes after it, up to the end of the page's styles.
    if (property === '' || !balanced(value)) return [`the css cannot be read at "${one.trim()}"`];
    if (PROPERTY.test(property)) return valueFindings(property, value);
    return [`the css may not set ${property}: only plain style, and only tl moves things`];
  });
}

export interface Rule {
  selector: string;
  declarations: [string, string][];
}

/** The rules of a scene's css, and what is wrong with it. */
export function readStyles(css: string): { rules: Rule[]; findings: string[] } {
  const rules: Rule[] = [];
  const findings: string[] = [];
  const parts = readAll(css, RULE, /[^}]*\}?/y, (rest) => {
    findings.push(
      `the css cannot be read at "${rest}": it holds only rules like .name { opacity: 1; }, no comments, no @ and no rule inside another`,
    );
  });
  for (const [, selector, body] of parts) {
    if (selector === undefined || body === undefined) continue;
    if (!balanced(selector)) findings.push(`the css cannot be read at "${selector.trim()}"`);
    findings.push(...declarationFindings(body));
    const declarations = body.split(';').flatMap((one): [string, string][] => {
      const at = one.indexOf(':');
      return at < 0 ? [] : [[one.slice(0, at).trim(), one.slice(at + 1).trim()]];
    });
    rules.push({ selector: selector.trim(), declarations });
  }
  return { rules, findings };
}

type Value = string | number | boolean | Value[] | Values;
export interface Values {
  [key: string]: Value;
}
export const isValues = (value: Value | undefined): value is Values =>
  typeof value === 'object' && !Array.isArray(value);

export interface Tween {
  /** Its method and target, as written. */
  call: string;
  targets: string[];
  /** Its { }: for a tl.fromTo two of them. */
  vars: Values[];
  at: number;
}

/** How many { } each call takes between its target and its time. */
const CALLS = new Map([
  ['tl.set', 1],
  ['tl.to', 1],
  ['tl.from', 1],
  ['tl.fromTo', 2],
]);
const TOKEN =
  /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"[^"\n]*"|'[^'\n]*'|`[^`]*`|\.?\d[\w$.]*|\.?[\w$]+(?:\.[\w$]+)*|[\s\S]/g;

const TEXT = /^(?:"[^"\\\r\n\u2028\u2029<]*"|'[^'\\\r\n\u2028\u2029<]*')$/;
/** Other forms are something else to a browser: 010 is 8. */
const NUMBER = /^(?:(?:0|[1-9]\d*)(?:\.\d+)?|\.\d+)$/;

class Unexpected extends Error {}

/** The calls of a scene's js, and what is wrong with it. */
export function readTweens(js: string): { tweens: Tween[]; findings: string[] } {
  let line = 1;
  const tokens: { text: string; line: number }[] = [];
  for (const [text] of js.matchAll(TOKEN)) {
    if (text.trim() !== '') tokens.push({ text, line });
    line += text.split('\n').length - 1;
  }
  let at = 0;
  const peek = () => tokens[at]?.text ?? 'the end';
  const lineAt = () => tokens[at]?.line ?? line;
  const take = (wanted?: string): string => {
    const text = peek();
    if (at >= tokens.length || (wanted !== undefined && text !== wanted)) throw new Unexpected();
    at += 1;
    return text;
  };
  const list = <T>(end: string, item: () => T): T[] => {
    const items: T[] = [];
    while (peek() !== end) {
      items.push(item());
      if (peek() !== end) take(',');
    }
    take(end);
    return items;
  };
  const value = (): Value => {
    const text = peek();
    if (text === '[') {
      take();
      return list(']', value);
    }
    if (text === '{') {
      take();
      const entry = (): [string, Value] => {
        const key = peek();
        if (!TEXT.test(key) && !/^[a-z]\w*$/i.test(key)) throw new Unexpected();
        take();
        take(':');
        return [TEXT.test(key) ? key.slice(1, -1) : key, value()];
      };
      return Object.fromEntries(list('}', entry));
    }
    if (TEXT.test(text)) return take().slice(1, -1);
    if (text === 'true' || text === 'false') return take() === 'true';
    const sign = text === '-' ? -1 : 1;
    if (sign === -1) take();
    if (!NUMBER.test(peek())) throw new Unexpected();
    return sign * Number(take());
  };

  const tweens: Tween[] = [];
  const findings = codeFindings(js, CODE, SCRIPT);
  // Every name that is not a call, a key or true and false, wherever it stands.
  const odd = new Map(
    tokens.flatMap(({ text, line }, i) =>
      /^\.?[a-z_$]/i.test(text) &&
      !CALLS.has(text) &&
      tokens[i + 1]?.text !== ':' &&
      !/^(true|false)$/.test(text)
        ? [[text, line]]
        : [],
    ),
  );
  while (at < tokens.length) {
    try {
      const objects = CALLS.get(peek());
      if (objects === undefined) throw new Unexpected();
      const method = take();
      take('(');
      const args = list(')', value);
      const last = tokens[at - 1]?.line;

      const target = args[0];
      const listed = Array.isArray(target) ? target : [target];
      const targets = listed.filter((one) => typeof one === 'string');
      const call = `${method}("${targets.join(', ')}")`;
      const vars = args.slice(1, 1 + objects).filter(isValues);
      const start = args[1 + objects];
      if (
        targets.length === 0 ||
        targets.length < listed.length ||
        vars.length !== objects ||
        args.length > 2 + objects
      ) {
        const braces = objects === 2 ? 'two { }' : 'one { }';
        findings.push(`${call} needs a target, ${braces} and the second it starts at`);
      } else if (typeof start !== 'number') {
        findings.push(`${call} has no time: give the second it starts at as its last value`);
      } else tweens.push({ call, targets, vars, at: start });

      if (peek() === ';') while (peek() === ';') take();
      else if (at < tokens.length && lineAt() === last) {
        findings.push(`${call} has no ";" after it`);
      }
    } catch (e) {
      if (!(e instanceof Unexpected)) throw e;
      if (!odd.has(peek())) odd.set(peek(), lineAt());
      do at += 1;
      while (at < tokens.length && !CALLS.has(peek()));
    }
  }
  if (odd.size > 0) {
    const what = [...odd].slice(0, 6).map(([text, line]) => `${text} (line ${String(line)})`);
    findings.push(
      `the js holds only tl.set, tl.to, tl.from and tl.fromTo calls with plain values: no second timeline, variables, loops, functions, sums or comments. Not allowed: ${what.join(', ')}`,
    );
  }
  return { tweens, findings };
}

const PROPERTIES = set(`x y xPercent yPercent scale scaleX scaleY rotation skewX skewY opacity
  autoAlpha visibility width height transformOrigin svgOrigin fill stroke strokeWidth strokeDasharray
  strokeDashoffset color backgroundColor borderColor borderRadius backgroundPosition clipPath filter
  textContent`);
const EASE =
  /^(?:none|linear|steps\(\d+\)|(?:power[0-4]|sine|expo|circ|back|elastic|bounce)(?:\.(?:in|out|inOut))?(?:\([\d., ]+\))?)$/;
const isSeconds = (value: Value) => typeof value === 'number' && value >= 0;
/** What a tween may say about itself, with the form each has. */
const SETTINGS: Record<string, [string, (value: Value) => boolean]> = {
  duration: ['a number of seconds', isSeconds],
  delay: ['a number of seconds', isSeconds],
  repeatDelay: ['a number of seconds', isSeconds],
  repeat: ['a whole number, never -1', (value) => isSeconds(value) && Number.isInteger(value)],
  yoyo: ['true or false', (value) => typeof value === 'boolean'],
  immediateRender: ['true or false', (value) => typeof value === 'boolean'],
  overwrite: ['true, false or "auto"', (value) => typeof value === 'boolean' || value === 'auto'],
  ease: [
    'a name such as "power2.out", or "none"',
    (value) => typeof value === 'string' && EASE.test(value),
  ],
  snap: [
    '{ textContent: 1 }',
    (value) =>
      isValues(value) &&
      Object.entries(value).every(([k, v]) => PROPERTIES.has(k) && typeof v === 'number'),
  ],
  stagger: [
    'a number of seconds, or { each: 0.1, from: "start" } with each or amount, and from start, center, edges or end',
    (value) =>
      isSeconds(value) ||
      (isValues(value) &&
        Object.entries(value).every(([k, v]) =>
          k === 'from'
            ? typeof v === 'string' && /^(start|center|edges|end)$/.test(v)
            : (k === 'each' || k === 'amount') && isSeconds(v),
        )),
  ],
  keyframes: [
    'a list of { }, each with its own duration',
    (value) => Array.isArray(value) && value.length > 0 && value.every(isValues),
  ],
};
/** The settings one step of keyframes may have; it is a tween of its own. */
const STEP = set('duration delay ease');

/** `settings` says which of them have a place in this { }. */
function varsFindings(vars: Values, settings: (key: string) => boolean): string[] {
  return Object.entries(vars).flatMap(([key, value]) => {
    const setting = Object.hasOwn(SETTINGS, key) ? SETTINGS[key] : undefined;
    if (setting) {
      const [form, fits] = setting;
      if (!settings(key)) return [`${key} has no place in this { }`];
      if (!fits(value)) return [`${key} must be ${form}, not ${JSON.stringify(value)}`];
      return key === 'keyframes' && Array.isArray(value)
        ? value.filter(isValues).flatMap((step) => varsFindings(step, (k) => STEP.has(k)))
        : [];
    }
    if (key === 'attr' && isValues(value)) {
      return Object.entries(value).flatMap(([name, one]) =>
        drawable(name) ? changeFindings(name, one) : [`attr may not change ${name}`],
      );
    }
    if (PROPERTIES.has(key)) return changeFindings(key, value);
    if (key === 'pathLength') {
      return ['pathLength is an attribute, not a change: write pathLength="100" in the html'];
    }
    return [`a tween may not change ${key}; it may change ${[...PROPERTIES].join(', ')} and attr`];
  });
}

function changeFindings(property: string, value: Value): string[] {
  if (typeof value === 'number') return [];
  if (typeof value === 'string') return valueFindings(property, value);
  return [`${property} must be a number or a text, not ${JSON.stringify(value)}`];
}

const seconds = (value: Value | undefined, otherwise = 0) =>
  typeof value === 'number' ? value : otherwise;

/** The steps of a { }: its keyframes, or itself. */
export function stepsOf(vars: Values): Values[] {
  const { keyframes } = vars;
  return Array.isArray(keyframes) ? keyframes.filter(isValues) : [vars];
}

/** How long a tween takes to go through its { } once. */
export function onceOf(vars: Values): number {
  // 0.5 s is GSAP's own default.
  const steps = stepsOf(vars).map(
    (step) => seconds(step['duration'], 0.5) + seconds(step['delay']),
  );
  return seconds(vars['duration'], vars['keyframes'] ? steps.reduce((sum, n) => sum + n, 0) : 0.5);
}

/** The second a tween ends at, with its delay, repeats and stagger. */
function endOf({ call, vars, at }: Tween, elements: number): number {
  if (call.startsWith('tl.set')) return at;
  const last = vars.at(-1) ?? {};
  const { delay, repeat, repeatDelay, stagger } = last;
  // At most: from the center, two elements start together.
  const spread = isValues(stagger)
    ? seconds(stagger['amount'], seconds(stagger['each']) * (elements - 1)) * Number(elements > 1)
    : seconds(stagger) * (elements - 1);
  const times = seconds(repeat);
  // A repeat goes through the whole of it again, stagger and all.
  return at + seconds(delay) + (onceOf(last) + spread) * (times + 1) + seconds(repeatDelay) * times;
}

/** A label or the words: an element of the page's own look, not a drawn shape. */
const isName = ({ attributes }: Tag) =>
  attributes.some(
    ([key, value]) => key === 'class' && /(?<![\w-])(words|tag)(?![\w-])/.test(value),
  );

function freeId(wanted: string, taken: Set<string>): string {
  let id = wanted;
  for (let n = 2; taken.has(id); n += 1) id = `${wanted}-${String(n)}`;
  return id;
}

/** What only a drawn shape takes, as css writes it or a tween does. */
const OF_A_SHAPE = /(?<![\w-])(?:svgOrigin|attr|(?:fill|stroke)[\w-]*)["']?\s*:/;

/**
 * Writers give a label the id of the stage thing it names. It gets an id of its own here, so that
 * no scene is lost over it. Where the css or js names the id, it means the label, unless one of
 * those places has what only a drawn shape takes. They are read as text: a call with a fault in it
 * names its id as well.
 */
export function namedApart<T extends { html: string; css: string; js: string }>(
  scene: string,
  code: T,
  stage: string,
): T {
  const shared = new Set(valuesOf(readMarkup(stage).tags, 'id'));
  const taken = new Set([...shared, ...valuesOf(readMarkup(code.html).tags, 'id')]);
  const given = new Map<string, string>();
  const html = code.html.replace(/<[a-z][^<>]*>/gi, (text) => {
    const tag = readMarkup(text).tags[0];
    const [id = ''] = tag ? valuesOf([tag], 'id') : [];
    if (!tag || !isName(tag) || !shared.has(id)) return text;
    const words = valuesOf([tag], 'class').some((one) => /(?<![\w-])words(?![\w-])/.test(one));
    const own = freeId(words ? `${scene}-words` : `${id}-name`, taken);
    taken.add(own);
    given.set(id, own);
    return text.replace(/(\sid=["'])[^"']*/, `$1${own}`);
  });
  let { css, js } = code;
  for (const [id, own] of given) {
    const named = new RegExp(`(?<!url\\(["']?)#${id}(?![\\w-])`, 'g');
    const places = [...css.split('}'), ...js.split(/(?=\btl\.)/)];
    if (places.some((one) => one.search(named) >= 0 && OF_A_SHAPE.test(one))) continue;
    css = css.replace(named, `#${own}`);
    js = js.replace(named, `#${own}`);
  }
  return { ...code, html, css, js };
}

/** What is wrong with one scene, each finding starting with its id. `stage` is its shared part. */
export function sceneFindings(
  scene: { id: string; start: number; duration: number },
  code: { html: string; css: string; js: string },
  stage: string,
): string[] {
  const { tags, findings } = readMarkup(code.html);
  const shared = readMarkup(stage).tags;
  const prefix = `${scene.id}-`;
  const own = (name: string) => name.startsWith(prefix) && /^[\w-]+$/.test(name);
  const sharedIds = new Set(valuesOf(shared, 'id'));
  const ids = new Set(sharedIds);
  const found: string[] = [];
  const names = new Set(valuesOf(tags.filter(isName), 'id'));
  for (const id of valuesOf(tags, 'id')) {
    if (!own(id)) found.push(`the id "${id}" does not start with "${prefix}"`);
    else if (sharedIds.has(id) && names.has(id)) {
      // A writer's answer is past `namedApart`: this is for a stage drawn again after the scene.
      found.push(
        `"${id}" is the id of a label of this scene: give the part "${id.slice(prefix.length)}" of the stage another id`,
      );
    } else if (sharedIds.has(id)) {
      found.push(
        `"${id}" is on the page already, as part of the stage: take it out of the html, and show or move it by its id`,
      );
    } else if (ids.has(id)) found.push(`two elements have the id "${id}"`);
    ids.add(id);
  }
  // The page can lay them on top of the drawing only there.
  for (const value of valuesOf(
    tags.filter(({ parent }) => parent),
    'class',
  )) {
    const name = /(?<![\w-])(words|tag)(?![\w-])/.exec(value)?.[0];
    if (name)
      found.push(`class="${name}" is inside another element: put it on its own, outside it`);
  }
  found.push(...findings, ...readStyles(code.css).findings);

  const { tweens, findings: broken } = readTweens(code.js);
  found.push(...broken);
  const classes = valuesOf([...tags, ...shared], 'class').flatMap((value) => value.split(/\s+/));
  const end = scene.start + scene.duration;
  for (const tween of tweens) {
    const { call, targets, vars, at } = tween;
    let elements = 0;
    for (const target of targets.flatMap((one) => one.split(',')).map((one) => one.trim())) {
      const name = target.slice(1);
      if (!/^[#.]/.test(target) || !own(name)) {
        found.push(
          `${call} moves "${target}": a target is one "#${prefix}..." or ".${prefix}...", so give what moves together one class`,
        );
        continue;
      }
      const count = target.startsWith('#')
        ? Number(ids.has(name))
        : classes.filter((one) => one === name).length;
      if (count === 0) found.push(`${call}: the html has no "${target}"`);
      elements += count;
    }

    const wrong = vars.flatMap((one, i) =>
      // A tl.set and the first { } of a tl.fromTo only say how things are.
      varsFindings(one, () => !call.startsWith('tl.set') && i === vars.length - 1),
    );
    found.push(...wrong.map((finding) => `${call}: ${finding}`));
    const stop = endOf(tween, Math.max(1, elements));
    // Seconds are typed by a model: 3.33 + 3.33 is 6.66.
    if (wrong.length === 0 && (at < scene.start - 0.01 || stop > end + 0.01)) {
      found.push(
        `${call} runs from ${show(at)} s to ${show(stop)} s, outside the scene, which is ${show(scene.start)} s to ${show(end)} s`,
      );
    }
  }
  return [...new Set(found)].map((finding) => `${scene.id}: ${finding}`);
}

/** The drawings of a stage answer: the inside of each svg, by its id. */
export function drawingsOf(html: string): { id: string; svg: string }[] {
  return [...html.matchAll(DRAWING)].map(([, tag = '', svg = '']) => ({
    id: valuesOf(readMarkup(tag).tags, 'id')[0] ?? '',
    svg: svg.trim(),
  }));
}

const DRAWING = /(<svg\b[^>]*>)([\s\S]*?)<\/svg>/g;

/** What is wrong with a stage answer. `things` are the plan's; the backdrop is asked for as well. */
export function stageFindings(html: string, things: { id: string }[]): string[] {
  const wanted = ['backdrop', ...things.map(({ id }) => id)];
  const { findings } = readMarkup(html);
  const drawings = [...html.matchAll(DRAWING)];
  const ids = drawingsOf(html).map(({ id }) => id);
  for (const id of wanted) {
    if (ids.filter((one) => one === id).length !== 1) {
      findings.push(`there must be one <svg id="${id}">`);
    }
  }
  const rest = html.replace(DRAWING, '').trim();
  if (rest !== '')
    findings.push(`"${rest.slice(0, 60)}" is outside the drawings and would be lost`);

  const seen = new Set(ids);
  for (const [, tag = '', svg = ''] of drawings) {
    const attributes = readMarkup(tag).tags[0]?.attributes ?? [];
    const id = attributes.find(([key]) => key === 'id')?.[1] ?? '';
    if (!wanted.includes(id)) {
      findings.push(`<svg id="${id}"> is not in the plan`);
      continue;
    }
    for (const [key, value] of attributes) {
      // The page writes the svg's own tag.
      const same =
        key === 'id' ||
        key === 'xmlns' ||
        (key === 'viewBox' &&
          value
            .trim()
            .split(/[\s,]+/)
            .join(' ') === VIEW_BOX) ||
        ((key === 'width' || key === 'height') && Number.parseFloat(value) === FRAME[key]);
      if (same) continue;
      findings.push(
        /^(viewBox|width|height)$/.test(key)
          ? `${id}: ${key}="${value}" is not the frame: draw it in viewBox="${VIEW_BOX}"`
          : `${id}: ${key}="${value}" on the <svg> would be lost: put it on a <g> inside`,
      );
    }
    if (svg.includes('<svg')) findings.push(`${id}: there is an <svg> inside its <svg>`);
    for (const part of valuesOf(readMarkup(`<svg>${svg}</svg>`).tags, 'id')) {
      if (!part.startsWith(`${id}-`) || !/^[\w-]+$/.test(part)) {
        findings.push(`${id}: the id "${part}" must start with "${id}-"`);
      } else if (seen.has(part)) findings.push(`${id}: two shapes have the id "${part}"`);
      seen.add(part);
    }
  }
  return [...new Set(findings)];
}
