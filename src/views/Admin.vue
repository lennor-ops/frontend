<template>
  <div class="admin-page">
    <van-nav-bar
      title="审核后台"
      left-arrow
      fixed
      placeholder
      safe-area-inset-top
      @click-left="goBack"
    >
      <template #right>
        <button type="button" class="nav-action" @click="refreshCurrent">刷新</button>
      </template>
    </van-nav-bar>

    <!-- 无权限 -->
    <div v-if="forbidden" class="admin-forbidden">
      <van-empty image="error" description="当前账号没有审核权限">
        <van-button round type="primary" size="small" @click="goHome">返回首页</van-button>
      </van-empty>
    </div>

    <template v-else>
      <van-tabs v-model:active="activeTab" class="admin-tabs" @change="onTabChange">
        <van-tab title="审核队列" />
        <van-tab title="举报队列" />
      </van-tabs>

      <!-- ==================== 审核队列 ==================== -->
      <div v-if="activeTab === 0" class="admin-body">
        <EmptyState
          v-if="auditState.error && !auditState.items.length"
          error
          description="审核队列加载失败"
          @retry="refreshCurrent"
        />
        <EmptyState
          v-else-if="auditState.loading && !auditState.items.length"
          loading
          description="审核队列加载中"
        />
        <EmptyState
          v-else-if="auditState.loaded && !auditState.items.length"
          description="当前没有待人工审核的内容"
        />

        <template v-else>
          <div
            v-for="item in auditState.items"
            :key="item.id"
            class="admin-card"
          >
            <div class="admin-card__head">
              <span class="admin-tag">待人工审核 · {{ bizTypeText(item.bizType) }}</span>
              <span class="admin-time">{{ formatTime(item.createdAt) }}</span>
            </div>

            <div class="admin-snapshot">
              <h4 v-if="parseSnapshot(item.contentSnapshot).title" class="admin-snapshot__title">
                {{ parseSnapshot(item.contentSnapshot).title }}
              </h4>
              <p class="admin-snapshot__content">
                {{ parseSnapshot(item.contentSnapshot).content || '（无内容快照）' }}
              </p>
            </div>

            <div class="admin-machine">
              <span>机审分数：{{ item.machineScore === undefined || item.machineScore === null ? '—' : item.machineScore }}</span>
              <span v-if="parseLabels(item.machineLabels).length">
                命中标签：{{ parseLabels(item.machineLabels).join('、') }}
              </span>
            </div>

            <div v-if="item.aiDecision" class="admin-ai">
              <span class="admin-ai__title">
                AI 建议：{{ aiDecisionText(item.aiDecision) }}
                <template v-if="item.aiScore !== null && item.aiScore !== undefined">
                  （{{ item.aiScore }}）
                </template>
              </span>
              <span v-if="item.aiCategories" class="admin-ai__meta">类别：{{ item.aiCategories }}</span>
              <p v-if="item.aiReason" class="admin-ai__reason">{{ item.aiReason }}</p>
            </div>

            <div class="admin-actions">
              <van-button
                size="small"
                type="success"
                :loading="auditActionId === item.id"
                @click="approveAudit(item)"
              >
                通过
              </van-button>
              <van-button
                size="small"
                type="danger"
                plain
                @click="openReject(item)"
              >
                拒绝
              </van-button>
              <van-button
                v-if="item.bizType === 'post'"
                size="small"
                plain
                @click="viewPost(item.bizId)"
              >
                查看帖子
              </van-button>
            </div>
          </div>

          <div v-if="auditState.error && auditState.items.length" class="list-error">
            <span>加载失败</span>
            <van-button class="list-error__btn" size="mini" plain type="primary" round @click="loadAudits(false)">
              重试
            </van-button>
          </div>

          <div v-if="auditState.hasMore" class="admin-more">
            <van-button
              size="small"
              plain
              round
              type="primary"
              :loading="auditState.loading"
              @click="loadAudits(false)"
            >
              加载更多
            </van-button>
          </div>
        </template>
      </div>

      <!-- ==================== 举报队列 ==================== -->
      <div v-else class="admin-body">
        <EmptyState
          v-if="reportState.error && !reportState.items.length"
          error
          description="举报队列加载失败"
          @retry="refreshCurrent"
        />
        <EmptyState
          v-else-if="reportState.loading && !reportState.items.length"
          loading
          description="举报队列加载中"
        />
        <EmptyState
          v-else-if="reportState.loaded && !reportState.items.length"
          description="当前没有待处理举报"
        />

        <template v-else>
          <div v-for="item in reportState.items" :key="item.id" class="admin-card">
            <div class="admin-card__head">
              <span class="admin-tag admin-tag--warn">
                {{ bizTypeText(item.bizType) }}举报
              </span>
              <span class="admin-time">{{ formatTime(item.createdAt) }}</span>
            </div>

            <p class="admin-report__line">
              <span class="admin-report__label">原因</span>
              <span>{{ reasonTypeText(item.reasonType) }}</span>
            </p>
            <p v-if="item.reason" class="admin-report__reason">{{ item.reason }}</p>
            <p class="admin-report__line">
              <span class="admin-report__label">对象</span>
              <span>{{ item.bizType }} #{{ item.bizId }}</span>
              <span class="admin-report__label admin-report__label--gap">举报人</span>
              <span>#{{ item.reporterId }}</span>
            </p>

            <div class="admin-actions">
              <van-button
                v-if="item.bizType === 'post'"
                size="small"
                type="danger"
                plain
                @click="openTakedown(item)"
              >
                下架帖子
              </van-button>
              <van-button
                v-if="item.bizType === 'post'"
                size="small"
                plain
                @click="viewPost(item.bizId)"
              >
                查看帖子
              </van-button>
            </div>
          </div>

          <div v-if="reportState.error && reportState.items.length" class="list-error">
            <span>加载失败</span>
            <van-button class="list-error__btn" size="mini" plain type="primary" round @click="loadReports(false)">
              重试
            </van-button>
          </div>

          <div v-if="reportState.hasMore" class="admin-more">
            <van-button
              size="small"
              plain
              round
              type="primary"
              :loading="reportState.loading"
              @click="loadReports(false)"
            >
              加载更多
            </van-button>
          </div>
        </template>
      </div>
    </template>

    <!-- 拒绝审核弹窗 -->
    <van-dialog
      v-model:show="showRejectDialog"
      title="拒绝原因"
      show-cancel-button
      confirm-button-text="确认拒绝"
      confirm-button-color="#ee0a24"
      :before-close="beforeRejectClose"
    >
      <div class="admin-dialog">
        <van-field
          v-model="rejectRemark"
          type="textarea"
          rows="3"
          maxlength="200"
          show-word-limit
          placeholder="填写拒绝原因，会同步给作者"
        />
      </div>
    </van-dialog>

    <!-- 下架帖子弹窗 -->
    <van-dialog
      v-model:show="showTakedownDialog"
      title="下架帖子"
      show-cancel-button
      confirm-button-text="确认下架"
      confirm-button-color="#ee0a24"
      :before-close="beforeTakedownClose"
    >
      <div class="admin-dialog">
        <p class="admin-dialog__hint">
          即将下架帖子 #{{ takedownTarget ? takedownTarget.bizId : '' }}
        </p>
        <van-field
          v-model="takedownRemark"
          type="textarea"
          rows="3"
          maxlength="200"
          show-word-limit
          placeholder="填写下架原因"
        />
      </div>
    </van-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { adminApi } from '@/api'
import { formatTime } from '@/utils/format'
import EmptyState from '@/components/EmptyState.vue'

const router = useRouter()

const activeTab = ref(0)
const forbidden = ref(false)

const auditState = reactive({
  items: [],
  cursor: '',
  hasMore: false,
  loading: false,
  error: false,
  loaded: false
})

const reportState = reactive({
  items: [],
  cursor: '',
  hasMore: false,
  loading: false,
  error: false,
  loaded: false
})

const auditActionId = ref(null)

const showRejectDialog = ref(false)
const rejectTarget = ref(null)
const rejectRemark = ref('')

const showTakedownDialog = ref(false)
const takedownTarget = ref(null)
const takedownRemark = ref('')

/* ============================ 文案映射 ============================ */

function bizTypeText(type) {
  switch (type) {
    case 'post':
      return '帖子'
    case 'comment':
      return '评论'
    case 'user':
      return '用户'
    default:
      return type || '内容'
  }
}

/** AI 审核结论 → 中文，管理员扫一眼就知道 AI 想干什么 */
function aiDecisionText(decision) {
  switch (decision) {
    case 'PASS':
      return '通过'
    case 'REVIEW':
      return '存疑'
    case 'REJECT':
      return '违规'
    default:
      return decision || '—'
  }
}

function reasonTypeText(type) {
  switch (type) {
    case 'spam':
      return '垃圾广告'
    case 'porn':
      return '色情低俗'
    case 'abuse':
      return '人身攻击'
    case 'illegal':
      return '违法违规'
    case 'other':
      return '其他'
    default:
      return type || '未说明'
  }
}

/**
 * 解析内容快照。
 * 后端字段可能是纯文本，也可能是 JSON 字符串（{ title, content }）。
 */
function parseSnapshot(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return { title: '', content: '' }
  }
  if (typeof raw === 'object') {
    return {
      title: raw.title || '',
      content: raw.content || raw.summary || JSON.stringify(raw)
    }
  }
  const text = String(raw)
  if (/^\s*\{/.test(text)) {
    try {
      const obj = JSON.parse(text)
      if (obj && typeof obj === 'object') {
        return {
          title: obj.title || '',
          content: obj.content || obj.summary || text
        }
      }
    } catch (e) {
      // 不是合法 JSON，按普通文本展示
    }
  }
  return { title: '', content: text }
}

/** machineLabels 可能是数组、JSON 字符串或逗号分隔字符串 */
function parseLabels(labels) {
  if (!labels) return []
  if (Array.isArray(labels)) return labels.map((item) => String(item))
  if (typeof labels === 'string') {
    try {
      const parsed = JSON.parse(labels)
      if (Array.isArray(parsed)) return parsed.map((item) => String(item))
    } catch (e) {
      // 忽略，按逗号分隔处理
    }
    return labels
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

/* ============================ 数据加载 ============================ */

async function loadAudits(reset = true) {
  if (auditState.loading) return
  auditState.loading = true
  auditState.error = false
  if (reset) {
    auditState.items = []
    auditState.cursor = ''
    auditState.hasMore = false
  }

  try {
    // status=2 表示待人工审核（按项目约定）
    const data = await adminApi.getAudits({
      status: 2,
      cursor: reset ? '' : auditState.cursor,
      size: 20
    })
    const items = data && Array.isArray(data.items) ? data.items : []
    auditState.items = reset ? items : auditState.items.concat(items)
    auditState.cursor = (data && data.nextCursor) || ''
    auditState.hasMore = Boolean(data && data.hasMore) && Boolean(auditState.cursor)
    auditState.loaded = true
  } catch (e) {
    if (e && e.status === 403) {
      forbidden.value = true
    } else {
      auditState.error = true
    }
  } finally {
    auditState.loading = false
  }
}

async function loadReports(reset = true) {
  if (reportState.loading) return
  reportState.loading = true
  reportState.error = false
  if (reset) {
    reportState.items = []
    reportState.cursor = ''
    reportState.hasMore = false
  }

  try {
    // status=0 表示待处理（枚举以后端为准）
    const data = await adminApi.getReports({
      status: 0,
      cursor: reset ? '' : reportState.cursor,
      size: 20
    })
    const items = data && Array.isArray(data.items) ? data.items : []
    reportState.items = reset ? items : reportState.items.concat(items)
    reportState.cursor = (data && data.nextCursor) || ''
    reportState.hasMore = Boolean(data && data.hasMore) && Boolean(reportState.cursor)
    reportState.loaded = true
  } catch (e) {
    if (e && e.status === 403) {
      forbidden.value = true
    } else {
      reportState.error = true
    }
  } finally {
    reportState.loading = false
  }
}

function refreshCurrent() {
  if (activeTab.value === 0) loadAudits(true)
  else loadReports(true)
}

function onTabChange(index) {
  if (index === 0) {
    if (!auditState.loaded) loadAudits(true)
  } else if (!reportState.loaded) {
    loadReports(true)
  }
}

/* ============================ 审核操作 ============================ */

async function approveAudit(item) {
  if (!item || auditActionId.value) return
  auditActionId.value = item.id
  try {
    await adminApi.approveAudit(item.id)
    showToast('已通过审核')
    auditState.items = auditState.items.filter((row) => row.id !== item.id)
  } catch (e) {
    // 错误已由拦截器提示
  } finally {
    auditActionId.value = null
  }
}

function openReject(item) {
  rejectTarget.value = item
  rejectRemark.value = ''
  showRejectDialog.value = true
}

async function beforeRejectClose(action) {
  if (action !== 'confirm') return true
  const remark = rejectRemark.value.trim()
  if (!remark) {
    showToast('请填写拒绝原因')
    return false
  }
  if (!rejectTarget.value) return false

  try {
    await adminApi.rejectAudit(rejectTarget.value.id, remark)
    showToast('已拒绝该内容')
    auditState.items = auditState.items.filter((row) => row.id !== rejectTarget.value.id)
    rejectTarget.value = null
    return true
  } catch (e) {
    return false
  }
}

/* ============================ 举报处理 ============================ */

function openTakedown(item) {
  if (!item) return
  takedownTarget.value = item
  takedownRemark.value = ''
  showTakedownDialog.value = true
}

async function beforeTakedownClose(action) {
  if (action !== 'confirm') return true
  const remark = takedownRemark.value.trim()
  if (!remark) {
    showToast('请填写下架原因')
    return false
  }
  const target = takedownTarget.value
  if (!target || !target.bizId) return false

  try {
    await adminApi.takedownPost(target.bizId, remark)
    showToast('帖子已下架')
    takedownTarget.value = null
    // 下架后刷新举报队列，拿到最新状态
    loadReports(true)
    return true
  } catch (e) {
    return false
  }
}

/* ============================ 导航 ============================ */

function goBack() {
  if (window.history.length > 1) router.back()
  else router.replace('/')
}

function goHome() {
  router.replace('/')
}

function viewPost(postId) {
  if (postId === undefined || postId === null) return
  router.push(`/post/${postId}`)
}

onMounted(() => {
  loadAudits(true)
})
</script>

<style scoped>
.admin-page {
  min-height: 100vh;
  padding-bottom: calc(24px + var(--safe-bottom));
}

.nav-action {
  padding: 0;
  border: 0;
  background: transparent;
  color: #1989fa;
  font-size: 13px;
  cursor: pointer;
}

.admin-forbidden {
  padding-top: 60px;
}

.admin-tabs {
  background: #fff;
}

.admin-body {
  min-height: 320px;
  padding: 12px;
}

.admin-card {
  margin-bottom: 12px;
  padding: 14px;
  border-radius: 10px;
  background: #fff;
}

.admin-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.admin-tag {
  padding: 2px 8px;
  border-radius: 999px;
  background: #e8f3ff;
  color: #1989fa;
  font-size: 11px;
}

.admin-tag--warn {
  background: #fff7e8;
  color: #ed6a0c;
}

.admin-time {
  font-size: 11px;
  color: #c8c9cc;
}

.admin-snapshot {
  margin-top: 10px;
  padding: 10px;
  border-radius: 8px;
  background: #f7f8fa;
}

.admin-snapshot__title {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 600;
  color: #323233;
  word-break: break-word;
}

.admin-snapshot__content {
  margin: 0;
  max-height: 220px;
  overflow-y: auto;
  font-size: 13px;
  line-height: 1.6;
  color: #646566;
  white-space: pre-wrap;
  word-break: break-word;
}

.admin-machine {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
  font-size: 12px;
  color: #969799;
}

.admin-ai {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #eef4ff;
  font-size: 12px;
  color: #646566;
}

.admin-ai__title {
  font-weight: 600;
  color: #2f6fed;
}

.admin-ai__reason {
  margin: 0;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}

.admin-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.admin-report__line {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 10px 0 0;
  font-size: 13px;
  color: #323233;
}

.admin-report__label {
  color: #969799;
  font-size: 12px;
}

.admin-report__label--gap {
  margin-left: 12px;
}

.admin-report__reason {
  margin: 8px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: #f7f8fa;
  font-size: 13px;
  line-height: 1.5;
  color: #646566;
  white-space: pre-wrap;
  word-break: break-word;
}

.admin-more {
  padding: 8px 0;
  text-align: center;
}

.admin-dialog {
  padding: 16px;
}

.admin-dialog__hint {
  margin: 0 0 10px;
  font-size: 13px;
  color: #646566;
}
</style>
