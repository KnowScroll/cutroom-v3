/**
 * Word search over the pieces: no model, no network. After HyperFrames'
 * packages/cli/src/registry/localSearch.ts, tag v0.8.34, Apache-2.0 (blocks/LICENSE). Changed:
 * written in this repo's style, its comments cut, only what the search needs.
 */

const STOP = new Set(
  (
    'the a an and or of to in on at is are be it its for with that this as by from into ' +
    'one two must not no all over under across while when where which who whom whose they ' +
    'them their we our you your he she his her but if then than so such can may might will ' +
    'would should each other another same both few more most some any every'
  ).split(' '),
);

/** A word of a name or title counts for this many of a description. */
const STRONG = 3;

/** What a word inferred from a compound counts, beside one that was asked for. */
const INFERRED = 0.35;

/** The first that matches wins: the third keeps press, status and axis as they are. */
const PLURALS: [RegExp, string][] = [
  [/([^aeiou])ies$/, '$1y'],
  [/(ch|sh|ss|x)es$/, '$1'],
  [/(ss|us|is)$/, '$&'],
  [/s$/, ''],
];

function singular(word: string): string {
  if (word.length <= 3) return word;
  const rule = PLURALS.find(([pattern]) => pattern.test(word));
  return rule ? word.replace(...rule) : word;
}

/** The words of a text that are searched for. The catalogue is in English. */
export function tokenize(text: string): string[] {
  const words: string[] = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.filter((word) => word.length > 2 && !STOP.has(word)).map(singular);
}

/** `countdown` also asks for `count` and `down`, and the other way round, where the pieces use them. */
function addCompounds(want: Map<string, number>, asked: string[], used: Set<string>): void {
  const infer = (word: string) => {
    if (!want.has(word)) want.set(word, INFERRED);
  };
  for (const word of asked) {
    for (let cut = 3; cut <= word.length - 3; cut++) {
      const head = word.slice(0, cut);
      const tail = word.slice(cut);
      if (used.has(head) && used.has(tail)) {
        infer(head);
        infer(tail);
        break;
      }
    }
  }
  for (const [i, word] of asked.slice(1).entries()) {
    const joined = `${asked[i] ?? ''}${word}`;
    if (used.has(joined)) infer(joined);
  }
}

/**
 * The items that share a word with the query, best first; equal ones by name, last first. How rare a
 * word is, is counted over all the items given.
 */
export function searchByWords<
  T extends { name: string; title: string; description: string; tags: string[] },
>(query: string, items: T[]): T[] {
  const asked = tokenize(query);
  const want = new Map(asked.map((word) => [word, 1]));
  const read = items.map((item) => {
    const strong = new Set(tokenize(`${item.name} ${item.title}`));
    const weak = tokenize(`${item.description} ${item.tags.join(' ')}`);
    return { item, strong, all: new Set([...strong, ...weak]) };
  });
  addCompounds(want, asked, new Set(read.flatMap(({ all }) => [...all])));

  const rarity = new Map(
    [...want.keys()].map((word) => {
      const having = read.filter(({ all }) => all.has(word)).length;
      return [word, Math.log((read.length + 1) / (having + 1)) + 1];
    }),
  );
  return read
    .map(({ item, strong, all }) => {
      let shared = 0;
      for (const [word, asking] of want) {
        const weight = (rarity.get(word) ?? 1) * asking;
        if (strong.has(word)) shared += STRONG * weight;
        else if (all.has(word)) shared += weight;
      }
      // By the square root of its length, or the wordiest piece wins every search.
      return { item, score: shared / (Math.sqrt(all.size) || 1) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.item.name.localeCompare(a.item.name))
    .map(({ item }) => item);
}
