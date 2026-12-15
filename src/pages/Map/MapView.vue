<template>
  <div class="map-view" :class="sheetClass" :style="sheetStyle">

    <!-- 안내 중에도 경로를 들고 있는 패널이 사라지지 않도록 v-show로 숨깁니다.
         모바일 화면에서는 왼쪽 패널 대신 아래에서 올라오는 패널을 씁니다. -->
    <component
      :is="isMobile ? MapBottomSheet : MapSidePannel"
      v-show="!isGuiding && !isMapPicking"
      ref="sidePanel"
      @fold-change="isSidePanelFolded = $event"
      @cover-change="sheetCover = $event"
      @detail-close="focusedMarkerId = null"
      :default-snap="sheetSnapFor(route.name)"
      :locked="route.name === 'MapDirections'"
    >
      <!-- 모바일: 지도 홈이 아닌 화면은 패널 머리줄에 뒤로 가기 (패널이 화면을 다 덮어도 보이도록) -->
      <!-- (길찾기 화면은 머리줄 대신 출발지 칸 옆 X 버튼으로 나갑니다.) -->
      <template v-if="isMobile && route.name !== 'MapHome' && route.name !== 'MapDirections'" #header>
        <button type="button" class="sheet-back-button" aria-label="지도 홈으로" @click="router.push('/map')">
          <v-icon icon="mdi-arrow-left" size="22" />
        </button>
      </template>
      <router-view
        @update-map-markers="setMapMarkers"
        @update-map-route="setMapRoute"
        @show-detail="onShowDetail"
        @close-detail="sidePanel?.closeDetail()"
      />
      <template #detail="{ detail }">
        <PlaceDetailCard
          v-if="detail?.kind === 'place'"
          :place="detail"
        />
        <ParkingDetailCard
          v-else
          :parking="detail"
        />
      </template>
    </component>

    <v-dialog :model-value="isPlaceCreateOpen" max-width="420" persistent eager aria-labelledby="place-create-title">
      <PlaceCreateDialog
        v-if="pickedPlaceLocation"
        :selected-location="pickedPlaceLocation"
        @reselect="reselectPlaceLocation"
        @close="closePlaceCreate"
        @created="onPlaceCreated"
      />
    </v-dialog>
    <div v-if="isPlacePicking" class="place-picking-notice" role="status">
      <v-icon icon="mdi-map-marker-plus-outline" size="18" color="#127ab7" class="place-picking-notice__icon" />
      <span class="place-picking-notice__text">지도에서 추가할 장소의 위치를 클릭해 주세요.</span>
      <button type="button" class="place-picking-notice__cancel" @click="cancelPlacePicking">취소 (Esc)</button>
    </div>
    <v-snackbar v-model="showPlaceCreated" :timeout="5000" role="status">
      <v-icon icon="mdi-check-circle-outline" size="18" color="#4ADE80" class="mr-2" />
      장소가 등록되었습니다.
    </v-snackbar>

    <GuidanceHud
      v-if="isGuiding"
      :route="guidanceInfo.route"
      :parking-name="guidanceInfo.parkingName"
      :destination-name="guidanceInfo.destinationName"
      :progress="guidanceProgress"
      :driving="isDriving"
      @toggle-drive="toggleDrive"
      @start-walking="startWalkingGuidance"
      @exit="stopGuidance"
      @resize-bottom="setGuidanceBottom"
    />

    <!-- 모바일 길찾기 결과: 출발지·주차장·도착지 카드가 지도 위쪽에 떠 있습니다. (MapDirectionsPanel이 여기로 옮겨 그림) -->
    <div v-show="!isGuiding" id="map-top-route" ref="topRouteElement" class="map-top-route"></div>

    <!-- 모바일 길찾기 > 지도에서 선택: 패널을 내리고 지도만 보여 줍니다. 장소 핀을 누르면 도착지로 정합니다. -->
    <div v-if="isMapPicking" class="map-pick-bar">
      <button type="button" class="map-pick-back" aria-label="길찾기로 돌아가기" @click="directionsMode = null">
        <v-icon icon="mdi-chevron-left" size="28" />
      </button>
      <span class="map-pick-title">지도에서 선택</span>
    </div>

    <div v-show="!isGuiding && !isMapPicking" ref="topControlsElement" class="map-top-controls" :class="{ 'map-top-controls--folded': isSidePanelFolded }">
      <!-- 모바일: 맨 위에 검색바(MapHomePanel의 검색창이 여기로 옮겨짐)와 길찾기 버튼, 다른 화면에서는 뒤로 가기 -->
      <div v-show="isSheetMode" class="top-search-row">
        <div v-show="route.name === 'MapHome'" id="map-top-search" class="top-search"></div>
        <button
          v-show="route.name === 'MapHome'"
          type="button"
          class="top-icon-button top-directions-button"
          aria-label="길찾기"
          @click="router.push('/map/directions')"
        >
          <v-icon icon="mdi-directions" size="26" />
        </button>
      </div>
      <PlaceCategoryFilter
        v-show="route.name === 'MapHome'"
        :model-value="placeCategoryCode"
        @update:model-value="selectPlaceCategory"
        v-model:pins-hidden="placePinsHidden"
        @loaded="placeCategoryOptions = $event"
      />
      <MapTypeControl
        v-if="!isMobile"
        :current-map-type="currentMapType"
        @change-map-type="changeMapType"
      />
    </div>

    <div ref="mapElement" class="map" :class="{ 'place-picking': isPlacePicking, guiding: isGuiding }"></div>
    <v-snackbar v-model="showLocationError" :timeout="6000" role="alert">
      {{ locationError }}
    </v-snackbar>
    <v-snackbar v-model="showRouteError" :timeout="6000" role="alert">
      {{ mapRouteError }}
    </v-snackbar>

    <!-- 길찾기 결과 화면에서는 지도 종류 버튼만 남기고 장소 추가·현재 위치 버튼은 숨깁니다. -->
    <button
      v-show="!isGuiding && !isMapPicking && !directionsRouteView"
      ref="placeCreateButton"
      type="button"
      class="place-add-button"
      :class="{ 'place-add-button--active': isPlacePicking }"
      :disabled="isPlaceCreateOpen"
      :aria-expanded="isPlaceCreateOpen"
      :aria-pressed="isPlacePicking"
      :aria-label="isPlacePicking ? '위치 선택 취소' : '장소 추가'"
      :title="isPlacePicking ? '위치 선택 취소' : '장소 추가'"
      @click="openPlaceCreate"
    >
      <v-icon :icon="isPlacePicking ? 'mdi-close' : 'mdi-map-marker-plus-outline'" size="20" />
    </button>

    <div class="map-bottom-right" :class="{ guiding: isGuiding }" :style="isGuiding ? { bottom: `${guidanceBottom + 2}px` } : null">


      <!-- 모바일: 지도 종류는 위쪽 버튼 대신 여기 메뉴로 고릅니다. -->
      <v-menu v-if="isSheetMode" location="start center" offset="8">
        <template #activator="{ props: menuProps }">
          <button v-bind="menuProps" type="button" class="location-button" aria-label="지도 종류">
            <v-icon icon="mdi-layers-outline" size="20" />
          </button>
        </template>
        <MapTypeControl :current-map-type="currentMapType" @change-map-type="changeMapType" />
      </v-menu>
      <div v-show="!isGuiding && !directionsRouteView" class="location-control">
        <v-chip class="location-chip" size="small" variant="flat">접속 위치</v-chip>
        <button
          type="button"
          class="location-button"
          :disabled="locationLoading"
          :aria-busy="locationLoading"
          aria-label="접속 위치 다시 찾기"
          @click="locateCurrentPosition"
        >
          <v-progress-circular v-if="locationLoading" indeterminate :size="20" :width="2" color="primary" />
          <v-icon v-else icon="mdi-crosshairs-gps" size="20" />
        </button>
      </div>
      <div v-show="!isGuiding" class="zoom-box">
        <button type="button" @click="zoomBy(1)">+</button>
        <input
          class="zoom-slider"
          type="range" step="0.1"
          :min="minZoom"
          :max="maxZoom"
          :value="zoomValue"
          @input="setZoom($event.target.value)"
        />
        <button type="button" @click="zoomBy(-1)">−</button>
      </div>

      <div class="bottom-row">
        <div ref="attributionElement" class="attribution-box"></div>
        <div v-show="!isGuiding" ref="scaleElement" class="scale-box"></div>
      </div>

    </div>
  </div>
</template>

<script setup>
// ----- 선언부 ----- //
import { computed, onMounted, onUnmounted, ref, shallowRef, provide, watch, inject, nextTick } from "vue";
import { useRoute, useRouter } from "vue-router";
import { mapMeta, MAP_TYPE } from "@/common/MapMeta.js";
import Util from "@/common/Util.js";
import { drawMapMarker, removeMapMarker, clearMapMarkers } from '@/common/MapMarker.js';
import { createPlaceClusters } from '@/common/PlaceClusters.js';
import { createMapRoute } from '@/common/MapRoute.js';
import { createMapGuidance } from '@/common/MapGuidance.js';
import { useIsMobile } from '@/common/useIsMobile.js';
import * as HttpHandler from '@/common/HttpHandler.js';

import { fromLonLat, toLonLat, } from "ol/proj";
import { boundingExtent } from "ol/extent";
import { defaults as defaultControls, Attribution, ScaleLine } from "ol/control";
import OpenLayersMap from "ol/Map";
import View from "ol/View";
import TileLayer from "ol/layer/Tile";
import XYZ from "ol/source/XYZ";
import "ol/ol.css";

import MapSidePannel from "@/components/map/MapSidePannel.vue";
import MapBottomSheet from "@/components/map/MapBottomSheet.vue";
import ParkingDetailCard from '@/components/map/parking/ParkingDetailCard.vue';
import PlaceDetailCard from '@/components/map/place/PlaceDetailCard.vue';
import PlaceCreateDialog from '@/components/map/place/PlaceCreateDialog.vue';
import MapTypeControl from "@/components/map/hud/MapTypeControl.vue";
import GuidanceHud from "@/components/map/guidance/GuidanceHud.vue";
import PlaceCategoryFilter from "@/components/map/hud/PlaceCategoryFilter.vue";

const emit = defineEmits([
  "show-right-btn",
  "hide-side-appbar",
  "show-side-appbar",
]);


// 발산역 기준 좌표 [경도, 위도]
const BALSAN_STATION = [126.8375, 37.5585];
const DEFAULT_ZOOM = 16;
const ROUTE_SEARCH_STORAGE_KEY = 'route-search';
const util = Util.getInstance();
const router = useRouter();
const currentLocation = inject('currentLocation', ref(null));
const locationLoading = ref(false);
const locationError = ref('');
const showLocationError = ref(false);
let locationRequestId = 0;

const isPlaceCreateOpen = ref(false);
const isPlacePicking = ref(false);
const pickedPlaceLocation = ref(null);
const placeCreateButton = ref(null);
const showPlaceCreated = ref(false);
const placeListVersion = ref(0);
provide('placeListVersion', placeListVersion);
const placeCategoryCode = ref('');
provide('placeCategoryCode', placeCategoryCode);
// 지도 홈에서 '전체'를 꺼서 장소 핀을 숨겼는지 (목록은 그대로, 길찾기 화면에는 영향 없음)
const placePinsHidden = ref(false);
provide('placePinsHidden', placePinsHidden);
const placeCategoryOptions = ref([]);
provide('placeCategoryOptions', placeCategoryOptions);

// 도착지 지정 시 증가시켜 이미 경로 화면인 경우 저장된 도착지를 다시 읽게 합니다.
const arrivalVersion = ref(0);
provide('arrivalVersion', arrivalVersion);

function selectArrival(place) {
  const coord = util.getPlaceCoordinate(place);
  if (!coord) return;
  try {
    localStorage.setItem(ROUTE_SEARCH_STORAGE_KEY, JSON.stringify({ ...coord, name: util.getPlaceName(place) }));
  } catch (error) {
    console.error('도착지 저장 실패:', error);
    return;
  }
  sidePanel.value?.closeDetail();
  if (route.name === 'MapDirections') arrivalVersion.value++;
  else router.push('/map/directions');
}
provide('selectArrival', selectArrival);

// 모바일 길찾기 화면의 도착지 고르기 단계: null(기본) / 'search'(도착지 검색) / 'map'(지도에서 선택)
const directionsMode = ref(null);
provide('directionsMode', directionsMode);
// 모바일 길찾기 결과 화면(위: 경로 카드, 가운데: 지도, 아래: 요약)인지. MapDirectionsPanel이 정합니다.
const directionsRouteView = ref(false);
provide('directionsRouteView', directionsRouteView);
const topRouteElement = ref(null);
const isMapPicking = computed(() =>
  isSheetMode.value && route.name === 'MapDirections' && directionsMode.value === 'map');

// 지도에서 선택: 누른 핀의 장소 이름을 받아 도착지로 정하고 길찾기 화면으로 돌아갑니다.
let pickRequestId = 0;
async function pickArrivalFromMap(data) {
  if (data?.id == null) return;
  const requestId = ++pickRequestId;
  let place = data;
  try {
    const response = await HttpHandler.getDetailPlace({ placeId: data.id });
    if (response?.data && typeof response.data === 'object') place = { ...data, ...response.data };
  } catch (error) {
    console.error('장소 정보 조회 실패:', error);
  }
  if (requestId !== pickRequestId || !isMapPicking.value) return;
  if (!util.getPlaceName(place)) place = { ...place, name: '선택한 장소' };
  selectArrival(place);
  directionsMode.value = null;
}

function selectPlaceCategory(code) {
  placeCategoryCode.value = code;
}

function openPlaceCreate() {
  if (isPlacePicking.value) {
    cancelPlacePicking();
    return;
  }
  sidePanel.value?.closeDetail();
  isPlacePicking.value = true;
}

function reselectPlaceLocation() {
  isPlaceCreateOpen.value = false;
  isPlacePicking.value = true;
}

function cancelPlacePicking() {
  isPlacePicking.value = false;
  isPlaceCreateOpen.value = pickedPlaceLocation.value != null;
  if (!isPlaceCreateOpen.value) nextTick(() => placeCreateButton.value?.focus());
}

function handlePlacePickingKey(event) {
  if (event.key === 'Escape' && isPlacePicking.value) {
    event.preventDefault();
    cancelPlacePicking();
  }
}

async function closePlaceCreate() {
  isPlaceCreateOpen.value = false;
  isPlacePicking.value = false;
  pickedPlaceLocation.value = null;
  await nextTick();
  placeCreateButton.value?.focus();
}

function onPlaceCreated(place) {
  void closePlaceCreate();
  showPlaceCreated.value = true;
  placeListVersion.value++;
  setMapMarkers([
    ...mapMarkers.value,
    { id: `location-${place.poiId}`, lat: place.latitude, lng: place.longitude,
      type: 'cus-location-mark', data: { ...place, id: place.poiId } },
  ]);
  focusMapLocation({ ...place, id: place.poiId }, 'location');
  onShowDetail({ id: place.poiId, kind: 'place' });
}

const sidePanel = ref(null);
const isSidePanelFolded = ref(false);

// 모바일 화면: 패널이 아래에서 올라오고, 지도 버튼은 패널 위에 붙어 함께 움직입니다.
const isMobile = useIsMobile();
const sheetCover = ref(null); // { height, half, dragging }: 패널이 가린 높이
const isSheetMode = computed(() => isMobile.value && !isGuiding.value);
const sheetClass = computed(() => isSheetMode.value && {
  'sheet-mode': true,
  'sheet-dragging': !isMapPicking.value && sheetCover.value?.dragging,
  'sheet-high': !isMapPicking.value && sheetCover.value && sheetCover.value.height > sheetCover.value.half + 8,
});
// 지도에서 선택 중에는 패널이 숨겨져 지도를 가리지 않습니다.
const sheetStyle = computed(() => isSheetMode.value && (sheetCover.value || isMapPicking.value)
  ? { '--sheet-cover': `${isMapPicking.value ? 0 : sheetCover.value.height}px` } : null);

// 길찾기 화면은 입력과 목록에 집중하도록 패널이 화면 전체를 덮은 채로 시작합니다.
function sheetSnapFor(routeName) {
  return routeName === 'MapDirections' ? 'full' : 'half';
}

// 패널이 절반까지 올라와 있어도 보이는 부분에 오도록, 지도 중심을 아래로 내립니다.
// 보이는 지도 영역 = 위쪽 검색바·카테고리 아래 ~ 절반 높이 패널 위. 그 가운데에 오도록 중심을 옮깁니다.
function sheetCenterOffset() {
  if (!isSheetMode.value) return 0;
  const half = sheetCover.value?.half ?? 0;
  const controls = topControlsElement.value;
  const top = controls?.offsetHeight ? controls.offsetTop + controls.offsetHeight : 0;
  return (half - top) / 2;
}
const route = useRoute();

function onShowDetail(item) {
  if (item?.id == null) return;
  const kind = item.kind === 'place' ? 'place' : 'parking';
  sidePanel.value?.openDetail({ id: item.id, kind });
}
const mapElement = ref(null);
const attributionElement = ref(null);
const scaleElement = ref(null);
const minZoom = ref(0);
const maxZoom = ref(19);
const zoomValue = ref(DEFAULT_ZOOM);
const currentMapType = ref(MAP_TYPE.BASIC);

let map = null;
let baseTileLayer = null;
let placeClusters = null;
let routeDraw = null;
let pendingRoute = null;
let guidance = null;
const mapRouteError = ref('');
const showRouteError = ref(false);

const mapInstance = shallowRef(null);

provide('parkingMap', mapInstance);
provide('focusMapLocation', focusMapLocation);
provide('fitSearchResults', fitSearchResults);

// 경로 안내 모드
const isGuiding = ref(false);
const guidanceInfo = shallowRef(null);
const guidanceBottom = ref(0);
// 모의 주행: 이동 중인지와 남은 거리·시간(출발 전에는 null)
const isDriving = ref(false);
const guidanceProgress = shallowRef(null);
provide('isGuiding', isGuiding);
provide('startGuidance', startGuidance);

const mapMarkers = shallowRef([]);
let drawnMarkers = new Map();
const focusedMarkerId = ref(null);

watch(() => route.path, () => {
  stopGuidance();
  sidePanel.value?.closeDetail();
  sidePanel.value?.setSnap?.(sheetSnapFor(route.name));
  directionsMode.value = null;
  isPlaceCreateOpen.value = false;
  isPlacePicking.value = false;
  pickedPlaceLocation.value = null;
});
// 길찾기 화면을 나가면 도착지 등 입력값을 비워, 다음에 길찾기를 열 때 지난 도착지가 남지 않게 합니다.
watch(() => route.name, (name, previous) => {
  if (previous === 'MapDirections' && name !== 'MapDirections') clearRouteSearch();
  // 검색바·카테고리가 다시 그려진 뒤에 높이를 재서 맞춥니다.
  if (name === 'MapHome' && previous !== 'MapHome') nextTick(centerOnCurrentLocation);
});
// 지도 홈에 들어왔을 때 현재 위치를 아직 모르면, 위치가 잡히는 대로 한 번 맞춥니다.
watch(currentLocation, () => {
  if (pendingHomeCenter) centerOnCurrentLocation();
});
// 지도에서 선택을 마치면 패널을 다시 화면 전체로 올립니다.
// 결과 화면을 나가면(입력 화면으로) 패널을 다시 화면 전체로, 돌아오면 요약 높이로 맞춥니다.
watch(directionsRouteView, (routeView) => {
  if (!isSheetMode.value || route.name !== 'MapDirections') return;
  nextTick(() => sidePanel.value?.setSnap?.(routeView ? 'fit' : sheetSnapFor(route.name)));
});
watch(isMapPicking, (picking, wasPicking) => {
  pickRequestId++;
  if (picking) sidePanel.value?.closeDetail();
  else if (wasPicking) nextTick(() => sidePanel.value?.setSnap?.(sheetSnapFor(route.name)));
});
watch([mapInstance, mapMarkers, placePinsHidden, () => route.name], syncPlaceClusters);
// 강조(큰 마커)된 장소 자리의 작은 마커는 숨겨 겹쳐 보이지 않게 합니다.
watch([mapInstance, mapMarkers, focusedMarkerId], () => {
  const focused = mapMarkers.value.find((marker) => marker.id === focusedMarkerId.value);
  placeClusters?.setHighlight(focused?.type === 'cus-location-mark' ? focused : null);
});
watch([mapInstance, mapMarkers, currentLocation, focusedMarkerId, isGuiding], syncMarkers);

// ----- 라이프 사이클 ----- //
onMounted(() => {
  window.addEventListener('keydown', handlePlacePickingKey);
  // 길찾기 화면이 아닌 곳에서 시작하면 지난번 길찾기 입력값을 비웁니다.
  if (route.name !== 'MapDirections') clearRouteSearch();
  initMap();
  routeDraw = createMapRoute(map);
  guidance = createMapGuidance(map, baseTileLayer);
  if (pendingRoute) setMapRoute(pendingRoute);
  mapInstance.value = map;
  centerOnCurrentLocation();
});

onUnmounted(() => {
  window.removeEventListener('keydown', handlePlacePickingKey);
  locationRequestId++;
  guidance?.destroy();
  guidance = null;
  routeDraw?.destroy();
  routeDraw = null;
  placeClusters?.destroy();
  placeClusters = null;
  pendingRoute = null;
  mapInstance.value = null;
  if (map) {
    clearMapMarkers(map);
    drawnMarkers.clear();
    map.setTarget(undefined);
    map = null;
  }
});

// ----- 함수 정의 ----- //

// 지도 홈에 들어오면 현재 위치를 가운데로(목록 패널이 가린 만큼 위로) 적당히 확대해 보여 줍니다.
let pendingHomeCenter = false;
function centerOnCurrentLocation() {
  if (route.name !== 'MapHome') {
    pendingHomeCenter = false;
    return;
  }
  const location = currentLocation.value;
  if (!map || !isValidMarkerCoordinate(location?.latitude, location?.longitude)) {
    pendingHomeCenter = true;
    return;
  }
  pendingHomeCenter = false;
  focusMapLocation(location);
}

function clearRouteSearch() {
  try {
    localStorage.removeItem(ROUTE_SEARCH_STORAGE_KEY);
  } catch (error) {
    console.error('길찾기 입력값 초기화 실패:', error);
  }
}

// 패널은 API 응답을 전달하고, 경로 레이어의 생성·표시·삭제는 MapView에서 관리합니다.
async function setMapRoute(response = null) {
  pendingRoute = response;
  mapRouteError.value = '';
  showRouteError.value = false;
  if (!routeDraw) return;
  if (!response) {
    stopGuidance();
    routeDraw.clear();
    return;
  }
  if (isSheetMode.value) {
    // 결과 화면이 그려진 뒤에 패널 높이를 정합니다: 결과 화면이면 요약 높이, 아니면 절반.
    await nextTick();
    if (pendingRoute !== response || !routeDraw) return;
    sidePanel.value?.setSnap?.(directionsRouteView.value ? 'fit' : 'half');
  }
  try {
    // 모바일에서는 위쪽 경로 카드와 아래 패널 사이에 경로가 다 보이도록 맞춥니다.
    const bottom = sheetCover.value?.height ?? sheetCover.value?.half ?? 0;
    const top = topRouteElement.value?.offsetHeight ? topRouteElement.value.offsetTop + topRouteElement.value.offsetHeight : 64;
    // 위쪽은 핀 아이콘 높이(약 40px)만큼 더 비워 출발지 핀이 카드에 가리지 않게 합니다.
    const padding = isSheetMode.value ? [top + 56, 40, bottom + 32, 40] : undefined;
    if (!routeDraw.draw(response, { padding })) {
      mapRouteError.value = '표시할 경로 구간이 없습니다.';
      showRouteError.value = true;
    }
  } catch (error) {
    routeDraw.clear();
    pendingRoute = null;
    mapRouteError.value = error.message || '경로를 지도에 표시하지 못했습니다.';
    showRouteError.value = true;
  }
}

// 경로 안내 모드로 전환: 패널과 지도 버튼을 숨기고 지도를 안내 시점으로 바꿉니다.
async function startGuidance({ route: routeData, parkingName, destinationName }) {
  if (!guidance || !routeData || isGuiding.value) return;
  guidanceInfo.value = { route: routeData, parkingName, destinationName };
  guidanceProgress.value = null;
  isGuiding.value = true;
  sidePanel.value?.closeDetail();
  emit('hide-side-appbar');
  await nextTick(); // 하단 패널 높이를 잰 뒤 차량 위치를 정합니다.
  if (!isGuiding.value) return;
  try {
    guidance.start(routeData, updateGuidanceProgress);
  } catch (error) {
    stopGuidance();
    mapRouteError.value = error.message || '경로 안내를 시작하지 못했습니다.';
    showRouteError.value = true;
  }
}

function stopGuidance() {
  if (!isGuiding.value) return;
  isGuiding.value = false;
  isDriving.value = false;
  guidance?.stop();
  emit('show-side-appbar');
  if (pendingRoute) setMapRoute(pendingRoute); // 전체 경로가 보이는 화면으로 되돌립니다.
}

// 모의 주행의 이동 / 정지
function toggleDrive() {
  isDriving.value = !isDriving.value;
  if (isDriving.value) guidance?.drive();
  else guidance?.pause();
}

// 주차장에 도착한 뒤 도보 안내로 전환합니다.
function startWalkingGuidance() {
  isDriving.value = false;
  try {
    guidance?.startWalking();
  } catch (error) {
    mapRouteError.value = error.message || '도보 안내를 시작하지 못했습니다.';
    showRouteError.value = true;
  }
}

function updateGuidanceProgress(progress) {
  guidanceProgress.value = progress;
  if (progress.arrived) isDriving.value = false;
}

function setGuidanceBottom(height) {
  guidanceBottom.value = height;
  guidance?.setBottomInset(height);
}

function setMapMarkers(markers = []) {
  mapMarkers.value = markers;
  if (!markers.some((marker) => marker.id === focusedMarkerId.value)) focusedMarkerId.value = null;
}

function syncPlaceClusters() {
  if (placePinsHidden.value && route.name === 'MapHome') {
    placeClusters?.setMarkers([]);
    return;
  }
  placeClusters?.setMarkers(mapMarkers.value.filter((marker) =>
    marker.type === 'cus-location-mark' && isValidMarkerCoordinate(marker.lat, marker.lng),
  ));
}

function syncMarkers() {
  if (!map) return;
  const next = new Map();

  for (const marker of mapMarkers.value) {
    if (!isValidMarkerCoordinate(marker.lat, marker.lng)) continue;
    // 안내 중에는 선택한 주차장과 도착지만 표시합니다.
    if (isGuiding.value && marker.id !== 'parking' && marker.id !== 'arrival') continue;
    if (marker.type === 'cus-location-mark' && marker.id !== focusedMarkerId.value) continue;
    const type = marker.id === focusedMarkerId.value
      ? marker.type.replace(/-mark$/, '-spotlight')
      : marker.type;
    next.set(marker.id, type === marker.type ? marker : { ...marker, type });
  }

  const location = currentLocation.value;
  if (!isGuiding.value && isValidMarkerCoordinate(location?.latitude, location?.longitude)) {
    next.set('current-location', {
      id: 'current-location', lat: location.latitude, lng: location.longitude,
      type: 'cus-me-mark', data: location,
    });
  }

  for (const id of drawnMarkers.keys()) {
    if (!next.has(id)) removeMapMarker(map, id);
  }
  for (const [id, marker] of next) {
    if (!isSameMarker(drawnMarkers.get(id), marker)) drawMapMarker(map, marker);
  }
  drawnMarkers = next;
}

function isValidMarkerCoordinate(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function isSameMarker(previous, marker) {
  if (!previous || previous.lat !== marker.lat || previous.lng !== marker.lng ||
      previous.type !== marker.type) return false;

  if (marker.type.startsWith('cus-location-')) {
    return previous.data?.id === marker.data?.id &&
      previous.data?.categoryCode === marker.data?.categoryCode;
  }
  return previous.data === marker.data;
}

function initMap() {
  const meta = mapMeta.get();

  const center = meta.view?.center ?? BALSAN_STATION;
  const zoom = meta.view?.zoom ?? DEFAULT_ZOOM;

  currentMapType.value = meta.mapType ?? MAP_TYPE.BASIC;

  const tileSource = meta.tileSources[currentMapType.value];

  baseTileLayer = new TileLayer({
    source: createTileSource(tileSource),
  });

  map = new OpenLayersMap({
    target: mapElement.value,

    layers: [
      baseTileLayer,
    ],

    controls: defaultControls({ zoom: false, attribution: false }).extend([
      new Attribution({
        target: attributionElement.value,
        collapsible: false,
      }),
      new ScaleLine({ target: scaleElement.value }),
    ]),

    view: new View({
      center: fromLonLat(center),
      zoom: zoom,
      minZoom: meta.view?.minZoom ?? 0,
      maxZoom: meta.view?.maxZoom ?? 19,
    }),
  });

  placeClusters = createPlaceClusters(map);

  const view = map.getView();
  minZoom.value = view.getMinZoom();
  maxZoom.value = view.getMaxZoom();
  zoomValue.value = view.getZoom();
  view.on("change:resolution", () => {
    zoomValue.value = view.getZoom();
  });

  map.on("moveend", saveMapView);
  map.on("change:size", saveMapView);
  saveMapView();
  map.on('singleclick', handleMarkerClick);
}

// 카드 클릭과 현재 위치 버튼에 동일한 확대·이동 설정을 적용합니다.
function focusMapLocation(location, markerKind) {
  if (!map || !location) return false;
  const rawLat = location.lat ?? location.latitude ?? location.lot;
  const rawLng = location.lng ?? location.longitude;
  if (rawLat == null || rawLng == null ||
      String(rawLat).trim() === '' || String(rawLng).trim() === '') return false;
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
      lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;

  const selected = markerKind ? mapMarkers.value.find((marker) =>
    marker.type.startsWith(`cus-${markerKind}-`) &&
    (location.id != null ? marker.data?.id === location.id : marker.lat === lat && marker.lng === lng),
  ) : null;
  focusedMarkerId.value = selected?.id ?? null;

  const view = map.getView();
  const zoom = Math.min(view.getMaxZoom(), Math.max(
    view.getMinZoom(),
    markerKind === 'location' ? view.getZoom() ?? DEFAULT_ZOOM : DEFAULT_ZOOM,
    DEFAULT_ZOOM,
  ));
  const [x, y] = fromLonLat([lng, lat], view.getProjection());
  view.cancelAnimations();
  view.animate({
    center: [x, y - sheetCenterOffset() * view.getResolutionForZoom(zoom)],
    zoom,
    duration: 600,
  });
  return true;
}

// 장소 검색 결과가 모두 보이도록 지도를 맞춥니다. 모바일은 목록 패널을 절반 높이로 올린 뒤
// 위쪽 검색바·카테고리와 아래 패널 사이에 핀이 다 들어오게 합니다.
const topControlsElement = ref(null);
function fitSearchResults(markers = []) {
  if (!map) return;
  const view = map.getView();
  const coords = markers
    .filter((marker) => isValidMarkerCoordinate(marker.lat, marker.lng))
    .map((marker) => fromLonLat([marker.lng, marker.lat], view.getProjection()));
  if (!coords.length) return;

  let padding;
  if (isSheetMode.value) {
    sidePanel.value?.setSnap?.('half');
    const top = topControlsElement.value
      ? topControlsElement.value.offsetTop + topControlsElement.value.offsetHeight : 120;
    const half = sheetCover.value?.half ?? Math.round(map.getSize()[1] / 2);
    padding = [top + 48, 40, half + 24, 40]; // 위쪽은 핀 아이콘 높이만큼 더 비움
  } else {
    padding = [100, 60, 60, isSidePanelFolded.value ? 60 : 380]; // 왼쪽 패널 폭만큼 비움
  }
  view.cancelAnimations();
  view.fit(boundingExtent(coords), {
    padding,
    maxZoom: Math.min(view.getMaxZoom(), 17), // 결과가 한 곳뿐이어도 너무 확대하지 않게
    duration: 500,
  });
}

function handleMarkerClick(event) {
  if (isPlacePicking.value) {
    const [lng, lat] = toLonLat(event.coordinate, map.getView().getProjection());
    if (!isValidMarkerCoordinate(lat, lng)) return;
    pickedPlaceLocation.value = { lat, lng };
    isPlacePicking.value = false;
    isPlaceCreateOpen.value = true;
    return;
  }
  if (isPlaceCreateOpen.value || isGuiding.value) return;
  const feature = map.forEachFeatureAtPixel(event.pixel, (item, layer) => {
    if (layer === placeClusters?.layer ||
        /^cus-(location|parking)-(mark|spotlight)$/.test(item.get('type'))) return item;
  }, { hitTolerance: 5 });
  if (!feature) return;

  const members = feature.get('features');
  if (members?.length) {
    const view = map.getView();
    const zoom = view.getZoom() ?? DEFAULT_ZOOM;
    if (members.length > 1 && zoom < view.getMaxZoom() - 0.01) {
      focusedMarkerId.value = null;
      view.cancelAnimations();
      view.animate({
        center: feature.getGeometry().getCoordinates(),
        zoom: Math.min(view.getMaxZoom(), zoom + 2),
        duration: 300,
      });
      return;
    }

    // Overlapping points may still share a cluster at the maximum zoom.
    const representative = members.reduce((first, member) =>
      member.get('marker').id < first.get('marker').id ? member : first,
    ).get('marker');
    if (isMapPicking.value) pickArrivalFromMap(representative.data);
    else openPlaceMarker(representative.data);
    return;
  }

  const data = feature.get('data');
  if (isMapPicking.value) {
    if (feature.get('type').startsWith('cus-location-')) pickArrivalFromMap(data);
    return;
  }
  if (feature.get('type').startsWith('cus-location-')) openPlaceMarker(data);
  else focusMapLocation(data, 'parking');
}

function openPlaceMarker(data) {
  focusMapLocation(data, 'location');
  onShowDetail({ id: data?.id, kind: 'place' });
}

function locateCurrentPosition() {
  if (locationLoading.value || !map) return;
  showLocationError.value = false;
  locationError.value = '';
  if (!navigator.geolocation) {
    locationError.value = '이 브라우저는 현재 위치 조회를 지원하지 않습니다.';
    showLocationError.value = true;
    return;
  }

  const requestId = ++locationRequestId;
  locationLoading.value = true;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      if (requestId !== locationRequestId || !map) return;
      locationLoading.value = false;
      currentLocation.value = { latitude: coords.latitude, longitude: coords.longitude };
      focusMapLocation(currentLocation.value);
    },
    (error) => {
      if (requestId !== locationRequestId || !map) return;
      locationLoading.value = false;
      switch (error.code) {
        case 1:
          locationError.value = '위치 접근이 차단되어 있습니다. 브라우저와 기기의 위치 정보 권한을 허용해주세요.';
          break;
        case 3:
          locationError.value = '위치 조회 시간이 초과되었습니다. 잠시 후 다시 시도해주세요.';
          break;
        default:
          locationError.value = '현재 위치를 알 수 없습니다. 기기의 위치 설정과 연결 상태를 확인해주세요.';
      }
      showLocationError.value = true;
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
  );
}

function setZoom(value) {
  map?.getView().setZoom(Number(value));
}

function zoomBy(delta) {
  const view = map?.getView();
  if (!view) {
    return;
  }

  view.animate({ zoom: view.getZoom() + delta, duration: 200 });
}

function createTileSource(source) {
  return new XYZ({
    url: source.url,
    minZoom: source.minZoom,
    maxZoom: source.maxZoom,
    attributions: source.attributions,
  });
}

function changeMapType(type) {
  const meta = mapMeta.get();

  const tileSource = meta.tileSources[type];

  if (!tileSource) {
    return;
  }

  baseTileLayer.setSource(
    createTileSource(tileSource)
  );

  currentMapType.value = type;

  mapMeta.setMapType(type);
}

function saveMapView() {
  if (!map || isGuiding.value) {
    return;
  }

  const view = map.getView();
  const center = view.getCenter();
  const size = map.getSize();

  if (!center || !size || size[0] <= 0 || size[1] <= 0) {
    return;
  }

  // 지도 투영 좌표의 화면 범위를 경위도로 변환해 저장한다.
  const projection = view.getProjection();
  const extent = view.calculateExtent(size);
  const bottomLeft = toLonLat([extent[0], extent[1]], projection);
  const topRight = toLonLat([extent[2], extent[3]], projection);

  mapMeta.updateView({
    center: toLonLat(center, projection),
    zoom: view.getZoom(),
    minLat: bottomLeft[1],
    minLon: bottomLeft[0],
    maxLat: topRight[1],
    maxLon: topRight[0],
  });
}
</script>

<style scoped>
:global(html:has(.map-view)) {
  overflow: hidden;
}

.map-view {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.map {
  width: 100%;
  height: 100%;
}

.map-top-controls {
  position: absolute;
  top: 16px;
  left: 316px;
  right: 16px;
  z-index: 10;
  display: flex;
  align-items: flex-start;
  gap: 16px;
  pointer-events: none;
  transition: left 0.3s ease;
}
.map-top-controls > * { pointer-events: auto; }
.map-top-controls--folded { left: 16px; }
.map-top-controls > :last-child { margin-left: auto; }
@media (max-width: 760px) {
  .map-top-controls { gap: 8px; }
}

.map-bottom-right {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.map.place-picking,
.map.place-picking :deep(.ol-viewport) { cursor: crosshair; }

/* 안내 중에는 지도가 항상 회전해 있으므로 북쪽 되돌리기 버튼을 숨깁니다. */
.map.guiding :deep(.ol-rotate) { display: none; }

.place-picking-notice {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1100;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100% - 32px);
  padding: 10px 12px;
  border: 1px solid #dcdfe4;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
  color: #364153;
  font-size: 14px;
  line-height: 20px;
}

.place-picking-notice__icon { flex-shrink: 0; }

.place-picking-notice__cancel {
  flex-shrink: 0;
  margin-left: 4px;
  padding: 4px 10px;
  border: 1px solid #dcdfe4;
  border-radius: 6px;
  color: #127ab7;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.place-picking-notice__cancel:hover { background: #f0f7fc; }
.place-picking-notice__cancel:focus-visible { outline: 2px solid #127ab7; outline-offset: 2px; }

.place-add-button {
  position: fixed;
  top: 50%;
  right: 16px;
  z-index: 10;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid #dcdfe4;
  border-radius: 6px;
  background: #fff;
  color: #4b5565;
  cursor: pointer;
}

.place-add-button:hover { background: #f0f7fc; }
.place-add-button:focus-visible { outline: 2px solid #127ab7; outline-offset: 2px; }
.place-add-button:disabled { opacity: 0.6; cursor: default; }

/* 위치 선택 중 */
.place-add-button--active {
  border-color: #127ab7;
  background: #127ab7;
  color: #fff;
}
.place-add-button--active:hover { background: #0f6aa0; }

.location-control {
  position: relative;
  width: 36px;
  height: 36px;
}

.location-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  background: #ffffff;
  border: 1px solid #dcdfe4;
  border-radius: 6px;
  color: #4b5565;
  cursor: pointer;
}

.location-button:hover,
.location-button:focus-visible {
  background: #f0f7fc;
  color: #127ab7;
}

.location-button:focus-visible {
  outline: 2px solid #127ab7;
  outline-offset: 2px;
}

.location-button:disabled {
  cursor: wait;
}

.location-chip {
  min-width: max-content;
  align-items: center;
  position: absolute;
  right: calc(100% + 8px);
  top: 50%;
  transform: translateY(-50%);
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.location-control:hover .location-chip,
.location-control:focus-within .location-chip {
  opacity: 1;
}

.zoom-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 36px;
  background-color: #ffffff;
  border: 1px solid #dcdfe4;
  border-radius: 6px;
  overflow: hidden;
}

.zoom-box button {
  width: 36px;
  height: 36px;
  border: 0;
  color: #4b5565;
  font-size: 18px;
  cursor: pointer;
}

.zoom-slider {
  writing-mode: vertical-lr;
  direction: rtl;
  width: 20px;
  height: 120px;
  margin: 4px 0;
  cursor: pointer;
}

.bottom-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.map-bottom-right :deep(.ol-attribution),
.map-bottom-right :deep(.ol-scale-line) {
  position: static;
  background: transparent;
}
.map-bottom-right :deep(.ol-attribution) {
  max-width: none;
}
.map-bottom-right :deep(.ol-attribution ul) {
  background: transparent;
  white-space: nowrap;
  text-shadow: 0 0 2px #fff, 0 0 2px #fff;
}
/* 안내 중에는 지도 출처 표기를 작게 */
.map-bottom-right.guiding { right: 4px; }
.map-bottom-right.guiding :deep(.ol-attribution ul) {
  color: #6a7282;
  font-size: 8px;
}
.map-bottom-right :deep(.ol-scale-line) {
  border-radius: 4px;
}
.attribution-box {
  flex: 0 0 auto;
  white-space: nowrap;
}
.map-bottom-right :deep(.ol-scale-line-inner) {
  margin: 1px;
}

/* ===== 모바일: 아래 패널 ===== */
.sheet-mode .map-top-controls {
  left: 16px;
  right: 16px;
  top: 12px;
  flex-wrap: wrap;
  row-gap: 8px;
}
.sheet-mode .map-top-controls > * { flex: 1 1 100%; min-width: 0; }
.sheet-back-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 20px;
  color: #364153;
}
.sheet-back-button:focus-visible { outline: 2px solid #127ab7; outline-offset: -2px; }
.top-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}
.top-search-row > * { pointer-events: auto; }
.top-search { flex: 1 1 auto; min-width: 0; }
/* MapHomePanel의 검색창을 지도 위에 띄웁니다. */
.top-search :deep(.search-box) { padding: 0; }
.top-search :deep(.v-field) {
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
}
.top-search :deep(.v-field__outline) { --v-field-border-opacity: 0; }
.map-top-route {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  z-index: 10;
}
.map-top-route:empty { display: none; }
.map-pick-bar {
  position: absolute;
  top: 12px;
  left: 12px;
  right: 12px;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 4px;
  height: 48px;
  padding: 0 12px 0 4px;
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
}
.map-pick-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 20px;
  color: #364153;
}
.map-pick-back:focus-visible { outline: 2px solid #127ab7; outline-offset: -2px; }
.map-pick-title {
  font-size: 17px;
  font-weight: 600;
  color: #191f28;
}
.top-icon-button {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: #ffffff;
  color: #364153;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
}
.top-directions-button { background: #127ab7; color: #ffffff; }
.top-icon-button:focus-visible { outline: 2px solid #127ab7; outline-offset: 2px; }

/* 지도 버튼은 패널 바로 위에 붙어 패널과 함께 움직입니다. */
.sheet-mode .map-bottom-right,
.sheet-mode .place-add-button {
  transition: bottom 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.2s;
}
.sheet-mode.sheet-dragging .map-bottom-right,
.sheet-mode.sheet-dragging .place-add-button { transition: opacity 0.2s; }
.sheet-mode .map-bottom-right {
  right: 12px;
  bottom: calc(var(--sheet-cover, 0px) + 6px);
}
.sheet-mode .zoom-box { display: none; } /* 모바일은 두 손가락으로 확대·축소 */
/* 좁은 화면에서 지도 출처가 잘리지 않도록 작게 쓰고 축척은 숨깁니다. */
.sheet-mode .scale-box { display: none; }
.sheet-mode .map-bottom-right :deep(.ol-attribution ul) {
  color: #6a7282;
  font-size: 9px;
}
.sheet-mode .place-add-button {
  position: absolute;
  top: auto;
  right: 12px;
  bottom: calc(var(--sheet-cover, 0px) + 116px);
  transform: none;
}
/* 패널을 절반보다 더 올리면 지도 버튼을 숨깁니다. */
.sheet-mode.sheet-high .map-bottom-right,
.sheet-mode.sheet-high .place-add-button {
  opacity: 0;
  pointer-events: none;
}

</style>