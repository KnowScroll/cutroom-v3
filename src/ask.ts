import { z } from 'zod';
import type { CheckEntry } from './job.ts';
import type { Message, Model, ModelRequest } from './model.ts';

/** The last ```json block, or the whole answer when it has none. */
function jsonOf(text: string): unknown {
  const block = [...text.matchAll(/```json\s*\n([\s\S]*?)```/g)].at(-1)?.[1];
  return JSON.parse(block ?? text);
}

/**
 * Asks the model for JSON. An answer that does not fit goes back once with the exact findings;
 * a second one that does not fit is an error that carries them.
 */
export async function askJson<T>(options: {
  model: Model;
  request: ModelRequest;
  schema: z.ZodType<T>;
  /** What the schema cannot say: one sentence per finding. */
  check: (answer: T) => string[];
  onCheck: (entry: CheckEntry) => void;
}): Promise<T> {
  const { model, request, schema, check, onCheck } = options;
  const messages: Message[] = [...request.messages];
  for (let again = false; ; again = true) {
    const step = again ? `${request.step} again` : request.step;
    const { text } = await model({ ...request, step, messages });

    let answer: T | undefined;
    let findings: string[];
    try {
      answer = schema.parse(jsonOf(text));
      findings = check(answer);
    } catch (e) {
      if (e instanceof z.ZodError) findings = [z.prettifyError(e)];
      else if (e instanceof SyntaxError) findings = [`the answer is not valid JSON: ${e.message}`];
      else throw e;
    }
    onCheck({ step, seconds: 0, ok: findings.length === 0, findings });
    if (answer !== undefined && findings.length === 0) return answer;

    const found = findings.join('\n');
    if (again) throw new Error(`the ${request.step} step was refused twice:\n${found}`);
    messages.push(
      { role: 'assistant', content: text },
      {
        role: 'user',
        content: `Your answer was refused:\n${found}\n\nFix this, keep the rest, and give the whole answer again in the same form.`,
      },
    );
  }
}
