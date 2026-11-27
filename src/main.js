import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Vant from 'vant'
import 'vant/lib/index.css'

import App from './App.vue'
import router from './router'

const app = createApp(App)

// Pinia 必须先于 router 安装：路由守卫里会用到 user store
app.use(createPinia())
app.use(router)
// Vant 全量引入，避免按需引入插件带来的构建问题
app.use(Vant)

app.mount('#app')
