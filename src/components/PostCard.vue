<template>
  <article class="post-card" @click="goDetail">
    <!-- 作者信息行 -->
    <header class="post-card__head">
      <span class="avatar-box post-card__avatar">
        <span>{{ firstChar(post.authorNickname) }}</span>
        <img
          v-if="post.authorAvatar && !avatarBroken"
          :src="assetUrl(post.authorAvatar)"
          alt=""
          loading="lazy"
          @error="avatarBroken = true"
        />
      </span>
      <span class="post-card__author ellipsis">{{ post.authorNickname || '匿名玩家' }}</span>
      <span class="post-card__time">{{ formatTime(post.publishedAt || post.createdAt) }}</span>
      <van-tag
        v-if="showTopic && post.topicName"
        class="post-card__topic"
        plain
        type="primary"
        size="medium"
      >
        {{ post.topicName }}
      </van-tag>
    </header>

    <!-- 标题 + 摘要 + 封面 -->
    <div class="post-card__body">
      <div class="post-card__text">
        <h3 class="post-card__title ellipsis-2">{{ post.title || '无标题' }}</h3>
        <p v-if="post.summary" class="post-card__summary ellipsis-2">{{ post.summary }}</p>
      </div>

      <div v-if="post.coverUrl && !coverBroken" class="post-card__cover">
        <img :src="assetUrl(post.coverUrl)" alt="" loading="lazy" @error="coverBroken = true" />
      </div>
    </div>

    <!-- 底部数据 -->
    <footer class="post-card__foot">
      <span class="post-card__stat">
        <van-icon name="eye-o" />
        <span>{{ formatCount(post.viewCount) }}</span>
      </span>
      <span class="post-card__stat">
        <van-icon name="comment-o" />
        <span>{{ formatCount(post.commentCount) }}</span>
      </span>
      <span class="post-card__stat" :class="{ 'is-liked': post.liked }">
        <van-icon :name="post.liked ? 'like' : 'like-o'" />
        <span>{{ formatCount(post.likeCount) }}</span>
      </span>
    </footer>
  </article>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { firstChar, formatCount, formatTime } from '@/utils/format'

const props = defineProps({
  /** PostItem 数据 */
  post: {
    type: Object,
    required: true
  },
  /** 是否显示板块标签（板块详情页内可隐藏） */
  showTopic: {
    type: Boolean,
    default: true
  }
})

const router = useRouter()

// 图片加载失败时隐藏，避免出现破图
const avatarBroken = ref(false)
const coverBroken = ref(false)

// 列表复用组件时，数据变化后重置加载失败状态
watch(
  () => props.post && props.post.id,
  () => {
    avatarBroken.value = false
    coverBroken.value = false
  }
)

function goDetail() {
  if (!props.post || props.post.id === undefined || props.post.id === null) return
  router.push(`/post/${props.post.id}`)
}
</script>

<style scoped>
.post-card {
  padding: 12px 14px;
  background: #fff;
  border-radius: 10px;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.post-card:active {
  background: #f7f8fa;
}

.post-card__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.post-card__avatar {
  width: 26px;
  height: 26px;
  font-size: 12px;
}

.post-card__author {
  max-width: 110px;
  font-size: 13px;
  color: #646566;
}

.post-card__time {
  flex: none;
  font-size: 12px;
  color: #969799;
}

.post-card__topic {
  margin-left: auto;
  flex: none;
  max-width: 100px;
  overflow: hidden;
}

.post-card__body {
  display: flex;
  gap: 10px;
  margin-top: 8px;
}

.post-card__text {
  flex: 1;
  min-width: 0;
}

.post-card__title {
  margin: 0;
  font-size: 16px;
  line-height: 1.45;
  font-weight: 600;
  color: #323233;
  word-break: break-word;
}

.post-card__summary {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.55;
  color: #969799;
  word-break: break-word;
}

.post-card__cover {
  flex: none;
  width: 92px;
  height: 92px;
  border-radius: 8px;
  overflow: hidden;
  background: #f2f3f5;
}

.post-card__cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.post-card__foot {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 10px;
  font-size: 12px;
  color: #969799;
}

.post-card__stat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.post-card__stat.is-liked {
  color: #ee0a24;
}

.post-card__stat .van-icon {
  font-size: 15px;
}
/* 小黑盒风格：更大的标题、更轻的辅助信息 */
.post-card {
  padding: 14px 16px;
  border-radius: 12px;
}

.post-card__avatar {
  width: 28px;
  height: 28px;
  font-size: 13px;
}

.post-card__author {
  max-width: 120px;
  font-size: 13px;
  color: var(--hm-text-3);
}

.post-card__time {
  color: var(--hm-text-4);
}

.post-card__title {
  font-size: 17px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--hm-text);
}

.post-card__summary {
  margin-top: 8px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--hm-text-2);
}

.post-card__cover {
  width: 96px;
  height: 96px;
  border-radius: 10px;
}

.post-card__foot {
  margin-top: 12px;
  font-size: 12px;
  color: var(--hm-text-3);
}
</style>
