/**
 * TabBar「重复点击当前 Tab」广播。
 *
 * 点已经在的 Tab，语义是「回到顶部 + 给我看最新的」。
 * 但列表页被 keep-alive 缓存，只改滚动位置不会重新请求，
 * 用户看到的还是分页后的旧数据（可能已经翻了几十页）。
 *
 * 所以 App.vue 在检测到重复点击时广播一次，由页面自己决定：
 * 首页是容器滚动，要回顶 + 重拉第一页；其它页面忽略即可。
 */
export const TAB_RETAP_EVENT = 'heimu:tab-retap'

export function emitTabRetap(path) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(TAB_RETAP_EVENT, { detail: { path } }))
}

export function onTabRetap(handler) {
  const listener = (event) => handler(event.detail || {})
  window.addEventListener(TAB_RETAP_EVENT, listener)
  return () => window.removeEventListener(TAB_RETAP_EVENT, listener)
}
