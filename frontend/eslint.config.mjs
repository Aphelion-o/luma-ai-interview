import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  eslintPluginPrettierRecommended,
  {
    ignores: ['convex/_generated/**'],
  },
];

export default eslintConfig;
