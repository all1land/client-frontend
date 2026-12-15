<template>
  <!-- 검색 (모바일에서는 지도 위쪽 검색바 자리로 옮겨 보여 줍니다)
       모바일 길찾기 화면에 끼워 넣은 목록(embedded)에서는 검색창을 보여 주지 않습니다. -->
  <Teleport
    v-if="!(props.embedded && isMobile)"
    defer
    to="#map-top-search"
    :disabled="!isMobile || props.embedded"
  >
  <div class="search-box">
    <v-combobox
      v-model="keyword"
      v-model:search="searchText"
      :items="searchSuggestions"
      item-title="keyword"
      item-value="keyword"
      :return-object="false"
      no-filter
      prepend-inner-icon="mdi-magnify"
      class="inputbox"
      variant="outlined" density="compact" rounded="lg"
      bg-color="#ffffff" base-color="#364153" color="#127ab7"
      hide-details clearable persistent-clear
      menu-icon=""
      clear-icon="mdi-close"
      :placeholder="selectedCategoryName ? `${selectedCategoryName} 내 장소 검색` : '장소 검색'"
      @keydown.enter.prevent="searchPlaces()"
      @click:clear="searchPlaces('')"
    >
      <template #prepend-item>
        <div v-if="searchHistoryItems.length" class="history-header">
          <span class="history-title">최근 검색</span>
          <button
            type="button"
            class="history-clear"
            aria-label="최근 검색 기록 전체 삭제"
            @mousedown.prevent
            @click.stop="clearSearchHistory"
          >
            전체 삭제
          </button>
        </div>
      </template>
      <template #item="{ item, props: itemProps }">
        <v-list-item
          v-bind="itemProps"
          class="history-item"
          density="compact"
          :prepend-icon="item.raw.categoryCode ? 'mdi-shape-outline' : 'mdi-history'"
          role="option"
          @click="selectSearchSuggestion(item.raw)"
        >
          <template #append>
            <span v-if="item.raw.categoryCode" class="category-suggestion-label">카테고리</span>
            <button v-else
              type="button"
              class="history-remove"
              :aria-label="`${item.raw.keyword} 검색 기록 삭제`"
              @mousedown.prevent
              @click.stop="removeSearchHistory(item.raw)"
            >
              <v-icon icon="mdi-close" size="16" />
            </button>
          </template>
        </v-list-item>
      </template>
    </v-combobox>
  </div>
  </Teleport>

  <!-- 목록 헤더 -->
  <div class="list-header-row">
    <h2 class="list-header">{{ searched || placeCategoryCode ? '검색 결과' : '주변' }}</h2>
    <span v-if="placeCategoryCode" class="active-filter-chip">
      <span class="active-filter-name">{{ activeCategoryLabel }}</span>
      <button
        type="button"
        class="active-filter-remove"
        :aria-label="`${activeCategoryLabel} 카테고리 필터 해제`"
        @click="clearCategoryFilter"
      >
        <v-icon icon="mdi-close" size="12" />
      </button>
    </span>
  </div>

  <!-- 목록 -->
  <div
    ref="resultList"
    class="container-list"
    :aria-busy="loading"
    @scroll.passive="onListScroll"
  >
  <div v-if="loading" class="state-message" role="status">
    <v-progress-circular indeterminate size="20" width="2" color="primary" />
    <span>장소를 불러오는 중입니다.</span>
  </div>
    <PlaceCard
      v-for="place in places"
      :key="place.id"
      :place="place"
      @select="selectDestination"
      @click="showDetail"
    />

    <div v-if="errorMessage" class="state-message state-message--error" role="alert">
      <v-icon icon="mdi-alert-circle-outline" size="18" />
      <span>{{ errorMessage }}</span>
    </div>
    <div v-else-if="!loading && !places.length" class="state-message">
      <v-icon icon="mdi-map-search-outline" size="18" />
      <span>{{ searched ? '검색 결과가 없습니다.' : '현재 지도 영역에 검색 결과가 없습니다.' }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch, inject } from 'vue';
import { toLonLat, transformExtent } from 'ol/proj';
import { useRouter } from 'vue-router';
import * as HttpHandler from '@/common/HttpHandler.js';
import { searchHistory } from '@/common/MapHistory.js';
import Util from '@/common/Util.js';
import PlaceCard from '@/components/map/place/PlaceCard.vue';
import { useIsMobile } from '@/common/useIsMobile.js';
import MapHomePanel from '@/pages/Map/MapHomePanel.vue';

// ----- 상수 ----- //
const PAGE_SIZE = 10;
const SCROLL_THRESHOLD = 100;
const VIEWPORT_DEBOUNCE_MS = 300;
const ROUTE_SEARCH_STORAGE_KEY = 'route-search';
const MARKER_TYPE = 'cus-location-mark';
const BOUNDS_KEYS = ['minLon', 'minLat', 'maxLon', 'maxLat'];
// 검색어로 찾을 때는 지도에 보이는 영역 대신 강서구 전체(경계에 약간 여유)를 범위로 씁니다.
const GANGSEO_BOUNDS = { minLon: 126.75, minLat: 37.51, maxLon: 126.90, maxLat: 37.62 };

const MESSAGES = {
  loadFailed: '장소 검색 결과를 불러오지 못했습니다.',
  noCoordinate: '선택한 장소에 좌표가 없습니다.',
  saveFailed: '목적지를 저장하지 못했습니다. 브라우저 설정을 확인해 주세요.',
};

// ----- 선언부 ----- //
const props = defineProps({
  embedded: {
    type: Boolean,
    default: false,
  },
  // 길찾기 화면의 도착지 검색창에서 넘겨주는 검색어 (embedded일 때만 사용)
  searchKeyword: {
    type: String,
    default: '',
  },
});
const emit = defineEmits(['update-map-markers', 'show-detail', 'close-detail']);
const router = useRouter();
const util = Util.getInstance();
const selectArrival = inject('selectArrival', null);
const fitSearchResults = inject('fitSearchResults', null);
const placePinsHidden = inject('placePinsHidden', ref(false));
const mapInstance = inject('parkingMap', ref(null));
const isMobile = useIsMobile();
const placeListVersion = inject('placeListVersion', ref(0));
const placeCategoryCode = inject('placeCategoryCode', ref(''));
const placeCategoryOptions = inject('placeCategoryOptions', ref([]));
const selectedCategoryName = computed(() =>
  placeCategoryOptions.value.find((item) => item.code === placeCategoryCode.value)?.name ?? '',
);

const activeCategoryLabel = computed(() => selectedCategoryName.value || placeCategoryCode.value);

// 화면 상태
const keyword = ref(null);
const searchText = ref('');
const searchHistoryItems = ref([]);
const searchSuggestions = computed(() => {
  const query = String(searchText.value ?? '').trim().toLocaleLowerCase();
  const categoryItems = (query ? placeCategoryOptions.value : [])
    .filter((item) => item.name.toLocaleLowerCase().includes(query) || item.code.toLocaleLowerCase().includes(query))
    .map((item) => ({ keyword: item.name, categoryCode: item.code }));
  return [...searchHistoryItems.value, ...categoryItems];
});
const places = ref([]);
const resultList = ref(null);
const searched = ref(false);
const loading = ref(false);
const errorMessage = ref('');
const pageIndex = ref(1);
const pageCount = ref(0);

// 비반응형 상태
let attachedMap = null;
let appliedKeyword = '';
let viewport = null;
let refreshTimer;
let requestId = 0;

// ----- 생명주기 ----- //
onMounted(refreshSearchHistory);

watch(mapInstance, (nextMap) => {
  detachMap();
  attachedMap = nextMap;
  if (!attachedMap) return;
  attachedMap.on('moveend', refreshViewport);
  attachedMap.on('change:size', refreshViewport);
  refreshViewport();
}, { immediate: true });

watch(placeListVersion, () => { void loadPlaces(1); });
watch(() => props.searchKeyword, (value) => searchPlaces(String(value ?? '').trim()));
watch(placeCategoryCode, () => {
  requestId++;
  resetResults();
  void loadPlaces(1);
});

onUnmounted(() => {
  detachMap();
  emit('update-map-markers', []);
});

// ----- 지도 뷰포트 ----- //
function detachMap() {
  requestId++;
  clearTimeout(refreshTimer);
  attachedMap?.un('moveend', refreshViewport);
  attachedMap?.un('change:size', refreshViewport);
  attachedMap = null;
  viewport = null;
}

function isValidBounds(bounds) {
  return Object.values(bounds).every(Number.isFinite)
    && bounds.minLon < bounds.maxLon
    && bounds.minLat < bounds.maxLat;
}

function isSameBounds(prev, next) {
  return Boolean(prev) && BOUNDS_KEYS.every((key) => prev[key] === next[key]);
}

/** 지도 현재 상태에서 검색용 뷰포트를 계산한다. 유효하지 않으면 null. */
function computeViewport(map) {
  const size = map.getSize();
  if (!size || size[0] <= 0 || size[1] <= 0) return null;

  const view = map.getView();
  const center = view.getCenter();
  if (!center) return null;

  const projection = view.getProjection();
  const [west, south, east, north] = transformExtent(view.calculateExtent(size), projection, 'EPSG:4326');
  const bounds = {
    minLon: Math.max(-180, west),
    minLat: Math.max(-90, south),
    maxLon: Math.min(180, east),
    maxLat: Math.min(90, north),
  };
  if (!isValidBounds(bounds)) return null;

  const [centerLon, centerLat] = toLonLat(center, projection);
  const zoom = Math.max(0, Math.round(view.getZoom() ?? 0));
  return { ...bounds, centerLat, centerLon, zoom };
}

function refreshViewport() {
  const next = computeViewport(attachedMap);
  if (!next || isSameBounds(viewport, next)) return;

  viewport = next;
  // 검색 결과는 강서구 전체에서 찾으므로, 지도를 움직여도 목록을 다시 불러오지 않습니다.
  if (appliedKeyword) return;
  requestId++;
  loading.value = true;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => { void loadPlaces(1); }, VIEWPORT_DEBOUNCE_MS);
}

// ----- 검색 ----- //
function clearCategoryFilter() {
  placeCategoryCode.value = '';
}

function selectSearchSuggestion(item) {
  if (!item.categoryCode) {
    searchPlaces(item.keyword);
    return;
  }
  appliedKeyword = '';
  keyword.value = null;
  searchText.value = '';
  searched.value = false;
  if (placeCategoryCode.value === item.categoryCode) {
    resetResults();
    void loadPlaces(1);
  } else placeCategoryCode.value = item.categoryCode;
}

function searchPlaces(value = String(searchText.value ?? '').trim()) {
  // 모바일에서 검색하면 키보드를 내려 결과 목록과 지도가 보이게 합니다.
  if (!props.embedded) document.activeElement?.blur?.();
  appliedKeyword = value;
  keyword.value = value || null; // 빈 값은 null로 두어야 X 버튼이 사라집니다.
  searchText.value = value;
  searched.value = Boolean(value);
  if (value) {
    // 핀을 숨겨 둔 상태라도 검색하면 결과 핀이 보이도록 '전체'를 다시 켭니다.
    if (!props.embedded) placePinsHidden.value = false;
    searchHistory.add({ key: value, keyword: value });
    refreshSearchHistory();
  }

  resetResults();
  void loadPlaces(1);
}

function resetResults() {
  places.value = [];
  pageIndex.value = 1;
  pageCount.value = 0;
  emit('close-detail');
  emit('update-map-markers', []);
}

function removeSearchHistory(item) {
  searchHistory.remove(item.key ?? item.keyword);
  refreshSearchHistory();
}

function clearSearchHistory() {
  searchHistory.clear();
  refreshSearchHistory();
}

function refreshSearchHistory() {
  const history = searchHistory.getAll();
  searchHistoryItems.value = Array.isArray(history)
    ? history
      .filter((item) => typeof item?.keyword === 'string' && item.keyword.trim())
      .sort((first, second) => (second.updateTime ?? 0) - (first.updateTime ?? 0))
    : [];
}

// ----- 응답 변환 ----- //
function normalizePlaceSearchResponse(response) {
  const page = response?.data ?? response?.result ?? response;
  const items = page?.items ?? page?.list ?? page?.contents ?? page?.content;
  const markers = page?.markers ?? items;
  if (!Array.isArray(items) || !Array.isArray(markers) ||
      !Number.isInteger(page?.pagination?.pageIndex) || !Number.isInteger(page.pagination.pageNum)) {
    throw new Error('Invalid place search response.');
  }
  return { items, markers, pagination: page.pagination };
}

function transformPlace(apiPlace) {
  return {
    ...apiPlace,
    id: apiPlace.poiId ?? apiPlace.id,
    title: apiPlace.name,
    road_name_address: apiPlace.roadNameAddress,
    lat: apiPlace.latitude ?? apiPlace.lat,
    lng: apiPlace.longitude ?? apiPlace.lng,
  };
}

function buildMarkers(items) {
  return items.flatMap((item) => {
    const id = String(item?.poiId ?? item?.id ?? '');
    const coord = util.getPlaceCoordinate(item);
    if (!id || !coord) return [];
    return [{
      id: `location-${id}`,
      ...coord,
      type: MARKER_TYPE,
      data: { id, ...coord, categoryCode: item.categoryCode },
    }];
  });
}

function scrollListToTop() {
  if (resultList.value) resultList.value.scrollTop = 0;
}

// ----- 무한스크롤 ----- //
function onListScroll(event) {
  const element = event.target;

  // 조회 중이거나 마지막 페이지라면 추가 조회하지 않음
  if (loading.value || pageIndex.value >= pageCount.value) {
    return;
  }

  // 현재 스크롤 위치에서 목록 하단까지 남은 거리
  const remaining =
    element.scrollHeight - element.scrollTop - element.clientHeight;

  // 하단 100px 이내 진입 시 다음 페이지 조회
  if (remaining <= SCROLL_THRESHOLD) {
    void loadPlaces(pageIndex.value + 1);
  }
}

// ----- 목록 조회 ----- //

async function loadPlaces(nextPage = 1) {
  if (!viewport && !appliedKeyword) return;

  const requestedPage = Math.max(1, nextPage);
  const isFirstPage = requestedPage === 1;

  // 추가 페이지 중복 요청 방지
  if (!isFirstPage && loading.value) return;

  clearTimeout(refreshTimer);

  // 요청마다 번호를 발급하여 이전 요청 응답 무시
  const currentRequest = ++requestId;

  loading.value = true;
  errorMessage.value = '';

  try {
    const response = await HttpHandler.listPlaces({
      ...viewport,
      ...(appliedKeyword ? GANGSEO_BOUNDS : null),
      keyword: appliedKeyword,
      categoryCode: placeCategoryCode.value,
      pageIndex: requestedPage,
      pageSize: PAGE_SIZE,
    });

    // 검색 조건 또는 지도 영역이 변경된 이전 요청이면 무시
    if (currentRequest !== requestId) return;

    const { items, markers, pagination } =
      normalizePlaceSearchResponse(response);

    const transformedItems = items.map(transformPlace);

    if (isFirstPage) {
      // 첫 페이지: 기존 목록 교체
      places.value = transformedItems;
      scrollListToTop();
    } else {
      // 다음 페이지: 기존 목록 뒤에 추가
      const existingIds = new Set(
        places.value.map((place) => String(place.id))
      );

      const newItems = transformedItems.filter(
        (place) => !existingIds.has(String(place.id))
      );

      places.value = [...places.value, ...newItems];
    }

    // 현재 페이지와 서버의 전체 페이지 수
    pageIndex.value =
      pagination.pageNum > 0 ? pagination.pageIndex : 1;

    pageCount.value = pagination.pageNum;

    if (isFirstPage) {
      const builtMarkers = buildMarkers(markers);
      emit('update-map-markers', builtMarkers);
      // 지도 홈에서 검색어로 찾았으면 결과가 모두 보이게 지도를 맞춥니다.
      if (appliedKeyword && !props.embedded) fitSearchResults?.(builtMarkers);
    }

  } catch (error) {
    if (currentRequest !== requestId) return;

    errorMessage.value = MESSAGES.loadFailed;
    console.error('장소 검색 실패:', error);

  } finally {
    if (currentRequest === requestId) {
      loading.value = false;
    }
  }
}


// ----- 선택 / 이동 ----- //
function showDetail(place) {
  if (place?.id != null) emit('show-detail', { id: place.id, kind: 'place' });
}

function selectDestination(place) {
  const coord = util.getPlaceCoordinate(place);

  if (!coord) {
    errorMessage.value = MESSAGES.noCoordinate;
    return;
  }

  // 길찾기 화면에서 장소 목록을 재사용하는 경우
  if (props.embedded) {
    if (typeof selectArrival === 'function') {
      selectArrival(place);
    }
    return;
  }

  // 아래는 기존 코드 그대로 유지
  errorMessage.value = '';

  try {
    localStorage.setItem(
      ROUTE_SEARCH_STORAGE_KEY,
      JSON.stringify({
        ...coord,
        name: util.getPlaceName(place),
      }),
    );
  } catch (error) {
    console.error('목적지 저장 실패:', error);
    errorMessage.value = MESSAGES.saveFailed;
    return;
  }

  router.push('/map/directions');
}
</script>

<style scoped>
/* ----- 검색 ----- */
.search-box {
  width: 100%;
  padding: 24px 12px 8px;
}

.inputbox {
  width: 100%;
}

.inputbox :deep(.v-field__input) {
  color: #364153;
  font-size: 16px; /* 16px 미만이면 iOS에서 입력 시 화면이 확대됨 */
}

.inputbox :deep(.v-field__input::placeholder) {
  color: #8B95A1;
  opacity: 1;
}

.inputbox :deep(.v-field__prepend-inner),
.inputbox :deep(.v-field__clearable) {
  opacity: 1;
}

.inputbox :deep(.v-icon) {
  color: #6A7282;
}

/* 검색어 지우기(X): 오른쪽 끝, 배경 없이 길찾기 화면의 X와 같은 회색 */
.inputbox :deep(.v-field__clearable .v-icon) {
  color: #B3B7BF;
  font-size: 22px;
  opacity: 1;
}

.inputbox :deep(.v-field--focused .v-field__prepend-inner .v-icon) {
  color: #127ab7;
}

.category-suggestion-label { color: #127ab7; font-size: 11px; }

/* ----- 최근 검색 (드롭다운) ----- */
.history-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px 0;
}

.history-item {
  min-height: 32px;
  padding-block: 0;
  font-size: 14px;
}

.history-item :deep(.v-list-item__prepend > .v-icon) {
  margin-inline-end: 0;
  font-size: 18px;
}

/* Vuetify 기본 간격(32px)이 아이콘과 글자 사이를 벌림 */
.history-item :deep(.v-list-item__prepend > .v-icon ~ .v-list-item__spacer) {
  width: 10px;
}

.history-remove {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  color: #8B95A1;
}

.history-remove:hover { background: #F3F4F6; color: #364153; }
.history-remove:focus-visible { outline: 2px solid #127ab7; outline-offset: 1px; }

.history-remove .v-icon { color: inherit; }

.history-title {
  font-size: 13px;
  font-weight: 600;
  color: #6A7282;
}

.history-clear {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 13px;
  color: #127ab7;
}

.history-clear:hover { background: #F3F4F6; }
.history-clear:focus-visible { outline: 2px solid #127ab7; outline-offset: 1px; }

/* ----- 목록 헤더 ----- */
.list-header-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px 8px;
}

.list-header {
  flex-shrink: 0;
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
  color: #364153;
}

.active-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  height: 22px;
  padding: 0 4px 0 8px;
  border-radius: 11px;
  background: #F3F4F6;
  color: #364153;
  font-size: 12px;
  font-weight: 500;
}

.active-filter-remove:hover { background: #E5E7EB; }
.active-filter-remove:focus-visible { outline: 2px solid #127ab7; outline-offset: 1px; }

.active-filter-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.active-filter-remove {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  color: #6A7282;
}

/* 작은 버튼의 터치 영역 확보 */
.active-filter-remove::after {
  content: '';
  position: absolute;
  inset: -4px;
}

.active-filter-remove:hover { background: #d6ecfa; }
.active-filter-remove:focus-visible { outline: 2px solid #127ab7; outline-offset: 1px; }
.active-filter-remove .v-icon { color: inherit; }

/* ----- 목록 ----- */
.container-list {
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  overflow-y: auto;
}

.state-message {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 16px 12px;
  font-size: 14px;
  line-height: 20px;
  color: #8B95A1;
}

.state-message--error {
  color: #E7000B;
}

.state-message .v-icon {
  flex-shrink: 0;
  color: inherit;
}

</style>