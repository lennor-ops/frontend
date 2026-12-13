<template>
  <div
    class="post-detail-page"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
  >
    <!-- 顶部固定栏：返回 + 正文/评论切换 + 分享 -->
    <header class="detail-nav">
      <button type="button" class="detail-nav__btn" @click="goBack">
        <van-icon name="arrow-left" size="20" />
      </button>

      <div class="detail-nav__tabs">
        <button
          type="button"
          class="detail-nav__tab"
          :class="{ 'is-active': activeTab === 'body' }"
          @click="scrollToBody"
        >
          正文
        </button>
        <button
          type="button"
          class="detail-nav__tab"
          :class="{ 'is-active': activeTab === 'comments' }"
          @click="scrollToComments"
        >
          评论
        </button>
      </div>

      <button type="button" class="detail-nav__btn" @click="onShare">
        <van-icon name="share-o" size="20" />
      </button>
    </header>

    <!-- 加载中 -->
    <div v-if="loading" class="page-loading">
      <van-loading size="24px" vertical>加载中...</van-loading>
    </div>

    <!-- 加载失败 -->
    <EmptyState
      v-else-if="error || !post"
      error
      description="帖子不存在或加载失败"
      @retry="loadPost"
    />

    <template v-else>
      <!-- 正文 tab -->
      <article class="post-article">
        <!-- 作者本人的帖子：编辑 / 删除；别人的：举报 -->
        <div class="post-tools">
          <template v-if="post.isMine">
            <button type="button" class="nav-action" @click="goEdit">
              <van-icon name="edit" />
              <span>编辑</span>
            </button>
            <button type="button" class="nav-action nav-action--danger" @click="deletePost">
              <van-icon name="delete-o" />
              <span>删除</span>
            </button>
          </template>
          <button v-else type="button" class="nav-action" @click="openReport">举报</button>
        </div>

        <h1 class="post-title">{{ post.title || '无标题' }}</h1>

        <div class="post-author">
          <button type="button" class="post-author__left" @click="goAuthor">
            <span class="avatar-box post-author__avatar">
              <span>{{ firstChar(post.authorNickname) }}</span>
              <img
                v-if="post.authorAvatar && !avatarBroken"
                :src="assetUrl(post.authorAvatar)"
                alt=""
                @error="avatarBroken = true"
              />
            </span>
            <span class="post-author__info">
              <span class="post-author__name ellipsis">{{ post.authorNickname || '匿名玩家' }}</span>
              <span class="post-author__time">
                {{ formatTime(post.publishedAt || post.createdAt) }}
                <template v-if="post.topicName"> · {{ post.topicName }}</template>
              </span>
            </span>
          </button>

          <van-button
            v-if="!post.isMine && post.authorStatus !== 3"
            size="small"
            round
            :type="isFollowing ? 'default' : 'primary'"
            :loading="followLoading"
            @click="toggleFollow"
          >
            {{ isFollowing ? '已关注' : '关注' }}
          </van-button>
        </div>

        <!-- 审核状态提示 -->
        <div v-if="statusTip" class="post-status-tip" :class="`is-${post.status}`">
          <van-icon name="warning-o" />
          <span>{{ statusTip }}</span>
        </div>

        <!-- 正文：纯文本插值 + pre-wrap，禁止 v-html -->
        <div class="post-content">{{ post.content || '' }}</div>

        <!-- 图片列表 -->
        <div
          v-if="imageList.length"
          class="post-images"
          :class="{ 'is-single': imageList.length === 1 }"
        >
          <div
            v-for="(image, index) in imageList"
            :key="`${image}-${index}`"
            class="post-image-item"
            @click="previewImage(index)"
          >
            <van-image :src="assetUrl(image)" fit="cover" width="100%" height="100%" radius="8">
              <template #error>
                <div class="image-error">图片加载失败</div>
              </template>
              <template #loading>
                <div class="image-error">加载中</div>
              </template>
            </van-image>
          </div>
        </div>

        <!-- 浏览数据 -->
        <div class="post-meta">
          <span>
            <van-icon name="eye-o" />
            {{ formatCount(post.viewCount) }} 次浏览
          </span>
          <span>{{ formatTime(post.createdAt) }}</span>
        </div>
      </article>

      <!-- 评论 tab -->
      <section class="comment-section">
        <div class="comment-section__head">
          <span class="comment-section__count">评论 {{ formatCount(post.commentCount) }}</span>
          <div class="comment-section__sort">
            <button
              type="button"
              class="comment-sort__item"
              :class="{ 'is-active': commentSort === 'hot' }"
              @click="changeCommentSort('hot')"
            >
              热门
            </button>
            <button
              type="button"
              class="comment-sort__item"
              :class="{ 'is-active': commentSort === 'new' }"
              @click="changeCommentSort('new')"
            >
              最新
            </button>
            <!-- 容器常驻、只切换图标：避免 loading 出现/消失时挤动两个按钮 -->
            <span class="comment-sort__loading">
              <van-loading v-if="commentSortLoading" size="12px" />
            </span>
          </div>
        </div>

        <EmptyState
          v-if="commentInitialLoading"
          loading
          description="评论加载中"
        />
        <EmptyState
          v-else-if="commentError && !comments.length"
          error
          description="评论加载失败"
          @retry="retryComments"
        />
        <EmptyState
          v-else-if="!comments.length"
          description="还没有评论，来抢沙发吧"
        />

        <div v-else class="comment-list">
          <CommentItem
            v-for="comment in comments"
            :key="comment.id"
            :comment="comment"
            :replies="getReplyState(comment.id).items"
            :replies-expanded="getReplyState(comment.id).expanded"
            :replies-loading="getReplyState(comment.id).loading"
            :replies-has-more="getReplyState(comment.id).hasMore"
            @like="toggleCommentLike"
            @reply="startReply"
            @delete="deleteComment"
            @expand="expandReplies"
            @more-replies="loadMoreReplies"
          />

          <div v-if="commentHasMore" class="comment-more">
            <van-button
              size="small"
              plain
              round
              type="primary"
              :loading="commentLoading"
              @click="loadMoreComments"
            >
              加载更多评论
            </van-button>
          </div>
          <div v-else class="comment-end">暂无更多内容</div>
        </div>
      </section>

      <!-- 底部互动栏：左侧回复入口，右侧点赞 / 收藏 / 评论数 -->
      <div class="fixed-bottom-bar comment-bar safe-bottom">
        <div class="comment-bar__row">
          <button type="button" class="comment-bar__trigger" @click="openCommentPanel">
            来说点什么吧！
          </button>

          <div class="comment-bar__actions">
            <button
              type="button"
              class="comment-bar__action"
              :class="{ 'is-active': post.liked }"
              :disabled="likeLoading"
              @click="toggleLike"
            >
              <van-icon :name="post.liked ? 'like' : 'like-o'" size="18" />
              <span>{{ formatCount(post.likeCount) }}</span>
            </button>
            <button
              type="button"
              class="comment-bar__action"
              :class="{ 'is-active': post.collected }"
              :disabled="collectLoading"
              @click="toggleCollect"
            >
              <van-icon :name="post.collected ? 'star' : 'star-o'" size="18" />
              <span>{{ post.collected ? '已收藏' : '收藏' }}</span>
            </button>
            <button type="button" class="comment-bar__action" @click="scrollToComments">
              <van-icon name="comment-o" size="18" />
              <span>{{ formatCount(post.commentCount) }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 评论 / 回复弹层（底部弹出，输入框聚焦时键盘会上推） -->
      <van-popup
        v-model:show="showCommentPanel"
        position="bottom"
        round
        teleport="body"
        class="comment-popup"
      >
        <div class="comment-panel">
          <div class="comment-panel__head">
            <span>{{ replyTarget ? '回复 @' + replyTarget.nickname : '写评论' }}</span>
            <button type="button" class="comment-panel__close" @click="showCommentPanel = false">
              <van-icon name="cross" />
            </button>
          </div>

          <van-field
            ref="commentFieldRef"
            v-model="commentText"
            class="comment-panel__field"
            type="textarea"
            rows="3"
            autosize
            maxlength="500"
            show-word-limit
            placeholder="友善交流，理性发言..."
          />

          <!-- 表情快捷条：点一下插到光标处，不打断输入 -->
          <div class="comment-panel__emoji">
            <button
              v-for="emoji in EMOJI_LIST"
              :key="emoji"
              type="button"
              class="comment-emoji"
              @click="insertEmoji(emoji)"
            >
              {{ emoji }}
            </button>
          </div>

          <div class="comment-panel__foot">
            <button
              v-if="replyTarget"
              type="button"
              class="comment-panel__cancel"
              @click="cancelReply"
            >
              取消回复
            </button>
            <van-button
              size="small"
              round
              type="primary"
              :loading="sendingComment"
              :disabled="!commentText.trim()"
              @click="sendComment"
            >
              发送
            </van-button>
          </div>
        </div>
      </van-popup>
    </template>

    <!-- 举报原因选择 -->
    <van-action-sheet
      v-model:show="showReportSheet"
      :actions="reportActions"
      title="举报帖子"
      description="请选择举报原因，我们会在核实后处理"
      cancel-text="取消"
      close-on-click-action
      @select="onReportSelect"
    />
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { emitPostUpdated } from '@/utils/postBus'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  showConfirmDialog,
  showImagePreview,
  showToast
} from 'vant'
import { commentApi, interactionApi, postApi, reportApi, userApi } from '@/api'
import { useUserStore } from '@/stores/user'
import { firstChar, formatCount, formatTime } from '@/utils/format'
import EmptyState from '@/components/EmptyState.vue'
import CommentItem from '@/components/CommentItem.vue'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const postId = computed(() => String(route.params.id || ''))

const post = ref(null)
const author = ref(null)
const loading = ref(false)
const error = ref(false)
const avatarBroken = ref(false)

const likeLoading = ref(false)
const collectLoading = ref(false)
const followLoading = ref(false)

/* ============================ 评论状态 ============================ */

const comments = ref([])
const commentCursor = ref('')
/** 评论排序：hot = 点赞数倒序，new = 时间倒序。两种排序的游标不通用，切换必须重置 */
const commentSort = ref('hot')
/** 切换排序时的轻量 loading：只影响排序按钮旁的小圈，不占列表位置 */
const commentSortLoading = ref(false)
const commentHasMore = ref(false)
const commentLoading = ref(false)
const commentInitialLoading = ref(false)
const commentError = ref(false)
let commentFetching = false

/** 楼中楼状态：rootId -> { items, expanded, loading, hasMore, nextCursor } */
const repliesMap = reactive({})
const EMPTY_REPLY_STATE = Object.freeze({
  items: [],
  expanded: false,
  loading: false,
  hasMore: false,
  nextCursor: ''
})

const commentText = ref('')
const sendingComment = ref(false)
/** 当前回复目标：{ rootId, parentId, replyToUserId, nickname } */
const replyTarget = ref(null)
/** 当前高亮的 tab（由滚动位置决定） */
const activeTab = ref('body')

/** 左右滑动切换正文 / 评论 */
let touchStartX = 0
let touchStartY = 0

function onTouchStart(event) {
  const touch = event.touches && event.touches[0]
  if (!touch) return
  touchStartX = touch.clientX
  touchStartY = touch.clientY
}

function onTouchEnd(event) {
  const touch = event.changedTouches && event.changedTouches[0]
  if (!touch) return
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  // 横向位移足够大、且明显大于纵向，才算左右滑
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.2) return
  if (dx < 0) scrollToComments()
  else scrollToBody()
}

/** 滚动时根据评论区的位置切换 tab 高亮 */
function onPageScroll() {
  const el = document.querySelector('.comment-section')
  if (!el) return
  activeTab.value = el.getBoundingClientRect().top <= 80 ? 'comments' : 'body'
}
/** 评论 / 回复弹层是否可见 */
const showCommentPanel = ref(false)
const commentFieldRef = ref(null)

/** 评论快捷表情：小黑盒式的一行 emoji */
const EMOJI_LIST = [
  '😀', '😂', '🤣', '😊', '😍', '🤔', '😅', '😭',
  '😡', '👍', '👎', '🙏', '🎮', '🔥', '❤️', '👏'
]

/**
 * 把表情插到输入框光标处，而不是直接拼到末尾。
 * van-field 的 ref 拿到的是组件实例，原生 textarea 要从 $el 里找。
 */
function insertEmoji(emoji) {
  const current = commentText.value || ''
  const textarea = commentFieldRef.value && commentFieldRef.value.$el
    ? commentFieldRef.value.$el.querySelector('textarea')
    : null
  const start = textarea && typeof textarea.selectionStart === 'number'
    ? textarea.selectionStart
    : current.length
  const end = textarea && typeof textarea.selectionEnd === 'number'
    ? textarea.selectionEnd
    : current.length
  commentText.value = current.slice(0, start) + emoji + current.slice(end)
  nextTick(() => {
    if (!textarea) return
    const pos = start + emoji.length
    textarea.focus()
    textarea.setSelectionRange(pos, pos)
  })
}

/**
 * 面板打开后自动聚焦输入框，让键盘直接弹出。
 * 延迟 320ms 是因为 van-popup 有 300ms 的弹出动画，
 * 动画没结束就 focus，键盘可能不弹或者面板会跳一下。
 */
function focusCommentField() {
  setTimeout(() => {
    if (commentFieldRef.value && commentFieldRef.value.focus) {
      commentFieldRef.value.focus()
    }
  }, 320)
}

function openCommentPanel() {
  if (!requireLogin()) return
  showCommentPanel.value = true
  focusCommentField()
}

const showReportSheet = ref(false)
const reportActions = [
  { name: '垃圾广告', value: 'spam' },
  { name: '色情低俗', value: 'porn' },
  { name: '人身攻击', value: 'abuse' },
  { name: '违法违规', value: 'illegal' },
  { name: '其他', value: 'other' }
]

const commentLikePending = new Set()

const isLoggedIn = computed(() => userStore.isLoggedIn)

const isFollowing = computed(() => Boolean(author.value && author.value.followedByMe))

const imageList = computed(() => {
  if (!post.value || !Array.isArray(post.value.images)) return []
  return post.value.images.filter((url) => typeof url === 'string' && url.trim() !== '')
})

const statusTip = computed(() => {
  if (!post.value || post.value.status === undefined || post.value.status === null) return ''
  if (post.value.status === 1) return '该帖子正在审核中，仅自己可见'
  if (post.value.status === 3) return '该帖子审核未通过，仅自己可见'
  // 4（作者删除）不会再走到这里：findDetail 已经用 status <> 4 直接 404。
  // 5（管理员下架）仍然可见，需要告知作者原因。
  if (post.value.status === 5) return '该帖子已被管理员下架'
  return ''
})

/* ============================ 基础方法 ============================ */

function goBack() {
    if (window.history.state && window.history.state.back) {
      router.back()
    } else {
      router.replace('/')
    }
}

function goLogin() {
  router.push({ path: '/login', query: { redirect: route.fullPath } })
}

/** 需要登录的操作统一入口 */
function requireLogin() {
  if (userStore.isLoggedIn) return true
  showToast('请先登录')
  goLogin()
  return false
}

function goAuthor() {
  if (!post.value) return
  router.push(`/user/${post.value.authorId}`)
}

/* ============================ 帖子加载 ============================ */

async function loadPost() {
  if (!postId.value) return
  loading.value = true
  error.value = false
  avatarBroken.value = false
  try {
    const data = await postApi.getPost(postId.value)
    post.value = data || null
    if (!post.value) {
      error.value = true
    } else {
      loadAuthor()
      loadComments(true)
    }
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

/** 作者详情用于展示关注状态，失败时静默降级 */
async function loadAuthor() {
  if (!post.value || post.value.isMine) return
  try {
    author.value = await userApi.getUser(post.value.authorId)
  } catch (e) {
    author.value = null
  }
}

/* ============================ 点赞 / 收藏 / 关注 ============================ */

async function toggleLike() {
  if (!requireLogin() || !post.value || likeLoading.value) return
  likeLoading.value = true
  const wasLiked = Boolean(post.value.liked)
  try {
    const data = wasLiked
      ? await interactionApi.unlikePost(post.value.id)
      : await interactionApi.likePost(post.value.id)
    post.value.liked = data && data.liked !== undefined ? Boolean(data.liked) : !wasLiked
    if (data && data.likeCount !== undefined) {
      post.value.likeCount = Number(data.likeCount) || 0
    } else {
      post.value.likeCount = Math.max(0, (Number(post.value.likeCount) || 0) + (wasLiked ? -1 : 1))
    }
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    likeLoading.value = false
  }
}

async function toggleCollect() {
  if (!requireLogin() || !post.value || collectLoading.value) return
  collectLoading.value = true
  const wasCollected = Boolean(post.value.collected)
  try {
    const data = wasCollected
      ? await interactionApi.uncollectPost(post.value.id)
      : await interactionApi.collectPost(post.value.id)
    post.value.collected =
      data && data.collected !== undefined ? Boolean(data.collected) : !wasCollected
    if (data && data.collectCount !== undefined) {
      post.value.collectCount = Number(data.collectCount) || 0
    }
    showToast(wasCollected ? '已取消收藏' : '收藏成功')
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    collectLoading.value = false
  }
}

async function toggleFollow() {
  if (!requireLogin() || !post.value || post.value.isMine || followLoading.value) return
  followLoading.value = true
  try {
    const wasFollowing = isFollowing.value
    const data = wasFollowing
      ? await userApi.unfollow(post.value.authorId)
      : await userApi.follow(post.value.authorId)

    if (author.value) {
      author.value.followedByMe =
        data && data.followed !== undefined ? Boolean(data.followed) : !wasFollowing
      if (data && data.followerCount !== undefined) {
        author.value.followerCount = Number(data.followerCount) || 0
      }
    } else {
      // 作者详情没加载成功时，补一个最小对象用于展示状态
      author.value = {
        id: post.value.authorId,
        nickname: post.value.authorNickname,
        avatarUrl: post.value.authorAvatar,
        followedByMe: data && data.followed !== undefined ? Boolean(data.followed) : !wasFollowing,
        followerCount: data ? Number(data.followerCount) || 0 : 0
      }
    }
    showToast(isFollowing.value ? '关注成功' : '已取消关注')
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    followLoading.value = false
  }
}

/* ============================ 举报 ============================ */

function openReport() {
  if (!post.value) return
  if (!requireLogin()) return
  showReportSheet.value = true
}

async function onReportSelect(action) {
  showReportSheet.value = false
  if (!action || !post.value) return
  try {
    await reportApi.create({
      bizType: 'post',
      bizId: post.value.id,
      reasonType: action.value,
      reason: action.name
    })
    showToast('举报已提交，感谢你的反馈')
  } catch (e) {
    // 错误已由拦截器提示
  }
}

/** 去编辑页（入口只对作者显示，路由本身也有 requiresAuth） */
function goEdit() {
  if (!post.value) return
  router.push(`/post/${post.value.id}/edit`)
}

/* ============================ 删除帖子 ============================ */

async function deletePost() {
  if (!post.value) return
  try {
    await showConfirmDialog({
      title: '删除帖子',
      message: '删除后无法恢复，确定要删除吗？',
      confirmButtonText: '删除',
      confirmButtonColor: '#ee0a24'
    })
  } catch (e) {
    return
  }

  try {
    await postApi.remove(post.value.id)
    showToast('帖子已删除')
        // 【核心修改】：判断浏览器是否有站内历史记录
    if (window.history.state && window.history.state.back) {
      // 如果有上一页，直接优雅地退回去（相当于点了一次返回按钮）
      router.back()
    } else {
      // 如果用户是直接分享链接打开的死链，没有上一页，那就退回首页
      router.replace('/')
    }
  } catch (e) {
    // 错误已由拦截器提示
  }
}

/* ============================ 评论加载 ============================ */

async function loadComments(reset = false) {
  if (!post.value || commentFetching) return
  commentFetching = true
  commentError.value = false

  if (reset) {
    comments.value = []
    commentCursor.value = ''
    commentHasMore.value = false
  }

  const firstPage = comments.value.length === 0
  if (firstPage) commentInitialLoading.value = true

  try {
    const data = await commentApi.getComments(post.value.id, {
      cursor: reset ? '' : commentCursor.value,
      size: 20,
      sort: commentSort.value
    })
    const items = data && Array.isArray(data.items) ? data.items : []
    comments.value = reset || firstPage ? items : comments.value.concat(items)
    commentCursor.value = (data && data.nextCursor) || ''
    commentHasMore.value = Boolean(data && data.hasMore) && Boolean(commentCursor.value)
  } catch (e) {
    commentError.value = true
  } finally {
    commentFetching = false
    commentInitialLoading.value = false
    commentLoading.value = false
  }
}

function loadMoreComments() {
  if (commentLoading.value) return
  commentLoading.value = true
  loadComments(false)
}

function retryComments() {
  loadComments(true)
}

/** 切换排序的请求序号：快速连点只认最后一次响应 */
let sortSeq = 0

/**
 * 切换评论排序。
 *
 * 两个约束：
 * 1. 必须丢弃旧游标：热门排序的游标是 (like_count, id)，时间排序是 (created_at, id)，
 *    拿旧游标请求新排序会错位，甚至整页被跳过。
 * 2. **不能清空列表、不能置 commentInitialLoading**：评论区一旦变成「评论加载中」占位，
 *    整块高度骤降，浏览器会把滚动位置往回收，表现就是「整页抖一下」（连正文都像重绘了）。
 *    这里保留旧列表，等新数据回来原地替换。
 */
async function changeCommentSort(sort) {
  if (commentSort.value === sort || !post.value) return
  const seq = ++sortSeq
  commentSort.value = sort
  commentSortLoading.value = true

  try {
    const data = await commentApi.getComments(post.value.id, {
      cursor: '',
      size: 20,
      sort
    })
    // 快速连点时，只让最后一次请求写结果
    if (seq !== sortSeq) return
    comments.value = data && Array.isArray(data.items) ? data.items : []
    commentCursor.value = (data && data.nextCursor) || ''
    commentHasMore.value = Boolean(data && data.hasMore) && Boolean(commentCursor.value)
    commentError.value = false
  } catch (e) {
    if (seq !== sortSeq) return
    // 保持旧列表不动，只提示失败——比清空后报错温和得多
    showToast('切换排序失败，请重试')
  } finally {
    if (seq === sortSeq) commentSortLoading.value = false
  }
}

/** 获取某条顶级评论的楼中楼状态（没有时返回不可变空对象） */
function getReplyState(rootId) {
  return repliesMap[rootId] || EMPTY_REPLY_STATE
}

function ensureReplyState(rootId) {
  if (!repliesMap[rootId]) {
    repliesMap[rootId] = {
      items: [],
      expanded: false,
      loading: false,
      hasMore: false,
      nextCursor: ''
    }
  }
  return repliesMap[rootId]
}

/** 展开楼中楼 */
async function expandReplies(rootComment) {
  if (!rootComment || rootComment.deleted) return
  const state = ensureReplyState(rootComment.id)
  if (state.loading || state.expanded) return
  state.loading = true
  try {
    const data = await commentApi.getReplies(rootComment.id, { size: 20 })
    const items = data && Array.isArray(data.items) ? data.items : []
    state.items = items
    state.nextCursor = (data && data.nextCursor) || ''
    state.hasMore = Boolean(data && data.hasMore) && Boolean(state.nextCursor)
    state.expanded = true
  } catch (e) {
    // 错误已由拦截器提示，保持未展开状态方便重试
  } finally {
    state.loading = false
  }
}

/** 楼中楼加载更多 */
async function loadMoreReplies(rootComment) {
  if (!rootComment) return
  const state = ensureReplyState(rootComment.id)
  if (state.loading || !state.hasMore) return
  state.loading = true
  try {
    const data = await commentApi.getReplies(rootComment.id, {
      cursor: state.nextCursor,
      size: 20
    })
    const items = data && Array.isArray(data.items) ? data.items : []
    state.items = state.items.concat(items)
    state.nextCursor = (data && data.nextCursor) || ''
    state.hasMore = Boolean(data && data.hasMore) && Boolean(state.nextCursor)
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    state.loading = false
  }
}

/* ============================ 评论交互 ============================ */

function startReply(comment) {
  if (!comment || comment.deleted) return
  if (!requireLogin()) return
  // 顶级评论的 rootId 可能是 null / 0，此时以自身 id 作为楼层根
  const rawRootId = comment.rootId
  const rootId =
    rawRootId === null || rawRootId === undefined || rawRootId === 0 || rawRootId === '0'
      ? comment.id
      : rawRootId
  replyTarget.value = {
    rootId,
    parentId: comment.id,
    replyToUserId: comment.authorId,
    nickname: comment.authorNickname
  }
  showCommentPanel.value = true
  focusCommentField()
}

function cancelReply() {
  replyTarget.value = null
}

function scrollToComments() {
  const el = document.querySelector('.comment-section')
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function scrollToBody() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

/**
 * 分享：优先调系统分享面板，不支持就复制链接。
 * Capacitor 的 WebView 里 navigator.share 一般可用（Android 8+）。
 */
async function onShare() {
  if (!post.value) return
  const url = window.location.href
  try {
    if (navigator.share) {
      await navigator.share({ title: post.value.title || '黑盒游戏社区', url })
      return
    }
    await navigator.clipboard.writeText(url)
    showToast('链接已复制')
  } catch (e) {
    // 用户取消分享，忽略
  }
}

async function sendComment() {
  if (!requireLogin() || !post.value) return
  const content = commentText.value.trim()
  if (!content) {
    showToast('请输入评论内容')
    return
  }
  if (sendingComment.value) return
  sendingComment.value = true

  try {
    const payload = { content }
    const target = replyTarget.value
    if (target) {
      payload.rootId = target.rootId
      payload.parentId = target.parentId
      payload.replyToUserId = target.replyToUserId
    }

    const data = await commentApi.create(post.value.id, payload)

    if (data) {
      if (target) {
        const state = ensureReplyState(target.rootId)
        state.items = state.items.concat(data)
        state.expanded = true
        state.hasMore = false
        const rootComment = comments.value.find(
          (item) => String(item.id) === String(target.rootId)
        )
        if (rootComment) {
          rootComment.replyCount = (Number(rootComment.replyCount) || 0) + 1
        }
      } else {
        comments.value.unshift(data)
      }
      post.value.commentCount = (Number(post.value.commentCount) || 0) + 1
    }

    commentText.value = ''
    replyTarget.value = null
    showCommentPanel.value = false
    showToast('评论成功')
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    sendingComment.value = false
  }
}

async function toggleCommentLike(comment) {
  if (!comment || comment.deleted) return
  if (!requireLogin()) return
  if (commentLikePending.has(comment.id)) return
  commentLikePending.add(comment.id)

  const wasLiked = Boolean(comment.liked)
  try {
    const data = wasLiked
      ? await interactionApi.unlikeComment(comment.id)
      : await interactionApi.likeComment(comment.id)
    comment.liked = data && data.liked !== undefined ? Boolean(data.liked) : !wasLiked
    if (data && data.likeCount !== undefined) {
      comment.likeCount = Number(data.likeCount) || 0
    } else {
      comment.likeCount = Math.max(0, (Number(comment.likeCount) || 0) + (wasLiked ? -1 : 1))
    }
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    commentLikePending.delete(comment.id)
  }
}

async function deleteComment(comment) {
  if (!comment) return
  try {
    await showConfirmDialog({
      title: '删除评论',
      message: '确定删除这条评论吗？',
      confirmButtonText: '删除',
      confirmButtonColor: '#ee0a24'
    })
  } catch (e) {
    return
  }

  try {
    await commentApi.remove(comment.id)
    comment.deleted = 1
    comment.content = ''
    if (post.value) {
      post.value.commentCount = Math.max(0, (Number(post.value.commentCount) || 0) - 1)
    }
    showToast('评论已删除')
  } catch (e) {
    // 错误已由拦截器提示
  }
}

/* ============================ 图片预览 ============================ */

function previewImage(index) {
  if (!imageList.value.length) return
  showImagePreview({
    images: imageList.value,
    startPosition: index
  })
}

// 路由参数变化（极少见）时重新加载
watch(postId, (val) => {
  if (!val) return
  resetPage()
  loadPost()
})

function resetPage() {
  // 丢弃在途的排序切换请求，避免旧数据写回新帖子
  sortSeq += 1
  commentSortLoading.value = false
  post.value = null
  author.value = null
  error.value = false
  comments.value = []
  commentCursor.value = ''
  commentHasMore.value = false
  commentError.value = false
  commentText.value = ''
  replyTarget.value = null
  Object.keys(repliesMap).forEach((key) => {
    delete repliesMap[key]
  })
}

/** 点赞 / 收藏 / 评论数变化时通知列表页就地更新 */
watch(
  () => [
    post.value && post.value.likeCount,
    post.value && post.value.collectCount,
    post.value && post.value.commentCount,
    post.value && post.value.liked,
    post.value && post.value.collected
  ],
  () => {
    if (!post.value) return
    emitPostUpdated({
      id: post.value.id,
      likeCount: post.value.likeCount,
      collectCount: post.value.collectCount,
      commentCount: post.value.commentCount,
      liked: post.value.liked,
      collected: post.value.collected
    })
  }
)

onMounted(() => {
  loadPost()
  window.addEventListener('scroll', onPageScroll, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onPageScroll)
})
</script>

<style scoped>
.post-detail-page {
  min-height: 100vh;
  padding-top: calc(48px + var(--safe-top));
  /* 只让出底部栏高度（8+36+8+safe）+ 一点呼吸，拖到底不留大片空白 */
  padding-bottom: calc(60px + var(--safe-bottom));
}

/* ============================ 顶部固定栏 ============================ */

.detail-nav {
  position: fixed;
  top: 0;
  left: 50%;
  z-index: 100;
  display: flex;
  align-items: center;
  box-sizing: border-box;
  width: 100%;
  max-width: var(--heimu-page-width);
  height: calc(48px + var(--safe-top));
  padding: var(--safe-top) 6px 0;
  background: #fff;
  border-bottom: 1px solid #ebedf0;
  transform: translateX(-50%);
}

.detail-nav__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 48px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #323233;
  cursor: pointer;
}

.detail-nav__tabs {
  display: flex;
  gap: 28px;
  margin: 0 auto;
}

.detail-nav__tab {
  position: relative;
  padding: 0 2px;
  height: 48px;
  border: 0;
  background: transparent;
  color: #969799;
  font-size: 16px;
  font-weight: 500;
  cursor: pointer;
}

.detail-nav__tab.is-active {
  color: #323233;
  font-weight: 700;
}

.detail-nav__tab.is-active::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 6px;
  width: 20px;
  height: 3px;
  border-radius: 2px;
  background: #1677ff;
  transform: translateX(-50%);
}

/* 正文顶部的编辑 / 删除 / 举报 */
.post-tools {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-bottom: 4px;
}

.comment-section {
  scroll-margin-top: calc(48px + var(--safe-top));
}

.comment-section__count {
  font-size: 16px;
  font-weight: 700;
  color: #323233;
}

.comment-section__sort {
  display: flex;
  align-items: center;
  gap: 14px;
}

.comment-sort__item {
  padding: 0;
  border: 0;
  background: transparent;
  color: #969799;
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  /*
   * 定宽 + 居中：激活态会把 font-weight 从 400 提到 600，
   * 中文两个字加粗后会变宽；不定宽的话两个按钮会互相挤动（切换时抖一下）。
   */
  width: 32px;
  text-align: center;
}

.comment-sort__item.is-active {
  color: #1989fa;
  font-weight: 600;
}

.comment-sort__loading {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* 固定占位：图标出现/消失不改变排序区宽度 */
  width: 12px;
  height: 12px;
}

.page-loading {
  padding: 80px 0;
  text-align: center;
}

/**
 * 导航栏右侧的动作按钮。
 *
 * 设计原则：**只有危险操作才用红色**。
 * 编辑、举报都是常规操作，用正文色即可 —— 否则两个彩色按钮并排，
 * 会跟标题抢注意力，也不符合"删除需要更谨慎"的视觉层级。
 */
.nav-actions {
  display: flex;
  align-items: center;
  gap: 0;
  /* 抵消最后一个按钮的 padding，让文字视觉上贴住右边 */
  margin-right: -6px;
}

.nav-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  /* 36px 高 + 左右各 6px：接近移动端推荐的 44px 触控区 */
  min-height: 36px;
  padding: 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #323233;
  font-size: 13px;
  font-weight: 400;
  line-height: 1;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}

.nav-action :deep(.van-icon) {
  font-size: 15px;
}

.nav-action--danger {
  color: #ee0a24;
}

/* 点击反馈用浅灰背景，比整块变透明更像"按钮" */
.nav-action:active {
  background: rgba(0, 0, 0, 0.05);
}

/* ============================ 正文 ============================ */

.post-article {
  padding: 16px 14px 14px;
  background: #fff;
}

.post-title {
  margin: 0;
  font-size: 20px;
  line-height: 1.45;
  font-weight: 700;
  color: #323233;
  word-break: break-word;
}

.post-author {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 12px;
}

.post-author__left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.post-author__avatar {
  width: 36px;
  height: 36px;
  font-size: 14px;
}

.post-author__info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.post-author__name {
  font-size: 13px;
  font-weight: 500;
  color: #646566;
  max-width: 160px;
}

.post-author__time {
  margin-top: 2px;
  font-size: 11px;
  color: #969799;
}

.post-status-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #fff7e8;
  color: #ed6a0c;
  font-size: 12px;
}

.post-status-tip.is-3,
.post-status-tip.is-5 {
  background: #ffecec;
  color: #ee0a24;
}

.post-content {
  margin-top: 14px;
}

.post-images {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 12px;
}

/* 只有一张图时给一个更舒服的展示尺寸 */
.post-images.is-single {
  grid-template-columns: minmax(0, 240px);
}

.post-images.is-single .post-image-item {
  aspect-ratio: 4 / 3;
}

.post-image-item {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border-radius: 8px;
  background: #f2f3f5;
  cursor: pointer;
}

.image-error {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 12px;
  color: #c8c9cc;
}

.post-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  font-size: 12px;
  color: #c8c9cc;
}

/* ============================ 操作栏 ============================ */

.post-action-bar {
  display: flex;
  align-items: center;
  justify-content: space-around;
  margin-top: 10px;
  padding: 10px 0;
  background: #fff;
}

.post-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 18px;
  border: 0;
  background: transparent;
  color: #646566;
  font-size: 13px;
  cursor: pointer;
}

.post-action:active {
  opacity: 0.6;
}

.post-action:disabled {
  opacity: 0.5;
  cursor: default;
}

.post-action.is-active {
  color: #ee0a24;
}

.post-action.is-collected {
  color: #ff976a;
}

/* ============================ 评论区 ============================ */

.comment-section {
  margin-top: 10px;
  padding: 14px;
  background: #fff;
  scroll-margin-top: 56px;
}

.comment-section__head {
  position: sticky;
  top: calc(48px + var(--safe-top));
  z-index: 60;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 0;
  padding: 10px 0 8px;
  background: #fff;
}

.comment-section__head h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: #323233;
}

.comment-section__head span {
  font-size: 12px;
}

.comment-more {
  padding: 14px 0 4px;
  text-align: center;
}

.comment-end {
  padding: 16px 0 4px;
  text-align: center;
  font-size: 12px;
  color: #c8c9cc;
}

/* ============================ 底部输入栏 ============================ */

.comment-bar {
  padding: 8px 12px calc(8px + var(--safe-bottom));
}

.comment-bar__reply {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  padding: 4px 8px;
  border-radius: 6px;
  background: #f2f3f5;
  font-size: 12px;
  color: #646566;
}

.comment-bar__reply span {
  flex: 1;
  min-width: 0;
}

.comment-bar__cancel {
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: #969799;
  cursor: pointer;
}

.comment-bar__row {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* 左侧「来说点什么吧」入口 */
.comment-bar__trigger {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 14px;
  border: 0;
  border-radius: 18px;
  background: #f2f3f5;
  color: #969799;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

/* 右侧点赞 / 收藏 / 评论数 */
.comment-bar__actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: none;
}

.comment-bar__action {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #323233;
  font-size: 11px;
  line-height: 1.2;
  cursor: pointer;
}

.comment-bar__action.is-active {
  color: #1989fa;
}

.comment-bar__action:disabled {
  opacity: 0.6;
}

.comment-bar__field {
  flex: 1;
  min-width: 0;
  padding: 8px 12px;
  border-radius: 18px;
  background: #f2f3f5;
}

.comment-bar__field :deep(.van-field__control) {
  max-height: 88px;
  font-size: 14px;
  line-height: 1.4;
}

.comment-bar__login {
  flex: 1;
  padding: 10px 12px;
  border: 1px solid #ebedf0;
  border-radius: 18px;
  background: #f7f8fa;
  color: #969799;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
/* ============================ 评论弹层 ============================ */

.comment-panel {
  padding: 14px 16px calc(14px + var(--safe-bottom));
}

.comment-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-size: 15px;
  font-weight: 600;
  color: #323233;
}

.comment-panel__close {
  padding: 4px;
  border: 0;
  background: transparent;
  color: #969799;
  cursor: pointer;
}

.comment-panel__field {
  padding: 10px 12px;
  border-radius: 10px;
  background: #f7f8fa;
}

.comment-panel__field :deep(.van-field__control) {
  font-size: 14px;
  line-height: 1.6;
}

/* 表情快捷条 */
.comment-panel__emoji {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.comment-emoji {
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: #f7f8fa;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.comment-emoji:active {
  background: #ebedf0;
}

.comment-panel__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 12px;
}

.comment-panel__cancel {
  padding: 0;
  border: 0;
  background: transparent;
  color: #969799;
  font-size: 13px;
  cursor: pointer;
}

/* 小黑盒风格：标题更大更黑、正文行距更松 */
.post-title {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--hm-text);
}

.post-content {
  font-size: 16px;
  line-height: 1.8;
  color: var(--hm-text);
}

.post-author__name {
  color: var(--hm-text);
}

.post-author__time {
  color: var(--hm-text-3);
}

.post-meta {
  color: var(--hm-text-3);
}
</style>
