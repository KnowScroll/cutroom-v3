const SECRET = /(_KEY|_TOKEN|_SECRET)$|^(WIKIMEDIA_CONTACT|CUTROOM_ENV_FILE)$/i;

/** The environment for any child process: the parent's plus `extra`, with every secret removed. */
export function childEnv(
  extra: Record<string, string> = {},
  parent: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries({ ...parent, ...extra }).filter(([name]) => !SECRET.test(name)),
  );
}
