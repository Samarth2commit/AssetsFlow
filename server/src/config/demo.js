/** The public demo has a database of its own, so nothing a visitor does can reach a real record. */

export const DEMO_VIEWS = ['EMPLOYEE', 'ASSET_MANAGER']; // never Admin

const place = (value) => {
  const url = new URL(value);
  return { host: url.hostname.replace('-pooler.', '.'), port: url.port || '5432', name: decodeURIComponent(url.pathname.slice(1)) };
};

/** Why the demo database cannot be used, or null. The demo wipes it, so a wrong address must never pass. */
export const demoDatabaseProblem = (env = process.env) => {
  if (!env.DEMO_DATABASE_URL) return 'DEMO_DATABASE_URL is not set.';
  try {
    const demo = place(env.DEMO_DATABASE_URL);
    const main = place(env.DATABASE_URL);
    if (!/_demo(_test)?$/.test(demo.name)) return 'The database in DEMO_DATABASE_URL must have a name ending in "_demo".';
    if (demo.host === main.host && demo.port === main.port && demo.name === main.name) return 'DEMO_DATABASE_URL and DATABASE_URL must be different databases.';
    return null;
  } catch {
    return 'DEMO_DATABASE_URL is not a database address.';
  }
};

/** Read on every request, so switching the demo off also ends the sessions already open. */
export const isDemoOpen = (env = process.env) => env.DEMO_OPEN === 'true' && !demoDatabaseProblem(env);
