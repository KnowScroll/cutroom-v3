import { gaveUp } from './ask.ts';
import { checkPage, STAGE, type Finding } from './check.ts';
import { DEFAULTS, type ReelSettings } from './config.ts';
import { secondsSince, type LookFinding, type Run, type TryEntry } from './job.ts';
import { lookAtPage, SCRIPT, type Changed } from './look.ts';
import type { Model } from './model.ts';
import { joinPage, saveScene, stagesOf, type Look, type SceneCode, type Stage } from './page.ts';
import { drawingFindings, hidesStage, pictureFindings } from './picture.ts';
import { drawStage, plainCard, saveStage, useCard, writeScene } from './scene.ts';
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
  rewrite: (code: T, findings: string[]) => Promise<T>;
  /** Puts a version in the page. */
  use: (code: T) => void;
  /** What is done when errors are left after the last try. */
  giveUp: (findings: string[]) => void;
}

const better = <T>({ score: a }: Version<T>, { score: b }: Version<T>) =>
  (a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]) < 0;

const errorsIn = (found: Finding[]) => found.filter(({ severity }) => severity === 'error').length;

/** Checks a page and has its scenes and its stage fixed, each by its own writer. */
export function pageFixer(options: {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  stage: Stage;
  /** The scenes as they were written; the fixer keeps this up to date. */
  scenes: Map<string, SceneCode>;
  /** The scenes that are plain cards: they are not sent back. */
  cards: Set<string>;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string;
  /** How often a part can go back, by what found something wrong with it. */
  fixes?: ReelSettings['fixes'];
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
  const { run, script, look, scenes, cards, chrome } = options;
  const { fixes = DEFAULTS.reel.fixes } = options;
  const most: Record<TryEntry['after'], number> = {
    check: fixes.check,
    look: fixes.look,
    'second look': fixes.secondLook,
  };
  let { stage } = options;
  const states = statesOf(script);
  /** What is on the page before a scene draws anything. */
  const shared = (id: string, one = stage) => ({
    stage: stagesOf(script, look, one).get(id) ?? '',
    backdrop: one.backdrop,
  });
  let checks = 0;
  const known = new Map<string, Finding[]>();

  /** Joins the page and checks it, unless this very page was checked before. */
  async function check(): Promise<Finding[]> {
    const page = joinPage(run.dir, script, look, stage);
    const asked = { dir: run.dir, script, stage, scenes, chrome };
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
    checks += 1;
    run.addCheck({
      step: `check ${String(checks)}`,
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
        open: errorsIn(own) + broken.length + (after === 'check' ? own : seen).length > 0,
      };
    };

    const all = parts.map((part) => {
      const seen = problems.filter(({ scene }) => scene === part.id);
      const now = versionOf(
        part,
        part.code,
        found,
        seen.map(({ problem }) => `${part.id}: ${problem}`),
      );
      return { part, first: now, now, best: now, told: new Set<string>() };
    });

    for (let round = 1; round <= most[after]; round += 1) {
      const open = all.filter(({ now }) => now.open);
      if (open.length === 0) break;
      const answers = await Promise.all(
        open.map(async (one) => {
          const { code, findings } = one.now;
          try {
            return { one, code: await one.part.rewrite(code, findings), refused: '' };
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
        if (better(one.now, one.best)) one.best = one.now;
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
    for (const { part, first, now, best } of all) {
      if (best !== first) run.setEnd(part.id, end);
      if (best !== now) part.use(best.code);
      if (best.errors > 0) part.giveUp(best.findings);
    }
    return all.map(({ part, told }) => [part.id, [...told]]);
  }

  /**
   * What is wrong with the stage may be that a scene lies over it, so the writer of that scene gets
   * it too. When no scene leaves it in sight, its own writer can do nothing about it.
   */
  function sentTo(problems: LookFinding[]): LookFinding[] {
    const showing = [...scenes].filter(([id]) => shared(id).stage !== '');
    const hiding = showing.filter(([id, code]) => hidesStage(code, shared(id)));
    const inSight = hiding.length < showing.length || showing.length === 0;
    return problems.flatMap((one) =>
      one.scene === STAGE
        ? [...(inSight ? [one] : []), ...hiding.map(([scene]) => ({ ...one, scene }))]
        : [one],
    );
  }

  async function fix(seen?: LookFinding[], last = false): Promise<Changed[]> {
    const problems = seen && sentTo(seen);
    const after = !problems ? 'check' : last ? 'second look' : 'look';
    const before = { stage, scenes: new Map(scenes) };
    const drawing: Part<Stage> = {
      id: STAGE,
      code: stage,
      picture: drawingFindings,
      hides: () => false,
      async rewrite(code, findings) {
        stage = await drawStage({ ...options, fix: { stage: code, findings, scenes } });
        return stage;
      },
      use(code) {
        stage = code;
        saveStage(run.dir, code);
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
          async rewrite(before, findings) {
            const made = await writeScene({
              ...options,
              stage,
              states: one,
              fix: { code: before, findings },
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
      const redrawn = under(id, stage) !== under(id, before.stage);
      const rewritten = drawn(scenes.get(id)) !== drawn(before.scenes.get(id));
      if (!redrawn && !rewritten) return [];
      const sent = [...(redrawn ? [STAGE] : []), ...(rewritten ? [id] : [])];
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
  say: (line: string) => void;
  /** Left out, it does. */
  secondLook?: boolean;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string;
}): Promise<void> {
  const { page, run, say } = options;
  const first = await run.timed('look', () => lookAtPage(options));
  say(`look: ${String(first.problems.length)} problems`);
  // No writer of a scene can mend these, and the reel does not wait for another script.
  for (const { scene, problem } of first.problems) {
    if (scene === SCRIPT) say(`what the script itself does not show: ${problem}`);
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
