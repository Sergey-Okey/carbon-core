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
      'задачи и цели на одной карте',
      'отдельные доски для разных дел',
      'доска сама расставляет карточки',
    ],
    status: 'done',
  },
  {
    id: 'habits',
    phase: 'ритм',
    title: 'Привычки',
    points: [
      'отмечайте привычки на день, неделю и месяц',
      'серии дней подряд и история отметок',
      'привычки и задачи на одном экране',
    ],
    status: 'done',
  },
  {
    id: 'focus',
    phase: 'ритм',
    title: 'Фокус',
    points: [
      'таймер на одну задачу',
      'свои цвета и значки у режимов',
      'ничего лишнего на экране',
    ],
    status: 'done',
  },
  {
    id: 'analytics',
    phase: 'обзор',
    title: 'Аналитика',
    points: [
      'итоги дня, недели и месяца',
      'понятные графики и цифры',
      'видно, как идут дела',
    ],
    status: 'done',
  },
  {
    id: 'cloud',
    phase: 'сеть',
    title: 'Облако',
    points: [
      'вход с любого устройства',
      'данные сами переносятся между устройствами',
      'резервная копия и восстановление',
    ],
    status: 'done',
  },
  {
    id: 'share',
    phase: 'сеть',
    title: 'Совместные доски',
    points: [
      'приглашайте людей на доску',
      'у каждого участника свои права',
      'изменения видны всем сразу',
    ],
    status: 'done',
  },
  {
    id: 'testing',
    phase: 'ядро',
    title: 'Стабильность',
    points: [
      'проверяем каждую новую версию',
      'следим за работой на телефоне и компьютере',
      'исправляем ошибки до выпуска',
    ],
    status: 'done',
  },
  {
    id: 'ai',
    phase: 'ритм',
    title: 'Помощник Тими',
    points: [
      'создаёт задачи, привычки и планы по просьбе',
      'помнит, что вы ему рассказали',
      'ищет ответы в интернете',
    ],
    status: 'done',
  },
  {
    id: 'sync',
    phase: 'сейчас',
    title: 'Надёжная совместная работа',
    points: [
      'каждое изменение сохраняется',
      'работа вдвоём не затирает чужие правки',
      'права участников понятны и видны',
    ],
    status: 'progress',
  },
  {
    id: 'desktop',
    phase: 'далее',
    title: 'Приложение для компьютера',
    points: [
      'запуск в один клик',
      'данные одинаковы на всех устройствах',
      'удобно работать с большими досками',
    ],
    status: 'planned',
  },
  {
    id: 'cof-3',
    phase: 'цель',
    title: 'COF 3.0',
    points: [
      'надёжная основа для всех возможностей',
      'совместная работа без потери изменений',
      'помощник и версия для компьютера в одном продукте',
    ],
    status: 'goal',
    goal: true,
  },
]

export function useRoadmap() {
  const currentId = 'sync'
  const items = roadmapItems

  const current = computed(() => items.find((item) => item.id === currentId) ?? null)
  const doneCount = computed(() => items.filter((item) => item.status === 'done').length)
  const total = computed(() => items.length)
  const progress = computed(() =>
    total.value === 0 ? 0 : Math.round((doneCount.value / total.value) * 100),
  )

  function statusLabel(item: RoadmapItem) {
    switch (item.status) {
      case 'done':
        return 'Сделано'
      case 'progress':
        return 'Сейчас'
      case 'planned':
        return 'Далее'
      case 'goal':
        return 'Цель'
    }
  }

  return {
    currentId,
    items,
    current,
    doneCount,
    total,
    progress,
    statusLabel,
  }
}
