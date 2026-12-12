<template>
  <div class="topics-page">
    <header class="page-header">
      <h1>全部板块</h1>
      <p>选择感兴趣的游戏分区，找到同好</p>
    </header>

    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <div class="topics-body">
        <EmptyState
          v-if="error && !topics.length"
          error
          description="板块加载失败"
          @retry="loadTopics"
        />
        <EmptyState
          v-else-if="loading && !topics.length"
          loading
          description="正在加载板块"
        />
        <EmptyState
          v-else-if="!loading && !topics.length"
          description="还没有任何板块"
        />

        <van-grid v-else :column-num="2" :gutter="10" :border="false">
          <van-grid-item
            v-for="topic in topics"
            :key="topic.id"
            class="topic-grid-item"
            @click="goTopic(topic)"
          >
            <div class="topic-card">
              <span class="topic-icon">
                <img
                  v-if="topic.iconUrl && !brokenIcons[topic.id]"
                  :src="assetUrl(topic.iconUrl)"
                  alt=""
                  loading="lazy"
                  @error="brokenIcons[topic.id] = true"
                />
                <span v-else>{{ firstChar(topic.name) }}</span>
              </span>
              <div class="topic-name ellipsis">{{ topic.name || '未命名板块' }}</div>
              <div class="topic-desc ellipsis-2">
                {{ topic.description || '这个板块还没有简介' }}
              </div>
            </div>
          </van-grid-item>
        </van-grid>
      </div>
    </van-pull-refresh>
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { topicApi } from '@/api'
import { firstChar } from '@/utils/format'
import EmptyState from '@/components/EmptyState.vue'

const router = useRouter()

const topics = ref([])
const loading = ref(false)
const error = ref(false)
const refreshing = ref(false)

/** 记录加载失败的图标，避免显示破图 */
const brokenIcons = reactive({})

async function loadTopics() {
  loading.value = true
  error.value = false
  try {
    const data = await topicApi.getTopics()
    topics.value = Array.isArray(data) ? data : []
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

async function onRefresh() {
  refreshing.value = true
  await loadTopics()
}

function goTopic(topic) {
  if (!topic || !topic.slug) return
  router.push(`/topic/${encodeURIComponent(topic.slug)}`)
}

onMounted(loadTopics)
</script>

<style scoped>
.topics-page {
  min-height: 100vh;
}

.page-header {
  position: sticky;
  top: 0;
  z-index: 100;
  padding: calc(18px + var(--safe-top)) 16px 14px;
  background: #fff;
}

.page-header h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: #323233;
}

.page-header p {
  margin: 4px 0 0;
  font-size: 12px;
  color: #969799;
}

.topics-body {
  min-height: calc(100vh - 100px);
  padding: 12px;
}

.topic-grid-item {
  margin-bottom: 0;
}

.topic-card {
  width: 100%;
  padding: 14px 12px;
  border-radius: 10px;
  background: #fff;
  text-align: left;
}

.topic-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, #d9ecff, #b8dcff);
  color: #1989fa;
  font-size: 18px;
  font-weight: 700;
  overflow: hidden;
}

.topic-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.topic-name {
  margin-top: 10px;
  font-size: 15px;
  font-weight: 600;
  color: #323233;
}

.topic-desc {
  margin-top: 4px;
  min-height: 34px;
  font-size: 12px;
  line-height: 1.45;
  color: #969799;
  word-break: break-word;
}

:deep(.van-grid-item__content) {
  padding: 0;
  background: transparent;
}

:deep(.van-grid-item__content::after) {
  display: none;
}
</style>
