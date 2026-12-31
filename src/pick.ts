import path from 'node:path';
import { askJson, gaveUp } from './ask.ts';
import { picks } from './draw.ts';
import { FRAME, show } from './frame.ts';
import { guide } from './guide.ts';
import type { PickEntry, Run } from './job.ts';
import { aboutOf, glancesAt, still, takeStills, type Glance, type Stills } from './look.ts';
import type { ContentBlock, Model } from './model.ts';
import { joinPage, saveScene, type Look, type SceneCode, type Stage } from './page.ts';
import { pictureFindings } from './picture.ts';
import { explained, laidUnder, letterOf, type Written } from './scene.ts';
import type { Script } from './script.ts';
import { statesOf } from './states.ts';

/** One of several versions of a scene. */
export interface Version {
  code: SceneCode;
  /** When it was looked at before. */
  stills?: Stills | undefined;
  /** What was found wrong with it by then, also between the moments that are shown here. */
  found?: string[];
}

interface Choice {
  model: Model;
  run: Run;
  script: Script;
  look: Look;
  stage: Stage;
  /** All scenes of the reel, for the pages of which the stills are taken. */
  scenes: Map<string, SceneCode>;
  /** By the id of a scene. */
  versions: Map<string, Version[]>;
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string | undefined;
}

/**
 * The versions beside each other, at three of the moments that the look takes: a scene's start, its
 * middle and its end. As in the reels that the owner likes there is a whole film of the first
 * versions, one of the second and so on, each in a folder of its own; one Chrome takes them all.
 */
export async function pictureVersions(options: Choice, folder: string): Promise<ContentBlock[]> {
  const { run, script, look, stage, scenes, versions, chrome } = options;
  const all = statesOf(script);
  const shown = all.flatMap((states, i) => {
    const { scene } = states;
    const own = versions.get(scene.id);
    if (!own) return [];
    const glances = glancesAt(states, all[i - 1], look);
    const off = ({ at }: Glance) => Math.abs(Number(at) - scene.start - scene.duration / 2);
    const [middle] = glances.toSorted((a, b) => off(a) - off(b));
    const three = [glances[0], middle, glances.at(-1)];
    const moments = glances.filter((one) => three.includes(one));
    return [{ scene, own, moments, unseen: own.filter(({ stills }) => !stills) }];
  });
  const count = Math.max(...shown.map(({ unseen }) => unseen.length));
  const films = Array.from({ length: count }, (_, i) => {
    const dir = path.join(run.dir, folder, letterOf(i));
    const own = new Map(shown.map(({ scene, unseen }) => [scene.id, unseen[i]?.code]));
    for (const [id, code] of scenes) saveScene(dir, own.get(id) ?? code);
    joinPage(dir, script, look, stage);
    return dir;
  });
  const [first, ...others] = films;
  const asked = films.map((_, i) =>
    shown.flatMap(({ unseen, moments }) => (unseen[i] ? moments : [])),
  );
  const taken = first ? await takeStills([first, ...others], asked, chrome) : [];
  return shown.flatMap(({ scene, own, moments, unseen }): ContentBlock[] => {
    // What one sentence of a story becomes is several steps with the same words.
    const steps = scene.steps
      .filter(({ reads }, i, every) => every.findIndex((one) => one.reads === reads) === i)
      .map(({ at, reads }) => `${show(scene.start + at)} s: ${reads}`);
    const found = own.flatMap(({ found = [] }, i) =>
      found.length > 0 ? [`Found in ${letterOf(i)}: ${found.join('; ')}`] : [],
    );
    return [
      { type: 'text', text: [aboutOf(scene, script), ...steps, ...found].join('\n') },
      ...moments.flatMap(({ at }) =>
        own.flatMap((one, i) => {
          const stills = one.stills ?? taken[unseen.indexOf(one)];
          return still(`${scene.id} ${letterOf(i)} at ${at} s`, stills?.get(at));
        }),
      ),
    ];
  });
}

/** One look at them all. When there is no answer, a note says so. */
export async function askWhich(
  { model, run, script, versions }: Choice,
  step: 'pick scenes' | 'pick repaired scenes',
  pictures: ContentBlock[],
): Promise<PickEntry[]> {
  try {
    return await askJson({
      model,
      request: {
        step,
        system: guide('pick-scenes', { ...FRAME }),
        messages: [
          { role: 'user', content: [{ type: 'text', text: explained(script) }, ...pictures] },
        ],
      },
      schema: picks,
      check: (answer) =>
        [...versions].flatMap(([id, all]) => {
          const own = answer.filter((one) => one.id === id);
          const letters = all.map((_, i) => letterOf(i));
          if (own.length !== 1) return [`"${id}" has to be in the list once`];
          return own.flatMap(({ take, why }) => [
            ...(letters.includes(take) ? [] : [`${id}: "take" is one of ${letters.join(', ')}`]),
            ...(why ? [] : [`${id}: say in "why" what decided it`]),
          ]);
        }),
      onCheck: run.addCheck,
    });
  } catch (e) {
    if (!gaveUp(e)) throw e;
    const which = [...versions.keys()].join(', ');
    run.addNote(`nobody chose between the versions of ${which}: ${e.message}`);
    return [];
  }
}

/**
 * Of the scenes that were written more than once the better version is taken, by who sees them
 * beside each other; without an answer the one in which code finds least.
 */
export async function pickScenes(
  options: Omit<Choice, 'versions'> & Pick<Written, 'versions'>,
): Promise<void> {
  const { run, script, look, stage, scenes, versions } = options;
  if (versions.size === 0) return;
  const asked = new Map([...versions].map(([id, all]) => [id, all.map((code) => ({ code }))]));
  const choice: Choice = { ...options, versions: asked };
  const pictures = await run
    .timed('picture the scenes', () => pictureVersions(choice, 'tries'))
    .catch((e: unknown) => {
      // What keeps a page from opening is found by the check, which comes next, and goes back.
      run.addNote(`nobody saw the versions of the scenes: ${e instanceof Error ? e.message : ''}`);
    });
  const chosen = pictures ? await askWhich(choice, 'pick scenes', pictures) : [];
  run.addPicks(chosen);
  for (const [id, all] of versions) {
    const pick = chosen.find((one) => one.id === id);
    const faults = (code: SceneCode) =>
      pictureFindings(id, code, laidUnder(script, look, stage, id)).length;
    const best =
      all.find((_, i) => letterOf(i) === pick?.take) ??
      all.toSorted((a, b) => faults(a) - faults(b))[0];
    if (!best) continue;
    scenes.set(id, best);
    saveScene(run.dir, best);
  }
}
