import { z } from 'zod';
import { askJson, gaveUp } from './ask.ts';
import { momentsOf } from './check.ts';
import { BACKDROP } from './draw.ts';
import { inChrome } from './chrome.ts';
import { guide } from './guide.ts';
import type { LookFinding, Run } from './job.ts';
import type { ContentBlock, Model } from './model.ts';
import { FRAME, show } from './frame.ts';
import type { Script, ScriptScene } from './script.ts';
import { endOf } from './states.ts';

/**
 * Half the frame's size, 540 x 960: a label of 56 px is still 28 px tall. Two stills of each scene,
 * at about 700 input tokens each by the usual count of width x height / 750.
 */
const SCALE = 0.5;

/** In seconds; the stills of a 30 s reel take 4. */
const LIMIT = 120;

/** Where a finding belongs that is no fault of the building; no scene has that id. */
export const SCRIPT = 'script';

const list = z.array(z.object({ scene: z.string(), problem: z.string().min(1) }));

/** PNG files in base64, by the second of the reel they show. */
type Stills = Map<string, string>;

/** A scene that looks different after the fixes, and what the writers who changed it were told. */
export interface Changed {
  scene: string;
  sent: string[];
}

/** The moments of a scene's hold that are looked at. */
const holdOf = (scene: ScriptScene) => momentsOf(scene, [0.6]);

const takeStills = (dir: string, scenes: ScriptScene[], chrome?: string): Promise<Stills> =>
  inChrome({ dir, limit: LIMIT, chrome }, async (open) => {
    const page = await open(SCALE);
    const stills: Stills = new Map();
    for (const at of scenes.flatMap(holdOf)) {
      await page.goTo(Number(at));
      stills.set(at, await page.picture('png'));
    }
    return stills;
  });

const still = (label: string, data: string | undefined): ContentBlock[] =>
  data === undefined
    ? []
    : [
        { type: 'text', text: `${label}:` },
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
      ];

/**
 * Has the model look at every scene in its hold and list what is wrong; with `again`, only at the
 * scenes that changed since, beside their stills from before. The list is empty, with a note in
 * the log, when no answer can be read: the page has passed its check without it.
 */
export async function lookAtPage(options: {
  model: Model;
  run: Run;
  script: Script;
  again?: { changed: Changed[]; before: Stills };
  /** For tests only: a script that stands in for Chrome. */
  chrome?: string | undefined;
}): Promise<{ problems: LookFinding[]; stills: Stills }> {
  const { model, run, script, again, chrome } = options;
  const sentOf = (id: string) => again?.changed.find(({ scene }) => scene === id)?.sent;
  const shown = script.scenes.filter(({ id }) => !again || sentOf(id));
  const stills = await takeStills(run.dir, shown, chrome);

  const pictures = shown.flatMap((scene): ContentBlock[] => {
    const { id, start, says, text, main, names, steps } = scene;
    const sent = sentOf(id);
    const sentence = script.explanation[says - 1] ?? 'It only asks the question.';
    const about = `${id}, "${text}". ${sentence}\nIt is about: ${main.join(', ')}.${names.length > 0 ? ` Its names: ${names.map((one) => `"${one.text}" at ${one.of}`).join(', ')}.` : ''}`;
    const lines = [about, ...(sent ? [`It was changed for:\n${sent.join('\n')}`] : [])];
    let read = -1;
    return holdOf(scene).flatMap((at, i): ContentBlock[] => {
      // What is over by then: each step is told before the first still that shows all of it.
      const now = steps.filter((one) => {
        const end = start + endOf(one);
        return end > read && end <= Number(at) + 0.001;
      });
      read = Number(at) + 0.001;
      const reads = now.map((one) => `${show(start + one.at)} s: ${one.reads}`);
      const before = [...(i === 0 ? lines : []), ...reads].join('\n');
      return [
        ...(before ? [{ type: 'text' as const, text: before }] : []),
        ...still(`${id} at ${at} s, before`, again?.before.get(at)),
        ...still(`${id} at ${at} s${again ? ', after' : ''}`, stills.get(at)),
      ];
    });
  });

  const things = script.things.map(({ id, look }) => `${id}: ${look}`);
  const story = `What the reel explains:\n${script.explanation.map((one, i) => `${String(i + 1)}. ${one}`).join('\n')}\n\nThe place behind it: ${script.place}\nIts things:\n${things.join('\n')}\n\nThe scenes:`;
  // What is drawn again after the second look would lie under every scene, and nobody would see it.
  const drawn = [BACKDROP, ...script.things.map(({ id }) => id)];
  const known = [...shown.map(({ id }) => id), ...(again ? [] : [...drawn, SCRIPT])];
  try {
    const problems = await askJson({
      model,
      request: {
        step: again ? 'look after the fixes' : 'look',
        system: guide(again ? 'look-again' : 'look', { ...FRAME }),
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: story }, ...pictures],
          },
        ],
      },
      schema: list,
      check: (answer) =>
        answer.flatMap(({ scene }, i) => {
          if (!known.includes(scene)) return [`"${scene}" is not one of ${known.join(', ')}`];
          const twice = again && answer.findIndex((one) => one.scene === scene) < i;
          return twice ? [`"${scene}" is listed twice: give only its worst problem`] : [];
        }),
      onCheck: run.addCheck,
    });
    run.setLook(problems, again ? 'secondLook' : 'look');
    return { problems, stills };
  } catch (e) {
    if (!gaveUp(e)) throw e;
    run.addNote(`nobody looked at the page${again ? ' after the fixes' : ''}: ${e.message}`);
    return { problems: [], stills };
  }
}
