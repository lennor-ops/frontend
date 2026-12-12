<template>
  <div class="publish-page">
    <van-nav-bar title="发布帖子" left-arrow fixed placeholder safe-area-inset-top @click-left="goBack" />

    <van-form class="publish-form" @submit="onSubmit">
      <!-- 标题 + 板块 -->
      <van-cell-group inset class="publish-group">
        <van-field
          v-model="title"
          name="title"
          label="标题"
          placeholder="起一个吸引人的标题（2-80 字）"
          maxlength="80"
          show-word-limit
          clearable
          :rules="titleRules"
        />

        <van-field
          v-model="topicName"
          name="topic"
          label="板块"
          placeholder="请选择板块"
          readonly
          is-link
          :rules="topicRules"
          @click="openPicker"
        />
      </van-cell-group>

      <div v-if="topicError" class="publish-topic-error" @click="loadTopics">
        <van-icon name="warning-o" />
        <span>板块加载失败，点击重试</span>
      </div>

      <!-- 正文 -->
      <div class="publish-content">
        <van-field
          v-model="content"
          name="content"
          type="textarea"
          rows="8"
          maxlength="5000"
          show-word-limit
          placeholder="分享你的游戏故事、攻略心得或吐槽..."
          :rules="contentRules"
        />
      </div>

      <!-- 图片上传 -->
      <div class="publish-upload">
        <div class="publish-section-title">
          <span>配图</span>
          <span class="text-secondary">选填，最多 9 张，单张不超过 5MB</span>
        </div>
        <van-uploader
          v-model="fileList"
          :max-count="9"
          :max-size="5 * 1024 * 1024"
          accept="image/*"
          :after-read="afterRead"
          @oversize="onOversize"
        />
        <p class="publish-upload__tip">图片会先上传到服务器，上传完成后再提交帖子</p>
      </div>

      <!-- 提交 -->
      <div class="publish-actions">
        <van-button
          block
          round
          type="primary"
          native-type="submit"
          :loading="submitting"
          loading-text="发布中..."
        >
          发布
        </van-button>
        <p class="publish-actions__tip">发布前请确认内容符合社区规范</p>
      </div>
    </van-form>

    <!-- 板块选择器 -->
    <van-popup v-model:show="showPicker" position="bottom" round>
      <van-picker
        title="选择板块"
        :columns="topicColumns"
        @confirm="onTopicConfirm"
        @cancel="showPicker = false"
      />
    </van-popup>
  </div>
</template>

<script setup>
import { assetUrl } from '@/utils/asset'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import { postApi, topicApi, uploadApi } from '@/api'

const route = useRoute()
const router = useRouter()

const topics = ref([])
const topicId = ref(null)
const topicName = ref('')
const topicError = ref(false)

const title = ref('')
const content = ref('')
const fileList = ref([])
const images = ref([])
const submitting = ref(false)
const showPicker = ref(false)

const topicColumns = computed(() =>
  topics.value.map((topic) => ({
    text: topic.name || `板块 ${topic.id}`,
    value: topic.id
  }))
)

/** 是否有图片正在上传 */
const hasUploadingImage = computed(() =>
  fileList.value.some((item) => item && item.status === 'uploading')
)

const titleRules = [
  { required: true, message: '请输入标题' },
  {
    validator: (value) => (value || '').trim().length >= 2,
    message: '标题至少需要 2 个字'
  }
]

const contentRules = [
  { required: true, message: '请输入正文内容' },
  {
    validator: (value) => (value || '').trim().length > 0,
    message: '正文不能为空'
  }
]

const topicRules = [
  {
    validator: () => Boolean(topicId.value),
    message: '请选择板块'
  }
]

/* ============================ 板块 ============================ */

async function loadTopics() {
  topicError.value = false
  try {
    const data = await topicApi.getTopics()
    topics.value = Array.isArray(data) ? data : []
    // 地址栏带过来的预选板块
    applyQueryTopic()
  } catch (e) {
    topicError.value = true
  }
}

function applyQueryTopic() {
  if (topicId.value) return
  const queryId = route.query.topicId
  const querySlug = route.query.topicSlug

  let matched = null
  if (queryId !== undefined && queryId !== '') {
    matched = topics.value.find((topic) => String(topic.id) === String(queryId))
  }
  if (!matched && querySlug) {
    matched = topics.value.find((topic) => topic.slug === querySlug)
  }
  if (matched) {
    topicId.value = matched.id
    topicName.value = matched.name || ''
  }
}

function openPicker() {
  if (!topicColumns.value.length) {
    showToast(topicError.value ? '板块加载失败，请先重试' : '板块加载中，请稍候')
    return
  }
  showPicker.value = true
}

function onTopicConfirm({ selectedOptions }) {
  const option = selectedOptions && selectedOptions[0]
  if (option) {
    topicId.value = option.value
    topicName.value = option.text
  }
  showPicker.value = false
}

/* ============================ 图片上传 ============================ */

/**
 * van-uploader 读取文件后的回调
 * 单张选择时 file 是对象，多选时是数组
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

// 以 fileList 为准同步 images，用户删除图片后自动剔除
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
  if (!topicId.value) {
    showToast('请选择板块')
    return
  }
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
    const data = await postApi.create({
      topicId: topicId.value,
      title: title.value.trim(),
      content: content.value.trim(),
      images: images.value
    })

    const status = data ? Number(data.status) : null
    const id = data ? data.id : null

    if (status === 2) {
      showToast('发布成功')
      if (id !== null && id !== undefined) router.push(`/post/${id}`)
      else router.replace('/')
    } else if (status === 1) {
      showToast('已提交审核，通过后自动发布')
      router.replace('/me')
    } else if (status === 3) {
      showToast('内容未通过审核，请修改后重试')
    } else {
      showToast('提交成功')
      router.replace('/')
    }
  } catch (e) {
    // 错误提示已由请求拦截器统一处理
  } finally {
    submitting.value = false
  }
}

/* ============================ 导航 ============================ */

function goBack() {
  if (window.history.state && window.history.state.back) {
    router.back()
  } else {
    router.replace('/')
  }
}

onMounted(loadTopics)
</script>

<style scoped>
/**
 * 发布页整页不滚：导航栏固定，只有表单区域滚动。
 * 整页跟着滚会让人觉得页面「在飘」，编辑器类页面都该这样。
 */
/*
 * 用 fixed + inset:0 把页面钉死在视口上，高度随设备自适应，
 * 键盘弹出（Android adjustResize）时视口变小，这里自动跟着缩，
 * 只有 .publish-form 内部滚动，导航栏和发布按钮永远不动。
 */
.publish-page {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #f7f8fa;
}

.publish-form {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 12px 0 calc(32px + var(--safe-bottom));
}

/* 导航栏的占位块别被 flex 压缩 */
.publish-page :deep(.van-nav-bar__placeholder) {
  flex: none;
}

.publish-group {
  margin-bottom: 0;
}

.publish-topic-error {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 8px 16px 0;
  padding: 8px 12px;
  border-radius: 8px;
  background: #fff7e8;
  color: #ed6a0c;
  font-size: 12px;
  cursor: pointer;
}

.publish-content {
  margin: 10px 16px 0;
  border-radius: 10px;
  background: #fff;
  overflow: hidden;
}

.publish-content :deep(.van-field__body) {
  padding: 4px 0;
}

.publish-content :deep(.van-field__control) {
  min-height: 168px;
  font-size: 15px;
  line-height: 1.7;
}

.publish-upload {
  margin: 10px 16px 0;
  padding: 14px;
  border-radius: 10px;
  background: #fff;
}

.publish-section-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 14px;
  font-weight: 500;
  color: #323233;
}

.publish-section-title .text-secondary {
  font-size: 11px;
  font-weight: 400;
}

.publish-upload__tip {
  margin: 10px 0 0;
  font-size: 11px;
  color: #c8c9cc;
}

.publish-actions {
  padding: 24px 16px 0;
}

.publish-actions__tip {
  margin: 12px 0 0;
  text-align: center;
  font-size: 12px;
  color: #c8c9cc;
}

:deep(.van-cell-group--inset) {
  margin: 0 16px;
  border-radius: 10px;
}

:deep(.van-field__label) {
  width: 52px;
}
</style>
