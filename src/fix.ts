import { gaveUp, RefusedError } from './ask.ts';
import { checkPage, STAGE, type Finding } from './check.ts';
import { DEFAULTS, type CheckSettings, type ReelSettings } from './config.ts';
import { isNumber } from './count.ts';
import {
  BACKDROP,
  drawingIn,
  drawnFor,
  drawnOn,
  mend,
  named,
  saveStage,
  subjectsOf,
} from './draw.ts';
import { followed } from './follow.ts';
import { secondsSince, type LookFinding, type Run, type TryEntry } from './job.ts';
import { lookAtPage, SCRIPT, type Changed } from './look.ts';
import type { Model } from './model.ts';
import {
  joinPage,
  placeOf,
  saveScene,
  stagesOf,
  type Look,
  type SceneCode,
  type Stage,
} from './page.ts';
import { drawingFindings, hidesStage, pictureFindings } from './picture.ts';
import { sceneFindings } from './refusals.ts';
import { plainCard, useCard, writeScene, type Crop } from './scene.ts';
import type { Script } from './script.ts';
import { statesOf } from './states.ts';

/** One scene, or the stage, with what was found in it. */
interface Version<T> {
  code: T;
  /** What its writer is told, and how many of those are errors. */
  findings: string[];
  errors: number;
  /**
   * Its errors, whether it hides the stage, its other findings and the faults in its picture that
   * its code shows; for the stage the errors and findings of the whole page. The fewer the better,
   * the first before the next: nothing the check or the look finds is worse than a hidden stage,
   * and any of it is worse than what the code alone shows, which can be wrong.
   */
  score: [number, number, number, number];
  /** The findings that there is a picture of. */
  crops: Crop[];
  /** It has to go back to its writer. */
  open: boolean;
}

/** What can be sent back on its own, and how. */
interface Part<T> {
  id: string;
  code: T;
  /** What its code shows to be wrong with its picture. It is told, but never opens a part. */
  picture: (code: T) => string[];
  hides: (code: T) => boolean;
  rewrite: (code: T, findings: string[], crops: Crop[]) => Promise<T>;
  /** Puts a version in the page. */
  use: (code: T) => void;
  /** What is done when errors are left after the last try. */
  giveUp: (findings: string[]) => void;
}

const better = <T>({ score: a }: Version<T>, { score: b }: Version<T>) =>
  (a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]) < 0;

/** What a score counts, as the log names it. */
const COUNTED = ['errors', 'hiding of the stage', 'findings', 'faults that its code shows'];

/** Why the best version is not the last one. */
function whyNot<T>({ score: last }: Version<T>, { score: best }: Version<T>): string {
  const i = last.findIndex((count, i) => count !== best[i]);
  return i < 0
    ? 'the last one is no better'
    : `the last one has more ${String(COUNTED[i])}: ${String(last[i])}, not ${String(best[i])}`;
}

const errorsIn = (found: Finding[]) => found.filter(({ severity }) => severity === 'error').length;

/** Checks a page and has its scenes and its stage fixed, each by its own writer. */
export function pageFixer(options: {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  stage: Stage;
  /** How often each drawing has gone back; the fixer keeps this up to date. */
  returned?: Map<string, number>;
  /** The scenes as they were written; the fixer keeps this up to date. */
  scenes: Map<string, SceneCode>;
  /** The scenes that are plain cards: they are not sent back. */
  cards: Set<string>;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string;
  /** How often a part can go back, by what found something wrong with it. */
  fixes?: ReelSettings['fixes'];
  checks?: CheckSettings;
  /** The model that mends a scene does. */
  readsPictures?: boolean;
}): {
  check: () => Promise<Finding[]>;
  /**
   * Without `problems` it fixes what the check finds. With `last` only the scenes that they name go
   * back, and the stage stays. Returns the scenes that look different now; a plain card is none.
   */
  fix: (problems?: LookFinding[], last?: boolean) => Promise<Changed[]>;
  /** The faults in the pictures, as they are now, that their code shows. */
  picture: () => string[];
} {
  const { run, script, look, scenes, cards, checks, readsPictures, chrome } = options;
  const { fixes = DEFAULTS.reel.fixes, returned = new Map<string, number>() } = options;
  const most: Record<TryEntry['after'], number> = {
    check: fixes.check,
    look: fixes.look,
    'second look': fixes.secondLook,
  };
  let { stage } = options;
  const states = statesOf(script);
  const everyone = subjectsOf(script, look);
  // What the page writes itself never goes to one who draws.
  const subjects = everyone.filter((one) => !one.isNumber);
  const drawings = subjects.map(({ id }) => id);
  /** Whose drawing each shows: that of the first of those that look the same. */
  const first = new Map(subjects.map((one) => [one.id, drawnFor(one, subjects).id]));
  /** What is on the page before a scene draws anything. */
  const shared = (id: string, one = stage) => ({
    stage: stagesOf(script, look, one).get(id) ?? '',
    backdrop: placeOf(one, script.scenes.find((scene) => scene.id === id) ?? {}).svg,
  });
  let count = 0;
  const known = new Map<string, Finding[]>();

  /** Joins the page and checks it, unless this very page was checked before. */
  async function check(): Promise<Finding[]> {
    const page = joinPage(run.dir, script, look, stage);
    const asked = { dir: run.dir, script, look, stage, scenes, checks, readsPictures, chrome };
    const stages = stagesOf(script, look, stage);
    const before = known.get(page);
    if (before) return before;

    const started = performance.now();
    let found = await checkPage({ ...asked, stages });
    const blocking = states.filter(({ scene: { id } }) =>
      found.some(({ where, blocks }) => blocks && where === id),
    );
    if (blocking.length > 0) {
      // These hide what is wrong with the others, so the others are checked beside plain cards.
      for (const one of blocking) saveScene(run.dir, plainCard(one, look));
      joinPage(run.dir, script, look, stage);
      const rest = await checkPage({ ...asked, stages });
      const ids = blocking.map(({ scene }) => scene.id);
      for (const id of ids) {
        const code = scenes.get(id);
        if (code) saveScene(run.dir, code);
      }
      joinPage(run.dir, script, look, stage);
      const others = rest.filter(({ where }) => !ids.includes(where));
      found = [...new Map([...found, ...others].map((one) => [one.text, one])).values()];
    }

    const errors = found.filter(({ severity }) => severity === 'error');
    count += 1;
    run.addCheck({
      step: `check ${String(count)}`,
      seconds: secondsSince(started),
      ok: errors.length === 0,
      errors: errors.length,
      findings: found.map(({ text }) => text),
    });
    const ours = errors.filter(({ where }) => where === 'page').map(({ text }) => text);
    if (ours.length > 0) {
      throw new Error(`the page has errors no scene's writer can fix:\n${ours.join('\n')}`);
    }
    known.set(page, found);
    return found;
  }

  /**
   * Sends every open part back together, checks the page once, and does it once more for those
   * still open, unless this is after the second look. Then the best version of each stays. After a
   * look only errors open a part again: its warnings have had their tries. Returns what each writer
   * was told.
   */
  async function settle<T>(
    parts: Part<T>[],
    after: TryEntry['after'],
    problems: LookFinding[] = [],
  ): Promise<[string, string[]][]> {
    const found = await check();
    const before = new Set(found.map(({ key }) => key));
    const versionOf = (part: Part<T>, code: T, now: Finding[], seen: string[]): Version<T> => {
      const { id } = part;
      const all = now.filter(({ sent }) => sent);
      const own = all.filter(({ where }) => where === id);
      // The stage lies behind every scene: it answers for what a new one breaks in them.
      const broken =
        id === STAGE ? all.filter(({ where, key }) => where !== id && !before.has(key)) : [];
      const told = [...own, ...broken];
      const judged = id === STAGE ? all : own;
      const picture = part.picture(code);
      return {
        code,
        findings: [...told.map(({ text }) => text), ...seen, ...picture],
        errors: errorsIn(told),
        score: [
          errorsIn(judged),
          Number(part.hides(code)),
          judged.length + seen.length,
          picture.length,
        ],
        crops: told.flatMap(({ text, crop }) => (crop ? [{ text, crop }] : [])),
        open: errorsIn(own) + broken.length + (after === 'check' ? own : seen).length > 0,
      };
    };

    const all = parts.map((part) => {
      const isOwn = (scene: string) =>
        part.id === STAGE ? drawings.includes(scene) : scene === part.id;
      const seen = problems.filter(({ scene }) => isOwn(scene));
      const now = versionOf(
        part,
        part.code,
        found,
        seen.map(({ scene, problem }) => `${scene}: ${problem}`),
      );
      return { part, first: now, now, best: now, tries: 0, from: 0, told: new Set<string>() };
    });

    for (let round = 1; round <= most[after]; round += 1) {
      const open = all.filter(({ now }) => now.open);
      if (open.length === 0) break;
      const answers = await Promise.all(
        open.map(async (one) => {
          const { code, findings, crops } = one.now;
          try {
            return { one, code: await one.part.rewrite(code, findings, crops), refused: '' };
          } catch (e) {
            if (!gaveUp(e)) throw e;
            return { one, code, refused: e.message };
          }
        }),
      );
      const checked = await check();
      for (const { one, code, refused } of answers) {
        const sent = one.now.findings;
        for (const finding of sent) one.told.add(finding);
        if (!refused) one.now = versionOf(one.part, code, checked, []);
        one.tries += 1;
        if (better(one.now, one.best)) [one.best, one.from] = [one.now, one.tries];
        const { errors, findings } = one.now;
        run.addTry(one.part.id, {
          after,
          sent,
          ...(refused ? { refused } : {}),
          errors,
          findings,
        });
      }
    }

    const end = after === 'check' ? 'fixed' : 'changed after the look';
    for (const { part, first, now, best, tries, from } of all) {
      if (tries > 0) {
        const why = best === now ? {} : { why: whyNot(now, best) };
        run.addKept(part.id, { after, try: from, of: tries, ...why });
      }
      if (best !== first) run.setEnd(part.id, end);
      if (best !== now) part.use(best.code);
      if (best.errors > 0) part.giveUp(best.findings);
    }
    return all.map(({ part, told }) => [part.id, [...told]]);
  }

  /**
   * What is wrong with a drawing may be that a scene which has it lies over it, so the writer of that
   * scene gets it too. When none of them leaves it in sight, drawing it again mends nothing.
   */
  function sentTo(problems: LookFinding[]): LookFinding[] {
    const shown = followed(script, look);
    return problems.flatMap((one) => {
      if (!everyone.some(({ id }) => id === one.scene)) return [one];
      const showing = script.scenes.flatMap(({ id, in: place = BACKDROP }, i) => {
        const has = [place, ...(shown[i]?.things.map(({ drawing }) => drawing) ?? [])];
        const code = scenes.get(id);
        return code && has.includes(one.scene) && shared(id).stage !== '' ? [{ id, code }] : [];
      });
      const hiding = showing.filter(({ id, code }) => hidesStage(code, shared(id)));
      const inSight = hiding.length < showing.length || showing.length === 0;
      return [...(inSight ? [one] : []), ...hiding.map(({ id }) => ({ ...one, scene: id }))];
    });
  }

  /**
   * Each drawing that is named goes back to be changed there and nowhere else, as often as one may,
   * and is then that of all that look the same. What a new one breaks in a scene names none: that is
   * told to those that went back just before.
   */
  async function redraw(code: Stage, findings: string[], before: string[]): Promise<string[]> {
    const notes = new Map<string, string[]>();
    for (const finding of findings) {
      const about = drawingIn(finding, drawings);
      const own = about && first.get(about);
      // Its hand knows only the name of the first.
      const told = own
        ? finding.replaceAll(new RegExp(`(?<![\\w-])${about}(?!\\w)`, 'g'), own)
        : finding;
      for (const id of own ? [own] : before) {
        notes.set(id, [...new Set([...(notes.get(id) ?? []), told])]);
      }
    }
    const open = subjects.flatMap((subject) => {
      const [drawing, told] = [drawnOn(code, subject.id), notes.get(subject.id)];
      const isOver = (returned.get(subject.id) ?? 0) >= (options.model.returns?.('draw') ?? 1);
      return drawing && told && !isOver ? [{ subject, drawing, told }] : [];
    });
    const refused: string[] = [];
    const made: string[] = [];
    let next = code;
    const answers = await Promise.all(
      open.map(({ subject, drawing, told }) => mend(options, subject, drawing, told)),
    );
    for (const [i, { drawing, faults }] of answers.entries()) {
      const id = open[i]?.subject.id ?? '';
      returned.set(id, (returned.get(id) ?? 0) + 1);
      if (!drawing) {
        refused.push(...faults);
        continue;
      }
      const one =
        id === BACKDROP
          ? { ...next, backdrop: drawing.svg }
          : {
              ...next,
              places: next.places?.map((place) => (place.id === id ? drawing : place)),
              things: next.things.map((thing) =>
                first.get(thing.id) === id ? named(drawing, thing.id) : thing,
              ),
            };
      const stages = stagesOf(script, look, one);
      // The scenes are written on the parts of the one before.
      const lost = script.scenes.flatMap((scene) => {
        const written = scenes.get(scene.id);
        return written ? sceneFindings(scene, written, stages.get(scene.id) ?? '') : [];
      });
      if (lost.length > 0) refused.push(...lost.map((finding) => `${id}: ${finding}`));
      else {
        next = one;
        made.push(id);
      }
    }
    if (made.length === 0) {
      const gone = [...notes.keys()].join(', ');
      throw new RefusedError(
        refused.join('\n') ||
          (gone
            ? `${gone} went back as often as a drawing may`
            : 'it names no drawing, so none could go back'),
      );
    }
    stage = next;
    saveStage(run.dir, script, look, stage);
    return made;
  }

  async function fix(seen?: LookFinding[], last = false): Promise<Changed[]> {
    const problems = seen && sentTo(seen);
    const after = !problems ? 'check' : last ? 'second look' : 'look';
    const before = { stage, scenes: new Map(scenes) };
    let redrawn: string[] = [];
    const drawing: Part<Stage> = {
      id: STAGE,
      code: stage,
      picture: drawingFindings,
      hides: () => false,
      async rewrite(code, findings) {
        redrawn = await redraw(code, findings, redrawn);
        return stage;
      },
      use(code) {
        stage = code;
        saveStage(run.dir, script, look, code);
      },
      giveUp(findings) {
        // What it broke in a scene, that scene's writer is told next.
        const own = findings.filter((one) => one.startsWith(`${STAGE}: error`));
        if (own.length > 0) run.addNote(`the shared stage still has errors:\n${own.join('\n')}`);
      },
    };
    // The stage goes first and alone: the scenes are written on top of it.
    const told = new Map(last ? [] : await settle([drawing], after, problems));

    const parts = states.flatMap((one): Part<SceneCode>[] => {
      const { id } = one.scene;
      const code = scenes.get(id);
      if (!code || cards.has(id)) return [];
      if (last && !problems?.some(({ scene }) => scene === id)) return [];
      return [
        {
          id,
          code,
          picture: (now) => pictureFindings(id, now, shared(id)),
          hides: (now) => hidesStage(now, shared(id)),
          async rewrite(before, findings, crops) {
            const made = await writeScene({
              ...options,
              stage,
              states: one,
              fix: { code: before, findings, crops },
            });
            scenes.set(id, made);
            return made;
          },
          use(best) {
            saveScene(run.dir, best);
            scenes.set(id, best);
          },
          giveUp(findings) {
            const why = `it still has errors after ${String(most[after])} tries:\n${findings.join('\n')}`;
            scenes.set(id, useCard(run, one, look, why));
            cards.add(id);
          },
        },
      ];
    });
    for (const [id, sent] of await settle(parts, after, problems)) told.set(id, sent);
    // Whoever reads the page next finds what was kept, not what was tried last.
    joinPage(run.dir, script, look, stage);

    const under = (id: string, one: Stage) => JSON.stringify(shared(id, one));
    const drawn = (code?: SceneCode) => JSON.stringify([code?.html, code?.css, code?.js]);
    return script.scenes.flatMap(({ id }) => {
      if (cards.has(id)) return [];
      const isRedrawn = under(id, stage) !== under(id, before.stage);
      const rewritten = drawn(scenes.get(id)) !== drawn(before.scenes.get(id));
      if (!isRedrawn && !rewritten) return [];
      const sent = [...(isRedrawn ? [STAGE] : []), ...(rewritten ? [id] : [])];
      return [{ scene: id, sent: sent.flatMap((one) => told.get(one) ?? []) }];
    });
  }

  const picture = () => [
    ...drawingFindings(stage),
    ...[...scenes].flatMap(([id, code]) => pictureFindings(id, code, shared(id))),
  ];

  return { check, fix, picture };
}

/**
 * Has a model look at the page and what is wrong fixed. It looks once more at the scenes that this
 * changed, and those it lists go back once. Nobody looks after that (design D22).
 */
export async function lookAndFix(options: {
  /** It reads pictures. */
  model: Model;
  page: ReturnType<typeof pageFixer>;
  run: Run;
  script: Script;
  look: Look;
  say: (line: string) => void;
  /** Left out, it does. */
  secondLook?: boolean;
  checks?: CheckSettings;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string;
}): Promise<void> {
  const { page, run, script, say } = options;
  const first = await run.timed('look', () => lookAtPage(options));
  say(`look: ${String(first.problems.length)} problems`);
  // No writer of a scene can mend these, and the reel does not wait for another script. What is made
  // of points the page draws, as the script says.
  const byPage = script.things
    .filter((one) => one.kind !== 'object' || isNumber(one))
    .map(({ id }) => id);
  for (const { scene, problem } of first.problems) {
    if (scene === SCRIPT) say(`what the script itself does not show: ${problem}`);
    if (byPage.includes(scene)) say(`what nobody is asked to change, ${scene}: ${problem}`);
  }
  const changed = await run.timed('fix what the look found', () => page.fix(first.problems));
  if (changed.length === 0 || options.secondLook === false) return;

  const again = { changed, before: first.stills };
  const { problems } = await run.timed('look after the fixes', () =>
    lookAtPage({ ...options, again }),
  );
  say(
    `second look: ${String(problems.length)} of ${String(changed.length)} changed scenes go back`,
  );
  if (problems.length === 0) return;
  await run.timed('fix what the second look found', () => page.fix(problems, true));
}
