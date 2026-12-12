import { createRouter, createWebHashHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'

/**
 * 路由表
 * meta.tabbar  : 是否显示底部 TabBar
 * meta.requiresAuth : 是否需要登录
 * meta.title   : 浏览器标题
 */
const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/Home.vue'),
    meta: { tabbar: true, title: '首页' }
  },
  {
    path: '/topics',
    name: 'topics',
    component: () => import('@/views/Topics.vue'),
    meta: { tabbar: true, title: '板块' }
  },
  {
    path: '/publish',
    name: 'publish',
    component: () => import('@/views/Publish.vue'),
    // 发布页是全屏编辑页，不显示底部 TabBar
    meta: { tabbar: false, requiresAuth: true, title: '发布' }
  },
  {
    path: '/notifications',
    name: 'notifications',
    component: () => import('@/views/Notifications.vue'),
    meta: { tabbar: true, requiresAuth: true, title: '消息' }
  },
  {
    path: '/me',
    name: 'me',
    component: () => import('@/views/Me.vue'),
    meta: { tabbar: true, requiresAuth: true, title: '我的' }
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/Login.vue'),
    meta: { title: '登录' }
  },
  {
    path: '/topic/:slug',
    name: 'topic-detail',
    component: () => import('@/views/TopicDetail.vue'),
    meta: { title: '板块详情' }
  },
  {
    path: '/post/:id',
    name: 'post-detail',
    component: () => import('@/views/PostDetail.vue'),
    meta: { title: '帖子详情' }
  },
  {
    // 放在 /post/:id 之后：三段路径不会被两段的 :id 吞掉
    path: '/post/:id/edit',
    name: 'post-edit',
    component: () => import('@/views/EditPost.vue'),
    meta: { requiresAuth: true, title: '编辑帖子' }
  },
  {
    path: '/search',
    name: 'search',
    component: () => import('@/views/Search.vue'),
    meta: { title: '搜索' }
  },
  {
    path: '/user/:id',
    name: 'user-profile',
    component: () => import('@/views/UserProfile.vue'),
    meta: { title: '用户主页' }
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('@/views/Admin.vue'),
    meta: { requiresAuth: true, title: '审核后台' }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    redirect: '/'
  }
]

/** 各页面最后停留的滚动位置：TabBar 切走再切回时恢复 */
const scrollPositions = new Map()

const router = createRouter({
  // Capacitor 的 WebView 没有服务端路由兜底，
  // hash 模式在冷启动 / 深链 / 刷新时都能落回 index.html
  history: createWebHashHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    // 浏览器前进 / 后退：用原生记录的位置
    if (savedPosition) return savedPosition
    // 同一页面内切换（例如只变 query）：不要动滚动
    if (to.path === from.path) return false
    // TabBar 页面切走再切回：恢复到离开时的位置
    const saved = scrollPositions.get(to.fullPath)
    if (saved !== undefined) return { top: saved }
    // 其余情况（进入新页面）：从顶部开始
    return { top: 0 }
  }
})

/**
 * 登录守卫
 * 未登录访问需要登录的页面时，带上 redirect 参数跳转登录页
 */
router.beforeEach((to, from) => {
  const userStore = useUserStore()

  /**
   * 记录离开 TabBar 页面时的滚动位置。
   * 必须在这里读 window.scrollY：scrollBehavior 在导航完成之后才执行，
   * 那时旧页面的滚动位置已经被覆盖了。
   */
  if (from.meta && from.meta.tabbar && from.fullPath) {
    scrollPositions.set(from.fullPath, window.scrollY || 0)
  }

  if (to.meta.requiresAuth && !userStore.isLoggedIn) {
    return {
      path: '/login',
      query: { redirect: to.fullPath }
    }
  }

  // 已登录用户访问登录页，直接回首页
  if (to.path === '/login' && userStore.isLoggedIn) {
    return { path: '/' }
  }

  return true
})

router.afterEach((to) => {
  const baseTitle = '黑盒游戏社区'
  document.title = to.meta.title ? `${to.meta.title} · ${baseTitle}` : baseTitle
})

export default router