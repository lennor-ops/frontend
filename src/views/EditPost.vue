<template>
  <div class="edit-post-page">
    <van-nav-bar
      title="编辑帖子"
      left-arrow
      fixed
      placeholder
      safe-area-inset-top
      @click-left="goBack"
    />

    <!-- 加载中 -->
    <div v-if="loading" class="page-loading">
      <van-loading size="24px" vertical>加载中...</van-loading>
    </div>

    <!-- 加载失败 / 无权编辑 -->
    <EmptyState
      v-else-if="error"
      error
      description="帖子加载失败或无权编辑"
      @retry="loadPost"
    />

    <van-form v-else class="edit-form" @submit="onSubmit">
      <van-cell-group inset class="edit-group">
        <!-- 板块不可改：后端 PATCH /posts/{id} 不接受 topicId -->
        <van-field v-model="topicName" label="板块" readonly placeholder="-" />

        <van-field
          v-model="title"
          name="title"
          label="标题"
          placeholder="起一个吸引人的标题（4-120 字）"
          maxlength="120"
          show-word-limit
          clearable
          :rules="titleRules"
        />
      </van-cell-group>

      <!-- 正文 -->
      <div class="edit-content">
        <van-field
          v-model="content"
          name="content"
          type="textarea"
          rows="10"
          maxlength="20000"
          show-word-limit
          placeholder="分享你的游戏故事、攻略心得或吐槽..."
          :rules="contentRules"
        />
      </div>

      <!-- 配图 -->
      <div class="edit-upload">
        <div class="edit-section-title">
          <span>配图</span>
          <span class="text-secondary">最多 9 张，单张不超过 5MB</span>
        </div>
        <van-uploader
          v-model="fileList"
          :max-count="9"
          :max-size="5 * 1024 * 1024"
          accept="image/*"
          :after-read="afterRead"
          @oversize="onOversize"
        />
        <p class="edit-upload__tip">删除图片只影响这篇帖子，不会删除服务器上的文件</p>
      </div>

      <!-- 提交 -->
      <div class="edit-actions">
        <van-button
          block
          round
          type="primary"
          native-type="submit"
          :loading="submitting"
          loading-text="保存中..."
        >
          保存修改
        </van-button>
        <p class="edit-actions__tip">已发布的帖子修改后会重新进入审核</p>
      </div>
    </van-form>
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import { postApi, uploadApi } from '@/api'
import EmptyState from '@/components/EmptyState.vue'

const route = useRoute()
const router = useRouter()

const postId = computed(() => String(route.params.id || ''))

const loading = ref(true)
const error = ref(false)
const submitting = ref(false)

const topicName = ref('')
const title = ref('')
const content = ref('')
const fileList = ref([])
const images = ref([])

const titleRules = [
  { required: true, message: '请输入标题' },
  {
    validator: (value) => (value || '').trim().length >= 4,
    message: '标题至少需要 4 个字'
  }
]

const contentRules = [
  { required: true, message: '请输入正文内容' },
  {
    validator: (value) => (value || '').trim().length > 0,
    message: '正文不能为空'
  }
]

/** 是否有图片正在上传 */
const hasUploadingImage = computed(() =>
  fileList.value.some((item) => item && item.status === 'uploading')
)

/* ============================ 加载原帖 ============================ */

async function loadPost() {
  loading.value = true
  error.value = false
  try {
    const post = await postApi.getPost(postId.value)

    if (!post) throw new Error('帖子不存在')
    // 后端会返回 isMine，非作者直接弹回详情页（编辑页只对作者有意义）
    if (!post.isMine) {
      showToast('只能编辑自己的帖子')
      router.replace(`/post/${postId.value}`)
      return
    }

    title.value = post.title || ''
    content.value = post.content || ''
    topicName.value = post.topicName || ''
    // 后端给的是 url 数组，van-uploader 需要 fileList（带 status）
    fileList.value = (post.images || [])
      .filter((url) => typeof url === 'string' && url !== '')
      .map((url) => ({ url: assetUrl(url), serverUrl: url, isImage: true, status: 'done' }))
  } catch (e) {
    error.value = true
  } finally {
    loading.value = false
  }
}

/* ============================ 图片上传 ============================ */

/**
 * 新选的图片先上传，拿回 url 再挂到 fileList 上。
 * 与 Publish.vue 保持一致：上传失败那项会标红，但不阻断其它图片。
 */
async function afterRead(file) {
  const items = Array.isArray(file) ? file : [file]
  for (const item of items) {
    if (!item || !item.file) continue
    item.status = 'uploading'
    item.message = '上传中...'
    try {
      const data = await uploadApi.uploadImage(item.file)
      if (!data || !data.url) throw new Error('上传返回为空')
      // serverUrl 存后端相对路径（提交用），url 存绝对地址（预览用）
      item.serverUrl = data.url
      item.url = assetUrl(data.url)
      item.status = 'done'
      item.message = ''
    } catch (e) {
      item.status = 'failed'
      item.message = '上传失败'
      showToast('图片上传失败，请重试')
    }
  }
}

function onOversize() {
  showToast('单张图片不能超过 5MB')
}

// 以 fileList 为准同步 images：用户删掉某张图，提交时就不会带上它
watch(
  fileList,
  (list) => {
    images.value = (list || [])
      .map((item) => (item && (item.serverUrl || item.url) ? (item.serverUrl || item.url) : ''))
      .filter((url) => typeof url === 'string' && url !== '')
  },
  { deep: true }
)

/* ============================ 提交 ============================ */

async function onSubmit() {
  if (submitting.value) return
  if (hasUploadingImage.value) {
    showToast('图片还在上传中，请稍候')
    return
  }
  if (!title.value.trim() || !content.value.trim()) {
    showToast('请填写标题和正文')
    return
  }

  submitting.value = true
  try {
    const data = await postApi.update(postId.value, {
      title: title.value.trim(),
      content: content.value.trim(),
      images: images.value
    })

    // 后端返回 {id, status}：已发布的帖子改完会变成 1（审核中）
    const status = data ? Number(data.status) : null
    if (status === 1) {
      showToast('已提交审核，通过后恢复展示')
    } else {
      showToast('保存成功')
    }
    router.replace(`/post/${postId.value}`)
  } catch (e) {
    // 错误已由 request.js 拦截器统一提示
  } finally {
    submitting.value = false
  }
}

/* ============================ 导航 ============================ */

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace(`/post/${postId.value}`)
}

onMounted(loadPost)
</script>

<style scoped>
.edit-post-page {
  min-height: 100vh;
  padding-bottom: calc(20px + var(--safe-bottom));
}

.page-loading {
  padding: 60px 0;
  text-align: center;
}

.edit-form {
  padding: 8px 0 20px;
}

.edit-content {
  margin: 12px 16px 0;
  background: #fff;
  border-radius: 8px;
  overflow: hidden;
}

.edit-upload {
  margin: 16px;
}

.edit-section-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 14px;
  color: #323233;
}

.text-secondary {
  font-size: 12px;
  color: #969799;
}

.edit-upload__tip {
  margin: 8px 0 0;
  font-size: 12px;
  color: #c8c9cc;
}

.edit-actions {
  margin: 24px 16px 0;
}

.edit-actions__tip {
  margin: 10px 0 0;
  text-align: center;
  font-size: 12px;
  color: #969799;
}
</style>
