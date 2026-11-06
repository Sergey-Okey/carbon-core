<template>
  <div class="board-ai">
    <LazyAiHub />
  </div>
</template>

<script setup lang="ts">
// Телефон: секция общения с агентом и есть мобильная доска. Нижняя навигация
// здесь всегда видима — свап composer ↔ nav на экране агента выключен
// (тикет #0006). BoardDock в секцию больше не монтируется.
const uiStore = useUIStore()

onMounted(() => {
  uiStore.setBoardDock('nav')
})

watch(
  () => uiStore.boardDock,
  (mode) => {
    if (mode !== 'nav') uiStore.setBoardDock('nav')
  }
)
</script>

<style scoped lang="scss">
.board-ai {
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  // Секция доводит себя до низа visualViewport и сама держит отступ под
  // навигацию: поэтому обёртка компенсирует нижний padding main отрицательным
  // margin. Иначе `height` секции ужимался бы до content-box main и композер
  // садился бы выше навигации с двойным зазором.
  height: calc(
    100% + var(--board-island-height) + var(--board-dock-end) + var(--space-3)
  );
  min-width: 0;
  min-height: 0;
  margin-block-end: calc(
    -1 * (var(--board-island-height) + var(--board-dock-end) + var(--space-3))
  );
  overflow: visible;
}
</style>
