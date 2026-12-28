import { gaveUp } from './ask.ts';
import { checkPage, STAGE, type Finding } from './check.ts';
import { secondsSince, type LookFinding, type Run } from './job.ts';
import type { Model } from './model.ts';
import { joinPage, saveScene, type Look, type SceneCode, type Stage } from './page.ts';
import type { Plan } from './plan.ts';
import { drawStage, plainCard, saveStage, useCard, writeScene } from './scene.ts';

const TRIES = 2;

/** One scene, or the stage, with what was found in it. */
interface Version<T> {
  code: T;
  /** What its writer is told, and how many of those are errors. */
  findings: string[];
  errors: number;
  /** Its errors and its findings; for the stage those of the whole page. The fewer the better. */
  score: [number, number];
  /** It has to go back to its writer. */
  open: boolean;
}

/** What can be sent back on its own, and how. */
interface Part<T> {
  id: string;
  code: T;
  rewrite: (code: T, findings: string[]) => Promise<T>;
  /** Puts a version in the page. */
  use: (code: T) => void;
  /** What is done when errors are left after the last try. */
  giveUp: (findings: string[]) => void;
}

const better = <T>({ score: a }: Version<T>, { score: b }: Version<T>) =>
  a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

const errorsIn = (found: Finding[]) => found.filter(({ severity }) => severity === 'error').length;

/** Checks a page and has its scenes and its stage fixed, each by its own writer. */
export function pageFixer(options: {
  model: Model;
  run: Run;
  plan: Plan;
  look: Look;
  stage: Stage;
  /** The scenes as they were written; the fixer keeps this up to date. */
  scenes: Map<string, SceneCode>;
  /** The scenes that are plain cards: they are not sent back. */
  cards: Set<string>;
  /** For tests only: another HyperFrames CLI. */
  cli?: string;
}): { check: () => Promise<Finding[]>; fix: (problems?: LookFinding[]) => Promise<void> } {
  const { run, plan, look, scenes, cards, cli } = options;
  let { stage } = options;
  let checks = 0;
  const known = new Map<string, Finding[]>();

  /** Joins the page and checks it, unless this very page was checked before. */
  async function check(): Promise<Finding[]> {
    const page = joinPage(run.dir, plan, look, stage);
    const before = known.get(page);
    if (before) return before;

    const started = performance.now();
    let found = await checkPage({ dir: run.dir, plan, stage, scenes, cli });
    const blocking = plan.scenes.filter(({ id }) =>
      found.some(({ where, blocks }) => blocks && where === id),
    );
    if (blocking.length > 0) {
      // These hide what is wrong with the others, so the others are checked beside plain cards.
      for (const scene of blocking) saveScene(run.dir, plainCard(scene, look));
      joinPage(run.dir, plan, look, stage);
      const rest = await checkPage({ dir: run.dir, plan, stage, scenes, cli });
      for (const { id } of blocking) {
        const code = scenes.get(id);
        if (code) saveScene(run.dir, code);
      }
      joinPage(run.dir, plan, look, stage);
      const others = rest.filter(({ where }) => !blocking.some(({ id }) => id === where));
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
   * still open. Then the best version of each stays. After the look only errors open a part again:
   * its warnings have had their tries.
   */
  async function settle<T>(parts: Part<T>[], problems?: LookFinding[]): Promise<void> {
    const found = await check();
    const before = new Set(found.map(({ key }) => key));
    const versionOf = (id: string, code: T, now: Finding[], seen: string[]): Version<T> => {
      const all = now.filter(({ sent }) => sent);
      const own = all.filter(({ where }) => where === id);
      // The stage lies behind every scene: it answers for what a new one breaks in them.
      const broken =
        id === STAGE ? all.filter(({ where, key }) => where !== id && !before.has(key)) : [];
      const told = [...own, ...broken];
      const judged = id === STAGE ? all : own;
      const findings = [...told.map(({ text }) => text), ...seen];
      return {
        code,
        findings,
        errors: errorsIn(told),
        score: [errorsIn(judged), judged.length + seen.length],
        open: errorsIn(own) + broken.length + (problems ? seen : findings).length > 0,
      };
    };

    const all = parts.map((part) => {
      const seen = (problems ?? []).filter(({ scene }) => scene === part.id);
      const now = versionOf(
        part.id,
        part.code,
        found,
        seen.map(({ problem }) => `${part.id}: ${problem}`),
      );
      return { part, first: now, now, best: now };
    });

    for (let round = 1; round <= TRIES; round += 1) {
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
      const after = await check();
      for (const { one, code, refused } of answers) {
        const sent = one.now.findings;
        if (!refused) one.now = versionOf(one.part.id, code, after, []);
        if (better(one.now, one.best)) one.best = one.now;
        const { errors, findings } = one.now;
        run.addTry(one.part.id, {
          after: problems ? 'look' : 'check',
          sent,
          ...(refused ? { refused } : {}),
          errors,
          findings,
        });
      }
    }

    for (const { part, first, now, best } of all) {
      if (best !== first) run.setEnd(part.id, 'fixed');
      if (best !== now) part.use(best.code);
      if (best.errors > 0) part.giveUp(best.findings);
    }
  }

  async function fix(problems?: LookFinding[]): Promise<void> {
    const drawing: Part<Stage> = {
      id: STAGE,
      code: stage,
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
    await settle([drawing], problems);

    const parts = plan.scenes.flatMap((scene): Part<SceneCode>[] => {
      const { id } = scene;
      const code = scenes.get(id);
      if (!code || cards.has(id)) return [];
      return [
        {
          id,
          code,
          async rewrite(before, findings) {
            const made = await writeScene({
              ...options,
              stage,
              scene,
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
            const why = `it still has errors after ${String(TRIES)} tries:\n${findings.join('\n')}`;
            scenes.set(id, useCard(run, scene, look, why));
            cards.add(id);
          },
        },
      ];
    });
    await settle(parts, problems);
    // Whoever reads the page next finds what was kept, not what was tried last.
    joinPage(run.dir, plan, look, stage);
  }

  return { check, fix };
}
