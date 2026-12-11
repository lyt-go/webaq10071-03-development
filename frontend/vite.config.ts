import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import type { Connect } from 'vite'
import vue from '@vitejs/plugin-vue'

// 各页面从本地数据服务读取记录，入口位于 src/api/local-service.ts。

// 同源慢图：模拟生产页面里返回很慢的图片，用来制造可复盘的布局偏移证据。
// 图片带内在尺寸 1200×300，生产页面不给 <img> 预留尺寸，图片返回时下方表格向下跳。
const SLOW_IMAGE_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="300" viewBox="0 0 1200 300">',
  '<rect width="1200" height="300" fill="#dce9cc"/>',
  '<rect x="24" y="24" width="1152" height="252" rx="12" fill="#175849"/>',
  '<text x="600" y="140" text-anchor="middle" font-family="sans-serif" font-size="44" fill="#ffffff">同源慢图证据 1200×300</text>',
  '<text x="600" y="200" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#dce9cc">/slow-image.svg · 延迟返回</text>',
  '</svg>',
].join('')

function slowImageMiddleware(): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (!req.url) {
      next()
      return
    }
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname !== '/slow-image.svg') {
      next()
      return
    }
    const delay = Math.max(0, Number(url.searchParams.get('delay') ?? '2000') || 0)
    setTimeout(() => {
      res.statusCode = 200
      res.setHeader('Content-Type', 'image/svg+xml')
      // 不缓存：每次导航都重新等待，慢图证据可复现
      res.setHeader('Cache-Control', 'no-store')
      res.end(SLOW_IMAGE_SVG)
    }, delay)
  }
}

export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'slow-image-evidence',
      configureServer(server) {
        server.middlewares.use(slowImageMiddleware())
      },
      configurePreviewServer(server) {
        server.middlewares.use(slowImageMiddleware())
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // 关掉自动打开页面：起服务时只打印地址，不拉起浏览器
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    rollupOptions: { input: { app: 'index.html', desk: 'desk.html', evidence: 'evidence.html' } },
    sourcemap: false,
  },
})
