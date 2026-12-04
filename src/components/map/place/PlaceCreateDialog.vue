<template>
  <aside class="place-create-panel" aria-labelledby="place-create-title" :aria-busy="submitting">
    <!-- 헤더 -->
    <header class="create-header">
      <div class="header-text">
        <h2 id="place-create-title" ref="titleElement" tabindex="-1" class="title-text">장소 추가</h2>
        <span class="ml-2 | category-text">새로운 장소를 알려주세요</span>
      </div>
      <v-btn
        icon="mdi-close"
        variant="text"
        size="small"
        color="#6A7282"
        aria-label="장소 추가 닫기"
        :disabled="submitting"
        @click="emit('close')"
      />
    </header>

    <form class="create-form" @submit.prevent="handleSubmit">
      <div class="create-content">
        <template v-if="!reviewing">
          <!-- 위치 선택 -->
          <section class="location-section" aria-labelledby="place-location-title">
            <div class="section-header">
              <h3 id="place-location-title" class="section-title">
                위치 선택 <span class="required">필수</span>
              </h3>
              <v-btn
                size="small"
                variant="outlined"
                color="#127ab7"
                @click="emit('reselect')"
              >
                재선택
              </v-btn>
            </div>
            <div class="info-row">
              <v-icon color="#6A7282" size="18" class="mr-1 | info-icon">mdi-map-marker-outline</v-icon>
              <span class="description-text | coordinate" role="status">
                {{ formatLocation(location) || '아직 위치를 선택하지 않았습니다.' }}
              </span>
            </div>
            <p v-if="errors.location" class="field-error" role="alert">{{ errors.location }}</p>
          </section>

          <v-divider class="my-3" />

          <!-- 장소 정보 -->
          <section class="information-section" aria-labelledby="place-information-title">
            <h3 id="place-information-title" class="section-title">장소 정보</h3>
            <v-text-field
              class="mb-4"
              v-model="form.name"
              label="장소명 *"
              placeholder="예: 마곡나루 카페"
              maxlength="200"
              variant="outlined" density="compact" color="#127ab7"
              hide-details
            />
            <v-select
              class="mb-4"
              v-model="form.categoryCode"
              :items="categories"
              item-title="name"
              item-value="code"
              label="분류 *"
              :loading="categoriesLoading"
              :disabled="categoriesLoading"
              variant="outlined" density="compact" color="#127ab7"
              hide-details
            />
            <v-text-field
              class="mb-4"
              v-model="form.roadNameAddress"
              label="도로명 주소 *"
              placeholder="도로명과 건물번호 입력"
              maxlength="255"
              :error-messages="errors.roadNameAddress"
              variant="outlined" density="compact" color="#127ab7"
              hide-details
            />
            <v-text-field
              class="mb-4"
              v-model="form.lotNumberAddress"
              label="지번 주소 (선택)"
              maxlength="255"
              variant="outlined" density="compact" color="#127ab7"
              hide-details
            />
            <v-text-field
              class="mb-4"
              v-model="form.zipCode"
              label="우편번호 (선택)"
              maxlength="10"
              variant="outlined" density="compact" color="#127ab7"
              hide-details
            />
            <v-text-field
              class="mb-4"
              v-model="form.phone"
              label="전화번호 (선택)"
              type="tel"
              maxlength="30"
              variant="outlined" density="compact" color="#127ab7"
              hide-details
            />
            <p class="field-help">
              {{ addressMessage || '자동 입력된 주소와 지도에서 선택한 위치가 일치하는지 확인해 주세요.' }}
            </p>
          </section>
        </template>

        <!-- 등록 정보 확인 -->
        <section
          v-else
          class="review-section"
          aria-labelledby="place-review-title"
        >
          <h3 id="place-review-title" ref="reviewTitleElement" tabindex="-1" class="section-title">
            등록 정보 확인
          </h3>
          <div v-for="item in reviewItems" :key="item.label" class="info-line">
            <span class="label-text">{{ item.label }}</span>
            <span class="value-text">{{ item.value || '-' }}</span>
          </div>
          <p class="field-help | mt-3">등록하면 장소 정보가 지도 서비스에 바로 저장됩니다.</p>
        </section>

        <div v-if="submitError" class="submit-error" role="alert">
          <div class="submit-error__title">
            <v-icon color="#E7000B" size="18" class="mr-1">mdi-alert-circle-outline</v-icon>
            <span>{{ submitError }}</span>
          </div>
          <ul v-if="errorDetails.length">
            <li v-for="detail in errorDetails" :key="detail">{{ detail }}</li>
          </ul>
        </div>
      </div>

      <v-divider />

      <footer class="create-footer">
        <v-btn
          variant="outlined"
          color="#6A7282"
          :disabled="submitting"
          @click="handleCancel"
        >
          {{ reviewing ? '수정하기' : '취소' }}
        </v-btn>
        <v-btn
          type="submit"
          color="#127ab7"
          variant="flat"
          :loading="submitting"
          :disabled="submitting || categoriesLoading || !categories.length"
        >
          {{ reviewing ? '장소 등록' : '입력 정보 확인' }}
        </v-btn>
      </footer>
    </form>
  </aside>
</template>

<script setup>
// ----- 선언부 ----- //
import {
  computed,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  reactive,
  ref,
  watch,
} from 'vue';
import * as HttpHandler from '@/common/HttpHandler.js';
import { drawMapMarker, removeMapMarker } from '@/common/MapMarker.js';

const props = defineProps({
  selectedLocation: {
    type: Object,
    default: null,
  },
});
const emit = defineEmits(['close', 'created', 'reselect']);

const mapInstance = inject('parkingMap', ref(null));
const titleElement = ref(null);
const reviewTitleElement = ref(null);
const form = reactive({
  name: '',
  categoryCode: null,
  roadNameAddress: '',
  lotNumberAddress: '',
  zipCode: '',
  phone: '',
});
const location = ref(null);
const categories = ref([]);
const categoriesLoading = ref(false);
const categoriesError = ref('');
const errors = ref({});
const reviewing = ref(false);
const submitting = ref(false);
const submitError = ref('');
const errorDetails = ref([]);
const addressMessage = ref('');
let addressRequestId = 0;
let lastAutoAddress = '';
let lastAutoLotAddress = '';
let lastAutoZip = '';
let attachedMap = null;
let disposed = false;
const placeMarkerId = 'place-create-position';

watch(() => form.roadNameAddress, (address) => {
  if (lastAutoAddress && address !== lastAutoAddress) {
    if (form.zipCode === lastAutoZip) form.zipCode = '';
    lastAutoAddress = '';
    lastAutoZip = '';
  }
});

const reviewItems = computed(() => [
  { label: '장소명', value: form.name.trim() },
  {
    label: '분류',
    value: categories.value.find((item) => item.code === form.categoryCode)?.name,
  },
  { label: '도로명 주소', value: form.roadNameAddress.trim() },
  { label: '지번 주소', value: form.lotNumberAddress.trim() },
  { label: '우편번호', value: form.zipCode.trim() },
  { label: '전화번호', value: form.phone.trim() },
  { label: '장소 위치 (위도, 경도)', value: formatLocation(location.value) },
]);

watch(mapInstance, (map) => {
  detachMap();
  attachedMap = map;
  syncDraftMarkers();
}, { immediate: true });

watch(() => props.selectedLocation, (coordinate) => {
  location.value = coordinate
    ? { lat: coordinate.lat, lng: coordinate.lng }
    : null;
  errors.value = { ...errors.value, location: '' };
  syncDraftMarkers();
  void loadAddress(coordinate);
}, { immediate: true });

// ----- 라이프 사이클 ----- //
onMounted(() => {
  titleElement.value?.focus();
  void loadCategories();
});

onUnmounted(() => {
  disposed = true;
  addressRequestId++;
  detachMap();
});

// ----- 함수 정의 ----- //
async function loadAddress(coordinate) {
  const requestId = ++addressRequestId;
  if (!coordinate || !Number.isFinite(coordinate.lat) || !Number.isFinite(coordinate.lng)) return;
  if (lastAutoAddress && form.roadNameAddress === lastAutoAddress) form.roadNameAddress = '';
  if (lastAutoLotAddress && form.lotNumberAddress === lastAutoLotAddress) form.lotNumberAddress = '';
  if (lastAutoZip && form.zipCode === lastAutoZip) form.zipCode = '';
  lastAutoAddress = '';
  lastAutoLotAddress = '';
  lastAutoZip = '';
  const originalAddress = form.roadNameAddress;
  const originalLotAddress = form.lotNumberAddress;
  const originalZip = form.zipCode;
  addressMessage.value = '주소를 조회하고 있습니다.';
  try {
    const response = await HttpHandler.reverseGeocode(coordinate.lat, coordinate.lng);
    if (disposed || requestId !== addressRequestId) return;
    if (response.data?.lotNumberAddress && form.lotNumberAddress === originalLotAddress) {
      lastAutoLotAddress = response.data.lotNumberAddress;
      form.lotNumberAddress = lastAutoLotAddress;
    }
    if (response.data?.roadNameAddress && form.roadNameAddress === originalAddress) {
      lastAutoAddress = response.data.roadNameAddress;
      form.roadNameAddress = lastAutoAddress;
      if (response.data?.zipCode && form.zipCode === originalZip) {
        lastAutoZip = response.data.zipCode;
        form.zipCode = lastAutoZip;
      }
    }
    addressMessage.value = response.data?.roadNameAddress
      ? response.data?.zipCode ? '자동 입력된 주소와 지도에서 선택한 위치가 일치하는지 확인해 주세요.' : '우편번호를 찾지 못했습니다. 주소를 확인하고 직접 입력해 주세요.'
      : '주소를 찾지 못했습니다. 직접 입력해 주세요.';
  } catch {
    if (!disposed && requestId === addressRequestId) addressMessage.value = '주소 조회에 실패했습니다. 직접 입력해 주세요.';
  }
}

function detachMap() {
  if (!attachedMap) return;

  removeMapMarker(attachedMap, placeMarkerId);
  attachedMap = null;
}

async function loadCategories() {
  categoriesLoading.value = true;
  categoriesError.value = '';

  try {
    const response = await HttpHandler.listCommonCodes(
      'PLACE_CATEGORY',
      { includeInactive: false },
    );
    if (disposed) return;
    if (!Array.isArray(response?.data) || !response.data.length) {
      throw new Error('No categories');
    }

    categories.value = response.data;
  } catch {
    if (!disposed) {
      categoriesError.value = '장소 분류를 불러오지 못했습니다. 다시 시도해 주세요.';
    }
  } finally {
    if (!disposed) categoriesLoading.value = false;
  }
}

function syncDraftMarkers() {
  if (!attachedMap) return;

  if (location.value) {
    drawMapMarker(attachedMap, {
      id: placeMarkerId,
      ...location.value,
      type: 'cus-location-spotlight',
    });
  } else {
    removeMapMarker(attachedMap, placeMarkerId);
  }
}

function formatLocation(coordinate) {
  return coordinate
    ? `${coordinate.lat.toFixed(6)}, ${coordinate.lng.toFixed(6)}`
    : '';
}

function handleSubmit() {
  if (reviewing.value) {
    void submitPlace();
    return;
  }

  void reviewPlace();
}

function handleCancel() {
  if (reviewing.value) {
    void editPlace();
    return;
  }

  emit('close');
}

async function reviewPlace() {
  const nextErrors = {};

  if (!location.value) {
    nextErrors.location = '지도에서 장소 위치를 선택해 주세요.';
  }
  if (!form.name.trim()) {
    nextErrors.name = '장소명을 입력해 주세요.';
  }
  if (!categories.value.some((item) => item.code === form.categoryCode)) {
    nextErrors.categoryCode = '분류를 선택해 주세요.';
  }
  if (!form.roadNameAddress.trim()) {
    nextErrors.roadNameAddress = '도로명 주소를 입력해 주세요.';
  }

  errors.value = nextErrors;
  if (Object.keys(nextErrors).length) return;

  submitError.value = '';
  errorDetails.value = [];
  reviewing.value = true;
  await nextTick();
  reviewTitleElement.value?.focus();
}

async function editPlace() {
  reviewing.value = false;
  submitError.value = '';
  errorDetails.value = [];
  await nextTick();
  titleElement.value?.focus();
}

async function submitPlace() {
  if (submitting.value || !location.value) return;

  submitting.value = true;
  submitError.value = '';
  errorDetails.value = [];

  try {
    const response = await HttpHandler.createPlace({
      name: form.name.trim(),
      categoryCode: form.categoryCode,
      roadNameAddress: form.roadNameAddress.trim(),
      lotNumberAddress: form.lotNumberAddress.trim() || undefined,
      zipCode: form.zipCode.trim() || undefined,
      phone: form.phone.trim() || undefined,
      latitude: location.value.lat,
      longitude: location.value.lng,
    });
    if (!disposed) emit('created', response.data);
  } catch (error) {
    if (disposed) return;

    submitError.value = error.message || '장소를 등록하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    errorDetails.value = Array.isArray(error.errorDetail) ? error.errorDetail : [];
  } finally {
    if (!disposed) submitting.value = false;
  }
}
</script>

<style scoped>
.place-create-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: calc(100dvh - 48px);
  overflow: hidden;
  border: 1px solid #E5E7EB;
  border-radius: 12px;
  background-color: #FFFFFF;
  box-shadow: 0 6px 28px rgba(0, 0, 0, 0.12);
}

/* ----- 헤더 ----- */
.create-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 8px 12px 12px;
  border-bottom: 1px solid #E5E7EB;
}

.header-text {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  min-width: 0;
}

.title-text {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #127ab7;
}

.category-text {
  color: #8B95A1;
  font-size: 14px;
}

/* ----- 본문 ----- */
.create-form {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.create-content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
}

.intro {
  margin: 0 0 12px;
  color: #8B95A1;
}

.description-text {
  font-size: 14px;
  line-height: 20px;
  color: #364153;
}

/* ----- 섹션 ----- */
.section-title {
  margin: 0 0 6px;
  font-size: 15px;
  font-weight: 600;
  color: #364153;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.section-header .section-title {
  margin-bottom: 0;
}

.required {
  margin-left: 4px;
  color: #E7000B;
  font-size: 11px;
  font-weight: 500;
}

.information-section .section-title {
  margin-bottom: 12px;
}

.info-row {
  display: flex;
  align-items: center;
  margin-top: 2px;
}

.info-icon {
  flex-shrink: 0;
  margin-top: 1px;
}

.coordinate {
  font-variant-numeric: tabular-nums;
}

/* ----- 등록 정보 확인 ----- */
.info-line {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding: 3px 0;
}

.label-text {
  flex-shrink: 0;
  font-size: 14px;
  color: #6A7282;
}

.value-text {
  font-size: 14px;
  color: #364153;
  text-align: right;
  word-break: keep-all;
  overflow-wrap: anywhere;
}

/* ----- 도움말 / 오류 ----- */
.field-help {
  margin: 0 0 10px;
  color: #8B95A1;
  font-size: 12px;
  line-height: 1.7;
}

.field-error,
.category-error,
.submit-error {
  color: #E7000B;
  font-size: 12px;
}

.field-error {
  margin-top: 6px;
}

.category-error {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  margin: -8px 0 12px;
}

.submit-error {
  margin-top: 12px;
  padding: 12px;
  border-radius: 8px;
  background-color: #FEF2F2;
  overflow-wrap: anywhere;
}

.submit-error__title {
  display: flex;
  align-items: flex-start;
  font-size: 14px;
  line-height: 20px;
}

.submit-error__title .v-icon {
  margin-top: 1px;
}

.submit-error ul {
  margin-top: 6px;
  padding-left: 16px;
}

/* ----- 푸터 ----- */
.create-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  padding: 12px;
}
</style>
