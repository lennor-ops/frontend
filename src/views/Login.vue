<template>
  <div class="login-page">
    <!-- 顶部返回 -->
    <button type="button" class="login-back" aria-label="返回首页" @click="goHome">
      <van-icon name="arrow-left" size="20" />
    </button>

    <!-- 品牌区 -->
    <div class="login-hero">
      <div class="login-logo">黑盒</div>
      <h1 class="login-title">游戏社区论坛</h1>
      <p class="login-subtitle">记录游戏瞬间，遇见同好玩家</p>
    </div>

    <div class="login-card">
      <van-tabs v-model:active="activeTab" animated swipeable>
        <!-- ==================== 登录 ==================== -->
        <van-tab title="登录">
          <van-form class="login-form" @submit="onLoginSubmit">
            <van-cell-group inset>
              <van-field
                v-model="loginForm.username"
                name="username"
                label="用户名"
                placeholder="请输入用户名"
                autocomplete="username"
                clearable
                :rules="loginUsernameRules"
              />
              <van-field
                v-model="loginForm.password"
                type="password"
                name="password"
                label="密码"
                placeholder="请输入密码"
                autocomplete="current-password"
                clearable
                :rules="loginPasswordRules"
              />
            </van-cell-group>

            <div class="login-actions">
              <van-button
                block
                round
                type="primary"
                native-type="submit"
                :loading="submitting"
                loading-text="登录中..."
              >
                登录
              </van-button>
            </div>

            <p class="login-tip">
              还没有账号？
              <button type="button" class="login-link" @click="activeTab = 1">立即注册</button>
            </p>
          </van-form>
        </van-tab>

        <!-- ==================== 注册 ==================== -->
        <van-tab title="注册">
          <van-form class="login-form" @submit="onRegisterSubmit">
            <van-cell-group inset>
              <van-field
                v-model="registerForm.username"
                name="username"
                label="用户名"
                placeholder="4-20 位字母、数字或下划线"
                autocomplete="username"
                clearable
                :rules="registerUsernameRules"
                @blur="checkUsernameAvailable"
                @update:model-value="usernameAvailable = null"
              >
                <template #button>
                  <span v-if="usernameChecking" class="username-hint">检查中...</span>
                  <span
                    v-else-if="usernameAvailable === true"
                    class="username-hint username-hint--ok"
                  >
                    可用
                  </span>
                  <span
                    v-else-if="usernameAvailable === false"
                    class="username-hint username-hint--bad"
                  >
                    已被占用
                  </span>
                </template>
              </van-field>

              <van-field
                v-model="registerForm.email"
                type="email"
                name="email"
                label="邮箱"
                placeholder="用于找回账号"
                autocomplete="email"
                clearable
                :rules="emailRules"
              />

              <van-field
                v-model="registerForm.password"
                type="password"
                name="password"
                label="密码"
                placeholder="6-32 位密码"
                autocomplete="new-password"
                clearable
                :rules="registerPasswordRules"
              />

              <van-field
                v-model="registerForm.confirmPassword"
                type="password"
                name="confirmPassword"
                label="确认密码"
                placeholder="请再次输入密码"
                autocomplete="new-password"
                clearable
                :rules="confirmPasswordRules"
              />
            </van-cell-group>

            <div class="login-actions">
              <van-button
                block
                round
                type="primary"
                native-type="submit"
                :loading="submitting"
                loading-text="注册中..."
              >
                注册并登录
              </van-button>
            </div>

            <p class="login-tip">
              已有账号？
              <button type="button" class="login-link" @click="activeTab = 0">返回登录</button>
            </p>
          </van-form>
        </van-tab>
      </van-tabs>
    </div>

    <p class="login-footer">登录即表示同意社区公约，请勿发布违规内容</p>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import { authApi } from '@/api'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

/** 0 = 登录，1 = 注册 */
const activeTab = ref(0)
const submitting = ref(false)

const loginForm = reactive({
  username: '',
  password: ''
})

const registerForm = reactive({
  username: '',
  email: '',
  password: '',
  confirmPassword: ''
})

const usernameChecking = ref(false)
/** null = 未检查，true = 可用，false = 已占用 */
const usernameAvailable = ref(null)

/* ============================ 校验规则 ============================ */

const USERNAME_PATTERN = /^[A-Za-z0-9_]{4,20}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const loginUsernameRules = [{ required: true, message: '请输入用户名' }]
const loginPasswordRules = [{ required: true, message: '请输入密码' }]

const registerUsernameRules = [
  { required: true, message: '请输入用户名' },
  {
    validator: (value) => USERNAME_PATTERN.test(value || ''),
    message: '用户名为 4-20 位字母、数字或下划线'
  }
]

const emailRules = [
  { required: true, message: '请输入邮箱' },
  {
    validator: (value) => EMAIL_PATTERN.test(value || ''),
    message: '邮箱格式不正确'
  }
]

const registerPasswordRules = [
  { required: true, message: '请输入密码' },
  {
    validator: (value) => {
      const len = (value || '').length
      return len >= 6 && len <= 32
    },
    message: '密码长度为 6-32 位'
  }
]

const confirmPasswordRules = [
  { required: true, message: '请再次输入密码' },
  {
    validator: (value) => value === registerForm.password,
    message: '两次输入的密码不一致'
  }
]

/* ============================ 工具函数 ============================ */

/** 只允许站内跳转，防止开放重定向 */
function safeRedirect(target) {
  if (typeof target !== 'string') return '/'
  if (!target.startsWith('/') || target.startsWith('//')) return '/'
  return target
}

function goHome() {
  router.replace('/')
}

/** 登录成功后的统一跳转 */
function afterLoginSuccess(data) {
  userStore.setLogin(data)
  showToast('登录成功')
  const redirect = safeRedirect(route.query.redirect)
  router.replace(redirect)
}

/** 注册时异步检查用户名是否可用（失败时静默） */
async function checkUsernameAvailable() {
  const username = registerForm.username.trim()
  usernameAvailable.value = null
  if (!USERNAME_PATTERN.test(username)) return

  usernameChecking.value = true
  try {
    const data = await authApi.checkUsername(username)
    usernameAvailable.value = Boolean(data && data.available)
  } catch (e) {
    usernameAvailable.value = null
  } finally {
    usernameChecking.value = false
  }
}

/* ============================ 提交 ============================ */

async function onLoginSubmit() {
  if (submitting.value) return
  submitting.value = true
  try {
    const data = await authApi.login({
      username: loginForm.username.trim(),
      password: loginForm.password
    })
    afterLoginSuccess(data)
  } catch (e) {
    // 错误提示已由请求拦截器统一处理
  } finally {
    submitting.value = false
  }
}

async function onRegisterSubmit() {
  if (submitting.value) return
  submitting.value = true

  const username = registerForm.username.trim()
  const password = registerForm.password

  try {
    await authApi.register({
      username,
      password,
      email: registerForm.email.trim()
    })
  } catch (e) {
    // 注册失败（用户名占用 / 参数错误等）已由拦截器提示
    submitting.value = false
    return
  }

  // 注册成功后自动登录，省去用户再输一次密码
  try {
    const data = await authApi.login({ username, password })
    afterLoginSuccess(data)
  } catch (e) {
    showToast('注册成功，请手动登录')
    activeTab.value = 0
    loginForm.username = username
    registerForm.password = ''
    registerForm.confirmPassword = ''
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.login-page {
  position: relative;
  min-height: 100vh;
  padding: var(--safe-top) 0 24px;
  background: linear-gradient(180deg, #e8f3ff 0%, #f7f8fa 42%, #f7f8fa 100%);
}

.login-back {
  position: absolute;
  top: calc(12px + var(--safe-top));
  left: 12px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.7);
  color: #323233;
  cursor: pointer;
}

.login-hero {
  padding: 64px 24px 26px;
  text-align: center;
}

.login-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: 18px;
  background: linear-gradient(135deg, #1989fa, #39c5bb);
  color: #fff;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 1px;
  box-shadow: 0 8px 20px rgba(25, 137, 250, 0.28);
}

.login-title {
  margin: 16px 0 6px;
  font-size: 22px;
  font-weight: 700;
  color: #323233;
}

.login-subtitle {
  margin: 0;
  font-size: 13px;
  color: #969799;
}

.login-card {
  margin: 0 12px;
  padding: 4px 0 18px;
  background: #fff;
  border-radius: 14px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
  overflow: hidden;
}

.login-form {
  padding-top: 8px;
}

.login-actions {
  padding: 24px 20px 0;
}

.login-tip {
  margin: 16px 0 0;
  text-align: center;
  font-size: 13px;
  color: #969799;
}

.login-link {
  padding: 0;
  border: 0;
  background: transparent;
  color: #1989fa;
  font-size: 13px;
  cursor: pointer;
}

.login-footer {
  margin: 20px 24px 0;
  text-align: center;
  font-size: 12px;
  line-height: 1.6;
  color: #c8c9cc;
}

.username-hint {
  font-size: 12px;
  color: #969799;
}

.username-hint--ok {
  color: #07c160;
}

.username-hint--bad {
  color: #ee0a24;
}

:deep(.van-tabs__nav) {
  background: transparent;
}

:deep(.van-tabs__wrap) {
  padding-top: 10px;
}

:deep(.van-tab) {
  font-size: 15px;
}

:deep(.van-cell-group--inset) {
  margin: 0 12px;
}

:deep(.van-field__label) {
  width: 68px;
}
</style>
