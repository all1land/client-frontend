<template>
    <v-card 
        class="place-card"
        variant="outlined"
        style="cursor: pointer;"
        tabindex="0"
        @click="handleEvent('click')"
        @keydown.enter.self.prevent="handleEvent('click')"
        @keydown.space.self.prevent="handleEvent('click')"
    >

        <!-- 헤더 -->
        <v-row no-gutters class="align-center | header-row">
            <div class="card-title">{{ props.place.title }}</div>
            <div class="ml-2 | category-box">{{ categoryName }}</div>
        </v-row>
        
        <!-- 목록에서는 주소만 보여 주고, 전화번호는 상세 화면에서 보여 줍니다. -->
        <v-row no-gutters class="pa-0 | mt-2 | mb-3">
            <v-col cols="12">
                <v-row no-gutters class="flex-nowrap | align-start">
                    <v-icon color="#6A7282" size="18" class="mr-1 | address-icon">mdi-map-marker-outline</v-icon>
                    <span class="description-text">{{ props.place.road_name_address }}</span>
                </v-row>
            </v-col>
        </v-row>

        <!-- 버튼 줄: 항상 보입니다. (hover로 나타나면 터치 화면에서 두 번 눌러야 해서)
             출발·전화 등 버튼을 더 넣을 때도 이 줄에 나란히 추가합니다. -->
        <div class="card-actions">
            <PlaceActionButton
                :aria-label="`${props.place.title} 도착지로 설정`"
                @click="handleEvent('select')"
            >
                도착
            </PlaceActionButton>
        </div>

        <v-row no-gutters class="align-center">
            <v-chip v-if="props.place.category_code === 1" size="small" variant="outlined" class="category-chip" prepend-icon="mdi-coffee">일상/친목</v-chip>
            <v-chip v-if="props.place.category_code === 2" size="small" variant="outlined" class="category-chip" prepend-icon="mdi-trophy">대외활동/공모전</v-chip>
            <v-chip v-if="props.place.category_code === 3" size="small" variant="outlined" class="category-chip" prepend-icon="mdi-briefcase">커리어</v-chip>
            <v-chip v-if="props.place.category_code === 4" size="small" variant="outlined" class="category-chip" prepend-icon="mdi-book-open-page-variant">스터디</v-chip>
            <v-chip v-if="props.place.category_code === 5" size="small" variant="outlined" class="category-chip" prepend-icon="mdi-palette">취미/여가</v-chip>
            <v-chip v-if="props.place.category_code === 1" size="small" variant="outlined" class="tag-chip">일상/친목</v-chip>
            <v-chip v-if="props.place.category_code === 2" size="small" variant="outlined" class="tag-chip">대외활동/공모전</v-chip>
            <v-chip v-if="props.place.category_code === 3" size="small" variant="outlined" class="tag-chip">커리어</v-chip>
            <v-chip v-if="props.place.category_code === 4" size="small" variant="outlined" class="tag-chip">스터디</v-chip>
            <v-chip v-if="props.place.category_code === 5" size="small" variant="outlined" class="tag-chip">취미/여가</v-chip>
        </v-row>
    </v-card>
</template>

<script setup>
// ----- 선언부 ----- //
import { onMounted, onUnmounted, ref, computed, watch, inject} from "vue";
import { useRouter, useRoute } from "vue-router";
import { routes } from "@/router"

import * as HttpHandler from '@/common/HttpHandler.js';
import PlaceActionButton from '@/components/map/place/PlaceActionButton.vue';


const props = defineProps({
    place: {
        type: Object,
        required: true,
    },
    selected: {
        type: Boolean,
        default: false,
    },
});
const emit = defineEmits(["select", "click"]);
const focusMapLocation = inject('focusMapLocation', null);

const placeCategories = ref([]);
const categoryName = computed(() => {
    const code = props.place?.categoryCode || props.place?.category;
    return placeCategories.value.find((item) => item.code === code)?.name || code || '장소';
});

// ----- 라이프 사이클 ----- //
onMounted(() => {
    fetchPlaceCategory();
});

onUnmounted(() => {

})

// ----- 함수 정의 ----- //`
async function fetchPlaceCategory() {
    try {
        const response = await HttpHandler.listCommonCodes('PLACE_CATEGORY', { includeInactive: false });
        placeCategories.value = response.data;
    } catch (error) {
        console.error('장소 분류 조회 실패:', error);
    }
}

// 버튼 클릭 이벤트 핸들러
function handleEvent(action) {
  switch (action) {
    case 'click':
      emit('click', props.place);
      focusMapLocation?.(props.place, 'location');
      break;

    case 'select':
        console.log('select action triggered');
        emit("select", props.place);
        break;

    default:
      console.error('알 수 없는 인증 액션 타입:', action);
  }
}



</script>

<style scoped>
.header-box {
    background-color: #FFFFFF;
}

.place-card {
    padding: 12px;
    border: 0px solid #FFFFFF;
    border-radius: 0px;
    background-color: #FFFFFF;
}

.place-card--selected {
    background-color: #F3F4F6;
}

.card-title {
    font-size: 16px;
    font-weight: 600;
    color: #127ab7;
}

.card-description {
    font-size: 14px;
    color: #4A5565;
}

.category-box {
    color: #8B95A1;
    font-size: 16px;
    text-align: center;
}

/* ----- 도착 버튼 ----- */
.card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 2px;
}


/* 카드 hover (마우스가 있는 화면에서만: 터치 화면에서는 누른 뒤에도 회색이 남음) */
@media (hover: hover) {
    .place-card:hover {
        background-color: #F3F4F6;
    }
}

.category-chip {
    background-color: #dbf0f8;
    border: 0.7px solid #5daedd;
    color: #127ab7;
    font-size: 12px;
    padding-left: 16px !important;
    padding-right: 12px !important;
}

.tag-chip {
    background-color: #F3F4F6;
    color: #4A5565;
    font-size: 12px;
    margin-left: 8px;
    padding-left: 12px !important;
    padding-right: 12px !important;
}

.status-chip {
    height: 24px !important;
    padding: 4px 8px !important;
    font-size: 12px !important;
    font-weight: 400 !important;
    border-radius: 4px !important;
    border: none !important;
    box-shadow: none !important;
}


.categoryId-text {
    font-size: 12px;
    color: #8B95A1;
}

.people-count {
    display: flex;
    align-items: center;
    font-size: 14px;
    color: #6A7282;
}

.description-text {
    font-size: 14px;
    color: #4A5565;
}

/* 주소가 길어도 아이콘 옆에서 줄바꿈되도록 */
.address-icon {
    flex-shrink: 0;
    margin-top: 1px;
}

.info-section span {
    font-size: 13px;
    color: #6A7282;
}

.apply-chip,
.cancel-chip {
    font-weight: 400;
    font-size: 13px;
    letter-spacing: -0.08px;
    padding: 4px 8px;
    border-radius: 12px;
    border: 0.7px solid #E5E7EB;
    background-color: #FFFFFF;
    color: #191F28;
}

.accepted-chip {
    font-weight: 400;
    font-size: 13px;
    letter-spacing: -0.08px;
    padding: 4px 8px;
    border-radius: 12px;
    border: 0.7px solid #FF6129;
    background-color: #FFF5F0;
    color: #FF6129;
}
</style>