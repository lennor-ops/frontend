<template>
  <div
    ref="rootRef"
    class="pull-refresh"
    @touchstart.passive="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
    @touchcancel="onTouchEnd"
  >
    <div
      class="pull-refresh__track"
      :class="{ 'is-animating': animating }"
      :style="{ transform: `translate3d(0, ${distance}px, 0)` }"
    >
      <!-- 头部放在 track 内容上方，track 下移时才露出来 -->
      <div class="pull-refresh__head" :style="{ height: `${headHeight}px` }">
        <van-loading v-if="modelValue" size="16px" />
        <van-icon
          v-else
          :name="distance >= threshold ? 'arrow-up' : 'arrow-down'"
          class="pull-refresh__icon"
        />
        <span class="pull-refresh__text">{{ headText }}</span>
      </div>

      <slot />
    </div>
  </div>
</template>

<script setup>
/**
 * 带阻尼和弹簧回弹的下拉刷新。
 *
 * 为什么不用 Vant 的 van-pull-refresh：
 * 它是 1:1 位移（手指拉 100px，列表就下移 100px），松手直接线性弹回，
 * 没有「越拉越沉」的手感，真机上看起来像被硬拽——这就是「廉价感」的来源。
 *
 * 这里做了两件事：
 * 1. 分段阻尼：前 80px 跟手（0.55），之后变沉（0.28），有上限；
 * 2. 回弹用带轻微过冲的 cubic-bezier，接近原生弹簧。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  /** 是否正在刷新（v-model） */
  modelValue: { type: Boolean, default: false },
  /** 触发刷新的下拉位移阈值 */
  threshold: { type: Number, default: 62 },
  /** 刷新时头部停留的高度 */
  headHeight: { type: Number, default: 50 },
  disabled: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'refresh'])

/** 最大下拉位移，防止拉出天际 */
const MAX_DISTANCE = 120
/** 阻尼分界点 */
const FIRST_SEGMENT = 80

const rootRef = ref(null)
const distance = ref(0)
const animating = ref(true)

let startX = 0
let startY = 0
let pulling = false

const headText = computed(() => {
  if (props.modelValue) return '正在刷新...'
  if (distance.value >= props.threshold) return '松开立即刷新'
  return '下拉刷新'
})

/**
 * 找最近的可滚动祖先。
 *
 * 首页 / 消息 / 我的都是「固定高度容器 + 容器内滚动」，不是 window 滚动，
 * 所以不能读 window.scrollY 来判断是否在顶部。
 */
function findScroller() {
  let el = rootRef.value ? rootRef.value.parentElement : null
  while (el && el !== document.body) {
    const style = window.getComputedStyle(el)
    if (/(auto|scroll)/.test(style.overflowY)) return el
    el = el.parentElement
  }
  return null
}

/**
 * 阻尼：手指位移 → 列表实际位移。
 * 前 80px 按 0.55 走（跟手），之后按 0.28 走（越拉越沉），最终封顶 MAX_DISTANCE。
 */
function damp(dy) {
  if (dy <= FIRST_SEGMENT) return dy * 0.55
  return FIRST_SEGMENT * 0.55 + (dy - FIRST_SEGMENT) * 0.28
}

function onTouchStart(event) {
  if (props.disabled || props.modelValue) return
  const scroller = findScroller()
  // 不在顶部就交还原生滚动
  if (scroller && scroller.scrollTop > 0) return
  const touch = event.touches && event.touches[0]
  if (!touch) return
  startX = touch.clientX
  startY = touch.clientY
  pulling = true
  animating.value = false
}

function onTouchMove(event) {
  if (!pulling || props.modelValue) return
  const touch = event.touches && event.touches[0]
  if (!touch) return
  const dy = touch.clientY - startY
  const dx = touch.clientX - startX

  // 横向手势优先（详情页左右滑、Tabs 横滑），不要抢
  if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
    pulling = false
    return
  }

  if (dy <= 0) {
    // 往回推：放弃接管，还原成正常滚动
    pulling = false
    if (distance.value !== 0) {
      animating.value = true
      distance.value = 0
    }
    return
  }

  // 只有确定是下拉时才拦截默认行为，否则会吃掉正常滚动
  if (event.cancelable) event.preventDefault()
  distance.value = Math.min(MAX_DISTANCE, damp(dy))
}

function onTouchEnd() {
  if (!pulling) return
  pulling = false
  animating.value = true

  if (distance.value >= props.threshold) {
    // 停在头部高度，等父组件刷新完把 modelValue 置 false 再弹回
    distance.value = props.headHeight
    emit('update:modelValue', true)
    emit('refresh')
    return
  }

  distance.value = 0
}

onBeforeUnmount(() => {
  pulling = false
})

/**
 * 父组件刷新完成后会把 modelValue 置回 false，这时把头部收回去。
 * 不监听的话，刷新结束后列表会一直停在 headHeight 的位置。
 */
watch(
  () => props.modelValue,
  (val) => {
    if (!val) {
      animating.value = true
      distance.value = 0
    }
  }
)
</script>

<style scoped>
.pull-refresh {
  position: relative;
  /* 撑满滚动容器，空白区域也能下拉 */
  min-height: 100%;
  overflow: hidden;
}

.pull-refresh__track {
  position: relative;
}

.pull-refresh__track.is-animating {
  /* 回弹带一点过冲，接近原生弹簧；不是简单的 ease-out */
  transition: transform 0.34s cubic-bezier(0.34, 1.28, 0.64, 1);
  will-change: transform;
}

.pull-refresh__head {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  /* 藏在 track 内容上方，track 下移时逐渐露出 */
  transform: translateY(-100%);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: #969799;
  font-size: 12px;
}

.pull-refresh__icon {
  font-size: 14px;
  transition: transform 0.2s ease;
}
</style>
