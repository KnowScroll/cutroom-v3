import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { readApiKey } from '../src/config.ts';
import { childEnv } from '../src/env.ts';
import { createRun } from '../src/job.ts';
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
  effort: 'low',
};
const options = { apiKey: 'made-up-key', model: 'fake', maxInFlight: 4 };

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
    outputTokens: 7,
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
  writeFileSync(envFile, 'MINIMAX_API_KEY=made-up-secret-1234\n');
  const apiKey = readApiKey(envFile);
  // A service that echoes the request's credentials back.
  const server = await startFakeModel((res, headers) => {
    res.writeHead(500).end(`bad credentials: ${headers.authorization ?? ''}`);
  });
  t.after(server.close);
  const run = createRun({ varDir: dir, slug: 'x', brief: 'x', secondsAsked: 20, model: 'fake' });
  const model = createModel({ ...options, apiKey, endpoint: server.url, onCall: run.addCall });

  await assert.rejects(model(request), (e: Error) => {
    assert.match(e.message, /bad credentials: Bearer \[redacted\]/);
    return !e.message.includes(apiKey);
  });
  const log = readFileSync(path.join(run.dir, 'log.json'), 'utf8');
  assert.match(log, /"error": "MiniMax plan: HTTP 500/);
  assert.ok(!log.includes(apiKey));

  const child = spawnSync(process.execPath, ['-p', 'JSON.stringify(process.env)'], {
    encoding: 'utf8',
    env: childEnv(
      { MINIMAX_API_KEY: apiKey },
      { ...process.env, HF_TOKEN: apiKey, CUTROOM_ENV_FILE: envFile },
    ),
  });
  assert.equal(child.status, 0);
  assert.ok(!child.stdout.includes(apiKey));
  assert.ok(!child.stdout.includes('CUTROOM_ENV_FILE'));
});
