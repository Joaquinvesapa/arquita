// What `copy.mjs` decides, without touching anything: names, ports and the .env of a copy.

/** First line of a .env written by the script: any other .env is somebody's and is left alone. */
export const ENV_MARK = "# Written by pnpm copy:up. Generated values for this copy only.";

/** Ports, host name and databases of copy `number` (1, 2, ...). */
export function copyPlan(number, databasePort) {
  const host = `copy-${number}.localhost`;
  const ports = { landing: 3090 + number * 10, app: 3091 + number * 10 };
  const database = `copy_${number}`;
  const url = (name) => `postgresql://arquita:arquita@localhost:${databasePort}/${name}`;
  return {
    number,
    ports,
    database,
    testDatabase: `${database}_test`,
    databaseUrl: url(database),
    testDatabaseUrl: url(`${database}_test`),
    // Browsers share the cookies of a host between its ports: with its own host name, the
    // session of a copy does not replace the one of another.
    appUrl: `http://${host}:${ports.app}`,
    landingUrl: `http://${host}:${ports.landing}`,
  };
}

/** The lowest number nobody uses. `used`: the numbers taken. */
export function firstFree(used) {
  let number = 1;
  while (used.includes(number)) number += 1;
  return number;
}

/** Copies in the Postgres, from its databases and their comments (the folder of each copy). */
export function copiesFrom(rows) {
  return rows
    .map(([name, folder]) => ({ number: Number(/^copy_(\d+)$/.exec(name)?.[1]), folder }))
    .filter(({ number }) => number > 0)
    .toSorted((a, b) => a.number - b.number);
}

/**
 * The .env of a copy. The values that depend on its number are always written; the secrets
 * are generated once, and whatever somebody added or changed stays. Null when `current` is not ours.
 */
export function copyEnv(current, plan, secret) {
  if (current !== null && !current.startsWith(ENV_MARK)) return null;
  const lines = (current ?? `${ENV_MARK}\n`).trimEnd().split("\n");
  const at = (key) => lines.findIndex((line) => line.startsWith(`${key}=`));
  const set = (key, value) => {
    if (at(key) === -1) lines.push(`${key}=${value}`);
    else lines[at(key)] = `${key}=${value}`;
  };
  set("DATABASE_URL", plan.databaseUrl);
  set("BETTER_AUTH_URL", plan.appUrl);
  set("NEXT_PUBLIC_APP_URL", plan.appUrl);
  set("NEXT_PUBLIC_LANDING_URL", plan.landingUrl);
  for (const key of ["BETTER_AUTH_SECRET", "CREDENTIALS_ENCRYPTION_KEY"]) {
    if (at(key) === -1) set(key, secret());
  }
  // The worker of a copy could open a second ARCA session: whoever needs it turns it on.
  if (at("ARCA_WORKER") === -1) set("ARCA_WORKER", "off");
  return `${lines.join("\n")}\n`;
}
