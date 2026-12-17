#!/usr/bin/env node
/**
 * Runs the README's "Quick start" commands in order, exactly as written there, so the README
 * cannot drift from the repo. With `--dry-run` (CI's `setup` job) it runs nothing: it checks that
 * every command is one we know how to run and that what it names exists (a root script, a
 * workspace and its script, the file `cp` copies), then prints the plan.
 *
 * Usage: pnpm quickstart [--dry-run]
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HEADING = '## Quick start';

/**
 * The commands in the first ```sh block under "## Quick start", without comments or blank lines.
 *
 * @param {string} markdown
 * @returns {string[]}
 */
export function extractQuickStart(markdown) {
  const start = markdown.indexOf(`\n${HEADING}\n`);
  if (start === -1) throw new Error(`README has no "${HEADING}" section`);
  const rest = markdown.slice(start + HEADING.length + 2);
  const nextSection = rest.search(/^## /m);
  const section = nextSection === -1 ? rest : rest.slice(0, nextSection);
  const block = /^```sh\n([\s\S]*?)^```/m.exec(section);
  if (!block) throw new Error(`"${HEADING}" has no \`\`\`sh block`);
  return block[1]
    .split('\n')
    .map((line) => line.replace(/\s+#.*$/, '').trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/**
 * Why a command can't run here, or null when it can.
 *
 * @param {string} command
 * @param {{ rootScripts: Set<string>, workspaces: Map<string, Set<string>>,
 *   exists: (file: string) => boolean }} repo
 * @returns {string | null}
 */
export function checkCommand(command, repo) {
  const words = command.split(/\s+/);
  const [tool, ...args] = words;
  if (command === 'pnpm install' || command === 'corepack enable') return null;
  if (tool === 'cp') {
    if (args.length !== 2) return `"${command}": cp takes a source and a target`;
    return repo.exists(args[0]) ? null : `"${command}": ${args[0]} does not exist`;
  }
  if (tool !== 'pnpm') return `"${command}": not a command the quick start knows`;
  if (args[0] === '--filter') {
    const [, name, script] = args;
    const scripts = repo.workspaces.get(name ?? '');
    if (!scripts) return `"${command}": no workspace called ${String(name)}`;
    return scripts.has(script ?? '') ? null : `"${command}": ${name} has no "${script}" script`;
  }
  return repo.rootScripts.has(args[0] ?? '')
    ? null
    : `"${command}": package.json has no "${args[0]}" script`;
}

/** Root scripts, workspaces (apps/*, packages/*) with their scripts, and a file check. */
function readRepo() {
  const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const workspaces = new Map();
  for (const group of ['apps', 'packages']) {
    for (const entry of readdirSync(path.join(ROOT, group), { withFileTypes: true })) {
      const manifest = path.join(ROOT, group, entry.name, 'package.json');
      if (entry.isDirectory() && existsSync(manifest)) {
        const pkg = readJson(manifest);
        workspaces.set(pkg.name, new Set(Object.keys(pkg.scripts ?? {})));
      }
    }
  }
  return {
    rootScripts: new Set(Object.keys(readJson(path.join(ROOT, 'package.json')).scripts ?? {})),
    workspaces,
    exists: (file) => existsSync(path.join(ROOT, file)),
  };
}

function main() {
  const dryRun = process.argv.includes('--dry-run');
  const commands = extractQuickStart(readFileSync(path.join(ROOT, 'README.md'), 'utf8'));
  const repo = readRepo();
  const problems = commands.map((command) => checkCommand(command, repo)).filter(Boolean);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`✗ ${problem}`);
    process.exit(1);
  }
  for (const command of commands) {
    console.log(`${dryRun ? '✓' : '▶'} ${command}`);
    if (!dryRun) {
      const result = spawnSync(command, { cwd: ROOT, shell: true, stdio: 'inherit' });
      if (result.status !== 0) process.exit(result.status ?? 1);
    }
  }
  if (dryRun) console.log(`Quick start: ${commands.length} commands, all runnable.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
