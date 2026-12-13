<template>
  <div class="notifications-page">
    <header class="notify-header">
      <div class="notify-header__text">
        <h1>消息</h1>
      </div>
    </header>

    <!-- 滚动区：固定高度容器，滚动条只在这里出现（header 下、TabBar 上） -->
    <div ref="scrollRef" class="notify-scroll" @scroll.passive="rememberScroll">
    <PullRefresh v-model="refreshing" @refresh="onRefresh">
      <div class="notify-body">
        <EmptyState
          v-if="error && !list.length"
          error
          description="消息加载失败"
          @retry="retry"
        />
        <EmptyState
          v-else-if="showEmpty"
          :loading="initialLoading"
          description="暂时没有新消息"
        />
        <template v-else>
          <van-list
            ref="listRef"
            v-model:loading="loading"
            :finished="finished"
            :finished-text="list.length ? '暂无更多内容' : ''"
            :immediate-check="false"
            @load="onLoad"
          >
            <div class="notify-list">
              <div
                v-for="item in list"
                :key="item.id"
                class="notify-item"
                :class="{ 'is-unread': !item.isRead }"
                @click="openNotification(item)"
              >
                <span class="avatar-box notify-avatar">
                  <span>{{ firstChar(item.actorNickname) }}</span>
                  <img
                    v-if="item.actorAvatar && !brokenAvatars[item.id]"
                    :src="assetUrl(item.actorAvatar)"
                    alt=""
                    loading="lazy"
                    @error="brokenAvatars[item.id] = true"
                  />
                </span>

                <div class="notify-main">
                  <div class="notify-line">
                    <span class="notify-action">{{ notificationText(item) }}</span>
                    <span class="notify-time">{{ formatTime(item.createdAt) }}</span>
                  </div>
                </div>

                <span v-if="!item.isRead" class="notify-dot" aria-label="未读" />
              </div>
            </div>
          </van-list>

          <div v-if="error && list.length" class="list-error">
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
  reactive,
  ref,
  watch
} from 'vue'
import { useRouter } from 'vue-router'
import { notificationApi, PAGE_SIZE } from '@/api'
import { firstChar, formatTime } from '@/utils/format'
import { useNotificationStore } from '@/stores/notification'
import { useUserStore } from '@/stores/user'
import { onTabRetap } from '@/utils/tabBus'
import { useSmoothScroll } from '@/composables/useSmoothScroll'
import PullRefresh from '@/components/PullRefresh.vue'
import EmptyState from '@/components/EmptyState.vue'

const router = useRouter()
const notifStore = useNotificationStore()
const userStore = useUserStore()

const list = ref([])
const loading = ref(false)
const finished = ref(false)
const refreshing = ref(false)
const initialLoading = ref(false)
const error = ref(false)
const nextCursor = ref('')
const listRef = ref(null)
/** 列表滚动容器（容器滚动，滚动条才不会贯穿整屏） */
const scrollRef = ref(null)

// 接管滚动：手指位移缩放 + 自定义惯性（原生 fling 的初速度和摩擦都改不了）
useSmoothScroll(scrollRef)

const brokenAvatars = reactive({})

/** 请求序号：下拉刷新时丢弃过期响应 */
let fetchSeq = 0
/** 本次进入页面是否已经标记过已读 */
let readMarked = false
let offTabRetap = null
/** 容器滚动位置（keep-alive 移出 DOM 时 scrollTop 会归零） */
let savedScrollTop = 0

const showEmpty = computed(
  () => !initialLoading.value && !error.value && list.value.length === 0 && finished.value
)

/* ============================ 文案映射 ============================ */

/**
 * 通知类型（与后端 NotificationItem.type 严格对齐）：
 * 1赞帖子 2赞评论 3评论帖子 4回复评论 5关注 6系统 7审核结果 8举报结果
 *
 * 后端已经把完整文案写进了 content（"张三 赞了你的帖子《xxx》"），
 * 所以这里优先直接展示 content——两边各写一套文案，迟早会不一致。
 */
function notificationText(item) {
  if (!item) return ''
  if (item.content) return item.content
  const name = item.actorNickname || '有人'
  switch (Number(item.type)) {
    case 1:
      return `${name} 赞了你的帖子`
    case 2:
      return `${name} 赞了你的评论`
    case 3:
      return `${name} 评论了你的帖子`
    case 4:
      return `${name} 回复了你的评论`
    case 5:
      return `${name} 关注了你`
    case 6:
      return '系统通知'
    case 7:
      return '你的内容审核有结果了'
    case 8:
      return '你的举报有结果了'
    default:
      return `${name} 与你有新的互动`
  }
}

/* ============================ 数据加载 ============================ */

/**
 * 标记已读：列表按时间倒序，取第一条（最新）的 id 作为 upToId。
 * 这里不比较 id 大小，兼容后端使用字符串 / UUID 主键的情况。
 * @param {Array} items
 */
async function markAllRead(items) {
  if (readMarked || !Array.isArray(items) || !items.length) return

  const first = items[0]
  if (!first || first.id === undefined || first.id === null || first.id === '') return

  readMarked = true
  const upToId = first.id

  try {
    await notificationApi.markRead(upToId)

    /**
     * 【刻意不修改 item.isRead】
     *
     * 数据库已经标记为已读（语义上"你看过了"），但界面上保留红点，
     * 让用户能看清"哪几条是这次新来的"。
     * 下次进入页面时后端返回 isRead=true，红点才会消失。
     *
     * 如果在这里改成 item.isRead = true，红点会在进页面的瞬间全部消失，
     * 用户根本来不及分辨哪些是新通知。
     */

    // 直接改 store，App.vue 的 TabBar 角标会自动跟着变
    notifStore.clear()
  } catch (e) {
    readMarked = false
  }
}

async function fetchList(reset = false) {
  const seq = ++fetchSeq
  error.value = false
  const firstPage = list.value.length === 0
  if (firstPage) initialLoading.value = true

  try {
    const data = await notificationApi.getList({
      cursor: reset ? '' : nextCursor.value,
      size: PAGE_SIZE
    })
    if (seq !== fetchSeq) return
    const items = data && Array.isArray(data.items) ? data.items : []
    list.value = reset || firstPage ? items : list.value.concat(items)
    nextCursor.value = (data && data.nextCursor) || ''
    finished.value = !(data && data.hasMore) || !nextCursor.value

    // 进入页面 / 下拉刷新后的第一页，自动标记已读
    if (reset) {
      markAllRead(items)
    }
  } catch (e) {
    if (seq !== fetchSeq) return
    error.value = true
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
  if (finished.value) {
    loading.value = false
    return
  }
  if (loadingMore) return
  loadingMore = true
  try {
    await fetchList(false)
  } finally {
    loadingMore = false
  }
}

async function onRefresh() {
  // 列表清空期间也要标记加载中，否则空列表会被 van-list 判定成"触底"
  loading.value = true
  readMarked = false
  refreshing.value = true
  list.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  initialLoading.value = true
  await fetchList(true)
  await nextTick()
  listRef.value?.check?.()
}

function retry() {
  list.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  loading.value = true
  fetchList(true)
}

/* ============================ 导航 ============================ */

function openNotification(item) {
  if (!item) return
  if (item.postId !== undefined && item.postId !== null && item.postId !== '') {
    router.push(`/post/${item.postId}`)
    return
  }
  if (item.actorId !== undefined && item.actorId !== null && item.actorId !== '') {
    router.push(`/user/${item.actorId}`)
  }
}

onMounted(() => {
  loading.value = true
  fetchList(true)

  // 再点一次「消息」Tab：回到顶部并重载第一页
  offTabRetap = onTabRetap(({ path }) => {
    if (path !== '/notifications') return
    if (scrollRef.value) scrollRef.value.scrollTop = 0
    reloadFirstPage()
  })
})

onBeforeUnmount(() => {
  if (offTabRetap) offTabRetap()
})

/**
 * 重新加载第一页，只保留一页数据（20 条）。
 */
async function reloadFirstPage() {
  list.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  readMarked = false
  initialLoading.value = true
  loading.value = true
  await fetchList(true)
  await nextTick()
  listRef.value?.check?.()
}

/** 滚动时实时记录位置（onDeactivated 里读已经是 0，见 Home.vue 的说明） */
function rememberScroll() {
  if (scrollRef.value) savedScrollTop = scrollRef.value.scrollTop
}

onActivated(() => {
  nextTick(() => {
    if (scrollRef.value) scrollRef.value.scrollTop = savedScrollTop
  })
})

/**
 * 登录态变化时清空并重拉。
 *
 * 「消息」被 keep-alive 缓存且按用户隔离：A 退出、B 登录后如果不清，
 * 列表里会直接显示 A 的通知（数据串号），已读状态也会跟着错。
 */
watch(
  () => userStore.isLoggedIn,
  (loggedIn) => {
    list.value = []
    nextCursor.value = ''
    finished.value = false
    error.value = false
    readMarked = false
    Object.keys(brokenAvatars).forEach((key) => delete brokenAvatars[key])

    if (!loggedIn) {
      loading.value = false
      initialLoading.value = false
      refreshing.value = false
      return
    }

    loading.value = true
    initialLoading.value = true
    fetchList(true).then(() => {
      nextTick(() => listRef.value?.check?.())
    })
  }
)
</script>

<style scoped>
.notifications-page {
  /** 固定高度 + 容器内滚动：滚动条只在 header 下、TabBar 上 */
  position: fixed;
  top: 0;
  bottom: calc(50px + var(--safe-bottom));
  left: 0;
  right: 0;
  width: 100%;
  max-width: var(--heimu-page-width);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--heimu-bg);
}

.notify-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}
.notify-scroll::-webkit-scrollbar {
  width: 4px;
}

.notify-scroll::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.18);
  border-radius: 2px;
}

.notify-scroll::-webkit-scrollbar-thumb:active {
  background: rgba(0, 0, 0, 0.32);
}

.notify-scroll::-webkit-scrollbar-track {
  background: transparent;
}


.notify-header {
  /* header 现在在滚动容器外面，不需要 sticky */
  position: relative;
  flex: none;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: calc(18px + var(--safe-top)) 16px 14px;
  background: #fff;
}

.notify-header h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #323233;
}

.notify-header p {
  margin: 4px 0 0;
  font-size: 12px;
  color: #969799;
}

.notify-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 7px;
  border-radius: 12px;
  background: #ee0a24;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.notify-body {
  /* 撑满滚动容器，空白处也能下拉刷新 */
  min-height: 100%;
  padding: 10px 12px;
}

.notify-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.notify-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  background: #fff;
  cursor: pointer;
}

.notify-item:active {
  background: #f7f8fa;
}

.notify-item.is-unread {
  background: #f0f8ff;
}

.notify-avatar {
  width: 38px;
  height: 38px;
  font-size: 15px;
}

.notify-main {
  flex: 1;
  min-width: 0;
}

.notify-line {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.notify-action {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  line-height: 1.5;
  color: #323233;
  word-break: break-word;
}

.notify-time {
  flex: none;
  font-size: 11px;
  color: #c8c9cc;
}

.notify-content {
  margin: 5px 0 0;
  padding: 6px 8px;
  border-radius: 6px;
  background: #f7f8fa;
  font-size: 12px;
  line-height: 1.5;
  color: #969799;
  word-break: break-word;
}

.notify-dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 6px;
  border-radius: 50%;
  background: #ee0a24;
}
</style>
