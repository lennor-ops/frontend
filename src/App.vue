<template>
  <div class="app-shell">
    <!-- 页面内容：列表页用 keep-alive 缓存，从详情返回时保留数据和滚动位置 -->
    <div class="app-content" :class="{ 'has-tabbar': showTabbar }">
      <router-view v-slot="{ Component }">
        <keep-alive :exclude="excludeViews">
          <component :is="Component" />
        </keep-alive>
      </router-view>
    </div>

    <!-- 底部 TabBar：仅在 meta.tabbar 为 true 的页面显示 -->
    <van-tabbar v-if="showTabbar" route fixed placeholder safe-area-inset-bottom>
      <van-tabbar-item to="/" icon="home-o" @click="onTabClick('/')">首页</van-tabbar-item>
      <van-tabbar-item to="/topics" icon="apps-o" @click="onTabClick('/topics')">板块</van-tabbar-item>
      <van-tabbar-item to="/publish" icon="add-o" @click="onTabClick('/publish')">发布</van-tabbar-item>
      <van-tabbar-item to="/notifications" icon="chat-o" :badge="badge" @click="onTabClick('/notifications')">消息</van-tabbar-item>
      <van-tabbar-item to="/me" icon="user-o" @click="onTabClick('/me')">我的</van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { useNotificationStore } from '@/stores/notification'
import { emitTabRetap } from '@/utils/tabBus'

const route = useRoute()
const userStore = useUserStore()
const notifStore = useNotificationStore()

/** 未读通知数（数据源在 notification store，这里只是只读映射，模板用 badge） */
const unreadCount = computed(() => notifStore.unreadCount)

const showTabbar = computed(() => Boolean(route.meta && route.meta.tabbar))

/**
 * 不缓存的路由组件（按 SFC 文件名匹配）。
 * 详情、编辑、后台这类页面每次进入都应该重新拉数据，
 * 缓存反而会看到上一个帖子的旧内容。
 */
const excludeViews = [
  'PostDetail',
  'TopicDetail',
  'Publish',
  'EditPost',
  'Admin',
  'UserProfile',
  'Login'
]

/**
 * 再次点击当前 Tab：回到列表顶部。
 * 这是主流社区产品的通用规则——从详情返回保留位置，
 * 但用户主动再点一次同一个 Tab，意思就是「我要从头看」。
 */
function onTabClick(path) {
  if (route.path !== path) return
  // 其它 Tab 页面是 window 滚动，这里直接回顶；
  // 首页改成容器滚动了，window 滚不动，由页面自己回顶并重新加载第一页。
  window.scrollTo({ top: 0, behavior: 'smooth' })
  emitTabRetap(path)
}

const badge = computed(() => {
  if (!userStore.isLoggedIn || unreadCount.value <= 0) return ''
  return unreadCount.value > 99 ? '99+' : String(unreadCount.value)
})

// 切换到 TabBar 页面时刷新角标（例如从消息页返回首页）
watch(
  () => route.path,
  () => {
    if (showTabbar.value) notifStore.refresh()
  }
)

// 登录状态变化时同步角标
watch(
  () => userStore.isLoggedIn,
  (loggedIn) => {
    if (!loggedIn) notifStore.clear()
    else notifStore.refresh()
  }
)

onMounted(() => {
  // 只在有 TabBar 的页面拉红点。
  // 详情页/登录页等没有 TabBar，没必要为了一个看不见的角标多打一个请求。
  if (showTabbar.value) notifStore.refresh()
})
</script>

<style>
/* ============================ 全局基础样式 ============================ */

:root {
  --heimu-bg: #f2f3f5;
  --heimu-card-bg: #ffffff;
  --heimu-text: #323233;
  --heimu-text-secondary: #969799;
  --heimu-primary: #1989fa;
  --heimu-border: #ebedf0;

  /* 小黑盒风格的字色层级 */
  --hm-text: #1a1a1a;
  --hm-text-2: #666666;
  --hm-text-3: #999999;
  --hm-text-4: #bbbbbb;
  --hm-line: #f0f1f2;
  --heimu-page-width: 750px;

  /* Capacitor 注入的安全区变量优先，浏览器里退回 env() */
  --safe-top: var(--safe-area-inset-top, env(safe-area-inset-top, 0px));
  --safe-bottom: var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));
}

* {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background: #e9ebee;
  color: var(--heimu-text);
  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans CJK SC',
    'Source Han Sans SC', 'Hiragino Sans GB', 'Microsoft YaHei', Arial, sans-serif;
  font-size: 14px;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
}

#app {
  min-height: 100vh;
}

/* 移动端优先：最大 750px 居中，桌面端两侧留灰 */
.app-shell {
  position: relative;
  width: 100%;
  max-width: var(--heimu-page-width);
  min-height: 100vh;
  margin: 0 auto;
  background: var(--heimu-bg);
  box-shadow: 0 0 16px rgba(0, 0, 0, 0.06);
  /* 这里不能用 overflow-x: hidden。
     按 CSS 规范：当一个轴为 visible、另一个为 hidden/scroll/auto 时，
     visible 会被计算成 auto —— 于是 overflow-y 变成 auto，
     van-list 的 useScrollParent 会把 .app-shell 当成滚动容器。
     但 .app-shell 高度由内容撑开（min-height: 100vh）、永远不产生真实滚动，
     导致 check 里 placeholder.bottom - scroller.bottom 恒为 0，
     每次都被判定成"触底" -> onLoad 被无限调用。
     clip 只裁剪横向溢出，不会影响 overflow-y 的计算。 */
  overflow-x: clip;
}

.app-content {
  min-height: 100vh;
}

/*
 * 有 TabBar 时内容区高度要减去 TabBar 的 placeholder（50px + 安全区）。
 * 否则「内容 100vh + placeholder」会让整页多出 64px 可滚动空白。
 * 首页用 fixed 布局不占文档流，就是靠这条保证整页不滚。
 */
.app-content.has-tabbar {
  min-height: calc(100vh - 50px - var(--safe-bottom));
}

/* 桌面端把 fixed 的 TabBar 限制在 750px 容器内 */
.van-tabbar--fixed {
  left: 50% !important;
  right: auto !important;
  transform: translateX(-50%);
  width: 100%;
  max-width: var(--heimu-page-width);
  border-top: 1px solid var(--heimu-border);
}

/* 桌面端把 fixed 的 NavBar 限制在 750px 容器内 */
.van-nav-bar--fixed {
  top: 0;
  left: 50% !important;
  width: 100%;
  max-width: var(--heimu-page-width);
  transform: translateX(-50%);
  /* 必须盖住状态栏区域，滚动内容才不会从导航栏上方穿出来 */
  z-index: 100;
}

/* Vant 自带的 safe-area-inset-top 依赖 env()，Android WebView 里常是 0；
   改用 Capacitor 注入的 --safe-top。导航栏覆盖状态栏区域，
   内容靠 padding-top 让出，滚动时才不会从导航栏上方穿出来。 */
.van-nav-bar--safe-area-inset-top {
  padding-top: var(--safe-top);
}

/* 同理，底部安全区改由 Capacitor 注入的变量提供 */
.van-safe-area-bottom {
  padding-bottom: var(--safe-bottom) !important;
}

/* 固定在底部的操作栏（如评论输入框）统一走这个类 */
.fixed-bottom-bar {
  position: fixed;
  left: 50%;
  /* 贴住屏幕底部，用 padding-bottom 让出虚拟键/手势条，
     这样底栏背景会盖住安全区，不会漏出后面的内容 */
  bottom: 0;
  transform: translateX(-50%);
  width: 100%;
  max-width: var(--heimu-page-width);
  background: #fff;
  border-top: 1px solid var(--heimu-border);
  z-index: 100;
}

/* 通用页面内边距 */
.page-block {
  padding: 12px;
}

/* 卡片 */
.heimu-card {
  background: var(--heimu-card-bg);
  border-radius: 8px;
  overflow: hidden;
}

/* 单行省略 */
.ellipsis {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* 多行省略 */
.ellipsis-2 {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}

/* 用户头像兜底样式（图片加载失败时露出首字） */
.avatar-box {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  overflow: hidden;
  border-radius: 50%;
  background: linear-gradient(135deg, #c6e2ff, #a0cfff);
  color: #fff;
  font-weight: 600;
  user-select: none;
}

.avatar-box img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 空状态容器 */
.empty-wrap {
  padding: 24px 12px;
  text-align: center;
}

/* 列表加载错误行 */
.list-error {
  padding: 16px;
  text-align: center;
  color: var(--heimu-text-secondary);
  font-size: 13px;
}

.list-error__btn {
  margin-left: 8px;
}

/* 页面底部安全距离 */
.safe-bottom {
  padding-bottom: var(--safe-bottom);
}

/* 文章正文：保留换行，禁止富文本渲染 */
.post-content {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.75;
  font-size: 15px;
  color: #323233;
}

/* 次要文字 */
.text-secondary {
  color: var(--heimu-text-secondary);
}

/* 禁用点击态 */
.is-disabled {
  opacity: 0.6;
  pointer-events: none;
}
</style>
