/**
 * 客户端埋点：把关键事件 POST 到后端 /api/v1/client-log，写进服务端日志。
 *
 * 用途：排查「明明还有数据却提示没有更多」这类只在真机复现的分页问题。
 * 注意：不带 token 调用（拦截器对游客放行），用户 id 从 localStorage 读，手动带上。
 */
const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

function readUserId() {
  try {
    const raw = localStorage.getItem('heimu_user')
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && parsed.id !== undefined ? parsed.id : null
  } catch (e) {
    return null
  }
}

export function clientLog(event, data = {}) {
  try {
    fetch(`${API_BASE}/client-log`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        event,
        data: Object.assign({ userId: readUserId(), at: new Date().toISOString() }, data)
      })
    }).catch(() => {})
  } catch (e) {
    // 埋点失败绝不影响业务
  }
}
