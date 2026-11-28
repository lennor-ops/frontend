/**
 * 登录态 Store
 * state 固定为 { accessToken, refreshToken, user }，从 localStorage 初始化。
 * 注意：这里不保存任何服务端临时数据，避免刷新后状态不一致。
 */
import { defineStore } from 'pinia'

const TOKEN_KEY = 'heimu_access_token'
const REFRESH_TOKEN_KEY = 'heimu_refresh_token'
const USER_KEY = 'heimu_user'

/**
 * 安全读取本地存储中的用户对象
 * @returns {object|null}
 */
function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch (e) {
    // 本地数据损坏时直接丢弃
    localStorage.removeItem(USER_KEY)
    return null
  }
}

export const useUserStore = defineStore('user', {
  state: () => ({
    accessToken: localStorage.getItem(TOKEN_KEY) || '',
    refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY) || '',
    user: readStoredUser()
  }),

  getters: {
    /** 是否已登录 */
    isLoggedIn: (state) => Boolean(state.accessToken),
    /** 当前用户 id */
    userId: (state) => (state.user && state.user.id !== undefined ? state.user.id : null),
    /** 当前用户昵称（兜底用用户名） */
    displayName: (state) => {
      if (!state.user) return ''
      return state.user.nickname || state.user.username || ''
    }
  },

  actions: {
    setTokens(payload) {
      const { accessToken, refreshToken } = payload || {}

      this.accessToken = accessToken || ''
      this.refreshToken = refreshToken || ''

      if (this.accessToken) {
        localStorage.setItem(TOKEN_KEY, this.accessToken)
      } else {
        localStorage.removeItem(TOKEN_KEY)
      }

      if (this.refreshToken) {
        localStorage.setItem(REFRESH_TOKEN_KEY, this.refreshToken)
      } else {
        localStorage.removeItem(REFRESH_TOKEN_KEY)
      }
    },
    /**
     * 登录成功后写入令牌与用户信息
     * @param {{accessToken: string, refreshToken: string, user: object}} payload
     */
    setLogin(payload) {
      const { accessToken, refreshToken, user } = payload || {}
      this.accessToken = accessToken || ''
      this.refreshToken = refreshToken || ''
      this.user = user || null

      if (this.accessToken) localStorage.setItem(TOKEN_KEY, this.accessToken)
      else localStorage.removeItem(TOKEN_KEY)

      if (this.refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, this.refreshToken)
      else localStorage.removeItem(REFRESH_TOKEN_KEY)

      if (this.user) localStorage.setItem(USER_KEY, JSON.stringify(this.user))
      else localStorage.removeItem(USER_KEY)
    },

    /**
     * 仅更新用户资料（用于 PATCH /users/me 后的同步）
     * @param {object} user
     */
    setUser(user) {
      this.user = user || null
      if (this.user) localStorage.setItem(USER_KEY, JSON.stringify(this.user))
      else localStorage.removeItem(USER_KEY)
    },

    /** 清理本地登录态（不发起网络请求） */
    logout() {
      this.accessToken = ''
      this.refreshToken = ''
      this.user = null
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(REFRESH_TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
      // 管理员探测标记只在登录期间有效，退出时一并清理
      localStorage.removeItem('heimu_is_admin')
    }
  }
})
