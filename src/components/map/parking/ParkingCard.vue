<template>
    <v-card 
        class="parking-card"
        :class="{ 
            'parking-card--selected': props.selected,
            'parking-card--recommended': props.isRecommended
        }"
        variant="outlined"
        tabindex="0"
        @click="handleEvent('click')"
        @keydown.enter.self.prevent="handleEvent('click')"
        @keydown.space.self.prevent="handleEvent('click')"
    >
        <!-- 추천 배지: 카드 오른쪽 위에 동그랗게 -->
        <span v-if="props.isRecommended" class="recommended-badge" aria-label="추천 주차장">추천</span>

        <!-- 헤더 -->
        <v-row no-gutters class="align-center | header-row" :class="{ 'header-row--badge': props.isRecommended }">
            <div class="card-title">{{ props.parking.address }}</div>
            <div class="ml-2 | category-box">{{ categoryName }}</div>
            <div class="ml-1 | category-box">{{ parkingTypeName }}</div>
        </v-row>

        <!-- 전화 / 주소 -->
        <v-row no-gutters class="pa-0 | mt-1">
            <v-col cols="12" class="info-row">
                <v-icon color="#6A7282" size="18" class="mr-1">mdi-phone</v-icon>
                <span class="description-text">{{ props.parking.phone || '-' }}</span>
            </v-col>
            <v-col cols="12" class="info-row">
                <v-icon color="#6A7282" size="18" class="mr-1">mdi-map-marker-outline</v-icon>
                <span class="description-text">{{ props.parking.roadNameAddress || props.parking.lotNumberAddress || '-' }}</span>
            </v-col>
        </v-row>

        <!-- 거리 / 주차면 -->
        <v-row no-gutters class="align-center | mt-1">
            <div class="card-description">도착지로부터 {{ props.parking.description || '조회결과없음' }}</div>
            <div class="mx-1 | card-description">|</div>
            <div class="card-description">주차면: {{ props.parking.totalSpaces || 0 }}</div>
        </v-row>

        <!-- 버튼 줄: 장소 목록의 '도착' 버튼과 같은 모양·자리 (항상 보임) -->
        <div class="card-actions">
            <PlaceActionButton
                :aria-label="`${props.parking.address} 주차장으로 선택`"
                @click="handleEvent('select')"
            >
                주차
            </PlaceActionButton>
        </div>
    </v-card>
</template>

<script setup>
// ----- 선언부 ----- //
import { onMounted, onUnmounted, ref, computed, watch, inject} from "vue";
import { useRouter, useRoute } from "vue-router";
import * as HttpHandler from '@/common/HttpHandler.js';
import PlaceActionButton from '@/components/map/place/PlaceActionButton.vue';

const props = defineProps({
    parking: {
        type: Object,
        required: true,
    },
    selected: {
        type: Boolean,
        default: false,
    },
    isRecommended: {
        type: Boolean,
        default: false,
    },
});
const emit = defineEmits(["select", "click"]);
const focusMapLocation = inject('focusMapLocation', null);

const parkingCategories = ref([]);
const parkingTypes = ref([]);
const categoryName = computed(() => {
    const code = props.parking?.categoryCode || props.parking?.category;
    return parkingCategories.value.find((item) => item.code === code)?.name || code || '주차장';
});
const parkingTypeName = computed(() => {
    const code = props.parking?.parkingTypeCode || props.parking?.parkingType;
    return parkingTypes.value.find((item) => item.code === code)?.name || code || '';
});

// ----- 라이프 사이클 ----- //
onMounted(() => {
    fetchParkingCategory();
    fetchParkingType();
});

onUnmounted(() => {

})

// ----- 함수 정의 ----- //
async function fetchParkingCategory() {
    try {
        const response = await HttpHandler.listCommonCodes('PARKING_CATEGORY', { includeInactive: false });
        parkingCategories.value = response.data;
    } catch (error) {
        console.error('주차장 분류 조회 실패:', error);
    }
}

async function fetchParkingType() {
    try {
        const response = await HttpHandler.listCommonCodes('PARKING_TYPE', { includeInactive: false });
        parkingTypes.value = response.data;
    } catch (error) {
        console.error('주차장 유형 조회 실패:', error);
    }
}

// 버튼 클릭 이벤트 핸들러
function handleEvent(action) {
    switch (action) {
        case 'click':
            emit('click', props.parking);
            focusMapLocation?.(props.parking, 'parking');
            break;

        case 'select':
            emit('select', props.parking);
            break;

        default:
            console.error('알 수 없는 액션 타입:', action);
    }
}
</script>

<style scoped>
.parking-card {
    padding: 12px;
    border: 0px solid #FFFFFF;
    border-radius: 0px;
    background-color: #FFFFFF;
    cursor: pointer;
    position: relative;
}

.parking-card--selected {
    background-color: #F3F4F6;
}

/* 카드 hover (마우스가 있는 화면에서만: 터치 화면에서는 누른 뒤에도 회색이 남음) */
@media (hover: hover) {
    .parking-card:hover {
        background-color: #F3F4F6;
    }
}

.parking-card--recommended {
    color: #fefff0;
}

/* .parking-card--recommended:hover,
.parking-card--recommended.parking-card--selected {
    color: #FFF8E6;
} */

/* 오른쪽 위 추천 배지만큼 비워서 텍스트와 겹치지 않게 */
.header-row--badge {
    padding-right: 44px;
}

.card-title {
    font-size: 16px;
    font-weight: 600;
    color: #127ab7;
}

.category-box {
    color: #8B95A1;
    font-size: 16px;
    text-align: center;
}

.info-row {
    display: flex;
    align-items: center;
}

.description-text {
    font-size: 14px;
    color: #364153;
}

.card-description {
    font-size: 14px;
    color: #8B95A1;
}

/* ----- 추천 배지 (예전 '주차' 버튼 자리) ----- */
.recommended-badge {
    position: absolute;
    top: 32px;
    right: 8px;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background-color: #8AB63F;
    color: #FFFFFF;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: -0.2px;
}

/* ----- 주차 버튼 ----- */
.card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 12px;
    margin-bottom: 2px;
}
</style>