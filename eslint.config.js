import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// Google Apps Script 전역 객체
const gasGlobals = Object.fromEntries(
  ['SpreadsheetApp', 'ContentService', 'PropertiesService', 'LockService', 'Utilities', 'Logger', 'HtmlService', 'Session']
    .map((name) => [name, 'readonly'])
)

export default defineConfig([
  globalIgnores(['dist', 'save']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]' }],
    },
  },
  {
    // 설정 파일과 테스트는 Node 환경
    files: ['*.config.js', 'tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // Apps Script는 모듈이 아닌 전역 스크립트. 진입점 함수는 GAS가 이름으로 호출한다.
    files: ['gas/**/*.js'],
    languageOptions: { sourceType: 'script', globals: gasGlobals },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^(doGet|doPost|onOpen|showToken|rotateToken|[A-Z_])' }],
    },
  },
])
