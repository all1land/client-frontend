<template>
  <div class="guidance-hud">
    <!-- 상단 배너: 다음 회전 안내 -->
    <div class="guidance-banner">
      <v-icon :icon="banner.icon" size="44" color="#FFFFFF" />
      <div class="banner-text">
        <div class="banner-title">{{ banner.title }}</div>
        <div v-if="banner.sub" class="banner-sub">{{ banner.sub }}</div>
      </div>
    </div>

    <!-- 현재 속도(차량 안내만): 지도 왼쪽, 가운데보다 조금 위 -->
    <div v-if="!walking" class="speed-badge">
      <span class="speed-value">{{ speedText }}</span>
      <span class="speed-unit">km/h</span>
    </div>

    <!-- 하단 패널: 남은 시간 / 거리 / 도착 예정 시각, 모의 이동 버튼 -->
    <section ref="bottomElement" class="guidance-bottom" aria-label="경로 안내 정보">
      <div class="bottom-row">
        <div class="bottom-info">
          <div class="remain-time">{{ arrived ? '도착' : durationText }}</div>
          <!-- 남은 거리는 그대로 두고, 도착 예정 시각과 문구만 바뀝니다. -->
          <div class="remain-sub">
            <span v-if="!arrived">{{ formatDistance(remainingMeters) }} · </span>
            <Transition name="fade" mode="out-in">
              <span :key="etaText.key">{{ etaText.text }}</span>
            </Transition>
          </div>
        </div>
        <button type="button" class="exit-button" @click="emit('exit')">안내 종료</button>
      </div>
      <!-- 주차장에 도착하면 도보 안내를 이어서 시작합니다. -->
      <button
        v-if="canStartWalking"
        type="button"
        class="drive-button walk-start"
        @click="emit('start-walking')"
      >
        <v-icon icon="mdi-walk" size="24" />
        도보 안내 시작
      </button>
      <button
        v-else
        type="button"
        class="drive-button"
        :class="{ driving }"
        :disabled="arrived"
        @click="emit('toggle-drive')"
      >
        <v-icon :icon="arrived ? 'mdi-flag-checkered' : driving ? 'mdi-stop' : 'mdi-play'" size="24" />
        {{ arrived ? '도착 완료' : driving ? '정지' : '이동' }}
      </button>
    </section>
  </div>
</template>

<script setup>
// ----- 선언부 ----- //
import { computed, onMounted, onUnmounted, ref } from "vue";
import { getGuidanceSegments } from '@/common/DriveSimulation.js';

const props = defineProps({
  // POST /routes/all 응답의 data
  route: { type: Object, required: true },
  parkingName: { type: String, default: '' },
  destinationName: { type: String, default: '' },
  // 모의 이동 상태 { mode: 'DRIVING' | 'WALKING', speed, remainingMeters, remainingSeconds, nextTurn, arrived }
  progress: { type: Object, default: null },
  driving: { type: Boolean, default: false },
});
const emit = defineEmits(['exit', 'resize-bottom', 'toggle-drive', 'start-walking']);

const TURNS = {
  LEFT: { icon: 'mdi-arrow-left-top-bold', label: '좌회전' },
  RIGHT: { icon: 'mdi-arrow-right-top-bold', label: '우회전' },
  U_TURN: { icon: 'mdi-arrow-u-down-left-bold', label: 'U턴' },
};

const bottomElement = ref(null);
const now = ref(Date.now());
let resizeObserver = null;
let clockTimer = null;
let etaTimer = null;
// 차량 안내 중에는 주차장 도착 예정 시각과 목적지 도착 예정 시각을 번갈아 보여 줍니다.
const ETA_SWITCH_INTERVAL = 5000;
const showDestinationEta = ref(false);

// ----- 화면 표시용 값 ----- //
const walking = computed(() => props.progress?.mode === 'WALKING');
const arrived = computed(() => props.progress?.arrived ?? false);
const hasWalking = computed(() => getGuidanceSegments(props.route, 'WALKING').length > 0);
const canStartWalking = computed(() => arrived.value && !walking.value && hasWalking.value);
// 차량 안내는 주차장, 도보 안내는 도착지까지
const goal = computed(() => walking.value
  ? { label: '목적지', name: props.destinationName }
  : { label: '주차장', name: props.parkingName });
// 주차장에서 목적지까지 걷는 시간(초)
const walkingSeconds = computed(() =>
  getGuidanceSegments(props.route, 'WALKING').reduce((sum, segment) => sum + segment.durationSeconds, 0));
const remainingSeconds = computed(() => props.progress?.remainingSeconds ?? sumDriving('durationSeconds'));
const remainingMeters = computed(() => props.progress?.remainingMeters ?? sumDriving('distanceMeters'));

// m/s → km/h
const speedText = computed(() => Math.round((props.progress?.speed ?? 0) * 3.6));

// 다음 회전, 남은 회전이 없으면 주차장(도보는 목적지)까지의 거리
const banner = computed(() => {
  const { label: goalLabel, name } = goal.value;
  if (arrived.value) return { icon: 'mdi-flag-checkered', title: `${goalLabel}에 도착했습니다`, sub: name };
  const turn = props.progress?.nextTurn;
  if (!turn) return { icon: 'mdi-flag-checkered', title: `${formatDistance(remainingMeters.value)} 앞 ${goalLabel}` };
  const { icon, label } = TURNS[turn.type];
  // 회전하는 중에는 거리가 0입니다.
  return { icon, title: turn.meters > 0 ? `${formatDistance(turn.meters)} 앞 ${label}` : label };
});

const durationText = computed(() => {
  const minutes = Math.ceil(remainingSeconds.value / 60);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}시간 ${minutes % 60}분` : `${minutes}분`;
});

// 도착 (예정) 시각과 문구. key는 문구가 바뀔 때 전환 효과를 주는 데 씁니다.
const etaText = computed(() => {
  if (arrived.value) return { key: 'arrived', text: `${formatTime(0)} ${goal.value.label} 도착` };
  if (!walking.value && (!showDestinationEta.value || !hasWalking.value)) {
    return { key: 'parking', text: `${formatTime(remainingSeconds.value)} 주차장 도착 예정` };
  }
  // 차량 안내 중이면 주차장까지 남은 시간에 걷는 시간을 더합니다.
  const seconds = remainingSeconds.value + (walking.value ? 0 : walkingSeconds.value);
  return { key: 'destination', text: `${formatTime(seconds)} 목적지 도착 예정` };
});

// ----- 라이프 사이클 ----- //
onMounted(() => {
  emitHeight();
  resizeObserver = new ResizeObserver(emitHeight);
  resizeObserver.observe(bottomElement.value);
  // 멈춰 있으면 도착 예정 시각이 늦어지고, 도착한 뒤에는 도착한 시각에 멈춥니다(도보 안내를 시작하면 다시 흐름).
  clockTimer = setInterval(() => { if (!arrived.value) now.value = Date.now(); }, 1000);
  etaTimer = setInterval(() => { showDestinationEta.value = !showDestinationEta.value; }, ETA_SWITCH_INTERVAL);
});

onUnmounted(() => {
  resizeObserver?.disconnect();
  clearInterval(clockTimer);
  clearInterval(etaTimer);
});

// ----- 함수 정의 ----- //
function sumDriving(key) {
  return props.route.segments
    .filter((segment) => segment.mode === 'DRIVING')
    .reduce((sum, segment) => sum + segment[key], 0);
}

// 지금부터 seconds 뒤의 시각(오후 2:12)
function formatTime(seconds) {
  return new Date(now.value + seconds * 1000)
    .toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', hour12: true });
}

// 1km 이상은 1.7km, 그 아래는 m 단위로 표시합니다.
function formatDistance(value) {
  const meters = Math.ceil(value);
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)}km` : `${meters}m`;
}

function emitHeight() {
  if (bottomElement.value) emit('resize-bottom', bottomElement.value.offsetHeight);
}
</script>

<style scoped>
/* 지도 조작을 막지 않도록 빈 영역은 클릭을 통과시킵니다. */
.guidance-hud {
  position: absolute;
  inset: 0;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  pointer-events: none;
}

.guidance-banner,
.guidance-bottom {
  display: flex;
  width: 100%;
  max-width: 560px;
  pointer-events: auto;
}

.guidance-banner {
  align-items: center;
  gap: 14px;
  width: calc(100% - 24px);
  margin-top: 12px;
  padding: 16px;
  border-radius: 14px;
  background: #127ab7;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.2);
  color: #fff;
}

.banner-text { min-width: 0; }

.banner-title {
  overflow: hidden;
  font-size: 26px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  line-height: 34px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.banner-sub {
  font-size: 14px;
  line-height: 20px;
  opacity: 0.9;
}

.guidance-bottom {
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  border-radius: 18px 18px 0 0;
  background: #fff;
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.14);
}

.speed-badge {
  position: absolute;
  top: 34%;
  left: 12px;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 68px;
  height: 68px;
  border: 3px solid #127ab7;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  color: #101828;
}

.speed-value {
  font-size: 26px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  line-height: 28px;
}

.speed-unit {
  color: #6a7282;
  font-size: 11px;
  line-height: 13px;
}

.bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.bottom-info { min-width: 0; }

.remain-time {
  color: #127ab7;
  font-size: 28px;
  font-weight: 700;
  line-height: 34px;
}

/* 문구가 바뀌어도 패널 높이가 변하지 않게 한 줄로 표시합니다. */
.remain-sub {
  overflow: hidden;
  color: #4a5565;
  font-size: 14px;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fade-enter-active,
.fade-leave-active { transition: opacity 0.25s ease; }
.fade-enter-from,
.fade-leave-to { opacity: 0; }

.exit-button {
  flex-shrink: 0;
  min-height: 48px;
  padding: 0 16px;
  border: 1px solid #dcdfe4;
  border-radius: 10px;
  color: #364153;
  font-size: 15px;
  font-weight: 600;
}

.drive-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 52px;
  border-radius: 10px;
  background: #127ab7;
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  touch-action: manipulation; /* 빠르게 두 번 눌러도 화면이 확대되지 않게 */
}

.drive-button.driving { background: #e5484d; }
.drive-button.walk-start { background: #8ab63f; }
.drive-button:disabled { background: #e5e7eb; color: #6a7282; }

.exit-button:focus-visible,
.drive-button:focus-visible { outline: 2px solid #127ab7; outline-offset: 2px; }
</style>
