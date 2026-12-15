<template>
  <!-- 모바일: 도착지 칸을 누르면 나오는 도착지 검색 -->
  <template v-if="arrivalMode === 'search'">
    <div class="arrival-search-row">
      <button type="button" class="arrival-search-back" aria-label="길찾기로 돌아가기" @click="closeArrivalPicker">
        <v-icon icon="mdi-arrow-left" size="22" />
      </button>
      <v-text-field
        v-model="arrivalKeyword"
        class="inputbox arrival-search-input"
        variant="outlined"
        density="compact"
        rounded="lg"
        bg-color="#ffffff"
        base-color="#364153"
        color="#127ab7"
        prepend-inner-icon="mdi-magnify"
        hide-details
        clearable
        autofocus
        enterkeyhint="search"
        placeholder="도착지 검색"
        @keydown.enter.prevent="submitArrivalSearch"
        @click:clear="searchArrival('')"
      />
    </div>
    <div class="map-pick-row">
      <v-btn
        class="map-pick-btn"
        variant="outlined"
        color="#127ab7"
        prepend-icon="mdi-map-marker-outline"
        @click="arrivalMode = 'map'"
      >
        지도에서 선택
      </v-btn>
    </div>
    <v-divider />
    <section v-if="!appliedArrivalKeyword" class="recent-searches" aria-label="최근 검색">
      <h2 class="recent-title">최근 검색</h2>
      <ul v-if="recentSearches.length" class="recent-list">
        <li v-for="item in recentSearches" :key="item.key ?? item.keyword">
          <button type="button" class="recent-item" @click="searchArrival(item.keyword)">
            <v-icon icon="mdi-history" size="18" class="recent-icon" />
            <span class="recent-keyword">{{ item.keyword }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="recent-empty">최근 검색어가 없습니다.</p>
    </section>
  </template>

  <!-- 모바일 길찾기 결과: 출발지·주차장·도착지를 지도 위쪽 카드로 옮겨 보여 줍니다. -->
  <Teleport v-if="isRouteView" defer to="#map-top-route">
    <!-- 입력 화면과 같은 모양: 세 칸 박스 + 안쪽 오른쪽 위 X(지도 홈으로).
         주차장 줄은 주차장 다시 고르기, 도착지 줄은 도착지 검색으로 갑니다. -->
    <div class="route-top-card">
      <button type="button" class="directions-close" aria-label="길찾기 닫기" @click="router.push('/map')">
        <v-icon icon="mdi-close" size="22" />
      </button>
      <div class="route-point">
        <v-icon icon="mdi-circle-outline" size="12" color="#8AB63F" />
        <span class="route-point-name">{{ departure.name }}</span>
      </div>
      <button type="button" class="route-point" aria-label="주차장 다시 고르기" @click="closeRouteView">
        <v-icon icon="mdi-circle-outline" size="12" color="#228CCA" />
        <span class="route-point-name">{{ parking.name }}</span>
      </button>
      <button type="button" class="route-point" aria-label="도착지 다시 고르기" @click="onArrivalInputClick">
        <v-icon icon="mdi-circle-outline" size="12" color="#F56652" />
        <span class="route-point-name">{{ arrival.name }}</span>
      </button>
    </div>
  </Teleport>

  <template v-else-if="!arrivalMode && !isRouteView">
  <!-- 출발지 / 주차장 / 도착지 -->
  <div class="search-box">
  <!-- 모바일: 세 칸을 테두리 하나로 묶고, 그 안 오른쪽 위(출발지 줄)에 X를 둡니다. X를 누르면 지도 홈으로 나갑니다. -->
  <div class="route-inputs" :class="{ 'route-inputs--closable': isMobile }">
    <button
      v-if="isMobile"
      type="button"
      class="directions-close"
      aria-label="길찾기 닫기"
      @click="router.push('/map')"
    >
      <v-icon icon="mdi-close" size="22" />
    </button>
    <v-text-field
      v-model="departure.name"
      class="inputbox search-dpt"
      variant="outlined"
      density="compact"
      bg-color="#ffffff"
      base-color="#364153"
      color="#364153"
      hide-details
      readonly
      placeholder="출발지 입력"
    >
      <template #prepend-inner>
        <v-icon icon="mdi-circle-outline" size="12" color="#8AB63F" />
      </template>
    </v-text-field>
    <v-text-field
      v-model="parking.name"
      class="inputbox search-pk"
      :class="{ 'search-pk--locked': !hasValidArrivalCoordinates() }"
      variant="outlined"
      density="compact"
      bg-color="#ffffff"
      base-color="#364153"
      color="#364153"
      hide-details
      readonly
      placeholder="주차장"
      :aria-disabled="!hasValidArrivalCoordinates()"
      @click="onParkingInputClick"
    >
      <template #prepend-inner>
        <v-icon
          icon="mdi-circle-outline"
          size="12"
          color="#228CCA"
        />
      </template>
    </v-text-field>
    <v-text-field
      v-model="arrival.name"
      class="inputbox search-arv"
      variant="outlined"
      density="compact"
      bg-color="#ffffff"
      base-color="#364153"
      color="#364153"
      hide-details
      readonly
      placeholder="도착지"
      @click="onArrivalInputClick"
    >
      <template #prepend-inner>
        <v-icon icon="mdi-circle-outline" size="12" color="#F56652" />
      </template>
    </v-text-field>
  </div>
  </div>

  <!-- 액션 -->
  <div class="action-row">
    <v-btn
      class="action-btn action-btn--secondary"
      variant="outlined"
      prepend-icon="mdi-refresh"
      @click="handleEvent('clear')"
    >
      다시입력
    </v-btn>
    <v-btn
      class="action-btn"
      variant="flat"
      color="#127ab7"
      append-icon="mdi-chevron-right"
      :loading="routesLoading"
      :disabled="routesLoading || !canSearchRoutes"
      @click="handleEvent('search')"
    >
      길찾기
    </v-btn>
  </div>

  <v-divider />
  </template>

<!-- 1. 경로 조회 완료: 기존 길찾기 결과 표시 -->
<DirectionResult
  v-if="routesResponse && !arrivalMode"
  :result="routesResponse.data"
  :compact="isRouteView"
  @start-guidance="handleEvent('guide')"
/>

<!-- 2. 도착지 미선택: 기존 주변 장소 목록 표시 -->
<!--    도착지 검색 중에도 이 목록이 지도 핀을 그리므로, 검색어를 넣기 전에는 숨겨 두기만 합니다. -->
<div
  v-else-if="arrivalMode || !hasValidArrivalCoordinates()"
  v-show="!arrivalMode || appliedArrivalKeyword"
  class="directions-place-picker"
>
  <MapHomePanel
    embedded
    :search-keyword="appliedArrivalKeyword"
    @update-map-markers="forwardPlaceMarkers"
    @show-detail="emit('show-detail', $event)"
    @close-detail="emit('close-detail')"
  />
</div>

<!-- 3. 도착지 선택 완료: 주차장 목록 표시 -->
<template v-else>

  <div
    v-if="routesError"
    class="state-message state-message--error"
    role="alert"
  >
    <v-icon icon="mdi-alert-circle-outline" size="18" />
    <span>{{ routesError }}</span>
  </div>

  <ParkingList
    :items="parkingList"
    :recommended-ids="recommendedParkingIds"
    :selected-id="parking.id"
    @select="handleEvent('select', $event)"
    @click="handleEvent('detail', $event)"
  />
</template>

  <v-snackbar
    v-model="showArrivalAlert"
    color="warning"
    location="top"
    :timeout="2500"
  >
    도착지를 먼저 선택해주세요.
  </v-snackbar>
</template>

<script setup>
// ----- 선언부 ----- //
import { computed, onMounted, onUnmounted, ref, watch, inject} from "vue";
import { useRouter, useRoute } from "vue-router";
import { routes } from "@/router"

import * as HttpHandler from '@/common/HttpHandler.js';
import { createMapDraw } from '@/common/MapDraw.js';
import { routeHistory, searchHistory } from '@/common/MapHistory.js';
import { useIsMobile } from '@/common/useIsMobile.js';
import ParkingList from '@/components/map/parking/ParkingList.vue';
import DirectionResult from '@/components/map/directions/DirectionResult.vue';
import MapHomePanel from '@/pages/Map/MapHomePanel.vue';

const emit = defineEmits(['update-map-markers', 'update-map-route', 'show-detail', 'close-detail']);
const currentLocation = inject('currentLocation', ref(null));
const mapInstance = inject('parkingMap', ref(null));
const isGuiding = inject('isGuiding', ref(false));
const startGuidance = inject('startGuidance', null);
const arrivalVersion = inject('arrivalVersion', ref(0));
const showArrivalAlert = ref(false);
const isMobile = useIsMobile();

// 모바일 도착지 고르기 단계 (MapView와 함께 씀): null / 'search' / 'map'
const arrivalMode = inject('directionsMode', ref(null));
// 모바일 길찾기 결과 화면: 위 경로 카드 + 가운데 지도 + 아래 요약 (MapView와 함께 씀)
const routeViewState = inject('directionsRouteView', ref(false));
const arrivalKeyword = ref('');          // 검색창에 입력 중인 글자
const appliedArrivalKeyword = ref('');   // 실제로 검색한 검색어
const recentSearches = ref([]);

const departure = ref({ lat: null, lng: null, name: null });
const arrival = ref({ lat: null, lng: null, name: null });
const parking = ref({ lat: null, lng: null, name: null });

const radiusMeters = ref(1000);

const parkingList = ref([]);
const parkingLoading = ref(false);
const parkingFetchFailed = ref(false);
const ParkingErrMsg = ref('');

const recommendedParkingIds = ref([]);
const recommendationsLoading = ref(false);
const recommendationsError = ref('');

const router = useRouter();
const routesResponse = ref(null);
const hasRoute = computed(() => routesResponse.value != null);
const isRouteView = computed(() => isMobile.value && hasRoute.value && !arrivalMode.value);
watch(isRouteView, (value) => { routeViewState.value = value; }, { immediate: true });
const routesLoading = ref(false);
const routesError = ref('');
const canSearchRoutes = computed(() => {
  const isValidPoint = (point) =>
    Number.isFinite(point?.lat) &&
    Number.isFinite(point?.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180;

  const parkingId = parking.value.id;

  return (
    isValidPoint(departure.value) &&
    isValidPoint(arrival.value) &&
    /^\d+$/.test(String(parkingId)) &&
    !/^0+$/.test(String(parkingId))
  );
});

let routesRequestId = 0;
let parkingRequestId = 0;
let recommendationsRequestId = 0;
let radiusDraw = null;

watch(mapInstance, (map) => {
  radiusDraw?.destroy();
  radiusDraw = map ? createMapDraw(map, {
    onRadiusChange(radius) {
      radiusMeters.value = radius;
    },
  }) : null;
  updateRadiusCircle();
}, { immediate: true });

// 도착지 주변 검색 반경(원과 '반경 1000 m' 글자)은 주차장을 고를 때만 보여 줍니다.
// 경로를 조회했거나 안내 중이면 경로만 깔끔하게 보이도록 숨깁니다.
watch([arrival, radiusMeters, hasRoute, isGuiding], updateRadiusCircle, { deep: true });

function updateRadiusCircle() {
  const hidden = isGuiding.value || hasRoute.value;
  radiusDraw?.setCircle(hidden ? null : arrival.value, radiusMeters.value);
}

watch(radiusMeters, () => fetchListParking());

watch(currentLocation, () => getStoredDepart(), { immediate: true, deep: true });

// 장소 상세 카드에서 도착지를 다시 지정한 경우 저장된 도착지를 읽고 주차장을 다시 조회합니다.
watch(arrivalVersion, () => {
  closeArrivalPicker();
  getStoredArrival();
  fetchListParking();
});

// ----- 라이프 사이클 ----- //
onMounted(() => {
  setInputForm();

});

onUnmounted(() => {
  arrivalMode.value = null;
  routeViewState.value = false;
  emit('close-detail');
  radiusDraw?.destroy();
  emit('update-map-route', null);

  routesRequestId++;
  parkingRequestId++;
  recommendationsRequestId++;

  emit('update-map-markers', []);
});

// 출발지, 도착지, 주차지 변경 시 로컬 스토리지에 저장하는 함수 호출
watch([departure, arrival, parking], () => updateRouteSearch(), { deep: true });

watch([departure, arrival, parking], () => {
  routesRequestId++;
  routesResponse.value = null;
  routesError.value = '';
  routesLoading.value = false;
  emit('update-map-route', null);
}, { deep: true, flush: 'sync' });

// 지도 렌더링은 MapView에서 처리하고, 패널은 표시할 좌표와 타입을 전달합니다.
watch([departure, arrival, parking, parkingList, arrivalMode, hasRoute], () => {
  
  // 도착지 선택 전이나 도착지를 다시 고르는 중에는 MapHomePanel이 장소 마커를 관리
  if (arrivalMode.value || !hasValidArrivalCoordinates()) {
    return;
  }

  // 경로를 조회한 뒤에는 출발지·선택한 주차장·도착지만 보여 주고 다른 주차장 마커는 숨깁니다.
  const markers = hasRoute.value ? [] : parkingList.value
    .filter((item) => parking.value.id == null || item.id !== parking.value.id)
    .map((item) => ({
      id: `parking-list-${item.id}`,
      lat: item.lat ?? item.latitude,
      lng: item.lng ?? item.longitude,
      type: 'cus-parking-mark',
      data: item,
    }));

  for (const [id, location, type] of [
    ['departure', departure.value, 'cus-depart-spotlight'],
    ['arrival', arrival.value, 'cus-arrival-spotlight'],
    ['parking', parking.value, 'cus-parking-spotlight'],
  ]) {
    markers.push({ id, lat: location.lat, lng: location.lng, type, data: location });
  }
  emit('update-map-markers', markers);
}, { deep: true, immediate: true });

// 주차장 목록 안내 상태 계산
watch(
  [arrival, departure, radiusMeters, parkingLoading, parkingFetchFailed, parkingList],
  () => {
    let msg = '';
    switch (true) {
      case !arrival.value?.name?.trim():
        msg = '도착지를 먼저 선택해주세요.';
        break;
      case !Number.isFinite(departure.value.lat) || !Number.isFinite(departure.value.lng):
        msg = '현재 위치를 알 수 없습니다. 브라우저와 기기의 위치 정보 권한을 허용했는지 확인해주세요.';
        break;
      case !hasValidArrivalCoordinates():
        msg = '도착지 좌표를 확인해주세요.';
        break;
      case !Number.isFinite(radiusMeters.value) || radiusMeters.value <= 0:
        msg = '검색 반경을 확인해주세요.';
        break;
      case parkingLoading.value:
        msg = '주차장을 조회하고 있습니다.';
        break;
      case parkingFetchFailed.value:
        msg = '조건에 맞는 주차장을 조회하지 못했습니다. 잠시 후 다시 시도해주세요.';
        break;
      case !parkingList.value.length:
        msg = '조건에 맞는 주차장이 없습니다.';
        break;
      default:
        break;
    }
    ParkingErrMsg.value = msg;
  },
  { deep: true, immediate: true },
);

// ----- 함수 정의 ----- //

function setInputForm() {
  getStoredArrival();
  getStoredDepart();

  // -> 위의 두개 처리 후에 fetchListParking 호출
  fetchListParking();
}

function forwardPlaceMarkers(markers) {
  // 도착지를 선택하기 전이나 다시 고르는 중에는 기존 장소 마커 사용
  if (arrivalMode.value || !hasValidArrivalCoordinates()) {
    emit('update-map-markers', markers);
  }
}

// 도착지 칸: 모바일은 도착지 검색 화면을 열고, PC는 기존처럼 지도 홈에서 고릅니다.
function onArrivalInputClick(event) {
  if (!isMobile.value) {
    router.push('/map');
    return;
  }
  event?.target?.blur?.();
  arrivalKeyword.value = '';
  appliedArrivalKeyword.value = '';
  refreshRecentSearches();
  emit('close-detail');
  arrivalMode.value = 'search';
}

// 결과 화면 닫기: 경로를 지우고 주차장을 고르던 화면으로 돌아갑니다. (입력값은 그대로)
function closeRouteView() {
  routesRequestId++;
  routesResponse.value = null;
  routesError.value = '';
  routesLoading.value = false;
  emit('update-map-route', null);
}

function closeArrivalPicker() {
  arrivalMode.value = null;
  arrivalKeyword.value = '';
  appliedArrivalKeyword.value = '';
}

function submitArrivalSearch(event) {
  searchArrival(arrivalKeyword.value);
  event?.target?.blur?.(); // 검색하면 키보드를 내려 결과가 보이게 합니다.
}

function searchArrival(value) {
  const text = String(value ?? '').trim();
  arrivalKeyword.value = text;
  appliedArrivalKeyword.value = text;
  if (!text) refreshRecentSearches();
}

function refreshRecentSearches() {
  const history = searchHistory.getAll();
  recentSearches.value = Array.isArray(history)
    ? history
      .filter((item) => typeof item?.keyword === 'string' && item.keyword.trim())
      .sort((first, second) => (second.updateTime ?? 0) - (first.updateTime ?? 0))
    : [];
}

// 도착지를 선택하지 않은 상태에서 주차장 입력란 클릭 시 안내
function onParkingInputClick(event) {
  if (!hasValidArrivalCoordinates()) {
    // 잠긴 칸이 눌린 것처럼 테두리가 진해지지 않도록 포커스를 바로 풉니다.
    event?.target?.blur?.();
    showArrivalAlert.value = true;
    return;
  }
}

// 버튼 클릭 및 카드 선택 이벤트 핸들러
function handleEvent(action, payload) {
  switch (action) {
    case 'search':
      if (!hasValidArrivalCoordinates()) {
        showArrivalAlert.value = true;
        break;
      }

      fetchGetRoutes();
      break;

    case 'guide':
      startGuidance?.({
        route: routesResponse.value?.data,
        parkingName: parking.value.name ?? '',
        destinationName: arrival.value.name ?? '',
      });
      break;

    case 'detail':
      if (payload?.id != null) emit('show-detail', payload);
      break;

    case 'select':
      if (!payload) break;

      parking.value = {
        id: payload.id,
        lat: payload.lat ?? payload.latitude ?? null,
        lng: payload.lng ?? payload.longitude ?? null,
        name: payload.name ?? payload.address ?? '',
      };
      
      if (payload.id != null) emit('close-detail', payload);
      break;

    case 'clear':
      clearInputForm();
      emit('close-detail');
      break;

    default:
      console.error('알 수 없는 경로 액션 타입:', action);
  }
}

// 로컬 스토리지에서 도착지 정보를 가져오는 함수
function getStoredArrival() {
  try {
    const storedArrival = JSON.parse(localStorage.getItem('route-search'));
    if (storedArrival) {
      arrival.value = storedArrival.arrival ?? storedArrival;
    }
  } catch (error) {
    console.error('도착지 불러오기 실패:', error);
    arrival.value = { lat: null, lng: null, name: null };
  }
}

// 현재 위치를 기반으로 출발지 정보를 가져오는 함수
function getStoredDepart() {
  const location = currentLocation.value;
  if (
    !Number.isFinite(location?.latitude) ||
    !Number.isFinite(location?.longitude) ||
    location.latitude < -90 || location.latitude > 90 ||
    location.longitude < -180 || location.longitude > 180
  ) {
    departure.value = { lat: null, lng: null, name: '위치 확인 필요' };
    return null;
  }

  // 현위치 이름은 올포랜드로 임시 고정
  departure.value = {
    lat: location.latitude,
    lng: location.longitude,
    name: '내위치: 올포랜드',
  };
  return departure.value;
}

// 다시입력: 출발지(현재 위치)는 두고 주차장과 도착지를 비웁니다.
function clearInputForm() {
  // departure.value = { lat: null, lng: null, name: null };
  arrival.value = { lat: null, lng: null, name: null };
  parking.value = { lat: null, lng: null, name: null };
  fetchListParking(); // 도착지가 없으므로 주차장 목록도 비웁니다.
}

function updateRouteSearch() {
  try {
    const routeSearch = {
      departure: departure.value,
      parking: parking.value,
      arrival: arrival.value,
    };
    localStorage.setItem('route-search', JSON.stringify(routeSearch));
  } catch (error) {
    console.error('도착지 저장 실패:', error);
  }
}

function hasValidArrivalCoordinates() {
  const { lat, lng } = arrival.value;
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

async function fetchListParking() {
  const requestId = ++parkingRequestId;

  // 기존 추천 요청 결과 무효화
  ++recommendationsRequestId;
  recommendationsLoading.value = false;
  const { lat, lng } = arrival.value;
  const radius = radiusMeters.value;
  parkingList.value = [];
  parkingFetchFailed.value = false;
  parkingLoading.value = false;
  recommendedParkingIds.value = [];

  if (!hasValidArrivalCoordinates() || !Number.isFinite(radius) || radius <= 0) {
    return;
  }

  parkingLoading.value = true;
  try {
    const response = await HttpHandler.nearbyParking({
      latitude: lat,
      longitude: lng,
      radius,
    });
    if (requestId !== parkingRequestId) return;

    parkingList.value = response.data.map((item) => ({
      ...item,
      lat: item.latitude,
      lng: item.longitude,
      address: item.name,
      roadNameAddress: item.roadNameAddress,
      totalSpaces: item.totalSpaces,

      //  TODO 공통코드 불러와 맵핑하여 사용
      category: item.categoryCode || '주차장',
      parkingType: item.parkingTypeCode || '',
      
      description: Number.isFinite(item.distanceMeters)
        ? `${Math.round(item.distanceMeters)}m`
        : '',
    }));

    // 추천 주차장 조회
    if (requestId === parkingRequestId) {
      fetchParkingRecommendations();
    }
  } catch (error) {
    if (requestId !== parkingRequestId) return;
    console.error('주차장 목록 조회 실패:', error);
    parkingFetchFailed.value = true;
    
  } finally {
    if (requestId === parkingRequestId) {
      parkingLoading.value = false;
    }
  }
}


async function fetchParkingRecommendations() {
  const requestId = ++recommendationsRequestId;

  const { lat, lng } = arrival.value;
  const { latitude: depLat, longitude: depLng } =
    currentLocation.value || {};

  const radius = radiusMeters.value;

  recommendedParkingIds.value = [];
  recommendationsError.value = '';

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(depLat) ||
    !Number.isFinite(depLng)
  ) {
    recommendationsLoading.value = false;
    return;
  }

  recommendationsLoading.value = true;

  try {
    const response = await HttpHandler.getParkingRecommendations({
      origin: {
        latitude: depLat,
        longitude: depLng,
      },
      departurePoi: {
        latitude: depLat,
        longitude: depLng,
      },
      destination: {
        latitude: lat,
        longitude: lng,
      },
      radius,
      limit: 3,
    });

    // 이전 요청 결과는 화면에 반영하지 않음
    if (requestId !== recommendationsRequestId) return;

    const recommendations = response?.data?.recommendations;

    if (Array.isArray(recommendations)) {
      recommendedParkingIds.value = recommendations
        .map((item) => item.parkingId)
        .filter((id) => id != null);
    }

  } catch (error) {
    if (requestId !== recommendationsRequestId) return;

    recommendationsError.value =
      '추천 주차장 정보를 불러오지 못했습니다.';

    console.warn('추천 주차장 조회 실패:', error);

  } finally {
    if (requestId === recommendationsRequestId) {
      recommendationsLoading.value = false;
    }
  }
}


async function fetchGetRoutes() {
  if (routesLoading.value) return;
  routesResponse.value = null;
  routesError.value = '';
  emit('update-map-route', null);
  for (const [label, point] of [['출발지', departure.value], ['도착지', arrival.value]]) {
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng) ||
        Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) {
      routesError.value = `${label} 좌표를 확인해주세요.`;
      return;
    }
  }
  const parkingId = parking.value.id;
  if (!/^\d+$/.test(String(parkingId)) || /^0+$/.test(String(parkingId))) {
    routesError.value = '주차장을 선택해주세요.';
    return;
  }
  if (!mapInstance.value) {
    routesError.value = '지도가 준비된 후 다시 시도해주세요.';
    return;
  }
  const requestId = ++routesRequestId;
  routesLoading.value = true;
  try {
    const response = await HttpHandler.getRoutes({
      origin: { latitude: departure.value.lat, longitude: departure.value.lng },
      departurePoi: { latitude: departure.value.lat, longitude: departure.value.lng },
      parkingId,
      destination: { latitude: arrival.value.lat, longitude: arrival.value.lng },
    });
    if (requestId !== routesRequestId) return;
    if (!response?.data || !Array.isArray(response.data.segments)) {
      throw new Error('경로 응답 형식을 확인해주세요.');
    }
    routesResponse.value = response;
    emit('close-detail');
    emit('update-map-route', response);
    return response;
  } catch (error) {
    if (requestId !== routesRequestId) return;
    emit('update-map-route', null);
    routesError.value = error.message || '경로 조회에 실패했습니다.';
  } finally {
    if (requestId === routesRequestId) {
      routesLoading.value = false;
    }
  }
}

</script>

<style scoped>
/* 모바일: 세 칸을 테두리 하나로 묶고 오른쪽 위에 X를 둡니다.
   칸 사이 구분선은 X 앞까지만 긋습니다. (칸 배경은 끝까지 채움) */
.route-inputs--closable {
  position: relative;
  border: 1px solid #B3B7BF;
  border-radius: 8px;
  background: #ffffff;
  overflow: hidden;
}
.route-inputs--closable .inputbox {
  margin-top: 0;
}
.route-inputs--closable .inputbox :deep(.v-field__outline) {
  display: none;
}
.route-inputs--closable .inputbox + .inputbox {
  position: relative;
}
.route-inputs--closable .inputbox + .inputbox::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 44px;
  z-index: 1;
  border-top: 1px solid #E5E7EB;
}
.route-inputs--closable .inputbox :deep(.v-field__input) {
  padding-right: 44px; /* 글자가 X 자리까지 가지 않게 */
}
.directions-close {
  position: absolute;
  top: 0;
  right: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 20px;
  color: #B3B7BF; /* 테두리와 같은 회색 */
  z-index: 2;
}
.directions-close:focus-visible { outline: 2px solid #127ab7; outline-offset: -2px; }

/* ----- 길찾기 결과 위쪽 경로 카드 (모바일, #map-top-route로 옮겨 그림) ----- */
.route-top-card {
  position: relative;
  border: 1px solid #B3B7BF;
  border-radius: 8px;
  background: #ffffff;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  overflow: hidden;
}
.route-point {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  height: 40px;
  padding: 0 44px 0 14px; /* 오른쪽은 X 자리 */
  text-align: left;
  font-size: 16px;
  color: #364153;
  background: #ffffff;
}
/* 칸 사이 구분선은 X 앞까지만 */
.route-point + .route-point::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 44px;
  border-top: 1px solid #E5E7EB;
}
.route-point:focus-visible { outline: 2px solid #127ab7; outline-offset: -2px; }
.route-point-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ----- 도착지 검색 (모바일) ----- */
.arrival-search-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 12px 8px 4px;
}
.arrival-search-back {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 20px;
  color: #364153;
}
.arrival-search-back:focus-visible { outline: 2px solid #127ab7; outline-offset: -2px; }
.arrival-search-input { flex: 1 1 auto; min-width: 0; }
.arrival-search-input :deep(.v-icon) { color: #6A7282; }

.map-pick-row {
  display: flex;
  justify-content: center;
  padding: 4px 12px 12px;
}
.map-pick-btn {
  height: 36px !important;
  border-radius: 18px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0;
}

.recent-searches {
  padding: 16px 12px;
}
.recent-title {
  margin-bottom: 4px;
  font-size: 15px;
  font-weight: 600;
  color: #364153;
}
.recent-list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.recent-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  text-align: left;
  color: #191f28;
  font-size: 15px;
}
.recent-icon { color: #8B95A1; flex: 0 0 auto; }
.recent-keyword {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.recent-empty {
  padding: 24px 0;
  text-align: center;
  font-size: 14px;
  color: #8B95A1;
}

/* ----- 입력 ----- */
.search-box {
  width: 100%;
  padding: 24px 12px 8px;
}

.inputbox {
  width: 100%;
}

/* 세 입력창을 하나의 그룹처럼 이어 붙입니다. (v-field 둥근 모서리는 Vuetify가 덮어써서 !important 필요) */
.inputbox :deep(.v-field) {
  border-radius: 0 !important;
}

.search-dpt :deep(.v-field) {
  border-radius: 8px 8px 0 0 !important;
}

.search-arv :deep(.v-field) {
  border-radius: 0 0 8px 8px !important;
}

.search-pk,
.search-arv {
  margin-top: -1px; /* 인접한 테두리가 겹쳐 두 줄로 보이지 않게 */
}

/* 도착지를 고르기 전: 주차장 칸을 흐리게 해 아직 누를 수 없는 칸처럼 보이게 합니다.
   (disabled 대신 클래스로 처리해, 눌렀을 때 "도착지를 먼저 선택해주세요." 안내는 그대로 뜹니다.) */
.search-pk--locked :deep(.v-field) {
  background: #f2f4f6 !important;
  cursor: not-allowed;
}
.search-pk--locked :deep(.v-field__input),
.search-pk--locked :deep(.v-field__prepend-inner),
.search-pk--locked :deep(.v-field__append-inner) {
  opacity: 0.45;
  cursor: not-allowed;
}

.inputbox :deep(.v-field--focused) {
  position: relative;
  z-index: 1;
}

.inputbox :deep(.v-field__input) {
  color: #364153;
  font-size: 16px; /* 16px 미만이면 iOS에서 입력 시 화면이 확대됨 */
}

.inputbox :deep(.v-field__input::placeholder) {
  color: #8B95A1;
  opacity: 1;
}

.inputbox :deep(.v-field__prepend-inner) {
  opacity: 1;
}

/* ----- 액션 ----- */
.action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 12px 12px;
}

.action-btn {
  min-width: 88px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
}

.action-btn--secondary.v-btn--variant-outlined {
  border-color: #dcdfe4;
  color: #364153;
}

/* ----- 목록 헤더 ----- */
.list-header {
  margin: 0;
  padding: 12px 12px 8px;
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
  color: #364153;
}

/* ----- 상태 메시지 ----- */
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

/* 길찾기 화면에서 기존 장소 목록 재사용 */
.directions-place-picker {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  width: 100%;
  overflow: hidden;
}

/* 기존 검색창 */
.directions-place-picker :deep(.search-box) {
  flex: 0 0 auto;
  padding-top: 12px;
}

/* 기존 주변 장소 제목 */
.directions-place-picker :deep(.list-header-row) {
  flex: 0 0 auto;
}

/* 기존 장소 목록 - 독립 스크롤 */
.directions-place-picker :deep(.container-list) {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  -webkit-overflow-scrolling: touch;
}

/* 무한스크롤 추가 조회 상태 및 카드가 정상 표시되도록 */
.directions-place-picker :deep(.place-card) {
  flex-shrink: 0;
}
</style>