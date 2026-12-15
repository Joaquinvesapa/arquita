/**
 * Creates an accountant account (username + password). There is no public
 * sign-up, so this is the only way to add users.
 *
 *   pnpm --filter @arquita/app user:create --username estudio-perez [--name "Estudio Pérez"]
 *
 * The password is asked twice without echo. When stdin is not a terminal
 * (e.g. piped), the first line is the password and the second, if present,
 * its confirmation. Never pass passwords as arguments: they end up in shell
 * history and process listings.
 *
 * Runs with `--conditions=react-server` so `server-only` (imported by
 * lib/auth.ts) resolves outside Next.js.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { argv, exit, stderr, stdin, stdout } from "node:process";
import { createInterface } from "node:readline";

import { getAuth } from "../lib/auth.ts";
import {
  parseCreateUserArgs,
  placeholderEmail,
  validateNewPassword,
  validateUsername,
} from "../lib/user-accounts.ts";

// Local dev reads the repo-root .env; production injects real env vars.
const rootEnv = resolve(import.meta.dirname, "../../../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

function fail(message: string): never {
  stderr.write(`Error: ${message}\n`);
  exit(1);
}

/** Reads one line from the terminal without echoing it. */
function promptHidden(prompt: string): Promise<string> {
  return new Promise((resolvePrompt) => {
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string): void => {
      for (const char of chunk) {
        // Enter or Ctrl-D (end of input) finish the line.
        if (char === "\r" || char === "\n" || char === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          resolvePrompt(value);
          return;
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          stdout.write("\n");
          exit(130);
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPipedLines(): Promise<string[]> {
  const lines: string[] = [];
  for await (const line of createInterface({ input: stdin })) lines.push(line);
  return lines;
}

async function readPassword(): Promise<{ password: string; confirmation: string }> {
  if (stdin.isTTY) {
    const password = await promptHidden("Contraseña: ");
    const confirmation = await promptHidden("Repetir contraseña: ");
    return { password, confirmation };
  }
  const [password = "", confirmation = password] = await readPipedLines();
  return { password, confirmation };
}

async function main(): Promise<void> {
  let args;
  try {
    args = parseCreateUserArgs(argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    fail(`${message}. Uso: user:create --username <usuario> [--name <nombre>]`);
  }
  const usernameError = validateUsername(args.username);
  if (usernameError) fail(usernameError);

  const ctx = await getAuth().$context;
  const normalizedUsername = args.username.toLowerCase();
  const taken = await ctx.adapter.findOne({
    model: "user",
    where: [{ field: "username", value: normalizedUsername }],
  });
  if (taken) fail(`El usuario "${normalizedUsername}" ya existe`);

  const { password, confirmation } = await readPassword();
  const passwordError = validateNewPassword(password, confirmation, {
    minLength: ctx.password.config.minPasswordLength,
    maxLength: ctx.password.config.maxPasswordLength,
  });
  if (passwordError) fail(passwordError);

  // createUser runs the username plugin hooks: normalization, validation and uniqueness.
  const user = await ctx.internalAdapter.createUser(
    {
      name: args.name,
      email: placeholderEmail(args.username),
      emailVerified: false,
      username: args.username,
      displayUsername: args.username,
    },
    { method: "admin" },
  );
  try {
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: await ctx.password.hash(password),
    });
  } catch (error) {
    // Never leave a user without credentials behind.
    try {
      await ctx.internalAdapter.deleteUser(user.id);
    } catch (cleanupError) {
      const reason = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      stderr.write(
        `No se pudo borrar el usuario incompleto "${normalizedUsername}" (id ${user.id}): ${reason}\n`,
      );
    }
    throw error;
  }

  stdout.write(`Usuario "${normalizedUsername}" creado (${args.name}).\n`);
}

try {
  await main();
  exit(0);
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
