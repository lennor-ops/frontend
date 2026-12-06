<template>
  <div class="app-shell">
    <!-- 页面内容 -->
    <div class="app-content">
      <router-view />
    </div>

    <!-- 底部 TabBar：仅在 meta.tabbar 为 true 的页面显示 -->
    <van-tabbar v-if="showTabbar" route fixed placeholder safe-area-inset-bottom>
      <van-tabbar-item to="/" icon="home-o">首页</van-tabbar-item>
      <van-tabbar-item to="/topics" icon="apps-o">板块</van-tabbar-item>
      <van-tabbar-item to="/publish" icon="add-o">发布</van-tabbar-item>
      <van-tabbar-item to="/notifications" icon="chat-o" :badge="badge">消息</van-tabbar-item>
      <van-tabbar-item to="/me" icon="user-o">我的</van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { notificationApi } from '@/api'

const route = useRoute()
const userStore = useUserStore()

/** 未读通知数，用于 TabBar 角标 */
const unreadCount = ref(0)

const showTabbar = computed(() => Boolean(route.meta && route.meta.tabbar))

const badge = computed(() => {
  if (!userStore.isLoggedIn || unreadCount.value <= 0) return ''
  return unreadCount.value > 99 ? '99+' : String(unreadCount.value)
})

/** 请求序号：标记已读后可能并发请求，丢弃旧响应避免角标回退 */
let unreadSeq = 0

/** 拉取未读通知数，失败时静默（不打断页面） */
async function refreshUnread() {
  if (!userStore.isLoggedIn) {
    unreadCount.value = 0
    return
  }
  const seq = ++unreadSeq
  try {
    // allowGuest:true —— 红点属于辅助信息，取不到时只清登录态，不把正在浏览的人踢到登录页
    // silent:true     —— 失败也不弹 toast，避免打断阅读
    const data = await notificationApi.getUnreadCount({ silent: true })
    if (seq !== unreadSeq) return
    unreadCount.value = Number(data && data.count) || 0
  } catch (e) {
    // 通知数属于辅助信息，失败不提示，也保留当前值
  }
}

/** 通知页标记已读后，通过自定义事件通知这里清掉角标 */
function handleUnreadRefresh() {
  /**
   * 只本地清零，不再查一次接口。
   *
   * 原因：通知页的 markAllRead 已经把这个用户所有未读都标记了
   * （`id <= 最新一条`），再查 COUNT(*) 结果必然是 0，纯属浪费。
   *
   * 万一标记的瞬间正好有新通知进来，角标会暂时显示 0；
   * 下次切换 Tab 页时 watch(route.path) 会重新拉取，自动纠正。
   */
  unreadCount.value = 0
}

// 切换到 TabBar 页面时刷新角标（例如从消息页返回首页）
watch(
  () => route.path,
  () => {
    if (showTabbar.value) refreshUnread()
  }
)

// 登录状态变化时同步角标
watch(
  () => userStore.isLoggedIn,
  (loggedIn) => {
    if (!loggedIn) unreadCount.value = 0
    else refreshUnread()
  }
)

onMounted(() => {
  window.addEventListener('heimu:unread-refresh', handleUnreadRefresh)
  // 只在有 TabBar 的页面拉红点。
  // 详情页/登录页等没有 TabBar，没必要为了一个看不见的角标多打一个请求。
  if (showTabbar.value) refreshUnread()
})

onUnmounted(() => {
  window.removeEventListener('heimu:unread-refresh', handleUnreadRefresh)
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
  --heimu-page-width: 750px;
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
  font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, 'PingFang SC',
    'Hiragino Sans GB', 'Microsoft YaHei', Arial, sans-serif;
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
  left: 50% !important;
  width: 100%;
  max-width: var(--heimu-page-width);
  transform: translateX(-50%);
}

/* 固定在底部的操作栏（如评论输入框）统一走这个类 */
.fixed-bottom-bar {
  position: fixed;
  left: 50%;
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
  padding-bottom: env(safe-area-inset-bottom);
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
