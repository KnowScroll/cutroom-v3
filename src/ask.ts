import { z } from 'zod';
import type { CheckEntry } from './job.ts';
import { ModelError, type Message, type Model, type ModelRequest } from './model.ts';

/** The last fenced block with this label; undefined when the answer has none. */
export function fenced(text: string, label: string): string | undefined {
  return [...text.matchAll(new RegExp(`\`\`\`(?:${label})\\s*\\n([\\s\\S]*?)\`\`\``, 'g'))].at(
    -1,
  )?.[1];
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
  schema: z.ZodType<T>;
  /** What the schema cannot say: one sentence per finding. */
  check: (answer: T) => string[];
  onCheck: (entry: CheckEntry) => void;
}

export class RefusedError extends Error {}

/** True for a question that is over for good, by the answers to it or by its service: no fault of ours. */
export const gaveUp = (e: unknown): e is Error =>
  e instanceof RefusedError || e instanceof ModelError;

/**
 * Asks the model and reads its answer. One that does not fit goes back once with the exact
 * findings; a second one that does not fit is a RefusedError that carries them.
 */
export async function ask<T>(options: Question<T> & { read: (text: string) => unknown }) {
  const { model, request, read, schema, check, onCheck } = options;
  const messages: Message[] = [...request.messages];
  for (let again = false; ; again = true) {
    const step: ModelRequest['step'] = again ? `${request.step} again` : request.step;
    const { text } = await model({ ...request, step, messages });

    let answer: T | undefined;
    let findings: string[];
    try {
      answer = schema.parse(read(text));
      findings = check(answer);
    } catch (e) {
      if (e instanceof z.ZodError) findings = [z.prettifyError(e)];
      else if (e instanceof SyntaxError) findings = [`the answer is not valid JSON: ${e.message}`];
      else throw e;
    }
    onCheck({ step, seconds: 0, ok: findings.length === 0, findings });
    if (answer !== undefined && findings.length === 0) return answer;

    if (again) {
      throw new RefusedError(`the ${request.step} step was refused twice:\n${findings.join('\n')}`);
    }
    messages.push({ role: 'assistant', content: text }, sentBack(findings));
  }
}

/** Asks for JSON: the last ```json block, or the whole answer when it has none. */
export function askJson<T>(options: Question<T>): Promise<T> {
  return ask({ ...options, read: (text) => JSON.parse(fenced(text, 'json') ?? text) as unknown });
}
