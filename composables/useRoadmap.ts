import { computed } from 'vue'

export type RoadmapStatus = 'done' | 'progress' | 'planned' | 'goal'

export type RoadmapItem = {
  id: string
  phase: string
  title: string
  points: string[]
  status: RoadmapStatus
  goal?: boolean
}

const roadmapItems: RoadmapItem[] = [
  {
    id: 'boards',
    phase: 'ядро',
    title: 'Доски',
    points: [
      'ветки, этапы и связи на одной карте',
      'несколько досок в workspace',
      'автолейаут и перенос элементов между досками',
    ],
    status: 'done',
  },
  {
    id: 'habits',
    phase: 'ритм',
    title: 'Привычки',
    points: [
      'ежедневные привычки; задачи на день, неделю, месяц и год',
      'streak, архив и привязки к этапам',
      'задачи и привычки в общем workspace',
    ],
    status: 'done',
  },
  {
    id: 'focus',
    phase: 'ритм',
    title: 'Календарь',
    points: [
      'нагрузка месяца: задачи и привычки по дням',
      'видно, где день перегружен',
      'плотный интерфейс для ежедневной работы',
    ],
    status: 'done',
  },
  {
    id: 'analytics',
    phase: 'обзор',
    title: 'Аналитика',
    points: [
      'обзор дня, ритма, состава и динамики',
      'аналитические виджеты и графики',
      'понятная плотность данных без перегруза',
    ],
    status: 'done',
  },
  {
    id: 'cloud',
    phase: 'сеть',
    title: 'Облако',
    points: [
      'облачный аккаунт и короткий ID',
      'workspace sync между устройствами',
      'локальный и серверный backup с восстановлением',
    ],
    status: 'done',
  },
  {
    id: 'share',
    phase: 'сеть',
    title: 'Совместно',
    points: [
      'приглашения с подтверждением через уведомление',
      'роли владельца, редактора и наблюдателя',
      'live-синхронизация доски и курсоров',
    ],
    status: 'done',
  },
  {
    id: 'testing',
    phase: 'ядро',
    title: 'Стабильность',
    points: [
      'контрактные тесты API и общих досок',
      'проверка мобильных форм и навигации',
      'стабильные модалки, backup и board workflow',
    ],
    status: 'done',
  },
  {
    id: 'sync',
    phase: 'сейчас',
    title: 'Надёжная совместная работа',
    points: [
      'сохранять каждое действие владельца и редактора',
      'не затирать локальные изменения при live-обновлении',
      'делать конфликты и права доступа явными',
    ],
    status: 'progress',
  },
  {
    id: 'ai',
    phase: 'сделано',
    title: 'AI-агент Тими',
    points: [
      'модель в облаке и строгий протокол действий',
      'задачи, привычки, доски и планы по запросу',
      'память о фактах, поиск в интернете и чтение страниц',
    ],
    status: 'done',
  },
  {
    id: 'desktop',
    phase: 'далее',
    title: 'Desktop-слой',
    points: [
      'быстрый запуск и системные жесты',
      'единое состояние между устройствами',
      'спокойная работа с большими картами',
    ],
    status: 'planned',
  },
  {
    id: 'cof-3',
    phase: 'цель',
    title: 'COF 3.0',
    points: [
      'надёжное ядро продукта',
      'совместные доски без потери изменений',
      'AI и desktop поверх устойчивой синхронизации',
    ],
    status: 'goal',
    goal: true,
  },
]

export function useRoadmap() {
  const currentId = 'sync'
  const items = roadmapItems

  const progress = computed(() => {
    const index = items.findIndex((item) => item.id === currentId)
    if (index < 0) return 0

    const steps = items.length - 1
    if (steps <= 0) return 100

    return Math.round((index / steps) * 100)
  })

  function flag(item: RoadmapItem) {
    if (item.goal) return 'цель'
    if (item.status === 'progress') return 'сейчас'
    return ''
  }

  function statusLabel(item: RoadmapItem) {
    if (item.goal || item.status === 'goal') return 'цель'
    if (item.status === 'done') return 'готово'
    if (item.status === 'progress') return 'в работе'
    return 'запланировано'
  }

  return {
    currentId,
    items,
    progress,
    flag,
    statusLabel,
  }
}
