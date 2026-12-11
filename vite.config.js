import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * Vite 配置
 *
 * - 开发（mode=development）：/api、/upload 代理到后端 8080
 * - Web 构建（默认）：base 为 /，与 Nginx 同源部署一致
 * - Android 构建（mode=android）：base 为 ./，
 *   Capacitor 的 WebView 用自定义 scheme 加载，绝对路径 /assets 会 404
 */
export default defineConfig(({ mode }) => ({
  base: mode === 'android' ? './' : '/',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true
        // 后端接口本身带 /api/v1 前缀，因此这里不做路径重写
      },
      /**
       * 上传的图片也要代理。
       *
       * 上传接口返回的是相对路径 /upload/yyyy/MM/xxx.png，
       * 后端由 WebConfig 把 /upload/** 映射到本地磁盘目录。
       * 如果不代理，这个请求会落到 Vite（5173）上，
       * 而那里根本没有这个文件，图片就会显示为裂图。
       */
      '/upload': {
        target: 'http://localhost:8080',
        changeOrigin: true
      }
    }
  }
}))
