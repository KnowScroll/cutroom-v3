import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Answers as MiniMax's Anthropic-format endpoint streams: split into pieces that break lines. */
export function sendAnswer(res: ServerResponse, text: string, stopReason = 'end_turn'): void {
  const half = Math.ceil(text.length / 2);
  const delta = (d: object) => ({ type: 'content_block_delta', index: 0, delta: d });
  const stream = [
    { type: 'message_start', message: { usage: { input_tokens: 12, output_tokens: 1 } } },
    { type: 'ping' },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    delta({ type: 'thinking_delta', thinking: 'not part of the answer' }),
    delta({ type: 'text_delta', text: text.slice(0, half) }),
    delta({ type: 'text_delta', text: text.slice(half) }),
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: stopReason }, usage: { output_tokens: 7 } },
    { type: 'message_stop' },
  ]
    .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join('');
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (let at = 0; at < stream.length; at += 50) res.write(stream.slice(at, at + 50));
  res.end();
}

export async function startFakeModel(
  answer: (res: ServerResponse, headers: IncomingHttpHeaders, path: string, body: string) => void,
): Promise<{ url: string; close: () => void }> {
  const server = createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8').on('data', (chunk: string) => (body += chunk));
    req.on('end', () => {
      answer(res, req.headers, req.url ?? '/', body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo; // a listening TCP server has this shape
  return {
    url: `http://127.0.0.1:${String(port)}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
