import nextEslintPluginNext from '@next/eslint-plugin-next';
import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';

export default [
  { plugins: { '@next/next': nextEslintPluginNext } },
  ...nx.configs['flat/react-typescript'],
  ...baseConfig,
  {
    // src/lib/replay/gen is generated from proto/ (F14) — regenerate it, never edit or lint it.
    ignores: ['.next/**/*', '**/out-tsc', 'src/lib/replay/gen/**/*'],
  },
];
