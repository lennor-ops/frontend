/**
 * 静态资源地址工具。
 *
 * 后端返回的头像、封面、帖子配图都是相对路径（如 /upload/2026/12/xxx.png），
 * 浏览器里它们跟着当前站点走，没问题；但在 Capacitor 的 WebView 里，
 * 页面自身是 https://localhost，相对路径会打到 App 内部，必然裂图。
 *
 * 这里把「后端 origin」拼上去。origin 从 API 基地址推导：
 * - Web 开发：VITE_API_BASE_URL 未设置或为 /api/v1 → origin 为空，保持相对路径
 * - Android：VITE_API_BASE_URL = http://192.168.2.78:8080/api/v1 → origin = http://192.168.2.78:8080
 *
 * 已经是绝对地址（http/https/data/blob）的直接返回，避免重复拼接。
 */

/** 接口基地址，与 request.js 保持一致 */
const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1'

/** 后端 origin，例如 http://192.168.2.78:8080；Web 开发时为空串 */
export const API_ORIGIN = (() => {
  if (!/^https?:\/\//i.test(API_BASE)) return ''
  try {
    return new URL(API_BASE).origin
  } catch (e) {
    return ''
  }
})()

/**
 * 把后端返回的相对资源路径转成可加载的绝对地址。
 * @param {string} path 相对路径（/upload/...）或绝对地址
 * @returns {string}
 */
export function assetUrl(path) {
  if (!path || typeof path !== 'string') return ''

  // data: / blob: 是上传组件的本地预览，原样返回
  if (/^(data|blob):/i.test(path)) return path

  // 已经是完整地址（对象存储、CDN）直接用
  if (/^https?:\/\//i.test(path)) return path

  // 协议相对地址 //cdn.example.com/x.png
  if (path.startsWith('//')) return `https:${path}`

  if (!API_ORIGIN) return path

  return path.startsWith('/') ? `${API_ORIGIN}${path}` : `${API_ORIGIN}/${path}`
}
