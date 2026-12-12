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
    /**
     * 键盘弹出时，第一次返回由系统收键盘，App 收不到；
     * 键盘收起后再按返回，直接走路由 back 回上一页，
     * 弹层随页面卸载一起消失，不做额外拦截。
     */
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

/**
 * 安全区变量兜底。
 *
 * Capacitor 的 SystemBars（insetsHandling: 'css'）会把安全区注入成
 * --safe-area-inset-*，但不同版本注入的值可能是无单位数字，注入时机也可能偏晚。
 * 这里统一换算成 px 写到 --safe-top / --safe-bottom，CSS 只认这两个变量。
 */
function syncSafeArea() {
  const style = getComputedStyle(document.documentElement)
  const toPx = (name) => {
    const raw = style.getPropertyValue(name).trim()
    const num = parseFloat(raw)
    return Number.isFinite(num) && num > 0 ? num + 'px' : '0px'
  }
  document.documentElement.style.setProperty('--safe-top', toPx('--safe-area-inset-top'))
  document.documentElement.style.setProperty('--safe-bottom', toPx('--safe-area-inset-bottom'))
}

syncSafeArea()
setTimeout(syncSafeArea, 300)
setTimeout(syncSafeArea, 1000)

app.mount('#app')
