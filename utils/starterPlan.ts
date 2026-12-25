export type StarterPlan = { goal: string; stages: { title: string; task: string }[] }

export const starterLimits = { goal: 500, title: 80, task: 160, context: 160 } as const

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function sensitiveInput(text: string): boolean {
  return /(?:парол[ьяеи]|пин[ -]?код|токен|секретн\S* ключ|api[ _-]?key|password|passwd|secret|\btoken\b|\bpin\b|sk-[a-z0-9]{10,}|-----begin|\S+@\S+\.\S+|(?:\d[ ()+-]*){10})/iu.test(text)
}

function line(value: unknown, limit: number): string {
  if (typeof value !== 'string' || value.length > limit || sensitiveInput(value)) return ''
  return value.replace(/\s+/gu, ' ').trim()
}

// Сохраняем только видимые поля, без параметров действий, идентификаторов и контекста.
function normalize(value: unknown): StarterPlan | null {
  if (!record(value) || !Array.isArray(value.stages) || value.stages.length !== 3) return null
  const goal = line(value.goal, starterLimits.goal)
  if (!goal) return null
  const stages: StarterPlan['stages'] = []
  for (const stage of value.stages) {
    if (!record(stage)) return null
    const title = line(stage.title, starterLimits.title)
    const task = line(stage.task, starterLimits.task)
    if (!title || !task) return null
    stages.push({ title, task })
  }
  return { goal, stages }
}

export function previewFromReply(goal: string, response: unknown): StarterPlan | null {
  if (!record(response) || !record(response.reply) || !Array.isArray(response.reply.actions)) return null
  const plan = response.reply.actions.find(action => record(action) && action.kind === 'createBoardPlan')
  if (!record(plan?.payload) || !Array.isArray(plan.payload.stages)) return null
  const stages = plan.payload.stages.slice(0, 3).map((item: unknown) =>
    record(item) && Array.isArray(item.tasks) ? { title: item.title, task: item.tasks[0] } : null,
  )
  return normalize({ goal, stages })
}

export function localStarterPlan(goal: string): StarterPlan {
  const steps = /английск|english/iu.test(goal)
    ? [
        ['Знакомство', 'Записать рассказ о себе на английском и отметить, каких слов не хватило'],
        ['Словарный запас', 'Составить пять фраз с новыми словами'],
        ['Практика', 'Повторить рассказ без подсказок и сравнить записи'],
      ]
    : /в форму|фитнес|трениров|спортзал/iu.test(goal)
      ? [
          ['Удобный ритм', 'Выбрать приятный вид активности и найти время для него в расписании'],
          ['Первая неделя', 'Запланировать два коротких занятия'],
          ['Итоги недели', 'Проверить, какие занятия удалось провести, и уточнить расписание'],
        ]
      : /запуст|запуск|стартап|бизнес|проект/iu.test(goal)
        ? [
            ['Аудитория', 'Описать, кому нужен проект и какую проблему он решит'],
            ['Первая версия', 'Собрать прототип с одной главной функцией'],
            ['Пробный запуск', 'Показать прототип первым пользователям и записать их отзывы'],
          ]
        : [
            ['Критерий успеха', 'Описать признак успеха для цели «' + (goal.length > 100 ? goal.slice(0, 100).trimEnd() + '…' : goal) + '»'],
            ['Первая попытка', 'Выделить 15 минут на самый простой шаг и записать результат'],
            ['Проверка', 'Сравнить результат с критерием успеха и выбрать следующий шаг'],
          ]
  return { goal, stages: steps.map(([title, task]) => ({ title, task })) }
}

/** Only the dedicated, verified empty board belongs in an onboarding request. */
export function starterBoardRequest(goal: string, board: { id: string; name: string }) {
  const activeBoard = { id: board.id, name: board.name }
  return {
    text: [
      'Составь план для пустой доски и запиши его на текущую доску, без уточняющих вопросов. Верни одно действие createBoardPlan с name=null. Соблюдай указанные пользователем количество этапов и задач и их зависимости.',
      'Учитывай масштаб цели, описывай реальные задачи и зависимости parent. Не ограничивай сложный проект коротким шаблоном. Используй выбранную существующую доску.',
      'Цель пользователя: ' + goal,
    ].join('\n'),
    snapshot: {
      activeBoard,
      activeBoardOnly: true as const,
      activeBoardBranches: [],
      tasks: [],
      boards: [{ ...activeBoard, stages: [], branches: 0 }],
    },
  }
}
