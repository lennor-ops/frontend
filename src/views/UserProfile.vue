<template>
  <div class="user-page">
    <van-nav-bar
      :title="navTitle"
      left-arrow
      fixed
      placeholder
      safe-area-inset-top
      @click-left="goBack"
    >
      <template #right>
        <button v-if="user && user.isMe" type="button" class="nav-action" @click="goMe">
          编辑资料
        </button>
      </template>
    </van-nav-bar>

    <!-- 用户加载中 -->
    <div v-if="userLoading && !user" class="page-loading">
      <van-loading size="24px" vertical>加载中...</van-loading>
    </div>

    <!-- 用户加载失败 -->
    <EmptyState
      v-else-if="userError && !user"
      error
      description="用户信息加载失败"
      @retry="loadUser"
    />

    <template v-else-if="user">
      <!-- 资料卡 -->
      <section class="profile-hero">
        <div class="profile-main">
          <span class="avatar-box profile-avatar">
            <span>{{ firstChar(user.nickname || user.username) }}</span>
            <img
              v-if="user.avatarUrl && !avatarBroken"
              :src="assetUrl(user.avatarUrl)"
              alt=""
              @error="avatarBroken = true"
            />
          </span>

          <div class="profile-info">
            <h1 class="profile-name ellipsis">{{ user.nickname || user.username || '匿名玩家' }}</h1>
            <p class="profile-username">@{{ user.username || 'unknown' }}</p>
          </div>

          <van-button
            v-if="!user.isMe && user.status !== 3"
            class="profile-follow"
            size="small"
            round
            :type="user.followedByMe ? 'default' : 'primary'"
            :loading="followLoading"
            @click="toggleFollow"
          >
            {{ user.followedByMe ? '已关注' : '关注' }}
          </van-button>
          <van-button
            v-else
            class="profile-follow"
            size="small"
            round
            plain
            type="primary"
            @click="goMe"
          >
            编辑资料
          </van-button>
        </div>

        <p v-if="userBio" class="profile-bio">{{ userBio }}</p>

        <div class="profile-stats">
          <div class="profile-stat">
            <strong>{{ formatCount(user.postCount) }}</strong>
            <span>帖子</span>
          </div>
          <div class="profile-stat">
            <strong>{{ formatCount(user.followingCount) }}</strong>
            <span>关注</span>
          </div>
          <div class="profile-stat">
            <strong>{{ formatCount(user.followerCount) }}</strong>
            <span>粉丝</span>
          </div>
        </div>

        <p v-if="user.createdAt" class="profile-joined">
          加入于 {{ formatDate(user.createdAt) }}
        </p>
      </section>

      <!-- 帖子列表 -->
      <section class="profile-posts">
        <div class="profile-posts__head">
          <h2>{{ user.isMe ? '我的帖子' : 'TA 的帖子' }}</h2>
        </div>

        <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
          <EmptyState
            v-if="postsError && !posts.length"
            error
            description="帖子加载失败"
            @retry="retry"
          />
          <EmptyState
            v-else-if="showEmpty"
            :loading="initialLoading"
            :description="user.isMe ? '你还没有发布过帖子' : 'TA 还没有发布过帖子'"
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
                <PostCard v-for="item in posts" :key="item.id" :post="item" />
              </div>
            </van-list>

            <div v-if="postsError && posts.length" class="list-error">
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
        </van-pull-refresh>
      </section>
    </template>
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import { userApi, PAGE_SIZE } from '@/api'
import { useUserStore } from '@/stores/user'
import { firstChar, formatCount, formatDate } from '@/utils/format'
import PostCard from '@/components/PostCard.vue'
import EmptyState from '@/components/EmptyState.vue'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const userId = computed(() => String(route.params.id || ''))

const user = ref(null)
const userLoading = ref(false)
const userError = ref(false)
const avatarBroken = ref(false)
const followLoading = ref(false)

const posts = ref([])
const loading = ref(false)
const finished = ref(false)
const refreshing = ref(false)
const initialLoading = ref(false)
const postsError = ref(false)
const nextCursor = ref('')
const listRef = ref(null)

/** 请求序号：切换用户 / 下拉刷新时丢弃过期响应 */
let fetchSeq = 0

/** 注销账号不展示签名：后端已清空 bio，这里避免再落到"很懒"的默认文案 */
const userBio = computed(() => {
  if (!user.value || user.value.status === 3) return ''
  return user.value.bio || '这个人很懒，还没有填写简介'
})

const navTitle = computed(() => {
  if (user.value) return user.value.nickname || user.value.username || '用户主页'
  return '用户主页'
})

const showEmpty = computed(
  () => !initialLoading.value && !postsError.value && posts.value.length === 0 && finished.value
)

/* ============================ 数据加载 ============================ */

async function loadUser() {
  if (!userId.value) return
  userLoading.value = true
  userError.value = false
  avatarBroken.value = false
  try {
    const data = await userApi.getUser(userId.value)
    user.value = data || null
    if (!user.value) userError.value = true
  } catch (e) {
    userError.value = true
  } finally {
    userLoading.value = false
  }
}

async function fetchPosts(reset = false) {
  if (!userId.value) return
  const seq = ++fetchSeq
  postsError.value = false
  const firstPage = posts.value.length === 0
  if (firstPage) initialLoading.value = true

  try {
    const data = await userApi.getUserPosts(userId.value, {
      cursor: reset ? '' : nextCursor.value,
      size: PAGE_SIZE
    })
    if (seq !== fetchSeq) return
    const items = data && Array.isArray(data.items) ? data.items : []
    posts.value = reset || firstPage ? items : posts.value.concat(items)
    nextCursor.value = (data && data.nextCursor) || ''
    finished.value = !(data && data.hasMore) || !nextCursor.value
  } catch (e) {
    if (seq !== fetchSeq) return
    postsError.value = true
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
    await fetchPosts(false)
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
  postsError.value = false
  initialLoading.value = true
  await fetchPosts(true)
  await nextTick()
  listRef.value?.check?.()
}

function retry() {
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  postsError.value = false
  loading.value = true
  fetchPosts(true)
}

/* ============================ 关注 ============================ */

function requireLogin() {
  if (userStore.isLoggedIn) return true
  showToast('请先登录')
  router.push({ path: '/login', query: { redirect: route.fullPath } })
  return false
}

async function toggleFollow() {
  if (!user.value || user.value.isMe) return
  if (!requireLogin() || followLoading.value) return
  followLoading.value = true
  try {
    const wasFollowing = Boolean(user.value.followedByMe)
    const data = wasFollowing
      ? await userApi.unfollow(user.value.id)
      : await userApi.follow(user.value.id)

    user.value.followedByMe =
      data && data.followed !== undefined ? Boolean(data.followed) : !wasFollowing
    if (data && data.followerCount !== undefined) {
      user.value.followerCount = Number(data.followerCount) || 0
    }
    showToast(user.value.followedByMe ? '关注成功' : '已取消关注')
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    followLoading.value = false
  }
}

/* ============================ 导航 ============================ */

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/')
}

function goMe() {
  router.push('/me')
}

watch(userId, (val) => {
  if (!val) return
  user.value = null
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  postsError.value = false
  loadUser()
  fetchPosts(true)
})

onMounted(() => {
  loading.value = true
  loadUser()
  fetchPosts(true)
})
</script>

<style scoped>
.user-page {
  min-height: 100vh;
  padding-bottom: calc(16px + var(--safe-bottom));
}

.page-loading {
  padding: 80px 0;
  text-align: center;
}

.nav-action {
  padding: 0;
  border: 0;
  background: transparent;
  color: #1989fa;
  font-size: 13px;
  cursor: pointer;
}

.profile-hero {
  padding: 18px 16px 16px;
  background: linear-gradient(180deg, #e8f3ff 0%, #ffffff 62%);
}

.profile-main {
  display: flex;
  align-items: center;
  gap: 12px;
}

.profile-avatar {
  width: 64px;
  height: 64px;
  font-size: 24px;
  flex: none;
  border: 2px solid #fff;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.profile-info {
  flex: 1;
  min-width: 0;
}

.profile-name {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  color: #323233;
}

.profile-username {
  margin: 3px 0 0;
  font-size: 12px;
  color: #969799;
}

.profile-follow {
  flex: none;
}

.profile-bio {
  margin: 12px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: #646566;
  white-space: pre-wrap;
  word-break: break-word;
}

.profile-stats {
  display: flex;
  align-items: center;
  margin-top: 14px;
  padding: 12px 0;
  border-radius: 10px;
  background: #fff;
}

.profile-stat {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.profile-stat + .profile-stat {
  border-left: 1px solid #f2f3f5;
}

.profile-stat strong {
  font-size: 17px;
  font-weight: 700;
  color: #323233;
}

.profile-stat span {
  font-size: 11px;
  color: #969799;
}

.profile-joined {
  margin: 10px 0 0;
  font-size: 11px;
  color: #c8c9cc;
}

.profile-posts {
  padding: 4px 12px 0;
}

.profile-posts__head {
  padding: 8px 2px 10px;
}

.profile-posts__head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #323233;
}

.post-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
</style>
