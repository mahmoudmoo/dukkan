#!/usr/bin/env node
/**
 * Guard for Engineering Standards §7: no test may reach a real AI API (chat or embeddings).
 *
 * Scans every tracked test file, the E2E package and the CI workflows for real AI SDK
 * imports, real AI hostnames, or an AI_PROVIDER / EMBEDDING_PROVIDER switched to anything but
 * `fake`. Runs as part of `pnpm lint`, so CI fails before such a test could ever spend money or
 * leak data. Runs from day one so the guard is in place before search and the assistant land.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TEST_FILE =
  /(\.(spec|test|int-spec)\.[cm]?[jt]sx?$)|(^apps\/e2e\/.*\.[cm]?[jt]s$)|(^apps\/api\/test\/)/;
const WORKFLOW_FILE = /^\.github\/workflows\/.*\.ya?ml$/;

const RULES = [
  {
    name: 'real AI SDK import',
    pattern: /from\s+['"](@google\/genai|@google\/generative-ai|openai|@anthropic-ai\/sdk)['"]/,
  },
  {
    name: 'AI provider set to a real provider',
    pattern: /(AI_PROVIDER|EMBEDDING_PROVIDER)\s*(=|:)\s*['"]?(?!fake\b)[a-z]+/,
  },
];

// Plain substring search: these are source lines, not URLs being validated.
const REAL_AI_HOSTS = [
  'generativelanguage.googleapis.com',
  'aiplatform.googleapis.com',
  'api.openai.com',
  'api.anthropic.com',
];

// Files allowed to name a real provider without using it: specs proving the env defaults to it and
// that the right provider is selected. Neither makes a network call (provider specs inject a fake
// fetch). This file's own test names them on purpose, as fixtures.
export const ALLOWED = new Set([
  'apps/api/src/config/env.schema.spec.ts',
  'apps/api/src/ai/ai.providers.spec.ts',
  'scripts/check-no-real-ai.test.mjs',
]);

/** True for the files the guard scans: tests, E2E sources and CI workflows. */
export function isScanned(file) {
  return (TEST_FILE.test(file) || WORKFLOW_FILE.test(file)) && !ALLOWED.has(file);
}

/**
 * Every line of `content` that would let a test reach a real AI API, as
 * `file:line: reason: text` strings. Empty when the file is clean.
 */
export function findProblems(file, content) {
  const problems = [];
  content.split('\n').forEach((line, index) => {
    for (const host of REAL_AI_HOSTS) {
      if (line.includes(host))
        problems.push(`${file}:${index + 1}: real AI API host: ${line.trim()}`);
    }
    for (const rule of RULES) {
      if (rule.pattern.test(line))
        problems.push(`${file}:${index + 1}: ${rule.name}: ${line.trim()}`);
    }
  });
  return problems;
}

function main() {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(isScanned);

  const problems = files.flatMap((file) => findProblems(file, readFileSync(file, 'utf8')));

  if (problems.length > 0) {
    process.stderr.write(
      `Tests must use the fake AI providers (Standards §7):\n${problems.join('\n')}\n`,
    );
    process.exit(1);
  }
  process.stdout.write(`check-no-real-ai: ${files.length} test/CI files clean\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
