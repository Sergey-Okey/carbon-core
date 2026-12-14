import { ref } from 'vue'

const DEFAULT_CONFIRM_LABEL = 'Удалить'

export type ConfirmOptions = {
  confirmLabel?: string
}

type ConfirmState = {
  isOpen: boolean
  message: string
  confirmLabel: string
  resolve: ((value: boolean) => void) | null
}

const state = ref<ConfirmState>({
  isOpen: false,
  message: '',
  confirmLabel: DEFAULT_CONFIRM_LABEL,
  resolve: null,
})

export function useConfirm() {
  function confirm(message: string, options: ConfirmOptions = {}): Promise<boolean> {
    if (state.value.isOpen && state.value.resolve) {
      state.value.resolve(false)
    }

    return new Promise<boolean>((resolve) => {
      state.value = {
        isOpen: true,
        message,
        confirmLabel: options.confirmLabel?.trim() || DEFAULT_CONFIRM_LABEL,
        resolve,
      }
    })
  }

  function handleConfirm() {
    if (state.value.resolve) {
      state.value.resolve(true)
    }
    state.value = { isOpen: false, message: '', confirmLabel: DEFAULT_CONFIRM_LABEL, resolve: null }
  }

  function handleCancel() {
    if (state.value.resolve) {
      state.value.resolve(false)
    }
    state.value = { isOpen: false, message: '', confirmLabel: DEFAULT_CONFIRM_LABEL, resolve: null }
  }

  return {
    state,
    confirm,
    handleConfirm,
    handleCancel,
  }
}
