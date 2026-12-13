
<template>
  <div class="me-page">
    <header class="me-header">
      <div>
        <h1>我的</h1>
        <p class="me-header__sub">管理资料与内容</p>
      </div>
    </header>

    <!-- 滚动区：固定高度容器，滚动条只在这里出现（header 下、TabBar 上） -->
    <div ref="scrollRef" class="me-scroll" @scroll.passive="rememberScroll">
    <!-- 资料卡 -->
    <section class="me-profile">
      <div class="me-profile__main">
        <span class="avatar-box me-avatar">
          <span>{{ firstChar(displayUser.nickname || displayUser.username) }}</span>
          <img
            v-if="displayUser.avatarUrl && !avatarBroken"
            :src="assetUrl(displayUser.avatarUrl)"
            alt=""
            @error="avatarBroken = true"
          />
        </span>

        <div class="me-profile__info">
          <h2 class="ellipsis">
            {{ displayUser.nickname || displayUser.username || '未登录' }}
          </h2>
          <p class="me-username">@{{ displayUser.username || 'unknown' }}</p>
          <p class="me-bio ellipsis-2">
            {{ displayUser.bio || '还没有填写个人简介' }}
          </p>
        </div>

        <van-button size="small" round plain type="primary" @click="openEdit">
          编辑
        </van-button>
      </div>

      <div class="me-stats">
        <div class="me-stat">
          <strong>{{ formatCount(displayUser.postCount) }}</strong>
          <span>帖子</span>
        </div>
        <div class="me-stat">
          <strong>{{ formatCount(displayUser.followingCount) }}</strong>
          <span>关注</span>
        </div>
        <div class="me-stat">
          <strong>{{ formatCount(displayUser.followerCount) }}</strong>
          <span>粉丝</span>
        </div>
      </div>
    </section>

    <!-- 账号操作：放在内容 Tab 上方 -->
    <van-cell-group inset class="me-menu">
      <van-cell
        v-if="isAdmin"
        title="审核后台"
        icon="manager-o"
        is-link
        @click="goAdmin"
      />
      <van-cell
        title="退出登录"
        icon="setting-o"
        @click="confirmLogout"
      />
    </van-cell-group>

    <!-- 内容 Tab -->
    <van-tabs
      v-model:active="activeTab"
      class="me-tabs"
      sticky
      :offset-top="0"
      @change="onTabChange"
    >
      <van-tab title="我的帖子" />
      <van-tab title="赞过" />
      <van-tab title="收藏" />
    </van-tabs>

    <PullRefresh v-model="refreshing" @refresh="onRefresh">
      <div class="me-list">
        <EmptyState
          v-if="error && !posts.length"
          error
          description="内容加载失败"
          @retry="retry"
        />

        <EmptyState
          v-else-if="showEmpty"
          :loading="initialLoading"
          :description="emptyText"
        />

        <template v-else>
          <van-list
            ref="listRef"
            v-model:loading="loading"
            :finished="finished"
            :finished-text="posts.length ? '暂无更多内容' : ''"
            :immediate-check="false"
            @load="onLoad"
          >
            <div class="post-list">
              <PostCard
                v-for="item in posts"
                :key="item.id"
                :post="item"
              />
            </div>
          </van-list>

          <div v-if="error && posts.length" class="list-error">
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

    <!-- 编辑资料弹层 -->
    <van-popup v-model:show="showEdit" position="bottom" round>
      <div class="edit-panel">
        <h3 class="edit-panel__title">编辑资料</h3>

        <van-cell-group inset>
          <van-field
            v-model="editForm.nickname"
            label="昵称"
            placeholder="请输入昵称"
            maxlength="20"
            show-word-limit
          />

          <van-field
            v-model="editForm.avatarUrl"
            label="头像"
            placeholder="头像图片链接（选填）"
          />

          <van-field
            v-model="editForm.bio"
            label="简介"
            type="textarea"
            rows="3"
            autosize
            maxlength="100"
            show-word-limit
            placeholder="介绍一下自己吧"
          />
        </van-cell-group>

        <div class="edit-panel__actions">
          <van-button
            block
            round
            type="primary"
            :loading="saving"
            @click="saveProfile"
          >
            保存
          </van-button>
        </div>
      </div>
    </van-popup>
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
import { showConfirmDialog, showToast } from 'vant'
import { adminApi, authApi, userApi, PAGE_SIZE } from '@/api'
import { useUserStore } from '@/stores/user'
import { firstChar, formatCount } from '@/utils/format'
import { onPostUpdated } from '@/utils/postBus'
import { onTabRetap } from '@/utils/tabBus'
import { useSmoothScroll } from '@/composables/useSmoothScroll'
import PostCard from '@/components/PostCard.vue'
import PullRefresh from '@/components/PullRefresh.vue'
import EmptyState from '@/components/EmptyState.vue'

const router = useRouter()
const userStore = useUserStore()

/** 完整资料，初始用登录时缓存的用户信息兜底 */
const profile = ref(userStore.user ? { ...userStore.user } : null)
const avatarBroken = ref(false)
const saving = ref(false)
const showEdit = ref(false)

const isAdmin = ref(localStorage.getItem('heimu_is_admin') === '1')
let adminProbed = localStorage.getItem('heimu_is_admin') !== null

const activeTab = ref(0)

const posts = ref([])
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

/** 请求序号：切换 Tab / 下拉刷新时丢弃过期响应 */
let fetchSeq = 0

/** 帖子计数变更的退订函数（详情页点赞/评论后回写卡片） */
let offPostUpdated = null
let offTabRetap = null
/** 容器滚动位置（keep-alive 移出 DOM 时 scrollTop 会归零） */
let savedScrollTop = 0

const editForm = reactive({
  nickname: '',
  avatarUrl: '',
  bio: ''
})

const displayUser = computed(() => profile.value || userStore.user || {})

const emptyText = computed(() => {
  if (activeTab.value === 1) return '你还没有赞过帖子'
  if (activeTab.value === 2) return '你还没有收藏帖子'
  return '你还没有发布过帖子'
})

const showEmpty = computed(
  () =>
    !initialLoading.value &&
    !error.value &&
    posts.value.length === 0 &&
    finished.value
)

/* ============================ 资料 ============================ */

async function loadProfile() {
  const id = userStore.userId
  if (id === null || id === undefined) return

  try {
    const data = await userApi.getUser(id)
    if (data) {
      profile.value = data
      // 同步到本地缓存，刷新后昵称头像不闪变
      userStore.setUser({ ...(userStore.user || {}), ...data })
    }
  } catch (e) {
    // 资料加载失败时继续用缓存展示
  }
}

function openEdit() {
  editForm.nickname = displayUser.value.nickname || ''
  editForm.avatarUrl = displayUser.value.avatarUrl || ''
  editForm.bio = displayUser.value.bio || ''
  showEdit.value = true
}

async function saveProfile() {
  if (saving.value) return

  const nickname = editForm.nickname.trim()
  if (!nickname) {
    showToast('昵称不能为空')
    return
  }

  saving.value = true

  try {
    const payload = {
      nickname,
      avatarUrl: editForm.avatarUrl.trim(),
      bio: editForm.bio.trim()
    }

    const data = await userApi.updateMe(payload)

    if (data) {
      profile.value = data
      userStore.setUser({ ...(userStore.user || {}), ...data })
    } else {
      profile.value = { ...displayUser.value, ...payload }
      userStore.setUser({ ...(userStore.user || {}), ...payload })
    }

    avatarBroken.value = false
    showEdit.value = false
    showToast('资料已更新')
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    saving.value = false
  }
}

/* ============================ 管理员探测 ============================ */

/**
 * 后端用户对象没有 isAdmin 字段，这里对审核接口做一次静默探测：
 * 成功则视为管理员，403 则不是。结果缓存在 localStorage。
 */
async function probeAdmin() {
  if (adminProbed || !userStore.isLoggedIn) return

  adminProbed = true

  try {
    await adminApi.getAudits({ status: 2, size: 1 }, { silent: true })
    isAdmin.value = true
    localStorage.setItem('heimu_is_admin', '1')
  } catch (e) {
    isAdmin.value = false
    localStorage.setItem('heimu_is_admin', '0')
  }
}

/* ============================ 列表 ============================ */

function getFetcher() {
  if (activeTab.value === 1) {
    return (params) => userApi.getMyLikes(params)
  }

  if (activeTab.value === 2) {
    return (params) => userApi.getMyCollections(params)
  }

  return (params) => userApi.getUserPosts(userStore.userId, params)
}

async function fetchList(reset = false) {
  if (activeTab.value === 0 && userStore.userId === null) {
    error.value = true
    finished.value = true
    loading.value = false
    initialLoading.value = false
    refreshing.value = false
    return
  }

  // 记录发起请求时的 tab，响应回来时如果 tab 已切换则丢弃
  const tab = activeTab.value
  const seq = ++fetchSeq

  error.value = false

  const firstPage = posts.value.length === 0
  if (firstPage) initialLoading.value = true

  try {
    const fetcher = getFetcher()

    const data = await fetcher({
      cursor: reset ? '' : nextCursor.value,
      size: PAGE_SIZE
    })

    if (seq !== fetchSeq || tab !== activeTab.value) return

    const items = data && Array.isArray(data.items) ? data.items : []

    posts.value = reset || firstPage
      ? items
      : posts.value.concat(items)

    nextCursor.value = (data && data.nextCursor) || ''
    finished.value = !(data && data.hasMore) || !nextCursor.value
  } catch (e) {
    if (seq !== fetchSeq || tab !== activeTab.value) return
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
  refreshing.value = true
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  initialLoading.value = true

  await fetchList(true)

  await nextTick()
  listRef.value?.check?.()
}

function retry() {
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  loading.value = true
  fetchList(true)
}

/**
 * 重新加载第一页，只保留一页数据（20 条）。
 * 保持当前 Tab 不变——用户的意思是「刷新」，不是「回到我的帖子」。
 */
async function reloadFirstPage() {
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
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

function onTabChange() {
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  initialLoading.value = true
  loading.value = true
  fetchList(true)
}

/* ============================ 导航 / 退出 ============================ */

function goAdmin() {
  router.push('/admin')
}

async function confirmLogout() {
  try {
    await showConfirmDialog({
      title: '退出登录',
      message: '确定要退出当前账号吗？',
      confirmButtonText: '退出'
    })
  } catch (e) {
    return
  }

  try {
    await authApi.logout()
  } catch (e) {
    // 即使服务端退出失败，本地也要清理登录态
  }

  userStore.logout()
  showToast('已退出登录')
  router.replace('/login')
}

onMounted(() => {
  // 详情页点赞 / 收藏 / 评论后，就地更新对应卡片，不重新拉列表
  offPostUpdated = onPostUpdated((patch) => {
    const target = posts.value.find((item) => String(item.id) === String(patch.id))
    if (target) Object.assign(target, patch)
  })

  // 再点一次「我的」Tab：回到顶部并重载当前 Tab 的第一页
  offTabRetap = onTabRetap(({ path }) => {
    if (path !== '/me') return
    if (scrollRef.value) scrollRef.value.scrollTop = 0
    reloadFirstPage()
  })

  if (!userStore.isLoggedIn) return

  loading.value = true
  loadProfile()
  fetchList(true)
  probeAdmin()
})

onBeforeUnmount(() => {
  if (offPostUpdated) offPostUpdated()
  if (offTabRetap) offTabRetap()
})

/**
 * 登录态变化时重置整页状态。
 *
 * 「我的」被 keep-alive 缓存：退出登录 / 换个账号登录后组件不会重新挂载，
 * onMounted 不再执行。不重置的话，列表、资料、Tab 都停在上一个账号的数据上
 * （数据串号），finished 也可能停在 true，表现为「刚进页面就暂无更多」。
 */
watch(
  () => userStore.isLoggedIn,
  (loggedIn) => {
    profile.value = loggedIn && userStore.user ? { ...userStore.user } : null
    activeTab.value = 0
    posts.value = []
    nextCursor.value = ''
    finished.value = false
    error.value = false
    isAdmin.value = false
    // 退出登录后要允许重新探测管理员身份（login 时 localStorage 已被清）
    adminProbed = false

    if (!loggedIn) {
      loading.value = false
      initialLoading.value = false
      refreshing.value = false
      return
    }

    loading.value = true
    initialLoading.value = true
    loadProfile()
    fetchList(true)
    probeAdmin()
  }
)
</script>

<style scoped>
.me-page {
  /**
   * 固定高度 + 容器内滚动：滚动条只出现在 header 下、TabBar 上，
   * 不再像 window 滚动那样贯穿整屏。
   * 用 left/right + margin auto 居中而不是 transform，
   * 避免 transform 成为 fixed 弹层（编辑资料）的包含块。
   */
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

.me-scroll {
  flex: 1;
  min-height: 0;
  padding-bottom: 20px;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}
.me-scroll::-webkit-scrollbar {
  width: 4px;
}

.me-scroll::-webkit-scrollbar-thumb {
  background: rgba(0, 0, 0, 0.18);
  border-radius: 2px;
}

.me-scroll::-webkit-scrollbar-thumb:active {
  background: rgba(0, 0, 0, 0.32);
}

.me-scroll::-webkit-scrollbar-track {
  background: transparent;
}


.me-header {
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

.me-header h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #323233;
}

.me-header__sub {
  margin: 3px 0 0;
  font-size: 11px;
  color: #969799;
}

.me-profile {
  padding: 0 16px 16px;
  background: #fff;
}

.me-profile__main {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-top: 4px;
}

.me-avatar {
  width: 60px;
  height: 60px;
  font-size: 22px;
  flex: none;
}

.me-profile__info {
  flex: 1;
  min-width: 0;
}

.me-profile__info h2 {
  margin: 4px 0 0;
  font-size: 18px;
  font-weight: 700;
  color: #323233;
}

.me-username {
  margin: 2px 0 0;
  font-size: 12px;
  color: #969799;
}

.me-bio {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: #646566;
  word-break: break-word;
}

.me-stats {
  display: flex;
  align-items: center;
  margin-top: 14px;
  padding: 12px 0;
  border-radius: 10px;
  background: #f7f8fa;
}

.me-stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.me-stat + .me-stat {
  border-left: 1px solid #ebedf0;
}

.me-stat strong {
  font-size: 17px;
  font-weight: 700;
  color: #323233;
}

.me-stat span {
  font-size: 11px;
  color: #969799;
}

/* 账号操作菜单 */
.me-menu {
  margin-top: 12px !important;
  margin-bottom: 12px !important;
}

.me-tabs {
  background: #fff;
}

.me-list {
  min-height: 320px;
  padding: 10px 12px;
}

.post-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.list-error {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 16px 0;
  font-size: 13px;
  color: #969799;
}

.list-error__btn {
  flex: none;
}

.edit-panel {
  padding: 18px 0 24px;
}

.edit-panel__title {
  margin: 0 0 14px;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  color: #323233;
}

.edit-panel__actions {
  padding: 20px 16px 0;
}

:deep(.van-cell-group--inset) {
  margin: 0 12px;
}
</style>
