import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Vant from 'vant'
import 'vant/lib/index.css'

import { Capacitor } from '@capacitor/core'
import { App as CapacitorApp } from '@capacitor/app'

import App from './App.vue'
import router from './router'

const app = createApp(App)

// Pinia 必须先于 router 安装：路由守卫里会用到 user store
app.use(createPinia())
app.use(router)
// Vant 全量引入，避免按需引入插件带来的构建问题
app.use(Vant)

/**
 * Android 物理返回键 / 手势返回
 *
 * 不接管时 Capacitor 会调 WebView 的默认行为，常常直接退到桌面。
 * 这里改成：
 * - 不在首页 → 回上一页
 * - 已在首页或没有可回退的历史 → 退出 App
 *
 * Web 端不注册，浏览器自己的返回键不受影响。
 */
if (Capacitor.isNativePlatform()) {
  CapacitorApp.addListener('backButton', () => {
    const current = router.currentRoute.value

    if (!current || current.path === '/') {
      CapacitorApp.exitApp()
      return
    }

    if (window.history.length > 1) {
      router.back()
    } else {
      CapacitorApp.exitApp()
    }
  })
}

app.mount('#app')
