/**
 * 时间与数字格式化工具
 * 所有函数对空值、非法值都做了兜底，避免页面出现 "Invalid Date" 或 NaN。
 */

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/**
 * 把时间补零成两位
 * @param {number} n
 * @returns {string}
 */
function pad2(n) {
  return n < 10 ? `0${n}` : String(n)
}

/**
 * 把 ISO 时间字符串安全地转成 Date，非法时返回 null
 * @param {string|number|Date} input
 * @returns {Date|null}
 */
function toDate(input) {
  if (input === null || input === undefined || input === '') return null

  let value = input
  // 兼容后端返回秒级时间戳（10 位）的情况
  if (typeof value === 'number' && value > 0 && value < 1e12) {
    value *= 1000
  } else if (typeof value === 'string' && /^\d{10}$/.test(value)) {
    value = Number(value) * 1000
  }

  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date
}

/**
 * 格式化为具体日期：今年显示 "MM-DD"，跨年显示 "YYYY-MM-DD"
 * @param {string|number|Date} input
 * @returns {string}
 */
export function formatDate(input) {
  const date = toDate(input)
  if (!date) return ''
  const now = new Date()
  const md = `${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
  if (date.getFullYear() === now.getFullYear()) return md
  return `${date.getFullYear()}-${md}`
}

/**
 * 格式化为完整日期时间：YYYY-MM-DD HH:mm
 * @param {string|number|Date} input
 * @returns {string}
 */
export function formatDateTime(input) {
  const date = toDate(input)
  if (!date) return ''
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}`
}

/**
 * 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前 / 具体日期
 * @param {string|number|Date} input
 * @returns {string}
 */
export function formatTime(input) {
  const date = toDate(input)
  if (!date) return ''
  const diff = Date.now() - date.getTime()

  // 未来时间（服务端时钟偏差）直接展示日期，避免出现负数
  if (diff < 0) return formatDate(date)
  if (diff < MINUTE) return '刚刚'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}分钟前`
  if (diff < DAY) return `${Math.floor(diff / HOUR)}小时前`
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}天前`
  return formatDate(date)
}

/**
 * 数字缩写：999 -> 999，1200 -> 1.2k，35000 -> 3.5w
 * 保留一位小数并去掉无意义的 ".0"
 * @param {number|string} input
 * @returns {string}
 */
export function formatCount(input) {
  const n = Number(input)
  if (!Number.isFinite(n) || n < 0) return '0'
  if (n < 1000) return String(Math.floor(n))

  const trim = (value, unit) => {
    const fixed = (Math.floor(value * 10) / 10).toFixed(1)
    return `${fixed.replace(/\.0$/, '')}${unit}`
  }

  if (n < 10000) return trim(n / 1000, 'k')
  if (n < 100000000) return trim(n / 10000, 'w')
  return trim(n / 100000000, '亿')
}

/**
 * 截断文本，用于卡片摘要兜底
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export function truncate(text, max = 120) {
  const str = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (str.length <= max) return str
  return `${str.slice(0, max)}…`
}

/**
 * 取昵称首字，用于头像兜底
 * @param {string} nickname
 * @returns {string}
 */
export function firstChar(nickname) {
  const str = String(nickname || '?').trim()
  if (!str) return '?'
  return str.slice(0, 1).toUpperCase()
}
