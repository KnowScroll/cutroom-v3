import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { DEFAULTS, loadConfig } from '../src/config.ts';
import { createModels } from '../src/model.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const write = (name: string, text: string) => {
  const file = path.join(dir, name);
  writeFileSync(file, text);
  return file;
};
const settings = (given: object) => write('settings.json', JSON.stringify(given));
const envFile = write('.env', 'MINIMAX_API_KEY=made-up\nCOMMANDCODE_API_KEY=made-up-too\n');
const COMMANDCODE = 'commandcode:deepseek/deepseek-v4.1-flash';
const request = { system: 'Answer.', messages: [{ role: 'user' as const, content: 'hello' }] };

void test('settings/default.json holds every option with its default', () => {
  const file = path.join(import.meta.dirname, '../settings/default.json');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), DEFAULTS);
  assert.deepEqual(loadConfig({}, file), loadConfig({}));
});

void test('a file changes one step, its calls go by it, and the other steps stay', async (t) => {
  const sent: unknown[] = [];
  const server = await startFakeModel((res, _headers, _url, body) => {
    const { model, thinking, max_tokens: most } = JSON.parse(body) as Record<string, unknown>;
    sent.push([model, thinking, most]);
    sendAnswer(res, 'the answer');
  });
  t.after(server.close);
  const choose = {
    ...{ model: COMMANDCODE, thinking: 'medium', tries: 1 },
    ...{ returns: 0, maxTokens: 500 },
  };
  const file = settings({ steps: { choose } });
  const config = loadConfig({ CUTROOM_ENV_FILE: envFile, CUTROOM_SETTINGS: file });
  const { choose: changed, ...others } = config.steps;
  const { choose: was, ...rest } = loadConfig({}).steps;
  assert.deepEqual(changed, { ...was, ...choose });
  assert.deepEqual(others, rest);
  assert.deepEqual(config.notes, [
    'thinking "low" runs as "on" on MiniMax-M3',
    `thinking "medium" runs as "high" on ${COMMANDCODE}`,
  ]);
  const [plan, none] = [{ thinkingLimit: 100 }, { thinkingLimit: null }];
  const claude = settings({ steps: { plan, logic: none, facts: none } });
  assert.deepEqual(loadConfig({ CUTROOM_LLM_MODEL: 'claude-sonnet-5-6' }, claude).notes, [
    'thinking "off" runs as "low" on claude-sonnet-5-6',
    'thinkingLimit does nothing for the plan step: claude-sonnet-5-6 sends no thinking to count',
    'thinkingLimit does nothing for the describe step: claude-sonnet-5-6 sends no thinking to count',
  ]);

  const model = createModels(config, undefined, undefined, server.url);
  await model({ ...request, step: 'choose' });
  await model({ ...request, step: 'scene s1' });
  assert.deepEqual(sent, [
    ['deepseek/deepseek-v4.1-flash', { type: 'adaptive' }, 500],
    ['MiniMax-M3', { type: 'disabled' }, 64_000],
  ]);
  assert.deepEqual([model.returns?.('choose'), model.returns?.('plan story')], [0, 2]);
});

void test('a variable wins over the file', () => {
  const file = settings({
    all: { model: COMMANDCODE },
    steps: { scene: { model: COMMANDCODE, thinking: 'high' } },
    reel: { writer: 'reel', concurrency: 2 },
  });
  const variables = {
    CUTROOM_LLM_MODEL: 'MiniMax-M3',
    CUTROOM_THINKING: 'scene=low',
    CUTROOM_WRITER: 'scenes',
    CUTROOM_CONCURRENCY: '3',
  };
  const config = loadConfig(variables, file);
  const { model, thinking } = config.steps.scene;
  assert.deepEqual([model, thinking], ['MiniMax-M3', 'low']);
  assert.deepEqual([config.reel.writer, config.reel.concurrency], ['scenes', 3]);
});

void test('an unknown option or a bad value is refused with its name', () => {
  const wrong: [object | string, RegExp][] = [
    [
      { steps: { plan: { thinkng: 'low' } } },
      /unknown name "thinkng"\. The names here are model, .*\n.*at steps\.plan/,
    ],
    [{ steps: { paint: {} } }, /unknown name "paint"\. The names here are idea, logic/],
    [{ apiKey: 'x' }, /unknown name "apiKey".*have no place here/],
    [{ reel: { seconds: 200 } }, /at reel\.seconds/],
    // A byte order mark before it is no part of the JSON.
    ['\uFEFF{"reel":{"seconds":200}}', /at reel\.seconds/],
    [{ reel: { diagram: { steps: 5 } } }, /diagram\.steps is more than reel\.diagram\.mostSteps/],
    [
      { checks: { longestStill: 1.5 } },
      /by checks\.lastStill a .* Make checks\.longestStill 2\.5 or/,
    ],
    [{ all: { model: 'gpt-9' } }, /all\.model: unknown model "gpt-9"/],
    [{ steps: { scene: { tries: 2 } } }, /tries is 2 for the scene step/],
    [{ all: { model: COMMANDCODE, maxTokens: 70_000 } }, /writes at most 65536/],
    ['MINIMAX_API_KEY=made-up-secret', /^Error: Bad settings in .*\nit is not valid JSON$/],
  ];
  for (const [given, message] of wrong) {
    const file = typeof given === 'string' ? write('bad.json', given) : settings(given);
    assert.throws(() => loadConfig({}, file), message);
  }
});

void test('an answer that thinks too long is asked for again, fresh and without thinking', async (t) => {
  const sent: Record<string, unknown>[] = [];
  const server = await startFakeModel((res, _headers, _url, body) => {
    sent.push(JSON.parse(body) as Record<string, unknown>);
    if (sent.length > 1) {
      sendAnswer(res, 'the answer');
      return;
    }
    // Thinks on, and never ends: only the limit stops it.
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const delta = { type: 'thinking_delta', thinking: 'and then '.repeat(20) };
    res.write(`data: ${JSON.stringify({ type: 'content_block_delta', delta })}\n\n`);
  });
  t.after(server.close);
  const file = settings({ steps: { plan: { thinking: 'low', thinkingLimit: 100 } } });
  const calls: unknown[] = [];
  const notes: string[] = [];
  const model = createModels(
    loadConfig({ CUTROOM_ENV_FILE: envFile }, file),
    ({ thinking, outputTokens, error }) => calls.push([thinking, outputTokens, error]),
    (note) => notes.push(note),
    server.url,
  );

  assert.equal((await model({ ...request, step: 'plan story' })).text, 'the answer');
  assert.deepEqual(
    sent.map(({ thinking }) => thinking),
    [{ type: 'adaptive' }, { type: 'disabled' }],
  );
  assert.deepEqual(sent[1]?.['messages'], sent[0]?.['messages']);
  const stopped = 'it thought past the thinkingLimit of 100 characters';
  assert.deepEqual(calls, [
    ['low', null, `MiniMax plan story: stopped: ${stopped}`],
    ['off', 7, undefined],
  ]);
  assert.deepEqual(notes, [`plan story went on without thinking: ${stopped}`]);
});
