import { defineConfig } from 'vitest/config'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@platform': path.resolve(__dirname, './src/platform/web'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
})
