import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';

// Stands in for headless Chrome: over its socket it answers as much of the DevTools protocol as
// puppeteer-core 25 needs. It runs no script. The timeline of a page is there, unless the page has
// "unstarted" in it; its picture is its source and how far each call has come. What is measured in
// a page is what the ids in the scene that is on say, in the shapes that src/inpage gives.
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
/** The second of the reel that each page shows. */
const shown = new Map<string, number>();

/** The share of each call that is over; a `tl.set` moves nothing that can be seen. */
const moved = (source: string, now: number) =>
  [...source.matchAll(/^tl\.(?!set).*duration: ([\d.]+).*, ([\d.]+)\);$/gm)].map(
    ([, duration, at]) => Math.min(1, Math.max(0, (now - Number(at)) / Number(duration))),
  );

/** What a script of src/inpage finds in a page at this second. */
function measured(source: string, now: number, script: string): unknown {
  // Of the whole reel: one by the writer's code, and one by the page's own.
  if (script === '__movementJumps') {
    return [...source.matchAll(/id="(\w+)-jolt"/g)].flatMap(([, scene = '']) =>
      ['writer', 'page'].map((by) => {
        const selector = `#${scene}-thing`;
        return { px: 120, time: 4, sides: [{ scene, selector, movers: [{ selector, by }] }] };
      }),
    );
  }
  const sections = source.matchAll(
    /<section[^>]* id="(\w+)" data-start="([\d.]+)" data-duration="([\d.]+)"[\s\S]*?<\/section>/g,
  );
  const scenes = [...sections].map(([html, id = '', start, duration], i) => ({
    ...{ html, id, place: i + 1, start: Number(start), end: Number(start) + Number(duration) },
  }));
  const scene = scenes.find(({ start, end }) => now >= start && now < end);
  if (!scene) return [];
  const since = Math.round((now - scene.start) * 1000) / 1000;
  const marks = [
    ...scene.html.matchAll(/id="([\w-]+-(overflow|glimpse|cut|crossing|unreadable|dark|sheet))"/g),
  ].map(([, id = '', kind = '']) => ({ id, kind }));
  const has = (wanted: string) => marks.some(({ kind }) => kind === wanted);
  const frame = { left: 0, top: 0, right: 1080, bottom: 1920, width: 1080, height: 1920 };
  const issue = (id: string, code: string, severity: string, more: object = {}) => ({
    ...{ code, severity, time: now, selector: `#${id}`, containerSelector: '#root' },
    ...{ text: 'Words', message: `${code} in ${id}`, rect: { ...frame, left: 200 }, ...more },
  });
  const text = (selector: string, good: boolean) => ({
    ...{ time: now, selector, text: scene.id, ratio: good ? 9 : 1.9, wcagAA: good, large: true },
    ...{ fg: 'rgb(91,124,240)', bg: 'rgb(63,70,200)', bbox: { x: 90, y: 200, w: 900, h: 80 } },
  });

  switch (script) {
    case '__hyperframesLayoutAudit':
      return marks.flatMap(({ id, kind }) => {
        const out = { overflow: { right: 200 }, containerRect: frame };
        if (kind === 'cut') return [issue(id, 'canvas_overflow', 'info', out)];
        return kind === 'overflow' || (kind === 'glimpse' && since === 1.5)
          ? [issue(id, 'text_box_overflow', 'error')]
          : [];
      });
    case '__hyperframesOverlapAudit':
      return marks.flatMap(({ id, kind }) =>
        kind === 'crossing' && since > 1 && since < 1.4
          ? [issue(id, 'content_overlap', 'warning')]
          : [],
      );
    case '__movementSeen':
      // A sheet lies over the first thing that is asked for.
      return marks
        .filter(({ kind }) => kind === 'sheet')
        .map(({ id }) => [
          { selector: `#${scene.id}-thing`, on: 'under', cover: `#${id}`, writers: true },
        ]);
    case '__contrastAuditFinish':
      // The dark is behind the words. An element without an id is named by its path in the page.
      return [
        text(`#${scene.id}-words`, !has('dark')),
        ...(has('unreadable')
          ? [text(`div > section:nth-of-type(${String(scene.place)}) > b`, false)]
          : []),
      ];
    default:
      return [];
  }
}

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
    'Page.setDocumentContent': () => {
      pages.set(page, String(params['html']));
      return {};
    },
    'Runtime.callFunctionOn': () => {
      // Only the function that shows a frame is given anything: the frame, and frames a second.
      const [frame, fps] = (params['arguments'] ?? []) as { value: number }[];
      if (frame && fps) shown.set(page, frame.value / fps.value);
      return { result: { type: 'boolean', value: !pages.get(page)?.includes('unstarted') } };
    },
    'Runtime.evaluate': () => {
      const [, script = '', given = ''] =
        /^window\.(\w+)\((.*)\)/.exec(String(params['expression'])) ?? [];
      // Before a jump the page shows another second than after it.
      if (script === '__movementBeside') shown.set(page, given.includes('-1') ? 3 : 4);
      const value = measured(pages.get(page) ?? '', shown.get(page) ?? 0, script);
      return { result: { type: 'object', value } };
    },
    'Page.captureScreenshot': () => {
      const source = pages.get(page) ?? '';
      const now = moved(source, shown.get(page) ?? 0);
      return { data: Buffer.from(`${source}${now.join()}`).toString('base64') };
    },
  };

  if (method === 'Target.setAutoAttach' && sessionId === undefined) open('first');
  if (method === 'Page.navigate') {
    const source = await (await fetch(String(params['url']))).text();
    // The type in it is long, and pages are sent hundreds of times.
    pages.set(page, source.replace(/base64,[^"]+/, ''));
  }
  say({ id, result: results[method]?.() ?? {}, ...session });
  if (method === 'Page.navigate') {
    if (pages.get(page)?.includes('-throws"')) {
      const exception = { type: 'object', subtype: 'error', className: 'Error' };
      const description = 'Error: nothing is not defined';
      event('Runtime.exceptionThrown', {
        timestamp: 0,
        exceptionDetails: {
          ...{ exceptionId: 1, text: 'Uncaught', lineNumber: 0, columnNumber: 0 },
          exception: { ...exception, description },
        },
      });
    }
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
