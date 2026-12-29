import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

// Stands in for headless Chrome: over its socket it answers as much of the DevTools protocol as
// puppeteer-core 25 needs. It runs no script. The timeline of a page is there, unless the page has
// "unstarted" in it, and the picture of a page is its source.
interface Asked {
  id: number;
  method: string;
  params?: Record<string, unknown>;
  sessionId?: string;
}

let socket: Duplex | undefined;
/** Sends one message of a web socket, its length in eight bytes. */
function say(message: object): void {
  const text = Buffer.from(JSON.stringify(message));
  const head = Buffer.from([0x81, 127, 0, 0, 0, 0, 0, 0, 0, 0]);
  head.writeBigUInt64BE(BigInt(text.length), 2);
  socket?.write(Buffer.concat([head, text]));
}

/** The source of each page, by its session. */
const pages = new Map<string, string>();

function open(targetId: string): void {
  const targetInfo = { targetId, type: 'page', title: '', url: 'about:blank', attached: true };
  pages.set(targetId, '');
  say({ method: 'Target.targetCreated', params: { targetInfo } });
  const params = { sessionId: targetId, targetInfo, waitingForDebugger: false };
  say({ method: 'Target.attachedToTarget', params });
}

async function answer({ id, method, params = {}, sessionId }: Asked): Promise<void> {
  const session = sessionId === undefined ? {} : { sessionId };
  // A second session of a page has the name of the first in it.
  const page = sessionId?.split('+')[0] ?? '';
  const frame = { id: page, loaderId: 'loader', url: 'about:blank' };
  const event = (name: string, more: object) => {
    say({ method: name, params: more, ...session });
  };
  const results: Record<string, () => object> = {
    'Target.createTarget': () => {
      const targetId = `page${String(pages.size)}`;
      open(targetId);
      return { targetId };
    },
    'Target.attachToTarget': () => {
      const [targetId, targetInfo] = [String(params['targetId']), { type: 'page', ...params }];
      const more = { sessionId: `${targetId}+`, targetInfo, waitingForDebugger: false };
      say({ method: 'Target.attachedToTarget', params: more });
      return { sessionId: `${targetId}+` };
    },
    'Page.getFrameTree': () => ({ frameTree: { frame } }),
    'Page.navigate': () => ({ frameId: page, loaderId: 'loader' }),
    'Runtime.callFunctionOn': () => ({
      result: { type: 'boolean', value: !pages.get(page)?.includes('unstarted') },
    }),
    'Page.captureScreenshot': () => ({
      data: Buffer.from(pages.get(page) ?? '').toString('base64'),
    }),
  };

  if (method === 'Target.setAutoAttach' && sessionId === undefined) open('first');
  if (method === 'Page.navigate') {
    const source = await (await fetch(String(params['url']))).text();
    // The type in it is long, and pages are sent hundreds of times.
    pages.set(page, source.replace(/base64,[^"]+/, ''));
  }
  say({ id, result: results[method]?.() ?? {}, ...session });
  if (method === 'Page.navigate') {
    for (const name of ['init', 'DOMContentLoaded']) {
      event('Page.lifecycleEvent', { frameId: page, loaderId: 'loader', name });
    }
  }
  if (method === 'Runtime.enable') {
    const auxData = { frameId: page, isDefault: true, type: 'default' };
    event('Runtime.executionContextCreated', {
      context: { id: 1, uniqueId: page, name: '', origin: '', auxData },
    });
  }
  if (method === 'Browser.close') process.exit();
}

/** Reads the first message of a web socket, and says where the next one starts. */
function firstMessage(read: Buffer): { text: string; end: number } | undefined {
  if (read.length < 14) return undefined;
  const short = read.readUInt8(1) & 0x7f;
  const [size, at] =
    short === 127
      ? [Number(read.readBigUInt64BE(2)), 10]
      : short === 126
        ? [read.readUInt16BE(2), 4]
        : [short, 2];
  const end = at + 4 + size;
  if (read.length < end) return undefined;
  const mask = read.subarray(at, at + 4);
  const text = read.subarray(at + 4, end).map((byte, i) => byte ^ mask.readUInt8(i % 4));
  return { text: Buffer.from(text).toString(), end };
}

const server = createServer().on('upgrade', (request, opened: Duplex) => {
  socket = opened;
  const key = `${String(request.headers['sec-websocket-key'])}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
  const accept = createHash('sha1').update(key).digest('base64');
  const head = ['Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`];
  opened.write(['HTTP/1.1 101 Switching Protocols', ...head, '', ''].join('\r\n'));
  let read = Buffer.alloc(0);
  opened.on('data', (more: Buffer) => {
    read = Buffer.concat([read, more]);
    for (let one = firstMessage(read); one; one = firstMessage(read)) {
      read = read.subarray(one.end);
      void answer(JSON.parse(one.text) as Asked);
    }
  });
});
server.listen(0, '127.0.0.1', () => {
  const { port } = server.address() as AddressInfo;
  console.error(`DevTools listening on ws://127.0.0.1:${String(port)}/devtools/browser/one`);
});
