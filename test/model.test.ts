import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { loadConfig, readApiKey } from '../src/config.ts';
import { childEnv } from '../src/env.ts';
import { createRun, type RunLog } from '../src/job.ts';
import { llmHeaders, resolveLlm } from '../src/llm.ts';
import { createModel, type ModelRequest } from '../src/model.ts';
import { sendAnswer, startFakeModel } from './fixtures/fake-model.ts';

const dir = mkdtempSync(path.join(tmpdir(), 'cutroom-'));
after(() => {
  rmSync(dir, { recursive: true, force: true });
});

const request: ModelRequest = {
  step: 'plan',
  system: 'Answer.',
  messages: [{ role: 'user', content: 'hello' }],
};
const options = { apiKey: 'made-up-key', model: 'MiniMax-M3', maxInFlight: 4, retryWaits: [] };
const COMMANDCODE = 'commandcode:deepseek/deepseek-v4.1-flash';

void test('a call returns the text and the usage', async (t) => {
  const server = await startFakeModel((res) => {
    sendAnswer(res, 'the answer');
  });
  t.after(server.close);
  const { seconds, ...result } = await createModel({ ...options, endpoint: server.url })(request);
  assert.ok(seconds >= 0);
  assert.deepEqual(result, {
    text: 'the answer',
    inputTokens: 12,
    cachedTokens: null,
    outputTokens: 7,
    costUsd: 0.000012,
    stopReason: 'end_turn',
  });
});

void test('a cut-off answer, an empty answer and a 429 are errors', async (t) => {
  const replies = [
    (res: ServerResponse) => {
      sendAnswer(res, 'half of', 'max_tokens');
    },
    (res: ServerResponse) => {
      sendAnswer(res, '');
    },
    (res: ServerResponse) => {
      res.writeHead(429).end('slow down');
    },
  ];
  const server = await startFakeModel((res) => replies.shift()?.(res));
  t.after(server.close);
  const model = createModel({ ...options, endpoint: server.url });

  await assert.rejects(model(request), { message: /cut off at the token limit/, retryable: false });
  await assert.rejects(model(request), { message: /empty answer/, retryable: false });
  await assert.rejects(model(request), {
    message: /HTTP 429 \(can be retried\) slow down/,
    retryable: true,
  });
});

void test('a busy service and a broken stream are tried again, a spent quota is not', async (t) => {
  const replies = [
    (res: ServerResponse) => {
      res.writeHead(429).end('slow down');
    },
    (res: ServerResponse) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' }).end('data: {"type":"ping"}\n\n');
    },
    (res: ServerResponse) => {
      sendAnswer(res, 'the answer');
    },
    (res: ServerResponse) => {
      res.writeHead(429).end('usage limit exceeded (2056)');
    },
    (res: ServerResponse) => {
      res.writeHead(429).end("You've reached your 5-hour usage limit. Resets in 2h 41m");
    },
  ];
  const server = await startFakeModel((res) => replies.shift()?.(res));
  t.after(server.close);
  const errors: (string | undefined)[] = [];
  const model = createModel({
    ...options,
    retryWaits: [0, 0],
    endpoint: server.url,
    onCall: ({ error }) => errors.push(error),
  });

  assert.equal((await model(request)).text, 'the answer');
  await assert.rejects(model(request), { message: /out of quota: HTTP 429/, retryable: false });
  assert.match(errors[0] ?? '', /HTTP 429/);
  assert.match(errors[1] ?? '', /the stream ended early/);
  assert.equal(errors[2], undefined);
  assert.equal(errors.length, 4);
  const other = createModel({ ...options, model: COMMANDCODE, endpoint: server.url });
  await assert.rejects(other(request), {
    message: /out of quota: HTTP 429 .*5-hour/,
    retryable: false,
  });
});

void test('ten calls started together never exceed the limit in flight', async (t) => {
  const held: ServerResponse[] = [];
  let arrived = () => {};
  const server = await startFakeModel((res, _headers, url) => {
    if (url === '/probe') res.end();
    else {
      held.push(res);
      arrived();
    }
  });
  t.after(server.close);
  const model = createModel({ ...options, endpoint: server.url });
  const calls = Array.from({ length: 10 }, () => model(request));

  for (let left = 10; left > 0;) {
    const expected = Math.min(4, left);
    while (held.length < expected) await new Promise<void>((resolve) => (arrived = resolve));
    // One more round trip to the server: a call over the limit would have arrived by now.
    await fetch(`${server.url}/probe`);
    assert.equal(held.length, expected);
    for (const res of held.splice(0)) sendAnswer(res, 'ok');
    left -= expected;
  }
  assert.equal((await Promise.all(calls)).length, 10);
});

void test('the key stays out of the error, the log and a child environment', async (t) => {
  const envFile = path.join(dir, '.env');
  writeFileSync(envFile, 'COMMANDCODE_API_KEY=made-up-secret-1234\n');
  const apiKey = readApiKey(envFile, 'COMMANDCODE_API_KEY');
  // A service that echoes the request's credentials back.
  const server = await startFakeModel((res, headers) => {
    res.writeHead(500).end(`bad credentials: ${headers.authorization ?? ''}`);
  });
  t.after(server.close);
  const run = createRun({
    varDir: dir,
    slug: 'x',
    brief: 'x',
    secondsAsked: 20,
    model: COMMANDCODE,
  });
  const model = createModel({
    ...options,
    model: COMMANDCODE,
    apiKey,
    endpoint: server.url,
    onCall: run.addCall,
  });

  await assert.rejects(model(request), (e: Error) => {
    assert.match(e.message, /bad credentials: Bearer \[redacted\]/);
    return !e.message.includes(apiKey);
  });
  const log = readFileSync(path.join(run.dir, 'log.json'), 'utf8');
  assert.match(log, /"error": "Command Code plan: HTTP 500/);
  assert.ok(!log.includes(apiKey));

  const child = spawnSync(process.execPath, ['-p', 'JSON.stringify(process.env)'], {
    encoding: 'utf8',
    env: childEnv(
      { COMMANDCODE_API_KEY: apiKey },
      { ...process.env, HF_TOKEN: apiKey, CUTROOM_ENV_FILE: envFile },
    ),
  });
  assert.equal(child.status, 0);
  assert.ok(!child.stdout.includes(apiKey));
  assert.ok(!child.stdout.includes('CUTROOM_ENV_FILE'));
});

void test('a model name gives its address, key name and auth header; an unknown one is refused', () => {
  const bearer = { Authorization: 'Bearer k' };
  const kinds = [
    ['MiniMax-M3', 'https://api.minimax.io/anthropic/v1/messages', 'MINIMAX_API_KEY', bearer],
    [
      'deepseek/deepseek-v4.1-flash-1017',
      'https://openrouter.ai/api/v1/messages',
      'OPENROUTER_API_KEY',
      bearer,
    ],
    [
      'claude-haiku-5-5',
      'https://api.anthropic.com/v1/messages',
      'ANTHROPIC_API_KEY',
      { 'x-api-key': 'k' },
    ],
    [COMMANDCODE, 'https://api.commandcode.ai/provider/v1/messages', 'COMMANDCODE_API_KEY', bearer],
  ] as const;
  for (const [model, url, keyName, auth] of kinds) {
    const llm = resolveLlm(model);
    assert.deepEqual([llm.url, llm.keyName], [url, keyName]);
    const {
      'CommandCode-Session-Id': session,
      'x-cmd-zdr': zdr,
      ...headers
    } = llmHeaders(llm, 'k');
    assert.equal(zdr, model === COMMANDCODE ? '1' : undefined);
    assert.equal(session !== undefined, model === COMMANDCODE);
    assert.deepEqual(headers, {
      ...auth,
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
    });
  }
  assert.throws(() => loadConfig({ CUTROOM_LLM_MODEL: 'gpt-9' }), /unknown model "gpt-9"/);
  assert.equal(loadConfig({ CUTROOM_LLM_MODEL: COMMANDCODE }).steps.look.model, COMMANDCODE);
});

void test('CUTROOM_THINKING gives each step its level; an unknown step or level is refused', () => {
  const off = {
    ...{ plan: 'off', picture: 'off', describe: 'low', draw: 'off', choose: 'off', stage: 'off' },
    ...{ scene: 'off', fix: 'off', look: 'off' },
  };
  const all = {
    ...{ plan: 'high', picture: 'high', describe: 'high', draw: 'high' },
    ...{ choose: 'high', stage: 'high' },
    ...{ scene: 'high', fix: 'high' },
  };
  const forms: [string | undefined, object][] = [
    [undefined, off],
    ['', off],
    ['stage, scene', { ...off, stage: 'medium', scene: 'medium' }],
    ['stage=high,scene=low,fix=on', { ...off, stage: 'high', scene: 'low', fix: 'medium' }],
    ['all=high,look=off', { ...all, look: 'off' }],
    // The picture of a script thinks as its story does, unless it is named, before or after it.
    ['plan', { ...off, plan: 'medium', picture: 'medium' }],
    ['picture=low,plan=high', { ...off, plan: 'high', picture: 'low' }],
  ];
  for (const [form, levels] of forms) {
    const { steps } = loadConfig({ CUTROOM_THINKING: form });
    const got = Object.entries(steps).map(([step, { thinking }]) => [step, thinking]);
    assert.deepEqual(Object.fromEntries(got), levels);
  }
  assert.throws(() => loadConfig({ CUTROOM_THINKING: 'draw=high' }), /cannot set draw/);
  for (const form of ['stages', 'stage=max', 'stage=', 'stage,']) {
    assert.throws(
      () => loadConfig({ CUTROOM_THINKING: form }),
      /is no step and no step=level\. Steps: all, plan, .*, look\. Levels: off, on, .*\n.*CUTROOM_THINKING/,
    );
  }
});

void test('the level of a step reaches its request and the log', async (t) => {
  const sent: unknown[] = [];
  const sessions: unknown[] = [];
  const server = await startFakeModel((res, headers, _url, body) => {
    const { model, thinking, output_config: config } = JSON.parse(body) as Record<string, unknown>;
    sessions.push(headers['commandcode-session-id']);
    sent.push([model, thinking, config]);
    sendAnswer(res, 'the answer');
  });
  t.after(server.close);
  const logged: string[] = [];
  const { steps } = loadConfig({ CUTROOM_THINKING: 'fix=high' });
  const onCall = (entry: { thinking: string }) => logged.push(entry.thinking);
  const model = createModel({
    ...options,
    model: COMMANDCODE,
    steps,
    endpoint: server.url,
    onCall,
  });

  await model({ ...request, step: 'fix s2 again' });
  await model({ ...request, step: 'scene s2' });
  assert.deepEqual(sent, [
    ['deepseek/deepseek-v4.1-flash', { type: 'adaptive' }, { effort: 'high' }],
    ['deepseek/deepseek-v4.1-flash', { type: 'disabled' }, undefined],
  ]);
  assert.match(String(sessions[0]), /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.equal(sessions[1], sessions[0]);
  assert.deepEqual(logged, ['high', 'off']);
});

void test('a call cut off while it thinks is made once more without thinking', async (t) => {
  const sent: Record<string, unknown>[] = [];
  const server = await startFakeModel((res, _headers, _url, body) => {
    sent.push(JSON.parse(body) as Record<string, unknown>);
    if (sent.length === 1) sendAnswer(res, '', 'max_tokens');
    else sendAnswer(res, 'the answer');
  });
  t.after(server.close);
  const run = createRun({
    varDir: dir,
    slug: 'cut-off',
    brief: 'x',
    secondsAsked: 20,
    model: 'MiniMax-M3',
  });
  const { steps } = loadConfig({ CUTROOM_THINKING: 'scene' });
  const model = createModel({
    ...options,
    steps,
    endpoint: server.url,
    onCall: run.addCall,
    onNote: run.addNote,
  });

  assert.equal((await model({ ...request, step: 'scene s5' })).text, 'the answer');
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1]?.messages, sent[0]?.messages);
  assert.deepEqual(sent[1]?.thinking, { type: 'disabled' });

  const log = JSON.parse(readFileSync(path.join(run.dir, 'log.json'), 'utf8')) as RunLog;
  assert.deepEqual(
    log.calls.map(({ step, thinking, stopReason }) => [step, thinking, stopReason]),
    [
      ['scene s5', 'medium', 'max_tokens'],
      ['scene s5', 'off', 'end_turn'],
    ],
  );
  assert.deepEqual(log.notes, [
    'scene s5 went on without thinking: with it, the answer was cut off at the token limit',
  ]);
});
