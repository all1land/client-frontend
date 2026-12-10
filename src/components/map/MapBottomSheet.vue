<template>
  <!-- 모바일 화면용 패널: MapSidePannel과 같은 슬롯과 openDetail/closeDetail을 제공합니다. -->
  <div
    ref="sheetElement"
    class="map-bottom-sheet"
    :class="{ dragging: isDragging, full: snap === 'full' }"
    :style="{ height: `${height}px` }"
    @touchstart="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
    @touchcancel="onTouchEnd"
    @focusin="onFocusIn"
  >
    <button
      type="button"
      class="sheet-handle"
      :aria-label="snap === 'full' ? '패널 줄이기' : '패널 펼치기'"
      @pointerdown="onHandlePointerDown"
      @click="onHandleClick"
    >
      <span class="sheet-handle-bar" />
    </button>

    <div v-show="!isDetailOpen" class="sheet-content">
      <slot :open-detail="openDetail" :close-detail="closeDetail" />
    </div>

    <div v-show="isDetailOpen" class="sheet-detail">
      <v-btn
        class="sheet-detail-close"
        icon="mdi-close"
        variant="text"
        size="small"
        aria-label="상세 정보 닫기"
        @click="closeDetail"
      />
      <div class="sheet-detail-body">
        <slot name="detail" :detail="detailData" :close="closeDetail" />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";

// 패널 높이 단계 (네이버 지도처럼 접힘 / 절반 / 전체)
const COLLAPSED_HEIGHT = 112;
const HALF_RATIO = 0.5;
const DRAG_START = 6;          // 이만큼 움직여야 드래그로 봅니다 (탭과 구분)
const FLING_MS = 160;          // 손을 뗄 때 속도를 반영하는 정도
const CLOSE_DETAIL_GAP = 72;   // 상세를 절반보다 이만큼 더 내리면 닫습니다

const emit = defineEmits(["detail-open", "detail-close", "cover-change"]);

const sheetElement = ref(null);
const containerHeight = ref(0);
const snap = ref("half");
const dragHeight = ref(null);
const isDragging = ref(false);
const isDetailOpen = ref(false);
const detailData = ref(null);
let listSnap = "half"; // 상세를 닫으면 목록을 이 높이로 되돌립니다.
let resizeObserver = null;

const snapHeights = computed(() => ({
  collapsed: Math.min(COLLAPSED_HEIGHT, containerHeight.value),
  half: Math.round(containerHeight.value * HALF_RATIO),
  threeQuarter: Math.round(containerHeight.value * 0.75),
  full: containerHeight.value,
}));
const height = computed(() => dragHeight.value ?? snapHeights.value[snap.value]);

watch([height, isDragging], () => emit("cover-change", {
  height: height.value,
  half: snapHeights.value.half,
  dragging: isDragging.value,
}), { flush: "sync" });

onMounted(() => {
  const container = sheetElement.value.parentElement;
  resizeObserver = new ResizeObserver(() => { containerHeight.value = container.clientHeight; });
  resizeObserver.observe(container);
  containerHeight.value = container.clientHeight;
});

onUnmounted(() => {
  resizeObserver?.disconnect();
  stopMouseDrag();
});

// ----- 상세 ----- //
function openDetail(data) {
  if (!isDetailOpen.value) listSnap = snap.value;
  detailData.value = data;
  isDetailOpen.value = true;
  snap.value = "half";
  emit("detail-open", data);
  nextTick(() => sheetElement.value?.querySelector(".sheet-detail-body")?.scrollTo(0, 0));
}

function closeDetail() {
  if (!isDetailOpen.value) return;
  isDetailOpen.value = false;
  detailData.value = null;
  snap.value = listSnap;
  emit("detail-close");
}

// ----- 드래그 ----- //
let gesture = null;

function beginGesture(y, target) {
  gesture = {
    startY: y,
    startHeight: height.value,
    lastY: y,
    lastTime: performance.now(),
    velocity: 0,
    onHandle: !!target?.closest?.(".sheet-handle"),
    scroller: findScroller(target),
    mode: null, // 'sheet' | 'scroll'
  };
}

function moveGesture(y, x0 = 0, x1 = 0) {
  const dy = y - gesture.startY;
  if (!gesture.mode) {
    if (Math.abs(dy) < DRAG_START) return false;
    if (Math.abs(x1 - x0) > Math.abs(dy)) {
      gesture.mode = "scroll"; // 가로 스크롤
    } else if (gesture.onHandle) {
      gesture.mode = "sheet";
    } else {
      gesture.mode = "scroll";
    }
    if (gesture.mode === "sheet") {
      isDragging.value = true;
      gesture.startY = y; // 판정에 쓴 거리만큼 튀지 않게
      document.activeElement?.blur?.();
    }
  }
  if (gesture.mode !== "sheet") return false;

  const now = performance.now();
  const dt = Math.max(now - gesture.lastTime, 1);
  gesture.velocity = 0.8 * ((y - gesture.lastY) / dt) + 0.2 * gesture.velocity;
  gesture.lastY = y;
  gesture.lastTime = now;
  const { collapsed, full } = snapHeights.value;
  const min = isDetailOpen.value ? 0 : collapsed;

  dragHeight.value = Math.min(
    full,
    Math.max(min, gesture.startHeight - (y - gesture.startY))
  );
  return true;
}

function endGesture() {
  if (gesture?.mode === "sheet") {
    // 손을 뗀 속도만큼 더 움직였다고 보고 가장 가까운 단계로 붙입니다.
    const projected = dragHeight.value - gesture.velocity * FLING_MS;
    const heights = snapHeights.value;
    if (isDetailOpen.value && projected < heights.half - CLOSE_DETAIL_GAP) {
      closeDetail();
    } else {
      const candidates = isDetailOpen.value ? ["half", "threeQuarter", "full"] : ["collapsed", "half", "threeQuarter", "full"];
      snap.value = candidates.reduce((best, name) =>
        Math.abs(heights[name] - projected) < Math.abs(heights[best] - projected) ? name : best);
    }
  }
  dragHeight.value = null;
  isDragging.value = false;
  gesture = null;
}

function onTouchStart(event) {
  if (event.touches.length !== 1) return;
  const touch = event.touches[0];
  beginGesture(touch.clientY, event.target);
  gesture.startX = touch.clientX;
}

function onTouchMove(event) {
  if (!gesture) return;
  const touch = event.touches[0];
  if (moveGesture(touch.clientY, gesture.startX, touch.clientX) && event.cancelable) event.preventDefault();
}

function onTouchEnd() {
  if (gesture) endGesture();
}

// 마우스로는 손잡이를 끌어서 조절합니다.
let mouseDragged = false;
function onHandlePointerDown(event) {
  if (event.pointerType !== "mouse" || event.button !== 0) return;
  mouseDragged = false;
  beginGesture(event.clientY, event.target);
  window.addEventListener("pointermove", onMouseMove);
  window.addEventListener("pointerup", onMouseUp);
}
function onMouseMove(event) {
  if (moveGesture(event.clientY)) mouseDragged = true;
}
function onMouseUp() {
  stopMouseDrag();
  endGesture();
}
function stopMouseDrag() {
  window.removeEventListener("pointermove", onMouseMove);
  window.removeEventListener("pointerup", onMouseUp);
}

function onHandleClick() {
  if (mouseDragged) {
    mouseDragged = false;
    return;
  }

  if (!isDetailOpen.value) {
    snap.value = snap.value === "full" ? "half" : "full";
  }
}

// 검색창에 입력하려고 하면 키보드에 가리지 않도록 패널을 펼칩니다.
function onFocusIn(event) {
  const field = event.target;
  if (field.matches?.("input:not([readonly]), textarea:not([readonly])") && !isDetailOpen.value) {
    snap.value = "full";
  }
}

function findScroller(element) {
  for (let node = element; node && node !== sheetElement.value; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}

function setSnap(name) {
  if (name in snapHeights.value && !isDetailOpen.value) {
    snap.value = name;
  }
}

defineExpose({ openDetail, closeDetail, setSnap });
</script>

<style scoped>
.map-bottom-sheet {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #ffffff;
  border-radius: 16px 16px 0 0;
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.12);
  overflow: hidden;
  transition: height 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), border-radius 0.2s;
  overscroll-behavior: contain;
}
.map-bottom-sheet.dragging { transition: none; }
.map-bottom-sheet.full { border-radius: 0; }

.sheet-handle {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 20px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: grab;
  touch-action: none;
}
.sheet-handle-bar {
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background: #d1d5dc;
}
.sheet-handle:focus-visible { outline: 2px solid #127ab7; outline-offset: -2px; }

/* MapSidePannel의 .panel-content와 같은 배치: 목록(.container-list)만 남은 높이를 채우고 스크롤 */
.sheet-content {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}
.sheet-content > :deep(*) { flex: 0 0 auto; }
.sheet-content > :deep(.container-list) {
  flex: 1 1 0;
  min-height: 0;
}
/* 절반 높이에서도 목록 스크롤 허용 */
.sheet-content > :deep(.container-list) {
  overflow-y: auto;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}

.sheet-detail-body {
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}
/* 핸들이 위 여백 역할을 하므로 검색창 위 여백을 줄입니다. */
.sheet-content > :deep(.search-box) { padding-top: 4px; }

.sheet-detail {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.sheet-detail-close {
  position: absolute;
  top: -8px;
  right: 4px;
  z-index: 1;
}
.sheet-detail-body {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 16px 16px;
}
</style>
