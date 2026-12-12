<template>
  <div class="search-page">
    <!-- 搜索栏：fixed 在顶部 -->
    <div class="search-bar">
      <van-search
        v-model="keyword"
        placeholder="搜索帖子标题或正文"
        show-action
        :autofocus="true"
        @search="doSearch"
      >
        <!-- 左侧返回：手机上比"取消"更符合习惯 -->
        <template #left-icon>
          <van-icon name="arrow-left" class="search-back" @click="goBack" />
        </template>
        <!-- 右侧搜索按钮：不用依赖输入法的"换行/搜索"键 -->
        <template #action>
          <button type="button" class="search-submit" @click="doSearch">搜索</button>
        </template>
      </van-search>
    </div>

    <div class="search-body">
      <!-- 还没搜索：显示历史 + 提示 -->
      <template v-if="!searched">
        <p class="search-hint">输入关键词，搜索全站帖子</p>

        <div v-if="history.length" class="search-history">
          <div class="search-history__head">
            <span>搜索历史</span>
            <button type="button" class="search-history__clear" @click="clearHistory">
              <van-icon name="delete-o" />
            </button>
          </div>
          <div class="search-history__tags">
            <button
              v-for="(word, i) in history"
              :key="i"
              type="button"
              class="search-tag"
              @click="useHistory(word)"
            >
              {{ word }}
            </button>
          </div>
        </div>
      </template>

      <!-- 搜索结果 -->
      <van-pull-refresh v-else v-model="refreshing" @refresh="onRefresh">
        <EmptyState
          v-if="error && !posts.length"
          error
          description="搜索失败，请重试"
          @retry="retry"
        />
        <EmptyState
          v-else-if="showEmpty"
          :loading="initialLoading"
          :description="`没有找到与「${lastKeyword}」相关的帖子`"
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
              <PostCard v-for="post in posts" :key="post.id" :post="post" />
            </div>
          </van-list>
        </template>
      </van-pull-refresh>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { postApi } from '@/api'
import { onPostUpdated } from '@/utils/postBus'
import { useUserStore } from '@/stores/user'
import PostCard from '@/components/PostCard.vue'
import EmptyState from '@/components/EmptyState.vue'

const router = useRouter()
const userStore = useUserStore()

const PAGE_SIZE = 20
const HISTORY_KEY = 'heimu_search_history'
const HISTORY_MAX = 10

const keyword = ref('')
/** 当前结果对应的关键词（输入框再改也不影响已加载的列表） */
const lastKeyword = ref('')
const searched = ref(false)

const posts = ref([])
const nextCursor = ref('')
const loading = ref(false)
const finished = ref(false)
const error = ref(false)
const initialLoading = ref(false)
const refreshing = ref(false)
const listRef = ref(null)

const history = ref([])

/** 请求序号：连续搜索时丢弃过期响应 */
let fetchSeq = 0
/** van-list 的并发锁：它会在 emit('load') 前就把 loading 设成 true */
let loadingMore = false

/** 帖子计数变更的退订函数（详情页点赞/评论后回写卡片） */
let offPostUpdated = null

const showEmpty = computed(
  () => !initialLoading.value && !error.value && posts.value.length === 0 && finished.value
)

/* ============================ 搜索历史 ============================ */

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    const arr = raw ? JSON.parse(raw) : []
    history.value = Array.isArray(arr) ? arr.filter((x) => typeof x === 'string').slice(0, HISTORY_MAX) : []
  } catch (e) {
    history.value = []
  }
}

function saveHistory(word) {
  const w = (word || '').trim()
  if (!w) return
  const next = [w, ...history.value.filter((item) => item !== w)].slice(0, HISTORY_MAX)
  history.value = next
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  } catch (e) {
    // localStorage 满了也不影响搜索
  }
}

function clearHistory() {
  history.value = []
  try {
    localStorage.removeItem(HISTORY_KEY)
  } catch (e) {
    // ignore
  }
}

function useHistory(word) {
  keyword.value = word
  doSearch()
}

/* ============================ 搜索 ============================ */

async function doSearch() {
  const word = (keyword.value || '').trim()
  if (!word) {
    showToast('请输入搜索关键词')
    return
  }

  lastKeyword.value = word
  saveHistory(word)
  searched.value = true

  // 重置列表，从头查
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  initialLoading.value = true
  await fetchList(true)
  await nextTick()
  listRef.value?.check?.()
}

async function fetchList(reset = false) {
  const seq = ++fetchSeq
  error.value = false

  try {
    const data = await postApi.search({
      q: lastKeyword.value,
      cursor: reset ? '' : nextCursor.value,
      size: PAGE_SIZE
    })
    if (seq !== fetchSeq) return

    const items = data && Array.isArray(data.items) ? data.items : []
    posts.value = reset ? items : posts.value.concat(items)

    nextCursor.value = (data && data.nextCursor) || ''
    // nextCursor 为空时即使 hasMore 也无法继续翻页
    finished.value = !(data && data.hasMore) || !nextCursor.value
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

/* ============================ van-list ============================ */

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
  doSearch()
}

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/')
}

onMounted(() => {
  loadHistory()
  // 详情页点赞 / 收藏 / 评论后，就地更新结果卡片，不重新搜索
  offPostUpdated = onPostUpdated((patch) => {
    const target = posts.value.find((item) => String(item.id) === String(patch.id))
    if (target) Object.assign(target, patch)
  })
})

onBeforeUnmount(() => {
  if (offPostUpdated) offPostUpdated()
})

/**
 * 登录态变化后，搜索结果里的 liked / 计数需要用新身份重取。
 *
 * 只在已经搜过的时候重跑，避免用户还没搜索就被清空输入框。
 * 搜索页同样被 keep-alive 缓存，不能靠重新挂载来刷新。
 */
watch(
  () => userStore.isLoggedIn,
  () => {
    if (!searched.value) return
    posts.value = []
    nextCursor.value = ''
    finished.value = false
    error.value = false
    fetchList(true)
  }
)
</script>

<style scoped>
.search-page {
  min-height: calc(100vh - var(--safe-top));
  background: var(--heimu-bg, #f2f3f5);
}

.search-bar {
  position: sticky;
  top: 0;
  padding-top: var(--safe-top);
  z-index: 10;
  background: #fff;
}

.search-back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  font-size: 18px;
  color: #323233;
  cursor: pointer;
}

.search-submit {
  border: 0;
  background: transparent;
  color: #1989fa;
  font-size: 14px;
  font-weight: 500;
  padding: 4px 2px;
  cursor: pointer;
}

.search-submit:active {
  opacity: 0.6;
}

.search-body {
  padding: 8px 0 20px;
}

.search-hint {
  margin: 24px 16px 12px;
  font-size: 13px;
  color: #969799;
  text-align: center;
}

.search-history {
  margin: 8px 16px 0;
  padding: 12px;
  background: #fff;
  border-radius: 8px;
}

.search-history__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-size: 13px;
  color: #646566;
}

.search-history__clear {
  border: 0;
  background: transparent;
  color: #969799;
  font-size: 16px;
  cursor: pointer;
}

.search-history__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.search-tag {
  max-width: 100%;
  padding: 5px 12px;
  border: 0;
  border-radius: 999px;
  background: #f2f3f5;
  color: #323233;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.post-list {
  padding: 0 12px;
}
</style>
