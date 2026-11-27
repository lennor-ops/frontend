<template>
  <div class="empty-wrap">
    <!-- 加载中 -->
    <div v-if="loading" class="empty-loading">
      <van-loading size="24px" vertical>加载中...</van-loading>
    </div>

    <!-- 空 / 错误状态 -->
    <van-empty
      v-else
      :image="emptyImage"
      :description="error ? '加载失败，请稍后重试' : description"
    >
      <van-button
        v-if="error"
        class="empty-retry"
        type="primary"
        plain
        round
        size="small"
        icon="replay"
        @click="handleRetry"
      >
        重新加载
      </van-button>
    </van-empty>
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  /** 是否正在加载 */
  loading: { type: Boolean, default: false },
  /** 是否加载失败 */
  error: { type: Boolean, default: false },
  /** 空状态文案 */
  description: { type: String, default: '暂无内容' },
  /** van-empty 的内置插画类型：default / error / network / search */
  image: { type: String, default: 'search' }
})

const emit = defineEmits(['retry'])

const emptyImage = computed(() => (props.error ? 'network' : props.image))

function handleRetry() {
  emit('retry')
}
</script>

<style scoped>
.empty-wrap {
  padding: 24px 12px;
}

.empty-loading {
  padding: 40px 0;
  text-align: center;
}

.empty-retry {
  min-width: 112px;
}

:deep(.van-empty__description) {
  font-size: 13px;
  color: #969799;
}
</style>
