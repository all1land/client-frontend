<template>
  <nav class="place-category-filter" aria-label="장소 카테고리">
    <!-- '전체'도 다른 분류와 함께 가로로 스크롤됩니다. -->
    <div class="category-scroll" :aria-busy="loading">
      <button
        type="button"
        class="category-chip category-all"
        :class="{ active: isAllActive }"
        :aria-pressed="isAllActive"
        @click="toggleAll"
      >
        <v-icon icon="mdi-map-search-outline" size="17" />전체
      </button>
      <button
        v-for="category in visibleCategories"
        :key="category.code"
        type="button"
        class="category-chip"
        :class="{ active: modelValue === category.code }"
        :aria-pressed="modelValue === category.code"
        @click="selectCategory(category.code)"
      >
        <v-icon :icon="categoryIcon(category.code)" size="17" />
        {{ category.name }}
      </button>
      <span v-if="loading" class="category-status" role="status">분류 불러오는 중…</span>
      <template v-else-if="loadError">
        <span class="category-status" role="alert">{{ loadError }}</span>
        <button type="button" class="category-chip" @click="loadCategories">다시 시도</button>
      </template>
      <span v-else-if="!categories.length" class="category-status" role="status">등록된 분류가 없습니다.</span>
    </div>
  </nav>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import * as HttpHandler from '@/common/HttpHandler.js';

// ----- 상수 ----- //
const VISIBLE_CATEGORY_COUNT = 5;
const DEFAULT_CATEGORY_ICON = 'mdi-map-marker-outline';
const CATEGORY_ICONS = {
  RESTAURANT: 'mdi-silverware-fork-knife',
  CAFE: 'mdi-coffee-outline',
  HOSPITAL: 'mdi-hospital-box-outline',
  SCHOOL: 'mdi-school-outline',
  SUBWAY: 'mdi-subway-variant',
  ETC: DEFAULT_CATEGORY_ICON,
};

// ----- 선언부 ----- //
const props = defineProps({
  modelValue: {
    type: String,
    default: '',
  },
  // true면 지도에 장소 핀을 숨긴 상태 ('전체'도 꺼짐)
  pinsHidden: {
    type: Boolean,
    default: false,
  },
});
const emit = defineEmits(['update:modelValue', 'update:pinsHidden', 'loaded']);
const isAllActive = computed(() => !props.modelValue && !props.pinsHidden);
const categories = ref([]);
const loading = ref(false);
const loadError = ref('');
const visibleCategories = computed(() => categories.value.slice(0, VISIBLE_CATEGORY_COUNT));
let disposed = false;

// ----- 생명주기 ----- //
onMounted(loadCategories);
onUnmounted(() => {
  disposed = true;
});

// ----- 함수 정의 ----- //
async function loadCategories() {
  if (loading.value) return;
  loading.value = true;
  loadError.value = '';
  try {
    const response = await HttpHandler.listCommonCodes('PLACE_CATEGORY', { includeInactive: false });
    if (disposed) return;
    if (!Array.isArray(response?.data)) throw new Error('Invalid categories');
    categories.value = response.data;
    emit('loaded', categories.value);
    if (props.modelValue && !categories.value.some((item) => item.code === props.modelValue)) {
      emit('update:modelValue', '');
    }
  } catch (error) {
    if (!disposed) {
      console.error('장소 분류 조회 실패:', error);
      loadError.value = '분류를 불러오지 못했습니다.';
    }
  } finally {
    if (!disposed) loading.value = false;
  }
}

function selectCategory(code) {
  const next = props.modelValue === code ? '' : code;
  if (props.pinsHidden) emit('update:pinsHidden', false);
  if (next !== props.modelValue) emit('update:modelValue', next);
}

// '전체': 켜져 있으면 끄고(핀 숨김), 꺼져 있거나 다른 분류가 선택돼 있으면 전체 핀을 다시 보여 줍니다.
function toggleAll() {
  if (isAllActive.value) {
    emit('update:pinsHidden', true);
    return;
  }
  emit('update:pinsHidden', false);
  if (props.modelValue) emit('update:modelValue', '');
}

function categoryIcon(code) {
  return CATEGORY_ICONS[code] ?? DEFAULT_CATEGORY_ICON;
}
</script>

<style scoped>
.place-category-filter {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.category-scroll {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
  overflow-x: auto;
  padding: 0 2px 5px;
  scrollbar-width: thin;
  scrollbar-color: #b5bec9 transparent;
}

.category-chip {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 13px;
  border: 1px solid #dcdfe4;
  border-radius: 20px;
  background: #fff;
  color: #4b5565;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  box-shadow: 0 2px 5px #0000000d;
  cursor: pointer;
}

.category-chip:hover {
  background: #f0f7fc;
  border-color: #127ab7;
}

.category-chip.active {
  background: #127ab7;
  border-color: #127ab7;
  color: #fff;
}

.category-chip:focus-visible {
  outline: 2px solid #127ab7;
  outline-offset: 2px;
}

.category-status {
  flex-shrink: 0;
  padding: 9px 12px;
  border-radius: 20px;
  background: #fff;
  color: #6a7282;
  font-size: 12px;
  white-space: nowrap;
}
</style>
