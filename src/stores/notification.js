import { defineStore } from 'pinia'
import { notificationApi } from '@/api'
import { useUserStore } from '@/stores/user'

/**
 * 请求序号：连续触发 refresh 时丢弃过期响应，避免角标回退。
 * 放在模块作用域而不是 state 里——它不需要被 DevTools 看到。
 */
let seq = 0

/**
 * 未读通知数（TabBar 角标的数据源）。
 *
 * <p><b>为什么用 store 而不是 window 自定义事件</b>：
 * `App.vue` 和 `Notifications.vue` 之间隔着 `router-view`，不是父子关系，
 * 用不了 `emit`；而"未读数"本质是<b>状态</b>不是<b>事件</b>，
 * 放 store 里两边都能直接读，也不需要手动 addEventListener / removeEventListener。
 */
export const useNotificationStore = defineStore('notification', {
  state: () => ({
    unreadCount: 0
  }),

  actions: {
    /**
     * 拉一次未读数。
     *
     * <p>失败静默：红点属于辅助信息，接口挂了也不该打断阅读。
     */
    async refresh() {
      const userStore = useUserStore()
      if (!userStore.isLoggedIn) {
        this.unreadCount = 0
        return
      }
      const mySeq = ++seq
      try {
        const data = await notificationApi.getUnreadCount({ silent: true })
        if (mySeq !== seq) return
        this.unreadCount = Number(data && data.count) || 0
      } catch (e) {
        // 失败保留当前值，不弹提示
      }
    },

    /**
     * 本地清零（通知页标记已读后调用）。
     *
     * <p>不再查一次接口：markAllRead 已经把这个用户所有未读都标记了
     * （`id <= 最新一条`），再查 COUNT(*) 结果必然是 0。
     *
     * <p>万一标记的瞬间有新通知进来，角标会暂时显示 0，
     * 下次切换 Tab 页时 watch(route.path) 会重新拉取，自动纠正。
     */
    clear() {
      seq++
      this.unreadCount = 0
    }
  }
})
