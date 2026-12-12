<template>
  <div class="comment-item" :class="{ 'comment-item--reply': isReply }">
    <!-- 头像 -->
    <span class="avatar-box comment-item__avatar" :class="isReply ? 'is-small' : 'is-normal'">
      <span>{{ firstChar(comment.authorNickname) }}</span>
      <img
        v-if="comment.authorAvatar && !avatarBroken"
        :src="assetUrl(comment.authorAvatar)"
        alt=""
        loading="lazy"
        @error="avatarBroken = true"
      />
    </span>

    <div class="comment-item__main">
      <!-- 昵称 + 回复对象 + 时间 -->
      <div class="comment-item__head">
        <span class="comment-item__name ellipsis">{{ comment.authorNickname || '匿名玩家' }}</span>
        <span v-if="comment.replyToNickname" class="comment-item__reply-to ellipsis">
          回复 @{{ comment.replyToNickname }}
        </span>
        <span class="comment-item__time">{{ formatTime(comment.createdAt) }}</span>
      </div>

      <!-- 内容：纯文本插值 + pre-wrap，禁止 v-html -->
      <div v-if="comment.deleted" class="comment-item__deleted">
        {{ comment.deleted === 2 ? '该评论已被管理员屏蔽' : '该评论已删除' }}
      </div>
      <div
        v-else
        class="comment-item__content"
        @click="$emit('reply', comment)"
      >{{ comment.content || '' }}</div>

      <!-- 操作区 -->
      <div v-if="!comment.deleted" class="comment-item__actions">
        <button
          type="button"
          class="comment-action"
          :class="{ 'is-liked': comment.liked }"
          @click="$emit('like', comment)"
        >
          <van-icon :name="comment.liked ? 'like' : 'like-o'" />
          <span v-if="comment.likeCount > 0">{{ formatCount(comment.likeCount) }}</span>
          <span v-else>点赞</span>
        </button>

        <button type="button" class="comment-action" @click="$emit('reply', comment)">回复</button>

        <button
          v-if="isMine"
          type="button"
          class="comment-action comment-action--danger"
          @click="$emit('delete', comment)"
        >
          删除
        </button>
      </div>

      <!-- 楼中楼列表（仅在顶级评论下渲染，避免无限递归） -->
      <div v-if="!isReply && replies && replies.length" class="comment-item__replies">
        <CommentItem
          v-for="reply in replies"
          :key="reply.id"
          :comment="reply"
          :is-reply="true"
          @like="$emit('like', $event)"
          @reply="$emit('reply', $event)"
          @delete="$emit('delete', $event)"
        />
      </div>

      <!-- 展开 / 收起楼中楼 -->
      <div v-if="!isReply && comment.replyCount > 0" class="comment-item__expand">
        <button
          v-if="repliesLoading"
          type="button"
          class="comment-expand-btn"
          disabled
        >
          <van-loading size="12px" />
          <span>加载中...</span>
        </button>

        <button
          v-else-if="!repliesExpanded"
          type="button"
          class="comment-expand-btn"
          @click="$emit('expand', comment)"
        >
          展开 {{ comment.replyCount }} 条回复
          <van-icon name="arrow-down" />
        </button>

        <button
          v-else-if="repliesHasMore"
          type="button"
          class="comment-expand-btn"
          @click="$emit('more-replies', comment)"
        >
          加载更多回复
          <van-icon name="arrow-down" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { computed, ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import { firstChar, formatCount, formatTime } from '@/utils/format'

defineOptions({ name: 'CommentItem' })

const props = defineProps({
  /** CommentItem 数据 */
  comment: {
    type: Object,
    required: true
  },
  /** 楼中楼回复列表（仅顶级评论使用） */
  replies: {
    type: Array,
    default: () => []
  },
  /** 是否是楼中楼里的回复 */
  isReply: {
    type: Boolean,
    default: false
  },
  /** 楼中楼是否已展开 */
  repliesExpanded: {
    type: Boolean,
    default: false
  },
  /** 楼中楼是否正在加载 */
  repliesLoading: {
    type: Boolean,
    default: false
  },
  /** 楼中楼是否还有更多 */
  repliesHasMore: {
    type: Boolean,
    default: false
  }
})

defineEmits(['like', 'reply', 'delete', 'expand', 'more-replies'])

const userStore = useUserStore()
const avatarBroken = ref(false)

// 列表复用（展开后重新拉取）时重置头像失败标记
watch(
  () => props.comment && props.comment.id,
  () => {
    avatarBroken.value = false
  }
)

const isMine = computed(() => {
  if (!props.comment || props.comment.deleted) return false
  if (userStore.userId === null || userStore.userId === undefined) return false
  return String(props.comment.authorId) === String(userStore.userId)
})
</script>

<style scoped>
.comment-item {
  display: flex;
  gap: 8px;
  padding: 10px 0;
}

.comment-item--reply {
  padding: 8px 0;
}

.comment-item__avatar.is-normal {
  width: 32px;
  height: 32px;
  font-size: 13px;
}

.comment-item__avatar.is-small {
  width: 24px;
  height: 24px;
  font-size: 11px;
}

.comment-item__main {
  flex: 1;
  min-width: 0;
}

.comment-item__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.comment-item__name {
  font-size: 13px;
  font-weight: 500;
  color: #646566;
  max-width: 42%;
  flex: none;
}

.comment-item__reply-to {
  font-size: 12px;
  color: #1989fa;
  max-width: 40%;
  flex: none;
}

.comment-item__time {
  margin-left: auto;
  flex: none;
  font-size: 11px;
  color: #c8c9cc;
}

.comment-item__content {
  margin-top: 4px;
  font-size: 14px;
  line-height: 1.6;
  color: #323233;
  white-space: pre-wrap;
  word-break: break-word;
}

.comment-item__deleted {
  margin-top: 4px;
  font-size: 13px;
  color: #c8c9cc;
  font-style: italic;
}

.comment-item__actions {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 6px;
}

.comment-action {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 12px;
  color: #969799;
  cursor: pointer;
  line-height: 1.4;
}

.comment-action:active {
  opacity: 0.6;
}

.comment-action.is-liked {
  color: #ee0a24;
}

.comment-action--danger {
  margin-left: auto;
  color: #c8c9cc;
}

.comment-item__replies {
  margin-top: 4px;
  padding: 2px 10px 0;
  background: #f7f8fa;
  border-radius: 8px;
}

.comment-item__expand {
  margin-top: 6px;
}

.comment-expand-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: #1989fa;
  font-size: 12px;
  cursor: pointer;
}

.comment-expand-btn:disabled {
  color: #969799;
  cursor: default;
}
/* 小黑盒风格：昵称更轻、正文更大 */
.comment-item__name {
  font-size: 14px;
  font-weight: 500;
  color: var(--hm-text-3);
}

.comment-item__content {
  font-size: 15px;
  line-height: 1.65;
  color: var(--hm-text);
}

.comment-item__time {
  color: var(--hm-text-4);
}

.comment-action {
  color: var(--hm-text-3);
}
</style>
