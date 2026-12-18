<template>
  <AppModal
    v-if="isOpen"
    title="Подтверждение"
    size="sm"
    kind="alertdialog"
    :described-by="messageId"
    :closable="!isBusy"
    :close-on-backdrop="false"
    @close="handleCancel"
  >
    <p :id="messageId" class="confirm-message">{{ message }}</p>

    <template #footer>
      <div class="modal-actions" :aria-busy="isBusy ? 'true' : undefined">
        <AppButton size="md" variant="secondary" :disabled="isBusy" @click="handleCancel">
          Отмена
        </AppButton>
        <AppButton size="md" variant="danger" :loading="isBusy" @click="handleConfirm">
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
const messageId = useId()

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

</style>
