<template>
  <div class="topic-detail-page">
    <van-nav-bar
      :title="navTitle"
      left-arrow
      fixed
      placeholder
      safe-area-inset-top
      @click-left="goBack"
    />

    <!-- 板块信息 -->
    <div v-if="topic && (topic.name || topic.description)" class="topic-hero">
      <div class="topic-hero__head">
        <span class="topic-hero__icon">
          <img
            v-if="topic.iconUrl && !iconBroken"
            :src="assetUrl(topic.iconUrl)"
            alt=""
            @error="iconBroken = true"
          />
          <span v-else>{{ firstChar(topic.name || slug) }}</span>
        </span>
        <div class="topic-hero__text">
          <h1 class="ellipsis">{{ topic.name || slug }}</h1>
          <p class="ellipsis-2">{{ topic.description || '这个板块还没有简介' }}</p>
        </div>
      </div>
    </div>

    <!-- 排序切换 -->
    <van-tabs
      v-model:active="activeSort"
      class="topic-tabs"
      sticky
      :offset-top="46"
      line-width="24"
      @change="onSortChange"
    >
      <van-tab title="最新" />
      <van-tab title="热门" />
    </van-tabs>

    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <div class="topic-body">
        <EmptyState
          v-if="error && !posts.length"
          error
          description="帖子加载失败"
          @retry="retry"
        />
        <EmptyState
          v-else-if="showEmpty"
          :loading="initialLoading"
          description="这个板块还没有帖子，来发第一帖吧"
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
              <PostCard v-for="post in posts" :key="post.id" :post="post" :show-topic="false" />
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
    </van-pull-refresh>

    <!-- 悬浮发帖按钮 -->
    <button type="button" class="topic-publish-fab" @click="goPublish">
      <van-icon name="edit" size="18" />
      <span>发帖</span>
    </button>
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { postApi, topicApi, PAGE_SIZE } from '@/api'
import { firstChar } from '@/utils/format'
import PostCard from '@/components/PostCard.vue'
import EmptyState from '@/components/EmptyState.vue'

const route = useRoute()
const router = useRouter()

const slug = computed(() => String(route.params.slug || ''))

const topic = ref(null)
const iconBroken = ref(false)
const activeSort = ref(0)

const posts = ref([])
const loading = ref(false)
const finished = ref(false)
const refreshing = ref(false)
const initialLoading = ref(false)
const error = ref(false)
const nextCursor = ref('')
const listRef = ref(null)

/** 请求序号：切换排序 / 下拉刷新时丢弃过期响应 */
let fetchSeq = 0

const sort = computed(() => (activeSort.value === 1 ? 'hot' : 'new'))

const navTitle = computed(() => {
  if (topic.value && topic.value.name) return topic.value.name
  return slug.value || '板块'
})

const showEmpty = computed(
  () => !initialLoading.value && !error.value && posts.value.length === 0 && finished.value
)

/* ============================ 数据加载 ============================ */

async function loadTopic() {
  if (!slug.value) return
  try {
    const data = await topicApi.getTopic(encodeURIComponent(slug.value))
    topic.value = data || null
  } catch (e) {
    // 板块信息失败不影响帖子列表，用 slug 兜底展示
    topic.value = null
  }
}

async function fetchPage(reset = false) {
  if (!slug.value) return
  const seq = ++fetchSeq
  error.value = false
  const firstPage = posts.value.length === 0
  if (firstPage) initialLoading.value = true

  try {
    const data = await postApi.getTopicPosts(encodeURIComponent(slug.value), {
      sort: sort.value,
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

function resetList() {
  posts.value = []
  nextCursor.value = ''
  finished.value = false
  error.value = false
  initialLoading.value = true
  loading.value = true
  fetchPage(true)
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
    await fetchPage(false)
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
  await fetchPage(true)
  await nextTick()
  listRef.value?.check?.()
}

function retry() {
  resetList()
}

function onSortChange() {
  resetList()
}

/* ============================ 导航 ============================ */

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/topics')
}

function goPublish() {
  const query = {}
  if (topic.value && topic.value.id !== undefined && topic.value.id !== null) {
    query.topicId = topic.value.id
  }
  if (slug.value) query.topicSlug = slug.value
  router.push({ path: '/publish', query })
}

watch(slug, () => {
  if (!slug.value) return
  iconBroken.value = false
  loadTopic()
  resetList()
})

onMounted(() => {
  loadTopic()
  resetList()
})
</script>

<style scoped>
.topic-detail-page {
  min-height: 100vh;
  padding-bottom: calc(88px + var(--safe-bottom));
}

.topic-hero {
  padding: 14px;
  background: #fff;
}

.topic-hero__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.topic-hero__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: linear-gradient(135deg, #d9ecff, #b8dcff);
  color: #1989fa;
  font-size: 20px;
  font-weight: 700;
  overflow: hidden;
  flex: none;
}

.topic-hero__icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.topic-hero__text {
  min-width: 0;
}

.topic-hero__text h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #323233;
}

.topic-hero__text p {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: #969799;
  word-break: break-word;
}

.topic-tabs {
  background: #fff;
}

.topic-body {
  min-height: calc(100vh - 160px);
  padding: 10px 12px;
}

.post-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.topic-publish-fab {
  position: fixed;
  right: calc(50% - 375px + 16px);
  bottom: calc(24px + var(--safe-bottom));
  z-index: 50;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 10px 16px;
  border: 0;
  border-radius: 999px;
  background: #1989fa;
  color: #fff;
  font-size: 14px;
  box-shadow: 0 6px 16px rgba(25, 137, 250, 0.4);
  cursor: pointer;
}

/* 小屏时 right 计算可能为负，用媒体查询兜底 */
@media (max-width: 750px) {
  .topic-publish-fab {
    right: 16px;
  }
}

:deep(.van-tabs__wrap) {
  border-bottom: 1px solid #ebedf0;
}
</style>
