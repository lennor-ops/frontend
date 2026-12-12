/**
 * 帖子计数变更广播。
 *
 * 详情页点赞 / 收藏 / 评论后，列表页（keep-alive 缓存）不会重新请求，
 * 卡片上的数字会停在被缓存时的旧值。这里用自定义事件把最新计数广播出去，
 * 列表页监听后就地更新对应卡片，不打断滚动位置。
 */
export const POST_UPDATED_EVENT = 'heimu:post-updated'

export function emitPostUpdated(payload) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(POST_UPDATED_EVENT, { detail: payload }))
}

export function onPostUpdated(handler) {
  const listener = (event) => handler(event.detail || {})
  window.addEventListener(POST_UPDATED_EVENT, listener)
  return () => window.removeEventListener(POST_UPDATED_EVENT, listener)
}
