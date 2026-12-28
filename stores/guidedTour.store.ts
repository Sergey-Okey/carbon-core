import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { MOBILE_VIEWPORT_MEDIA } from '~/utils/mobileViewport'

export type GuidedTourStep = {
  id: string
  target?: string
  title: string
  text: string
  action?: string
  optional?: boolean
  recoveryText?: string
  requiredCount?: number
}

const STEPS: GuidedTourStep[] = [
  {
    id: 'tasks',
    target: 'nav-tasks',
    title: 'С чего начнём?',
    text: 'Выберите одно дело на сегодня. Запишем его в список задач.',
    action: 'nav:tasks',
  },
  {
    id: 'task-add',
    target: 'task-add-day',
    title: 'Первая задача',
    text: 'Нажмите «Добавить задачу» или плюс в разделе «Сегодня».',
    action: 'task-form-open',
  },
  {
    id: 'task-save',
    target: 'task-save',
    title: 'Сохраните задачу',
    text: 'Введите название, например «Разобрать почту». Остальное можно заполнить позже.',
    action: 'task-created',
    recoveryText: 'Форма закрыта. Вернитесь на шаг назад и снова добавьте задачу.',
  },
  {
    id: 'board',
    target: 'nav-board',
    title: 'Задача сохранена',
    text: 'На доске вы сможете связать задачу с этапом проекта.',
    action: 'nav:board',
  },
  {
    id: 'branches',
    target: 'board-add-branch',
    title: 'Начните с ветки',
    text: 'Ветка объединяет этапы одной цели, например запуска сайта. Создать её можно здесь.',
    optional: true,
  },
  {
    id: 'milestones',
    target: 'board-add-milestone',
    title: 'Разбейте цель на этапы',
    text: 'Выберите ветку и добавьте первый этап. Тими предложит следующие шаги прямо на доске.',
    optional: true,
  },
  {
    id: 'complete',
    title: 'Готово',
    text: 'Первая задача сохранена. Дальше можно продолжить работу на доске или открыть календарь.',
  },
]

export const useGuidedTourStore = defineStore('guided-tour', () => {
    const storageKey = 'cof-guided-tour-progress'
    const isActive = ref(false)
    const isCompleted = ref(false)
    const hasStarted = ref(false)
    const currentStepIndex = ref(0)
    const actionProgress = ref<Record<string, number>>({})
    const isHydrated = ref(false)

    const mobile = useMediaQuery(MOBILE_VIEWPORT_MEDIA)
    const steps = computed(() => {
      if (!mobile.value) return STEPS
      return [
        ...STEPS.slice(0, 3),
        { id: 'complete', title: 'Задача сохранена', text: 'Откройте календарь, чтобы посмотреть план на день, или спросите Тими, с чего начать.' },
      ] as GuidedTourStep[]
    })
    watch(steps, (next, previous) => {
      const id = previous[currentStepIndex.value]?.id
      const nextIndex = next.findIndex(step => step.id === id)
      currentStepIndex.value = nextIndex >= 0 ? nextIndex : Math.min(currentStepIndex.value, next.length - 1)
    })
    const currentStep = computed(() => steps.value[currentStepIndex.value] || steps.value[0])
    const isFinishStep = computed(() => currentStep.value?.id === 'complete')
    const canGoBack = computed(() => currentStepIndex.value > 0)
    const currentProgress = computed(() => actionProgress.value[currentStep.value.id] || 0)
    const currentRequired = computed(() => currentStep.value.requiredCount || 0)
    const hasProgress = computed(() => currentRequired.value > 0)

    function start(force = false) {
      if (force || isCompleted.value) {
        currentStepIndex.value = 0
        actionProgress.value = {}
      }
      hasStarted.value = true
      isActive.value = true
      isCompleted.value = false
    }

    function pause() {
      isActive.value = false
    }

    function skip() {
      pause()
    }

    function finish() {
      isActive.value = false
      isCompleted.value = true
      hasStarted.value = false
      currentStepIndex.value = steps.value.length - 1
    }

    function next() {
      if (currentStepIndex.value >= steps.value.length - 1) {
        finish()
        return
      }

      currentStepIndex.value += 1
    }

    function back() {
      if (currentStepIndex.value === 0) return
      currentStepIndex.value -= 1
    }

    function handleAction(action: string) {

      if (!isActive.value || !hasStarted.value || isCompleted.value) return
      const step = currentStep.value
      if (step.action !== action) return

      if (step.requiredCount && step.requiredCount > 1) {
        const nextProgress = Math.min((actionProgress.value[step.id] || 0) + 1, step.requiredCount)
        actionProgress.value = {
          ...actionProgress.value,
          [step.id]: nextProgress,
        }
        if (nextProgress < step.requiredCount) return
      }

      next()
    }

    function hydrate() {
      if (!import.meta.client || isHydrated.value) return
      isHydrated.value = true

      try {
        const raw = localStorage.getItem(storageKey)
        if (!raw) return
        const saved = JSON.parse(raw) as {
          isActive?: boolean
          isCompleted?: boolean
          hasStarted?: boolean
          currentStepIndex?: number
          actionProgress?: Record<string, number>
        }

        currentStepIndex.value = Math.min(
          Math.max(0, Number(saved.currentStepIndex) || 0),
          steps.value.length - 1
        )
        actionProgress.value =
          saved.actionProgress && typeof saved.actionProgress === 'object'
            ? saved.actionProgress
            : {}
        isCompleted.value = saved.isCompleted === true
        hasStarted.value = saved.hasStarted === true || saved.isActive === true
        isActive.value = saved.isActive === true && !isCompleted.value
      } catch {
        localStorage.removeItem(storageKey)
      }
    }

    if (import.meta.client) {
      hydrate()
      watch(
        [isActive, isCompleted, hasStarted, currentStepIndex, actionProgress],
        () => {
          localStorage.setItem(
            storageKey,
            JSON.stringify({
              isActive: isActive.value,
              isCompleted: isCompleted.value,
              hasStarted: hasStarted.value,
              currentStepIndex: currentStepIndex.value,
              actionProgress: actionProgress.value,
            })
          )
        },
        { deep: true }
      )
    }

  return {
    isActive,
    isCompleted,
    hasStarted,
    currentStepIndex,
    actionProgress,
    steps,
    currentStep,
    isFinishStep,
    canGoBack,
    currentProgress,
    currentRequired,
    hasProgress,
    start,
    pause,
    skip,
    finish,
    next,
    back,
    handleAction,
    hydrate,
  }
})
