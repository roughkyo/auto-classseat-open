import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// https://vitejs.dev/config/
// --mode localapp: 엑셀 기반 로컬판(Vite 7은 'local'을 모드 이름으로 못 씀)(src/platform/local). 그 외: 구글 시트(GAS) 웹판(src/platform/web).
export default defineConfig(({ mode }) => {
  const isLocal = mode === 'localapp'
  return {
    plugins: [react()],
    base: isLocal ? './' : '/',
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@platform': path.resolve(__dirname, isLocal ? './src/platform/local' : './src/platform/web'),
      },
    },
    build: isLocal ? { outDir: 'dist-local' } : {},
    server: isLocal
      ? { proxy: { '/api': 'http://localhost:47815' } }
      : {},
  }
})
