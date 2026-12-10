<template>
  <!-- 장소 목록·상세 카드에서 같이 쓰는 작은 타원 버튼 (도착, 나중에 출발·전화 등) -->
  <v-btn
    class="place-action-button"
    variant="outlined" rounded="pill" color="#127ab7" size="small"
    @click.stop="emit('click', $event)"
    @keydown.stop
  >
    <slot />
  </v-btn>
</template>

<script setup>
const emit = defineEmits(['click']);
</script>

<style scoped>
.place-action-button {
  min-width: 64px !important;
  height: 30px !important;
  padding: 0 14px !important;
  background-color: #ffffff;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0;
}
</style>
