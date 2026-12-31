import { z } from 'zod';
import type { CheckEntry } from './job.ts';
import {
  ModelError,
  type ContentBlock,
  type Message,
  type Model,
  type ModelRequest,
} from './model.ts';

/** The last fenced block with this label; undefined when the answer has none. */
export function fenced(text: string, label: string): string | undefined {
  const block = new RegExp(`\`\`\`(?:${label})\\b[ \\t]*\\r?\\n?([\\s\\S]*?)\`\`\``, 'gi');
  return [...text.matchAll(block)].at(-1)?.[1];
}

/** What a model is told, and shown, when its answer goes back to it. */
export function sentBack(findings: string[], pictures: ContentBlock[] = []): Message {
  const text = `Your answer was refused:\n${findings.join('\n')}\n\nFix this, keep the rest, and give the whole answer again in the same form.`;
  return {
    role: 'user',
    content: pictures.length > 0 ? [{ type: 'text', text }, ...pictures] : text,
  };
}

interface Question<T> {
  model: Model;
  request: ModelRequest;
  /** An answer that is there already: the model is asked only when it does not fit. */
  first?: string | undefined;
  schema: z.ZodType<T>;
  /** What the schema cannot say: one sentence per finding. */
  check: (answer: T) => string[];
  /** The same, but it only costs one more call: an answer with nothing else wrong is never lost. */
  wish?: ((answer: T) => string[]) | undefined;
  /** True where wishes are only told to the log, and an answer that can be used never goes back. */
  noWish?: boolean | undefined;
  /** So many wishes go back at once, the first ones; the log has all of them. */
  most?: number | undefined;
  /** How much is wrong with an answer that can be used; else it is the number of wishes. */
  weigh?: ((answer: T) => number) | undefined;
  /** How many answers may go back, each for another kind of thing; else as the step is set. */
  returns?: number | undefined;
  /** Gets the answer too when something is wrong with it. */
  onCheck: (entry: CheckEntry, refused?: string) => void;
}

export class RefusedError extends Error {
  /** The last answer that was refused, and what is wrong with it. */
  readonly answer: string | undefined;
  readonly findings: string[];
  constructor(message: string, answer?: string, findings: string[] = []) {
    super(message);
    this.answer = answer;
    this.findings = findings;
  }
}

/** True for a question that is over for good, by the answers to it or by its service: no fault of ours. */
export const gaveUp = (e: unknown): e is Error =>
  e instanceof RefusedError || e instanceof ModelError;

/** What is wrong with the form of an answer. What lies in something with an id is named by it. */
function formFaults({ issues }: z.ZodError, answer: unknown): string[] {
  return issues.map(({ message, path }) => {
    let at = answer;
    let id = '';
    for (const key of path) {
      at = at instanceof Object ? (Reflect.get(at, key) as unknown) : undefined;
      if (at instanceof Object && 'id' in at && typeof at.id === 'string') id = `"${at.id}": `;
    }
    return `${id}${message}${path.length > 0 ? `\n  at ${z.core.toDotPath(path)}` : ''}`;
  });
}

/**
 * Asks the model and reads its answer. One with something wrong goes back with the exact findings,
 * at most once each for its form, for what cannot be used and for wishes. When no more may go back,
 * the lightest answer that can be used is taken; without any it is a RefusedError.
 */
export async function ask<T>(options: Question<T> & { read: (text: string) => unknown }) {
  const { model, request, first, read, schema, check, wish, most, weigh, onCheck } = options;
  const returns = options.returns ?? model.returns?.(request.step) ?? 1;
  const messages: Message[] = [...request.messages];
  let best: { answer: T; weight: number } | undefined;
  const wentBack = new Set<'form' | 'use' | 'wish'>();
  for (;;) {
    const again = wentBack.size > 0;
    const step: ModelRequest['step'] = again ? `${request.step} again` : request.step;
    let text: string;
    try {
      text = (again ? undefined : first) ?? (await model({ ...request, step, messages })).text;
    } catch (e) {
      if (!best || !gaveUp(e)) throw e;
      return best.answer;
    }

    let written: unknown;
    let findings: string[];
    let wishes: string[] = [];
    let wrong: 'form' | 'use' | 'wish' = 'form';
    try {
      written = read(text);
      const answer = schema.parse(written);
      findings = check(answer);
      wishes = wish?.(answer) ?? [];
      wrong = findings.length > 0 ? 'use' : 'wish';
      if (wrong === 'wish') {
        const weight = weigh?.(answer) ?? wishes.length;
        if (!best || weight <= best.weight) best = { answer, weight };
      }
    } catch (e) {
      if (e instanceof z.ZodError) findings = formFaults(e, written);
      else if (e instanceof SyntaxError) findings = [`the answer is not valid JSON: ${e.message}`];
      else throw e;
    }
    const all = [...findings, ...wishes];
    const ok = all.length === 0;
    onCheck({ step, seconds: 0, ok, findings: all }, ok ? undefined : text);
    const isKept = wrong === 'wish' && options.noWish;
    const isOver = isKept || wentBack.size >= returns || wentBack.has(wrong);
    if (best && (ok || isOver)) return best.answer;
    if (isOver) {
      const times = ['once', 'twice', 'three times', 'four times'][wentBack.size] ?? '';
      throw new RefusedError(
        `the ${request.step} step was refused ${times}:\n${findings.join('\n')}`,
        text,
        findings,
      );
    }
    wentBack.add(wrong);
    messages.push(
      { role: 'assistant', content: text },
      sentBack([...findings, ...wishes.slice(0, most)]),
    );
  }
}

/** Asks for JSON: the last ```json block, or the whole answer when it has none. */
export function askJson<T>(options: Question<T>): Promise<T> {
  return ask({ ...options, read: (text) => JSON.parse(fenced(text, 'json') ?? text) as unknown });
}

/** An answer with its letter among several to the same question; '' where only one was asked for. */
export interface Lettered<T> {
  letter: string;
  answer: T;
  /**
   * Sends it back once with its wishes, and gives what comes of it, better or not. Not there when
   * nothing is wrong with it or no more may go back.
   */
  again?: (() => Promise<T>) | undefined;
}

/**
 * Asks for several answers at once and gives those that can be used. What is refused costs one of
 * them and no time: only when none can be used does the one with the least wrong go back. Wishes
 * cost no call here: who takes one of the answers sends that one back when it needs it.
 */
export async function askVersions<T>(question: Question<T>, count: number): Promise<Lettered<T>[]> {
  if (count === 1) return [{ letter: '', answer: await askJson(question) }];
  const { model, request, onCheck } = question;
  const most = question.returns ?? model.returns?.(request.step) ?? 1;
  const one = async (
    letter: string,
    { returns, ...more }: Pick<Question<T>, 'returns' | 'first' | 'noWish'>,
    left = most,
  ): Promise<Lettered<T>> => {
    const step: ModelRequest['step'] = `${request.step} ${letter}`;
    let wrong: string | undefined;
    const answer = await askJson({
      ...{ ...question, ...more, returns, request: { ...request, step } },
      // Who asked compares it with the one before.
      weigh: () => 0,
      onCheck: (entry, text) => {
        // What was wrong with the one that goes back is in the log already.
        if (more.first !== undefined && entry.step === step) return;
        wrong = text;
        if (entry.step !== step) left -= 1;
        onCheck(entry, text);
      },
    });
    const first = wrong;
    if (first === undefined || left < 1) return { letter, answer };
    return { letter, answer, again: async () => (await one(letter, { returns: 1, first })).answer };
  };

  const usable: Lettered<T>[] = [];
  const refused: { letter: string; why: Error }[] = [];
  await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const letter = String.fromCharCode(97 + i);
      try {
        usable.push(await one(letter, { returns: 0 }));
      } catch (why) {
        if (!gaveUp(why)) throw why;
        refused.push({ letter, why });
      }
    }),
  );
  // Which came first says nothing.
  const inOrder = (a: { letter: string }, b: { letter: string }) => (a.letter < b.letter ? -1 : 1);
  if (usable.length > 0) return usable.toSorted(inOrder);
  const [least] = refused
    .toSorted(inOrder)
    .flatMap(({ letter, why }) => (why instanceof RefusedError ? [{ letter, why }] : []))
    .toSorted((a, b) => a.why.findings.length - b.why.findings.length);
  if (!least) throw refused[0]?.why ?? new Error('no answer was asked for');
  return [await one(least.letter, { returns: most, first: least.why.answer, noWish: true })];
}
