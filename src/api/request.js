
/**
 * axios 实例与全局拦截器
 *
 * 约定：
 * - baseURL 为 /api/v1
 * - 统一响应体 { code, message, data }
 * - code === 0 时直接返回 data
 * - HTTP 401 时尝试自动刷新 Access Token
 * - Refresh Token 失效时清理登录态并跳转登录页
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

/**
 * 并发控制：
 *
 * refreshPromise：
 * 多个请求同时遇到 401 时，共享同一个刷新请求。
 *
 * logoutPromise：
 * 多个请求同时发现登录态失效时，共享同一个退出流程。
 */
let refreshPromise = null
let logoutPromise = null

// 防止重复跳转登录页
let redirecting = false


/**
 * 读取本地访问令牌（不依赖 store，避免与 store 循环引用）
 * @returns {string}
 */
export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || ''
}


/**
 * 获取本地 Refresh Token
 */
export function getStoredRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY) || ''
}


/**
 * 清理本地登录信息
 */
export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  localStorage.removeItem('heimu_is_admin')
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


/**
 * 统一退出登录
 *
 * logoutPromise 保证并发请求只执行一次退出流程。
 */
async function expireSession(message, silent = false) {
  if (!logoutPromise) {
    logoutPromise = (async () => {
      clearStoredAuth()
      await clearPiniaAuth()

      if (!silent) {
        showToast(message || '登录已过期，请重新登录')
      }

      await redirectToLogin()
    })().finally(() => {
      logoutPromise = null
    })
  }

  return logoutPromise
}


/**
 * 刷新 Access Token
 *
 * 多个请求同时调用时，共享同一个 refreshPromise。
 */
async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = getStoredRefreshToken()

      // 本地没有 Refresh Token，说明无法继续刷新
      if (!refreshToken) {
        const err = new Error('Refresh Token 不存在')
        err.status = 401
        throw err
      }

      /**
       * 注意：
       * 1. 直接使用 request 实例，避免循环依赖 api/index.js。
       * 2. skipAuthRefresh 表示这是刷新请求，不允许再次触发刷新。
       * 3. silent 表示不在这里单独显示错误 Toast。
       */
      const tokens = await request.post(
        '/auth/refresh',
        {
          refreshToken
        },
        {
          skipAuthRefresh: true,
          silent: true
        }
      )

      if (!tokens?.accessToken || !tokens?.refreshToken) {
        const err = new Error('刷新接口没有返回有效的 Token')
        err.status = 500
        throw err
      }

      // 保存新的 Access Token 和 Refresh Token
      const { useUserStore } = await import('@/stores/user')
      useUserStore().setTokens(tokens)

      return tokens.accessToken
    })().finally(() => {
      refreshPromise = null
    })
  }

  return refreshPromise
}


/**
 * 请求拦截器
 *
 * 自动附加 Bearer Token。
 */
request.interceptors.request.use(
  (config) => {
    config.headers = config.headers || {}

    if (config.skipAuthRefresh) {
      // Refresh 请求不携带旧的 Access Token
      if (typeof config.headers.delete === 'function') {
        config.headers.delete('Authorization')
      } else {
        delete config.headers.Authorization
        delete config.headers.authorization
      }
    } else {
      const token = getStoredToken()

      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }

      /**
       * 记录本次请求实际使用的 Access Token。
       *
       * 用来判断：
       * 当前请求收到 401 时，是不是因为旧 Token 已经过期，
       * 而其他请求已经刷新出了新 Token。
       */
      config._sentAccessToken = token
    }

    return config
  },
  (error) => Promise.reject(error)
)


/**
 * 响应拦截器
 */
request.interceptors.response.use(

  /**
   * HTTP 请求成功（2xx）
   *
   * 统一处理后端业务响应体。
   */
  (response) => {
    const body = response.data
    // 非标准响应（例如静态文件）直接返回
    if (!body || typeof body !== 'object' || !('code' in body)) {
      return body
    }

    // 所有接口统一使用 code === 0 表示成功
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


  /**
   * HTTP 请求失败（非 2xx）
   */
  async (error) => {
    // 请求被取消时不提示
    if (axios.isCancel(error)) {
      return Promise.reject(error)
    }

    const config = error.config || {}
    const response = error.response

    const isLoginRequest = String(config.url || '').includes('/auth/login')
    const silent = Boolean(config.silent)

    /**
     * Refresh 请求自身失败：
     * 直接交给 refreshAccessToken 的调用方处理。
     *
     * 不能在这里再次尝试刷新，否则会形成递归。
     */
    if (config.skipAuthRefresh) {
      return Promise.reject(error)
    }

    if (response) {
      const status = response.status
      const serverMessage = response.data && response.data.message

      /**
       * HTTP 401：登录凭证无效或过期
       */
      if (status === 401) {

        // 登录接口自己的 401 不应该清理已有登录态
        if (isLoginRequest) {
          const err = new Error(serverMessage || '用户名或密码错误')
          err.status = status

          if (!silent) {
            showToast(err.message)
          }

          return Promise.reject(err)
        }

        /**
         * 原请求已经重试过一次，仍然返回 401。
         * 说明刷新后也无法通过认证，结束登录态。
         */
        if (config._retry) {
          await expireSession(
            serverMessage || '登录已过期，请重新登录',
            silent
          )

          return Promise.reject(error)
        }

        // 标记当前请求已经进入重试流程
        config._retry = true

        /**
         * 处理迟到的 401：
         *
         * 假设 A、B 同时携带旧 Token 发出。
         * A 先收到 401 并刷新成功。
         * B 随后才收到旧 Token 的 401。
         *
         * 此时 B 不需要再次刷新，只需要使用最新 Token 重试。
         */
        const sentToken = config._sentAccessToken || ''
        const currentToken = getStoredToken()

        if (currentToken && sentToken !== currentToken) {
          return request(config)
        }

        /**
         * 当前 Token 确实已经失效。
         * 尝试刷新。
         */
        try {
          const newAccessToken = await refreshAccessToken()

          // 使用新 Token 重试原请求
          config.headers = config.headers || {}
          config.headers.Authorization = `Bearer ${newAccessToken}`

          return request(config)

        } catch (refreshError) {

          /**
           * Refresh Token 失效：
           * 后端返回 HTTP 401。
           *
           * 没有 Refresh Token 时，
           * refreshAccessToken 也会主动抛出 status === 401。
           */
          const refreshStatus =
            refreshError.response?.status ?? refreshError.status

          if (refreshStatus === 401) {
            await expireSession(
              '登录已过期，请重新登录',
              silent
            )
          } else if (!silent) {
            // 网络异常、超时、服务器 500 等，不直接清理登录态
            showToast('刷新登录状态失败，请稍后重试')
          }

          return Promise.reject(refreshError)
        }
      }

      /**
       * HTTP 403：没有权限
       */
      if (status === 403) {
        const err = new Error(serverMessage || '没有权限执行该操作')
        err.status = status

        if (!silent) {
          showToast(err.message)
        }

        return Promise.reject(err)
      }

      /**
       * HTTP 429：请求过于频繁
       */
      if (status === 429) {
        const err = new Error(serverMessage || '操作太频繁，请稍后重试')
        err.status = status

        if (!silent) {
          showToast(err.message)
        }

        return Promise.reject(err)
      }

      // 其他 HTTP 错误
      const message = serverMessage || `请求失败（${status}）`
      const err = new Error(message)
      err.status = status

      if (!silent) {
        showToast(message)
      }

      return Promise.reject(err)
    }

    /**
     * 没有 HTTP 响应：
     * 网络错误、超时等。
     */
    if (!silent) {
      if (
        error.code === 'ECONNABORTED' ||
        /timeout/i.test(error.message || '')
      ) {
        showToast('请求超时，请稍后重试')
      } else {
        showToast('网络异常，请检查网络连接')
      }
    }

    return Promise.reject(error)
  }
)

export default request
