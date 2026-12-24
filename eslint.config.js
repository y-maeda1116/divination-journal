import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
// security-base の共通設定。直すときは security-base 側を直して写し直す
import securityBase from './configs/eslint.config.base.mjs'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  ...securityBase,
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    // 期待する値を、このリポジトリの content/ から作った正規表現で照らすため
    files: ['e2e/**'],
    rules: { 'security/detect-non-literal-regexp': 'warn' },
  },
])
