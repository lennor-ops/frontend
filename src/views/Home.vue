<template>
  <div class="home-page">
    <!-- 顶部品牌栏 -->
    <header class="home-header">
      <div class="home-brand">
        <span class="home-logo">黑盒</span>
        <div class="home-brand-text">
          <h1>游戏社区</h1>
          <p>{{ isLoggedIn ? '看看关注的人都在聊什么' : '发现全站热门游戏话题' }}</p>
        </div>
      </div>

      <div class="home-header-actions">
        <!-- 搜索：只放图标，放在头像左边 -->
        <button type="button" class="home-search-btn" aria-label="搜索" @click="goSearch">
          <van-icon name="search" />
        </button>

        <button v-if="!isLoggedIn" type="button" class="home-login-btn" @click="goLogin">
          登录
        </button>
        <button v-else type="button" class="home-avatar-btn" aria-label="我的主页" @click="goMe">
          <span class="avatar-box home-avatar">
            <span>{{ firstChar(userStore.displayName) }}</span>
            <img
              v-if="userStore.user && userStore.user.avatarUrl && !homeAvatarBroken"
              :src="assetUrl(userStore.user.avatarUrl)"
              alt=""
              @error="homeAvatarBroken = true"
            />
          </span>
        </button>
      </div>
    </header>

    <!-- 未登录提示 -->
    <div v-if="!isLoggedIn" class="home-guest-tip">
      <van-icon name="fire-o" />
      <span>当前未登录，正在展示全站热门内容</span>
      <button type="button" @click="goLogin">去登录</button>
    </div>

    <!-- 列表滚动区：固定高度容器，滚动条只在这里出现（header 下方、TabBar 上方） -->
    <div ref="scrollRef" class="home-scroll" @scroll.passive="rememberScroll">
    <PullRefresh v-model="refreshing" class="home-refresh" @refresh="onRefresh">
      <div class="home-body">
        <!-- 加载失败（列表为空） -->
        <EmptyState
          v-if="showErrorEmpty"
          error
          description="动态加载失败"
          @retry="retry"
        />

        <!-- 空列表 -->
        <EmptyState
          v-else-if="showEmpty"
          :loading="initialLoading"
          :description="isLoggedIn ? '关注一些玩家，动态会出现在这里' : '暂时没有热门内容'"
        />

        <template v-else>
          <van-list
            ref="listRef"
            v-model:loading="loading"
            :finished="finished"
            :finished-text="finishedText"
            :immediate-check="false"
            @load="onLoad"
          >
            <div class="post-list">
              <PostCard v-for="post in posts" :key="post.id" :post="post" />
            </div>
          </van-list>

          <!-- 分页加载失败 -->
          <div v-if="loadError && posts.length" class="list-error">
            <span>加载失败</span>
            <van-button
              class="list-error__btn"
              size="mini"
              plain
              type="primary"
              round
              @click="retry"
            >
              重试
            </van-button>
          </div>

          <!-- 未登录热门列表底部引导 -->
          <div v-if="!isLoggedIn && posts.length" class="home-guest-footer">
            <p>以上为各板块热门内容</p>
            <van-button size="small" round type="primary" plain @click="goLogin">
              登录查看完整动态
            </van-button>
          </div>
        </template>
      </div>
    </PullRefresh>
    </div>
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from 'vue'
import { onPostUpdated } from '@/utils/postBus'
import { onTabRetap } from '@/utils/tabBus'
import { useSmoothScroll } from '@/composables/useSmoothScroll'
import { clientLog } from '@/utils/clientLog'
import { useRouter } from 'vue-router'
import { postApi, topicApi, PAGE_SIZE } from '@/api'
import { useUserStore } from '@/stores/user'
import { firstChar } from '@/utils/format'
import PostCard from '@/components/PostCard.vue'

onBeforeUnmount(() => {
  if (offPostUpdated) offPostUpdated()
  if (offTabRetap) offTabRetap()
})
import PullRefresh from '@/components/PullRefresh.vue'
import EmptyState from '@/components/EmptyState.vue'

const router = useRouter()
const userStore = useUserStore()

const posts = ref([])
const loading = ref(false)
const finished = ref(false)
const refreshing = ref(false)
const initialLoading = ref(false)
const loadError = ref(false)
/** 顶部当前用户头像加载失败时退回首字 */
const homeAvatarBroken = ref(false)

const nextCursor = ref('')
const listRef = ref(null)
/** 列表滚动容器（容器滚动，滚动条才不会贯穿整屏） */
const scrollRef = ref(null)

// 接管滚动：手指位移缩放 + 自定义惯性（原生 fling 的初速度和摩擦都改不了）
useSmoothScroll(scrollRef)

/** 请求序号：快速切换 / 刷新时丢弃过期响应 */
let fetchSeq = 0

const isLoggedIn = computed(() => userStore.isLoggedIn)

const showEmpty = computed(
  () => !initialLoading.value && !loadError.value && posts.value.length === 0 && finished.value
)

const showErrorEmpty = computed(() => loadError.value && posts.value.length === 0)

const finishedText = computed(() => {
  if (!posts.value.length) return ''
  if (!isLoggedIn.value) return ''
  return finished.value ? '暂无更多内容' : ''
})

/* ============================ 数据加载 ============================ */

/**
 * 未登录时的热门降级方案。
 * 后端契约里没有"全站热门"接口，这里取前 3 个板块的热门帖合并排序，
 * 只做单页展示；登录后走 /feed 才是完整的分页信息流。
 */
async function loadHotContent() {
  const topics = await topicApi.getTopics()
  const picked = Array.isArray(topics) ? topics.slice(0, 3) : []
  if (!picked.length) {
    return []
  }

  const results = await Promise.allSettled(
    picked.map((topic) => postApi.getTopicPosts(topic.slug, { sort: 'hot', size: 10 }))
  )

  let successCount = 0
  const merged = []
  const seen = new Set()

  results.forEach((result) => {
    if (result.status !== 'fulfilled') return
    const data = result.value
    const items = data && Array.isArray(data.items) ? data.items : []
    successCount += 1
    items.forEach((item) => {
      if (!item || item.id === undefined || item.id === null) return
      if (seen.has(item.id)) return
      seen.add(item.id)
      merged.push(item)
    })
  })

  if (successCount === 0) {
    throw new Error('热门内容加载失败')
  }

  merged.sort((a, b) => (Number(b.likeCount) || 0) - (Number(a.likeCount) || 0))
  return merged
}

/**
 * 获取一页数据
 * @param {boolean} reset 是否重置列表
 */
async function fetchList(reset = false) {
  const seq = ++fetchSeq
  loadError.value = false
  const isFirstPage = posts.value.length === 0
  if (isFirstPage) initialLoading.value = true
  clientLog('feed.start', {
    reset,
    isFirstPage,
    seq,
    cursor: (nextCursor.value || '').slice(0, 12),
    total: posts.value.length
  })

  try {
    if (!isLoggedIn.value) {
      // 未登录直接走热门降级，避免请求 /feed 触发 401 跳登录
      const items = await loadHotContent()
      if (seq !== fetchSeq) return
      posts.value = items
      nextCursor.value = ''
      finished.value = true
      clientLog('feed.ok', { seq, guest: true, items: items.length, hasMore: false, next: false, finished: true, total: posts.value.length })
    } else {
      const data = await postApi.getFeed({
        cursor: reset ? '' : nextCursor.value,
        size: PAGE_SIZE
      })
      if (seq !== fetchSeq) return
      const items = data && Array.isArray(data.items) ? data.items : []
      posts.value = reset || isFirstPage ? items : posts.value.concat(items)
      nextCursor.value = (data && data.nextCursor) || ''
      // nextCursor 为空时即使 hasMore 为 true 也无法继续翻页，直接结束
      finished.value = !(data && data.hasMore) || !nextCursor.value
      clientLog('feed.ok', {
        seq,
        items: items.length,
        hasMore: Boolean(data && data.hasMore),
        next: Boolean(nextCursor.value),
        finished: finished.value,
        total: posts.value.length
      })
    }
  } catch (e) {
    if (seq !== fetchSeq) return
    loadError.value = true
    clientLog('feed.fail', {
      seq,
      status: (e && (e.status || (e.response && e.response.status))) || 0,
      message: (e && e.message) || '',
      total: posts.value.length
    })
    // 停止 van-list 自动重试，等用户点击重试
    finished.value = true
  } finally {
    if (seq === fetchSeq) {
      loading.value = false
      initialLoading.value = false
      refreshing.value = false
    }
  }
}

let loadingMore = false

/**
 * van-list 触底加载。
 *
 * 不能用 loading.value 判断"是否正在加载"：
 * van-list 在 emit('load') 之前就已经把 loading 设成 true 了
 * （源码顺序：loading.value = true -> emit('update:loading') -> emit('load')），
 * 所以 if (loading.value) return 永远成立，第二页永远加载不出来。
 * 必须用独立标志位做并发锁。
 */
async function onLoad() {
  // console.log('onLoad', { posts: posts.value.length, finished: finished.value, loadingMore })
  if (finished.value) {
    clientLog('onload.skip', { reason: 'finished', total: posts.value.length })
    loading.value = false
    return
  }
  if (loadingMore) {
    clientLog('onload.skip', { reason: 'loadingMore', total: posts.value.length })
    return
  }
  loadingMore = true
  try {
    await fetchList(false)
  } finally {
    loadingMore = false
  }
}

/**
 * 重新加载第一页，只保留一页数据（20 条）。
 *
 * 与下拉刷新的区别：不显示下拉动画、不需要手势；
 * 用于「再点一次首页 Tab」这种明确的「给我看最新的」语义。
 */
async function reloadFirstPage() {
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  loadError.value = false
  initialLoading.value = true
  loading.value = true
  await fetchList(true)
  await nextTick()
  listRef.value?.check?.()
}

/**
 * 记录容器滚动位置：滚动时实时写，而不是在 onDeactivated 里读。
 *
 * 为什么不能用 onDeactivated：keep-alive 会先把 DOM 移进隐藏容器，
 * 之后才触发 deactivated 钩子——那时 scrollTop 已经是 0，
 * 存下来就是 0，表现为「从详情返回后回到顶部」。
 *
 * 为什么还需要 onActivated：路由的 scrollBehavior 只管 window.scrollTo，
 * 碰不到内部容器的 scrollTop，只能由组件自己在激活时恢复。
 */
function rememberScroll() {
  if (scrollRef.value) savedScrollTop = scrollRef.value.scrollTop
}

onActivated(() => {
  nextTick(() => {
    if (scrollRef.value) scrollRef.value.scrollTop = savedScrollTop
  })
})

/** 下拉刷新：重置全部状态后重新拉第一页 */
async function onRefresh() {
  // 列表清空期间也要标记加载中，否则空列表会被 van-list 判定成"触底"
  loading.value = true
  refreshing.value = true
  loadError.value = false
  finished.value = false
  nextCursor.value = ''
  posts.value = []
  initialLoading.value = true
  await fetchList(true)
  await nextTick()
  listRef.value?.check?.()
}

/** 重新加载（用于错误重试） */
function retry() {
  loadError.value = false
  finished.value = false
  nextCursor.value = ''
  posts.value = []
  loading.value = true
  fetchList(true)
}

/* ============================ 导航 ============================ */

function goSearch() {
  router.push('/search')
}

function goLogin() {
  router.push({ path: '/login', query: { redirect: '/' } })
}

function goMe() {
  router.push('/me')
}

let offPostUpdated = null
let offTabRetap = null
/** 容器滚动的保存位置（keep-alive 移出 DOM 时 scrollTop 会归零） */
let savedScrollTop = 0

/**
 * 登录态切换时首页的数据源会变：
 * 未登录走「热门」，登录后走「关注流」。
 *
 * 之前没有监听这个变化，而首页又被 keep-alive 缓存，导致：
 * 1. 登录后列表还是游客的热门数据；
 * 2. finished 仍停留在未登录时置的 true，触底直接 return，
 *    于是「明明还有内容却显示暂无更多」。
 *
 * 所以这里要清空列表、重置分页、回到顶部并重新拉第一页。
 */
watch(
  () => userStore.isLoggedIn,
  () => {
    posts.value = []
    nextCursor.value = ''
    finished.value = false
    loading.value = true
    initialLoading.value = true
    if (scrollRef.value) scrollRef.value.scrollTop = 0
    fetchList(true)
  }
)

onMounted(async () => {
  // 详情页点赞/评论后，就地更新对应卡片，不重新拉列表
  offPostUpdated = onPostUpdated((patch) => {
    const target = posts.value.find((item) => String(item.id) === String(patch.id))
    if (target) Object.assign(target, patch)
  })

  // 再点一次首页 Tab：回到顶部并重新加载第一页（只保留一页数据）
  offTabRetap = onTabRetap(({ path }) => {
    if (path !== '/') return
    if (scrollRef.value) scrollRef.value.scrollTop = 0
    reloadFirstPage()
  })

  // 首屏加载期间必须标记 loading：否则此时列表是空的，
  // van-list 任何一次 check 都会判定"触底"，从而误触发 onLoad
  loading.value = true
  await fetchList(true)
  await nextTick()
  // 交给 van-list 判断：内容不够一屏它会自己再要一页
  listRef.value?.check?.()
})
</script>

<style scoped>
.home-page {
  /**
   * 固定高度 + 容器内滚动。
   *
   * 原来是 window 滚动，滚动条是视口级的，从屏幕最顶一直画到最底（穿过 header
   * 和 TabBar）。改成 fixed 容器后，滚动条只在列表区：header 下方、TabBar 上方。
   * bottom 让出 TabBar（50 + 安全区），与 App.vue 的 placeholder 保持一致。
   */
  position: fixed;
  top: 0;
  bottom: calc(50px + var(--safe-bottom));
  left: 50%;
  transform: translateX(-50%);
  width: 100%;
  max-width: var(--heimu-page-width);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.home-scroll {
  flex: 1;
  min-height: 0;
  padding-bottom: 8px;
  overflow-y: auto;
  overflow-x: hidden;
  /* 滚到边界时不把事件传给外层 */
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}

/*
 * 自定义滚动条。
 *
 * Android WebView 的原生（overlay）滚动条只画在根滚动容器上：
 * window 滚动时它从屏幕最顶画到最底，容器滚动时内部 div 干脆不画。
 * 要让滚动条「只在列表区显示」，只能自己画一条。
 *
 * 注意：自定义后滚动条常驻并占 4px 宽度（不是滚动时才闪现），
 * 这是 WebView 里唯一能稳定看到它的方式。
 */
.home-scroll::-webkit-scrollbar {
  width: 4px;
}

.home-scroll::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.18);
  border-radius: 2px;
}

.home-scroll::-webkit-scrollbar-thumb:active {
  background: rgba(0, 0, 0, 0.32);
}

.home-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.home-header {
  /* 现在 header 在滚动容器外面，不需要 sticky */
  position: relative;
  flex: none;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: calc(14px + var(--safe-top)) 14px 10px;
  background: #fff;
}

.home-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.home-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 12px;
  background: linear-gradient(135deg, #1989fa, #39c5bb);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  flex: none;
}

.home-brand-text h1 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: #323233;
}

.home-brand-text p {
  margin: 2px 0 0;
  font-size: 11px;
  color: #969799;
}

.home-login-btn {
  flex: none;
  padding: 5px 16px;
  border: 1px solid #1989fa;
  border-radius: 999px;
  background: #fff;
  color: #1989fa;
  font-size: 13px;
  cursor: pointer;
}

.home-avatar-btn {
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.home-avatar {
  width: 34px;
  height: 34px;
  font-size: 14px;
}

/* header 右侧：搜索 + 登录/头像 */
.home-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.home-search-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #323233;
  /* 放大镜放大到 22px，和 34px 的圆形按钮比例协调 */
  font-size: 22px;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.home-search-btn:active {
  background: rgba(0, 0, 0, 0.05);
}

.home-guest-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 12px 4px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #fff7e8;
  color: #ed6a0c;
  font-size: 12px;
}

.home-guest-tip span {
  flex: 1;
  min-width: 0;
}

.home-guest-tip button {
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: #1989fa;
  font-size: 12px;
  cursor: pointer;
}

.home-refresh {
  /* 撑满滚动容器，空白处也能下拉刷新 */
  min-height: 100%;
}

.home-body {
  padding: 10px 12px;
}

.post-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.home-guest-footer {
  padding: 18px 0 10px;
  text-align: center;
}

.home-guest-footer p {
  margin: 0 0 10px;
  font-size: 12px;
  color: #969799;
}
</style>
