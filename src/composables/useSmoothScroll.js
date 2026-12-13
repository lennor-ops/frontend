import { onBeforeUnmount, watch } from 'vue'

/**
 * 接管容器滚动的「手指位移 → 滚动距离」和松手后的惯性。
 *
 * 为什么必须自己来：Android WebView 的 fling 由 Chromium 合成器控制，
 * 初速度就是手指速度、摩擦系数 kDefaultAndroidPlatformScrollFriction 硬编码，
 * Web 层没有任何配置能让它「滑得慢一点、停得慢一点」。
 * 唯一办法是在 touchmove 里 preventDefault，自己改 scrollTop 并跑惯性。
 *
 * 两个可调参数决定手感：
 * - scale：手指 1px 对应列表滚动多少 px（<1 就是变慢）
 * - friction：惯性每个 16.7ms 衰减到原来的多少（越小停得越快）
 *
 * 注意：接管之后原生滚动不再生效，所以下面这些由我们自己保证：
 * - 顶部下拉不拦截（交给 PullRefresh，否则下拉刷新会失效）
 * - 横向手势优先放弃（不影响页面里的横滑）
 * - 惯性撞到上下边界立刻停（否则会空转）
 */
export function useSmoothScroll(scrollerRef, options = {}) {
  const config = {
    /** 手指位移缩放：0.75 = 比原生慢 25% */
    scale: 0.75,
    /** 惯性衰减：每 16.7ms 速度乘以这个值 */
    friction: 0.92,
    /** 惯性初速度上限，px/ms（防止甩一下飞出去） */
    maxFling: 2.4,
    /** 低于这个速度直接停，px/ms */
    minFling: 0.03,
    enabled: true,
    ...options
  }

  let el = null
  let rafId = 0
  let tracking = false
  let lastX = 0
  let lastY = 0
  let lastT = 0
  let velocity = 0
  let pos = 0
  let maxScroll = 0

  function stopFling() {
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
  }

  function onTouchStart(event) {
    if (!config.enabled || !el) return
    stopFling()
    const touch = event.touches && event.touches[0]
    if (!touch) return
    lastX = touch.clientX
    lastY = touch.clientY
    lastT = performance.now()
    velocity = 0
    pos = el.scrollTop
    // 内容可能刚加载变高，每次按下重算一次上限
    maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
    tracking = true
  }

  function onTouchMove(event) {
    if (!config.enabled || !tracking || !el) return
    const touch = event.touches && event.touches[0]
    if (!touch) return
    const dy = touch.clientY - lastY
    const dx = touch.clientX - lastX

    // 横向意图优先：本次不接管，把事件让给页面自己的横滑
    if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      tracking = false
      return
    }

    // 已经在顶部还在往下拉：交给 PullRefresh，不要动 scrollTop
    if (pos <= 0 && dy > 0) {
      lastX = touch.clientX
      lastY = touch.clientY
      return
    }

    if (event.cancelable) event.preventDefault()

    const now = performance.now()
    const dt = now - lastT

    pos = Math.max(0, Math.min(maxScroll, pos - dy * config.scale))
    el.scrollTop = pos

    if (dt > 0) {
      // 瞬时速度做一次平滑，避免最后一帧抖动把惯性打飞
      const instant = (-dy * config.scale) / dt
      velocity = velocity * 0.55 + instant * 0.45
    }

    lastX = touch.clientX
    lastY = touch.clientY
    lastT = now
  }

  function onTouchEnd() {
    if (!config.enabled || !tracking || !el) return
    tracking = false

    if (Math.abs(velocity) < config.minFling) return

    let v = Math.max(-config.maxFling, Math.min(config.maxFling, velocity))

    const step = (now) => {
      // 用手势结束时刻算第一帧，避免停顿后才开始动画导致瞬间跳一大段
      const dt = Math.min(Math.max(now - lastT, 8), 32)
      lastT = now

      v *= Math.pow(config.friction, dt / 16.7)
      if (Math.abs(v) < config.minFling) {
        rafId = 0
        return
      }

      pos += v * dt
      // 撞到边界就停，别空转
      if (pos <= 0 || pos >= maxScroll) {
        pos = Math.max(0, Math.min(maxScroll, pos))
        el.scrollTop = pos
        rafId = 0
        return
      }

      el.scrollTop = pos
      rafId = requestAnimationFrame(step)
    }

    rafId = requestAnimationFrame(step)
  }

  function bind(target) {
    el = target
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    // 必须非 passive，否则 preventDefault 无效、原生滚动抢着走
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    el.addEventListener('touchcancel', onTouchEnd, { passive: true })
  }

  function unbind() {
    if (!el) return
    stopFling()
    el.removeEventListener('touchstart', onTouchStart)
    el.removeEventListener('touchmove', onTouchMove)
    el.removeEventListener('touchend', onTouchEnd)
    el.removeEventListener('touchcancel', onTouchEnd)
    el = null
  }

  watch(
    scrollerRef,
    (target) => {
      unbind()
      if (target) bind(target)
    },
    { immediate: true }
  )

  onBeforeUnmount(unbind)

  return { stopFling, unbind }
}
