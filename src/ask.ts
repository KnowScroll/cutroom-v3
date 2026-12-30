import { z } from 'zod';
import type { CheckEntry } from './job.ts';
import { ModelError, type Message, type Model, type ModelRequest } from './model.ts';

/** The last fenced block with this label; undefined when the answer has none. */
export function fenced(text: string, label: string): string | undefined {
  const block = new RegExp(`\`\`\`(?:${label})\\b[ \\t]*\\r?\\n?([\\s\\S]*?)\`\`\``, 'gi');
  return [...text.matchAll(block)].at(-1)?.[1];
}

/** What a model is told when its answer goes back to it. */
export function sentBack(findings: string[]): Message {
  return {
    role: 'user',
    content: `Your answer was refused:\n${findings.join('\n')}\n\nFix this, keep the rest, and give the whole answer again in the same form.`,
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
  /** Gets the answer too when something is wrong with it. */
  onCheck: (entry: CheckEntry, refused?: string) => void;
}

export class RefusedError extends Error {}

/** True for a question that is over for good, by the answers to it or by its service: no fault of ours. */
export const gaveUp = (e: unknown): e is Error =>
  e instanceof RefusedError || e instanceof ModelError;

/**
 * Asks the model and reads its answer. One that does not fit goes back once with the exact
 * findings; a second one that does not fit is a RefusedError that carries them, unless the first
 * could be used.
 */
export async function ask<T>(options: Question<T> & { read: (text: string) => unknown }) {
  const { model, request, first, read, schema, check, wish, onCheck } = options;
  const messages: Message[] = [...request.messages];
  let usable: T | undefined;
  for (let again = false; ; again = true) {
    const step: ModelRequest['step'] = again ? `${request.step} again` : request.step;
    let text: string;
    try {
      text = (again ? undefined : first) ?? (await model({ ...request, step, messages })).text;
    } catch (e) {
      if (usable === undefined || !gaveUp(e)) throw e;
      return usable;
    }

    let answer: T | undefined;
    let findings: string[];
    let wishes: string[] = [];
    try {
      answer = schema.parse(read(text));
      findings = check(answer);
      wishes = wish?.(answer) ?? [];
    } catch (e) {
      if (e instanceof z.ZodError) findings = [z.prettifyError(e)];
      else if (e instanceof SyntaxError) findings = [`the answer is not valid JSON: ${e.message}`];
      else throw e;
    }
    const all = [...findings, ...wishes];
    const ok = all.length === 0;
    onCheck({ step, seconds: 0, ok, findings: all }, ok ? undefined : text);
    if (findings.length === 0) usable = answer;
    if (usable !== undefined && (ok || again)) return usable;

    if (again) {
      throw new RefusedError(`the ${request.step} step was refused twice:\n${findings.join('\n')}`);
    }
    messages.push({ role: 'assistant', content: text }, sentBack(all));
  }
}

/** Asks for JSON: the last ```json block, or the whole answer when it has none. */
export function askJson<T>(options: Question<T>): Promise<T> {
  return ask({ ...options, read: (text) => JSON.parse(fenced(text, 'json') ?? text) as unknown });
}
