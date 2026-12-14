<template>
  <AppModal
    v-if="isOpen"
    title="Подтверждение"
    size="sm"
    :closable="!isBusy"
    :close-on-backdrop="!isBusy"
    @close="handleCancel"
  >
    <p class="confirm-message">{{ message }}</p>

    <template #footer>
      <div class="confirm-actions" :aria-busy="isBusy ? 'true' : undefined">
        <AppButton size="lg" variant="secondary" :disabled="isBusy" @click="handleCancel">
          Отмена
        </AppButton>
        <AppButton size="lg" variant="danger" :loading="isBusy" @click="handleConfirm">
          {{ confirmLabel }}
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    busy?: boolean
  }>(),
  {
    busy: false,
  }
)

const confirmState = useConfirm()

const pending = ref(false)

const isOpen = computed(() => confirmState.state.value.isOpen)
const message = computed(() => confirmState.state.value.message)
const confirmLabel = computed(() => confirmState.state.value.confirmLabel)
const isBusy = computed(() => props.busy || pending.value)

watch(isOpen, (open) => {
  if (!open) pending.value = false
})

function handleConfirm() {
  if (isBusy.value) return
  pending.value = true
  confirmState.handleConfirm()
}

function handleCancel() {
  if (isBusy.value) return
  confirmState.handleCancel()
}
</script>

<style scoped lang="scss">
.confirm-message {
  @include meta-text;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  overflow-wrap: break-word;
}

.confirm-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
  width: 100%;
}

.confirm-actions :deep(.app-button:focus-visible) {
  @include focus-ring(var(--focus-ring-shadow), null);
}
</style>
