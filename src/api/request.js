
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
async function expireSession(message, silent = false, { redirect = true } = {}) {
  if (!logoutPromise) {
    logoutPromise = (async () => {
      clearStoredAuth()
      await clearPiniaAuth()

      if (!silent) {
        showToast(message || '登录已过期，请重新登录')
      }

      /**
       * redirect 由调用方传入（shouldRedirectToLogin 计算）：
       * - 浏览类 GET（feed / 帖子详情 / 评论列表）→ 只清登录态，留在当前页
       * - 写操作（点赞/评论/关注）→ 跳登录，因为那本来就需要登录
       *
       * 这是"允许游客浏览"产品的关键：用户正在看帖子，
       * 不该因为一个后台请求刷新失败就被踢到登录页。
       */
      if (redirect) {
        await redirectToLogin()
      }
    })().finally(() => {
      logoutPromise = null
    })
  }

  return logoutPromise
}


/**
 * 判断 Access Token 是否即将过期（或已过期）。
 *
 * 只解析 payload 读 exp，**不验签** —— 验签是服务端的事。
 * 前端读它只为了决定"要不要先续期"，读错最多多刷一次。
 *
 * @param {string} token
 * @param {number} skewMs 提前量（毫秒），默认提前 60 秒
 */
function isTokenExpiringSoon(token, skewMs = 60000) {
  try {
    const part = token.split('.')[1]
    if (!part) return true

    // JWT 用的是 base64url，atob 需要先换成标准 base64
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const payload = JSON.parse(atob(base64))

    if (!payload || !payload.exp) return true
    return payload.exp * 1000 <= Date.now() + skewMs
  } catch (e) {
    return true
  }
}


/**
 * 失败后要不要跳登录页。
 *
 * 对应"access 过期 ≠ 登录态终止"这条规则：
 * - /auth/* 的失败自己处理，不跳
 * - 写操作（点赞/评论/关注）失败 → 跳登录，因为本来就是需要登录的动作
 * - 浏览类 GET 失败 → 留在当前页当游客（续期已经在"前置刷新"里做过了）
 *
 * 为什么不给每个接口加标记：写操作和浏览请求的区分是稳定的，
 * 按 HTTP 方法判断比逐个接口打标更不容易漏。
 */
function shouldRedirectToLogin(config) {
  const url = String(config.url || '')
  if (url.startsWith('/auth/')) return false

  const method = String(config.method || 'get').toLowerCase()
  return method === 'post' || method === 'patch' || method === 'put' || method === 'delete'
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
      console.log('refreshAccessToken real post')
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
  async (config) => {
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
      let token = getStoredToken()

      /**
       * 【前置刷新】access 快过期时先续期，再发业务请求。
       *
       * 为什么必须有这一层：
       * 把过期 token 发给公开接口（/feed、/posts/{id}）时，后端会当游客，
       * 返回 200 + 游客内容 —— 没有 401，也就不会触发被动刷新。
       * 用户明明登录着，却看到热门流 / 未点赞状态，而且这个错误会一直持续。
       *
       * 三种结果：
       * 1. refresh 成功     → 用新 token 发请求，仍是登录态
       * 2. refresh 返回 401 → 清本地凭证，改发"游客请求"（不带 Authorization）
       * 3. 网络异常 / 5xx   → 保留凭证，继续用旧 token（不清登录态、不降级）
       */
      if (token && isTokenExpiringSoon(token)) {
        try {
          token = await refreshAccessToken()
        } catch (e) {
          if ((e.response?.status ?? e.status) === 401) {
            // refresh 已失效：清掉本地登录信息，这次请求以游客身份发出
            clearStoredAuth()
            await clearPiniaAuth()
            token = ''
          }
          // 其他错误（网络/500）：保留 token，继续用旧的发出去
        }
      }

      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }

      /**
       * 记录本次请求实际使用的 Access Token。
       *
       * 用来判断"迟到的 401"：如果它和当前 token 不同，
       * 说明别的请求已经刷新过了，直接用它重试即可，不用再刷新。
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
        console.log('401 request error', config.url)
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
            silent,
            { redirect: shouldRedirectToLogin(config) }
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
          console.log('refreshAccessToke start ', config.url)
          const newAccessToken = await refreshAccessToken()
          console.log('refreshAccessToken end', config.urlL)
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
              silent,
              { redirect: shouldRedirectToLogin(config) }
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
