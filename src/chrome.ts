/**
 * Opens a reel's page in headless Chrome, goes to any moment of it and takes its picture. After
 * HyperFrames, tag v0.8.34, Apache-2.0 (blocks/LICENSE): the search for Chrome and its flags from
 * packages/engine/src/services/browserManager.ts, opening and taking from frameCapture.ts and
 * screenshotService.ts beside it, the seek and the hiding of scenes from
 * packages/core/src/runtime/init.ts, what is added to the page from
 * packages/producer/src/services/htmlCompiler.ts and deterministicFonts.ts. Changed: written in this
 * repo's style for our one kind of page (no sound, video, WebGL or page in a page), its other ways
 * to capture left out.
 */
import { once } from 'node:events';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { childEnv } from './env.ts';
import { FPS, FRAME } from './frame.ts';
import { endTree, lastLines } from './process.ts';

/** In ms, all as in HyperFrames: for Chrome to start, a page to load, its timeline to be there. */
const LAUNCH_LIMIT = 120_000;
const LOAD_LIMIT = 60_000;
const READY_LIMIT = 45_000;
const SCRIPT_LIMIT = 15_000;
const CLOSE_LIMIT = 5_000;

const JPEG_QUALITY = 95;

const FLAGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  // With SwiftShader it leaves traces of what moved in the frames after (HyperFrames issue 3049).
  '--disable-gpu-compositing',
  // Without it the edge of a thing that moves depends on which frames the page showed before.
  '--disable-partial-raster',
  '--font-render-hinting=none',
  '--force-color-profile=srgb',
  `--window-size=${String(FRAME.width)},${String(FRAME.height)}`,
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-breakpad',
  '--disable-component-extensions-with-background-pages',
  '--disable-default-apps',
  '--disable-extensions',
  '--disable-hang-monitor',
  '--disable-ipc-flooding-protection',
  '--disable-sync',
  '--disable-component-update',
  '--disable-domain-reliability',
  '--no-pings',
  '--no-zygote',
  '--disable-features=IsolateOrigins,site-per-process,Translate,BackForwardCache,IntensiveWakeUpThrottling',
];

const INSTALLED = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

/** CHROME_PATH, or the newest headless Chrome that was downloaded, or the Chrome of the computer. */
function findChrome(): string {
  const named = process.env['CHROME_PATH'];
  if (named) return named;
  const downloaded = ['hyperframes/chrome', 'puppeteer'].flatMap((folder) => {
    const home = path.join(homedir(), '.cache', folder, 'chrome-headless-shell');
    if (!existsSync(home)) return [];
    const byVersion = new Intl.Collator('en', { numeric: true }).compare;
    return readdirSync(home)
      .toSorted((a, b) => byVersion(b, a))
      .flatMap((version) =>
        readdirSync(path.join(home, version)).flatMap((built) =>
          ['chrome-headless-shell', 'chrome-headless-shell.exe'].map((file) =>
            path.join(home, version, built, file),
          ),
        ),
      );
  });
  const found = [...downloaded, ...INSTALLED].find((file) => existsSync(file));
  if (found === undefined) throw new Error('there is no Chrome here: set CHROME_PATH to one');
  return found;
}

const NUNITO = path.resolve(import.meta.dirname, '../fonts/Nunito.ttf');

/** When its socket fails, puppeteer throws the event of it, which is no Error but has a message. */
function reason(e: unknown): string {
  if (typeof e !== 'object' || e === null || !('message' in e)) return String(e);
  const cause = 'cause' in e && e.cause instanceof Error ? e.cause.message : '';
  return cause === '' ? String(e.message) : `${String(e.message)} (${cause})`;
}

/** The scripts fetched so far, by their address: a run opens its page many times. */
const scripts = new Map<string, string>();

async function fetchScript(address: string): Promise<string> {
  const kept = scripts.get(address);
  if (kept !== undefined) return kept;
  const response = await fetch(address, { signal: AbortSignal.timeout(SCRIPT_LIMIT) });
  if (!response.ok) throw new Error(`it answered ${String(response.status)}`);
  const script = await response.text();
  scripts.set(address, script);
  return script;
}

/** Where the page that was opened last has its names: to find that out takes a second or two. */
let placed: { page: string; places: string } | undefined;

/**
 * The page, whole: the font it names and the script it loads are in it, so that no page waits for
 * the network. Without `geometricPrecision` headless Chrome rounds the width of every letter. A
 * script that cannot be fetched is left to Chrome, and `lost` says so.
 */
async function wholePage(page: string): Promise<{ html: string; lost: string[] }> {
  const font = readFileSync(NUNITO).toString('base64');
  const added = `<style>@font-face { font-family: "Nunito"; src: url("data:font/ttf;base64,${font}"); font-weight: 200 1000; font-display: block; }
html, body, * { text-rendering: geometricPrecision; }</style>${
    placed?.page === page ? `<script>window.__places = ${placed.places};</script>` : ''
  }`;
  const parts = page.replace('<head>', () => `<head>${added}`).split(/<script src="([^"]+)">/);
  const lost: string[] = [];
  const whole = await Promise.all(
    parts.map(async (part, i) => {
      if (i % 2 === 0) return part;
      try {
        return `<script>${(await fetchScript(part)).replace(/<\/script/gi, '<\\/script')}`;
      } catch (e) {
        lost.push(`${part} could not be fetched: ${reason(e)}`);
        return `<script src="${part}">`;
      }
    }),
  );
  return { html: whole.join(''), lost };
}

type Reel = Window & {
  __timelines?: Record<
    string,
    {
      duration: () => number;
      totalDuration: () => number;
      totalTime: (at: number, quiet: boolean) => void;
    }
  >;
  shown?: string;
  __places?: unknown;
};

/**
 * Runs in the page: shows a frame of the reel, with only the scenes that are on at that time, and
 * says whether anything changed. Only the timeline moves things, so all of it is in the elements.
 */
function show(frame: number, fps: number): boolean {
  const reel = window as Reel;
  const timeline = reel.__timelines?.['main'];
  if (!timeline) throw new Error('the page has no timeline');
  // Past its end, a paused timeline can fall back to its start.
  const at = Math.min(frame / fps, timeline.totalDuration());
  // GSAP draws nothing when it is at that time already, so it goes a little further and back.
  timeline.totalTime(at, false);
  timeline.totalTime(at + 0.001, true);
  timeline.totalTime(at, true);
  for (const timed of document.querySelectorAll<HTMLElement>('[data-start]')) {
    const start = Number(timed.dataset['start']) * fps;
    const end = start + Number(timed.dataset['duration']) * fps;
    // A start that is a hair after its frame, by rounding, is on that frame.
    const on = frame + 0.001 >= start && frame + 0.001 < end;
    timed.style.visibility = on ? 'visible' : 'hidden';
  }
  const before = reel.shown;
  reel.shown = document.body.outerHTML;
  return reel.shown !== before;
}

/** The frame of the video that shows this second. */
export const frameOf = (seconds: number) => Math.floor(seconds * FPS + 1e-9);

/** A part of the frame, in its px. */
export interface Part {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A page that is ready: its type is loaded and its timeline is there. */
export interface OpenPage {
  page: Page;
  /** Shows the reel as it is at this second; false when that looks like what was shown before. */
  goTo: (seconds: number) => Promise<boolean>;
  /**
   * The frame as it is now, or a part of it, a file in base64; `size` is of the frame's, else as
   * opened.
   */
  picture: (format: 'jpeg' | 'png', size?: number, part?: Part) => Promise<string>;
}

async function openPage(options: {
  browser: Browser;
  url: string;
  lost: string[];
  scale: number;
  /** Gets the page before anything is loaded in it. */
  before: ((page: Page) => void) | undefined;
  readyLimit: number;
  onCrash: (e: Error) => void;
}): Promise<OpenPage> {
  const { browser, url, lost, scale, before, readyLimit, onCrash } = options;
  const page = await browser.newPage();
  before?.(page);
  const errors = [...lost];
  const why = () => (errors.length > 0 ? `: ${errors.join('; ').slice(0, 1000)}` : '');
  page.on('pageerror', (e) => errors.push(e instanceof Error ? e.message : String(e)));
  page.on('requestfailed', (one) => {
    errors.push(`Chrome could not load ${one.url()}: ${one.failure()?.errorText ?? 'no reason'}`);
  });
  page.on('error', onCrash);
  await page.setViewport({ ...FRAME, deviceScaleFactor: scale });
  await page
    .goto(url, { waitUntil: 'domcontentloaded', timeout: LOAD_LIMIT })
    .catch((e: unknown) => {
      throw new Error(`the page did not load, ${reason(e)}${why()}`, { cause: e });
    });

  const deadline = performance.now() + readyLimit;
  const started = () => ((window as Reel).__timelines?.['main']?.duration() ?? 0) > 0;
  while (!(await page.evaluate(started))) {
    if (performance.now() > deadline) {
      throw new Error(
        `the timeline of the page did not start in ${String(readyLimit / 1000)} s${why()}`,
      );
    }
    await sleep(100);
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
  });

  const client = await page.createCDPSession();
  return {
    page,
    goTo: (seconds) => page.evaluate(show, frameOf(seconds), FPS),
    // Not `page.screenshot`: that lets only one page of the browser at a time take its picture.
    picture: async (format, size = scale, part = { x: 0, y: 0, ...FRAME }) => {
      const { data } = await client.send('Page.captureScreenshot', {
        format,
        ...(format === 'jpeg' ? { quality: JPEG_QUALITY } : {}),
        fromSurface: true,
        captureBeyondViewport: false,
        optimizeForSpeed: format === 'jpeg',
        clip: { ...part, scale: size },
      });
      return data;
    },
  };
}

/**
 * Starts Chrome. When it ends or hangs before it can be used, it is gone, and the error has what it
 * said. Its socket is used, as in HyperFrames: over its pipe puppeteer has no limit for a start.
 */
async function startChrome(limit: number, stand?: string): Promise<Browser> {
  const file = stand === undefined ? findChrome() : process.execPath;
  const givenUp = new AbortController();
  const timer = setTimeout(() => {
    givenUp.abort();
  }, LAUNCH_LIMIT);
  try {
    return await puppeteer.launch({
      executablePath: file,
      ignoreDefaultArgs: stand !== undefined,
      args: [...(stand === undefined ? [] : [stand]), ...FLAGS],
      defaultViewport: null,
      env: childEnv(),
      // Ours ends Chrome at once, and puppeteer then tells what Chrome said until then.
      timeout: 0,
      signal: givenUp.signal,
      protocolTimeout: limit * 1000,
    });
  } catch (e) {
    const late = givenUp.signal.aborted ? ` in ${String(LAUNCH_LIMIT / 1000)} s` : '';
    givenUp.abort();
    const said = lastLines(reason(e).replace(/TROUBLESHOOTING.*/s, ''));
    throw new Error(`Chrome did not start${late} (${file}): ${said}`, { cause: e });
  } finally {
    clearTimeout(timer);
  }
}

/** Closes Chrome, or ends it with all it started when it does not close. */
async function close(browser: Browser): Promise<void> {
  const chrome = browser.process();
  // On Windows its folder in the temp folder may still be held: that is no reason to fail.
  const closed = browser.close().catch(() => undefined);
  await Promise.race([closed, sleep(CLOSE_LIMIT, undefined, { ref: false })]);
  if (chrome?.pid !== undefined && chrome.exitCode === null && chrome.signalCode === null) {
    await endTree(chrome.pid);
  }
}

/**
 * Starts a Chrome for the index.html in `dir`, and in each of the folders `beside` it, and gives
 * `work` a way to open them, as often as it likes; `which` is 0 for that in `dir`. When `work` is done or has failed, or the time is over, that Chrome is gone.
 */
export async function inChrome<T>(
  options: {
    dir: string;
    beside?: string[];
    /** In seconds, for all of it. */
    limit: number;
    /** What `work` waits for now, for the message when the time is over. */
    waitingFor?: () => string;
    /** For tests only: a script that stands in for Chrome, and another READY_LIMIT. */
    chrome?: string | undefined;
    readyLimit?: number | undefined;
  },
  work: (
    open: (scale?: number, before?: (page: Page) => void, which?: number) => Promise<OpenPage>,
  ) => Promise<T>,
): Promise<T> {
  const { dir, beside = [], limit, waitingFor, chrome, readyLimit = READY_LIMIT } = options;
  const sources = [dir, ...beside].map((one) => readFileSync(path.join(one, 'index.html'), 'utf8'));
  const pages = await Promise.all(sources.map(wholePage));
  for (const one of new Set(pages.flatMap(({ lost }) => lost))) {
    process.stderr.write(`warning: ${one}. Chrome tries it itself.\n`);
  }
  const server = createServer((request, response) => {
    const found = pages[Number(request.url?.slice(1))];
    response.writeHead(found ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    response.end(found?.html);
  });
  let browser: Browser | undefined;
  let timer: NodeJS.Timeout | undefined;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('the page has no address');
    const url = `http://127.0.0.1:${String(address.port)}/`;
    const started = await startChrome(limit, chrome);
    browser = started;
    return await new Promise<T>((resolve, reject) => {
      timer = setTimeout(() => {
        const what = waitingFor?.() ?? 'Chrome';
        reject(new Error(`the time was over after ${String(limit)} s, waiting for ${what}`));
      }, limit * 1000);
      started.on('disconnected', () => {
        reject(new Error('Chrome ended in the middle of its work'));
      });
      const open = async (scale = 1, before?: (page: Page) => void, which = 0) => {
        const [source = '', lost = []] = [sources[which], pages[which]?.lost];
        const more = { scale, before, readyLimit, onCrash: reject };
        const at = `${url}${String(which)}`;
        const opened = await openPage({ browser: started, url: at, lost, ...more });
        const places = () => JSON.stringify((window as Reel).__places ?? {});
        if (placed?.page !== source) {
          placed = { page: source, places: await opened.page.evaluate(places) };
        }
        return opened;
      };
      work(open).then(resolve, reject);
    });
  } finally {
    clearTimeout(timer);
    if (browser) await close(browser);
    server.closeAllConnections();
    server.close();
  }
}
