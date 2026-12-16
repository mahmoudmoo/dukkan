import { node } from '@dukkan/config/eslint/node';

export default [
  { ignores: ['playwright-report/**', 'test-results/**'] },
  ...node({ tsconfigRootDir: import.meta.dirname }),
];
