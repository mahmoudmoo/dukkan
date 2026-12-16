import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { findProblems, isScanned } from './check-no-real-ai.mjs';

test('scans unit, integration and E2E tests and CI workflows', () => {
  for (const file of [
    'apps/api/src/search/search.service.spec.ts',
    'apps/api/test/search/search.int-spec.ts',
    'apps/web/src/components/cart.test.tsx',
    'apps/e2e/tests/home.spec.ts',
    'apps/e2e/playwright.config.ts',
    '.github/workflows/ci.yml',
  ]) {
    assert.equal(isScanned(file), true, file);
  }
});

test('ignores production sources and the allow-listed specs', () => {
  for (const file of [
    'apps/api/src/ai/gemini.provider.ts',
    'apps/web/src/app/layout.tsx',
    'apps/api/src/config/env.schema.spec.ts',
  ]) {
    assert.equal(isScanned(file), false, file);
  }
});

test('a clean test file has no problems', () => {
  const source =
    "import { FakeEmbeddingProvider } from './fake';\nprocess.env.AI_PROVIDER = 'fake';\n";
  assert.deepEqual(findProblems('a.spec.ts', source), []);
});

test('reports a real SDK import with its line number', () => {
  const problems = findProblems('a.spec.ts', "\nimport { GoogleGenAI } from '@google/genai';\n");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^a\.spec\.ts:2: real AI SDK import/);
});

test('reports a real AI host', () => {
  const problems = findProblems('ci.yml', 'url: https://generativelanguage.googleapis.com/v1beta');
  assert.match(problems[0], /real AI API host/);
});

test('reports AI_PROVIDER or EMBEDDING_PROVIDER switched away from fake', () => {
  assert.equal(findProblems('ci.yml', '  AI_PROVIDER: gemini').length, 1);
  assert.equal(findProblems('a.spec.ts', "process.env.EMBEDDING_PROVIDER = 'gemini';").length, 1);
  assert.deepEqual(findProblems('ci.yml', '  EMBEDDING_PROVIDER: fake'), []);
});

test('the repository itself is clean', () => {
  const script = fileURLToPath(new URL('./check-no-real-ai.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  assert.match(output, /check-no-real-ai: \d+ test\/CI files clean/);
});
