/**
 * axios 实例与全局拦截器
 *
 * 约定：
 * - baseURL 为 /api/v1（开发环境由 vite 代理到 http://localhost:8080）
 * - 统一响应体 { code, message, data }，code === 0 时直接把 data 返回给调用方
 * - HTTP 401 时清理登录态并跳转登录页
 */
import axios from 'axios'
import { showToast } from 'vant'

const TOKEN_KEY = 'heimu_access_token'
const REFRESH_TOKEN_KEY = 'heimu_refresh_token'
const USER_KEY = 'heimu_user'

const request = axios.create({
  baseURL: '/api/v1',
  timeout: 15000
})

// 防止并发请求同时 401 时重复跳转
let redirecting = false

/**
 * 读取本地访问令牌（不依赖 store，避免与 store 循环引用）
 * @returns {string}
 */
export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || ''
}

/**
 * 清理本地登录信息
 */
export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

/**
 * 同步清理 Pinia 中的登录态。
 * 只清 localStorage 会导致内存里的 accessToken 仍在，路由守卫会误判为已登录。
 */
async function clearPiniaAuth() {
  try {
    const { useUserStore } = await import('@/stores/user')
    useUserStore().logout()
  } catch (e) {
    // Pinia 尚未初始化时忽略
  }
}

/**
 * 跳转登录页，并带上回跳地址
 * 使用动态 import 避免 request -> router -> views -> api -> request 的模块循环问题
 */
async function redirectToLogin() {
  if (redirecting) return
  redirecting = true
  try {
    const { default: router } = await import('@/router')
    const current = router.currentRoute.value
    if (current.path !== '/login') {
      await router.replace({
        path: '/login',
        query: { redirect: current.fullPath }
      })
    }
  } catch (e) {
    // 路由尚未就绪时的兜底
    window.location.href = '/login'
  } finally {
    redirecting = false
  }
}

// 请求拦截：自动附加 Bearer Token
request.interceptors.request.use(
  (config) => {
    const token = getStoredToken()
    if (token) {
      config.headers = config.headers || {}
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// 响应拦截：剥离统一响应体，统一处理业务错误与 HTTP 错误
request.interceptors.response.use(
  (response) => {
    const body = response.data
    // 非标准响应（例如静态文件）直接返回
    if (!body || typeof body !== 'object' || !('code' in body)) {
      return body
    }
    if (body.code === 0) {
      return body.data
    }
    const message = body.message || '请求失败'
    // 支持 config.silent 的静默请求（如管理员权限探测）
    if (!(response.config && response.config.silent)) {
      showToast(message)
    }
    const err = new Error(message)
    err.code = body.code
    err.status = response.status
    return Promise.reject(err)
  },
  async (error) => {
    // 请求被取消时不提示
    if (axios.isCancel(error)) {
      return Promise.reject(error)
    }

    const response = error.response
    const isLoginRequest = String(error.config?.url || '').includes('/auth/login')
    const silent = Boolean(error.config && error.config.silent)

    if (response) {
      const status = response.status
      const serverMessage = response.data && response.data.message

      if (status === 401) {
        clearStoredAuth()
        // 同步清理 Pinia，否则内存中的 token 会让路由守卫误判为已登录
        await clearPiniaAuth()
        // 登录接口本身的 401 是账号密码错误，只提示不跳转
        if (!isLoginRequest) {
          if (!silent) showToast(serverMessage || '登录已过期，请重新登录')
          await redirectToLogin()
        } else if (!silent) {
          showToast(serverMessage || '用户名或密码错误')
        }
        const err = new Error(serverMessage || '未登录')
        err.status = status
        return Promise.reject(err)
      }

      if (status === 403) {
        const err = new Error(serverMessage || '没有权限执行该操作')
        err.status = status
        if (!silent) showToast(err.message)
        return Promise.reject(err)
      }

      if (status === 429) {
        const err = new Error(serverMessage || '操作太频繁，请稍后再试')
        err.status = status
        if (!silent) showToast(err.message)
        return Promise.reject(err)
      }

      const message = serverMessage || `请求失败（${status}）`
      const err = new Error(message)
      err.status = status
      if (!silent) showToast(message)
      return Promise.reject(err)
    }

    if (!silent) {
      if (error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')) {
        showToast('请求超时，请稍后重试')
      } else {
        showToast('网络异常，请检查网络连接')
      }
    }
    return Promise.reject(error)
  }
)

export default request
