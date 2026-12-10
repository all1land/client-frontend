import { onMounted, onUnmounted, ref } from 'vue';

// 이 폭 이하를 모바일 화면으로 보고, 지도 화면을 모바일 배치(아래 패널, 위쪽 검색바)로 바꿉니다.
export const MOBILE_QUERY = '(max-width: 760px)';

export function useIsMobile() {
  const media = window.matchMedia(MOBILE_QUERY);
  const isMobile = ref(media.matches);
  const sync = () => { isMobile.value = media.matches; };
  onMounted(() => media.addEventListener('change', sync));
  onUnmounted(() => media.removeEventListener('change', sync));
  return isMobile;
}
