<template>
  <section class="profile" aria-label="Профиль">
    <div class="profile-bento">
      <GlassCard as="article" variant="surface" class="tile tile--avatar" aria-label="Фото профиля">
        <div class="identity-photo">
          <button
            class="avatar-upload"
            type="button"
            aria-label="Сменить фото профиля"
            @click="triggerFileInput"
          >
            <img v-if="form.avatar" :src="form.avatar" alt="" />
            <UserCircle2 v-else :size="32" aria-hidden="true" />
            <span class="avatar-overlay">
              <Camera :size="18" />
              <span>Сменить</span>
            </span>
          </button>
          <input
            ref="fileInput"
            type="file"
            accept="image/*"
            hidden
            @change="handleAvatarChange"
          />
          <AppButton v-if="form.avatar" size="sm" variant="ghost" @click="removeAvatar">
            Убрать фото
          </AppButton>
        </div>
        <div class="mobile-profile-intro">
          <h1>{{ displayName }}</h1>
          <p v-if="profileEmail" class="mobile-profile-intro__email">{{ profileEmail }}</p>
          <p v-if="form.bio.trim()" class="mobile-profile-intro__bio">{{ displayBio }}</p>
        </div>
        <div v-if="profileUserCode" class="profile-id">
          <span class="profile-id__label">ID</span>
          <code class="profile-id__value">{{ profileUserCode }}</code>
          <AppButton
            type="button"
            variant="ghost"
            icon-only
            size="sm"
            class="profile-id__copy"
            aria-label="Скопировать ID"
            title="Скопировать ID"
            @click="copyProfileId"
          >
            <Copy :size="14" aria-hidden="true" />
          </AppButton>
        </div>
      </GlassCard>

      <GlassCard as="article" variant="surface" class="tile tile--identity" :class="{ 'is-editing': isEditing }">
        <div ref="identityRef" class="identity-data">
          <div class="identity-heading">
            <h2 v-if="isEditing">Профиль</h2>
            <h1 v-else class="desktop-profile-name">{{ displayName }}</h1>
            <AppButton v-if="!isEditing" variant="secondary" size="sm" data-profile-edit @click="startEditing">
              <Pencil :size="16" aria-hidden="true" />
              Изменить
            </AppButton>
          </div>
          <dl v-if="!isEditing" class="info-grid">
            <div class="info-item">
              <dt>О себе</dt>
              <dd :class="{ 'info-item__empty': !displayBio }">{{ displayBio || 'Нет описания' }}</dd>
            </div>
            <div class="info-item">
              <dt>Электронная почта</dt>
              <dd :class="{ 'info-item__empty': !profileEmail }">{{ profileEmail || 'Не указана' }}</dd>
            </div>
          </dl>

          <form v-else id="profile-form" class="readme-form" @submit.prevent="saveProfile">
            <div class="pair">
              <AppFormField
                label="Имя"
                for-id="profile-name"
                :required="true"
                :error="nameError || undefined"
              >
                <AppInput
                  id="profile-name"
                  placeholder="Имя"
                  v-model="form.name"
                  size="md"
                  type="text"
                  maxlength="40"
                  autocomplete="name"
                  :invalid="Boolean(nameError)"
                />
              </AppFormField>
              <AppFormField label="Электронная почта" for-id="profile-email">
                <AppInput
                  id="profile-email"
                  placeholder="Электронная почта"
                  v-model="form.email"
                  size="md"
                  type="email"
                  autocomplete="email"
                />
              </AppFormField>
            </div>

            <AppFormField label="О себе" for-id="profile-bio">
              <AppInput
                id="profile-bio"
                v-model="form.bio"
                size="md"
                multiline
                :rows="3"
                maxlength="240"
                placeholder="Коротко о себе"
              />
            </AppFormField>
          </form>
          <div v-if="isEditing" class="readme-actions">
            <AppButton size="md" variant="secondary" :disabled="isSaving" @click="cancelEditing">Отмена</AppButton>
            <AppButton size="md" type="submit" form="profile-form" variant="primary" :loading="isSaving">Сохранить</AppButton>
          </div>
          <p v-if="authStore.cloudSessionStatus === 'unverified'" class="form-error" role="status">Облачная сессия временно не подтверждена. Показана локальная копия профиля.</p>
          <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
        </div>
      </GlassCard>

      <div class="profile-widgets">
        <GlassCard as="article" variant="surface" class="tile tile--heatmap">
          <header class="tile-head">
            <div class="tile-head__title">
              <span class="tile-head__icon" aria-hidden="true"><Grid3X3 :size="18" /></span>
              <div class="tile-head__copy">
                <h2>{{ yearHeading }}</h2>
                <p>Одна клетка показывает один день. Чем она ярче, тем больше выполнений.</p>
              </div>
            </div>
            <span class="tile-head__aside">{{ heatmapAside }}</span>
          </header>
          <div ref="heatmapShellRef" class="heatmap-shell">
            <div class="heatmap-layout" :style="heatmapStyle">
              <div class="heatmap-months" aria-hidden="true">
                <span v-for="month in heatmapMonths" :key="month.column" :style="{ gridColumnStart: month.column }">
                  {{ month.label }}
                </span>
              </div>
              <div class="heatmap" role="img" :aria-label="heatmapAriaLabel">
                <div
                  v-for="(cell, index) in heatmapCells"
                  :key="index"
                  class="heat-cell"
                  :data-level="cell.level"
                  :data-tooltip="cell.title || undefined"
                  data-tooltip-position="bottom"
                />
              </div>
            </div>
          </div>
          <div class="heatmap-legend">
            <span>Меньше</span>
            <i data-level="0" />
            <i data-level="1" />
            <i data-level="2" />
            <i data-level="3" />
            <i data-level="4" />
            <span>Больше</span>
          </div>
        </GlassCard>

        <GlassCard as="article" variant="surface" class="tile tile--badges">
          <header class="tile-head">
            <div class="tile-head__title">
              <span class="tile-head__icon" aria-hidden="true"><Award :size="18" /></span>
              <div class="tile-head__copy">
                <h2>Достижения</h2>
                <p>Награды за сделанное. Открой значок, чтобы увидеть условие.</p>
              </div>
            </div>
            <span class="tile-head__aside">{{ earnedBadges }} из {{ primaryBadges.length }}</span>
          </header>
          <div class="badge-grid">
            <AppButton
              v-for="badge in primaryBadges"
              :key="badge.id"
              size="sm"
              variant="ghost"
              class="badge"
              :class="badge.earned ? 'is-earned' : 'is-in-progress'"
              :style="{ '--badge-color': badge.color }"
              :aria-label="badge.title + ': ' + (badge.earned ? 'получено' : badge.current + ' из ' + badge.target)"
              @click="openAchievement(badge)"
            >
              <span class="badge__medal" aria-hidden="true">
                <span class="badge__icon"><component :is="badge.icon" :size="18" /></span>
                <span v-if="badge.earned" class="badge__earned"><Check :size="11" /></span>
              </span>
              <span class="badge__copy">
                <strong>{{ badge.title }}</strong>
                <AppBadge class="badge__status" size="sm" :variant="badge.earned ? 'success' : 'neutral'">
                  {{ badge.earned ? 'Получено' : badge.current + ' из ' + badge.target }}
                </AppBadge>
              </span>
            </AppButton>
          </div>
        </GlassCard>
      </div>
    </div>

    <AppModal
      v-if="selectedAchievement"
      :title="selectedAchievement.title"
      size="sm"
      editor
      :editor-icon="selectedAchievement.icon"
      @close="selectedAchievement = null"
    >
      <div class="achievement-card">
        <p class="achievement-card__text">{{ selectedAchievement.description }}</p>
        <div class="achievement-card__meta">
          <AppBadge :variant="selectedAchievement.earned ? 'success' : 'neutral'">
            {{ selectedAchievement.earned ? 'Получено' : 'В процессе' }}
          </AppBadge>
          <strong>{{ selectedAchievement.current }} из {{ selectedAchievement.target }}</strong>
        </div>
        <div
          class="achievement-card__track"
          role="progressbar"
          aria-label="Прогресс достижения"
          :aria-valuenow="selectedAchievement.current"
          :aria-valuemax="selectedAchievement.target"
          :aria-valuetext="selectedAchievement.current + ' из ' + selectedAchievement.target"
        >
          <i :style="{ width: selectedAchievement.percent + '%' }" />
        </div>
      </div>
    </AppModal>
  </section>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
import Grid3X3 from 'lucide-vue-next/dist/esm/icons/grid-3x3.js'
import Gauge from 'lucide-vue-next/dist/esm/icons/gauge.js'
import Gem from 'lucide-vue-next/dist/esm/icons/gem.js'
import CalendarRange from 'lucide-vue-next/dist/esm/icons/calendar-range.js'
import Telescope from 'lucide-vue-next/dist/esm/icons/telescope.js'
import Award from 'lucide-vue-next/dist/esm/icons/award.js'
import Mountain from 'lucide-vue-next/dist/esm/icons/mountain.js'
import BookCheck from 'lucide-vue-next/dist/esm/icons/book-check.js'
import ListChecks from 'lucide-vue-next/dist/esm/icons/list-checks.js'
import CalendarCheck from 'lucide-vue-next/dist/esm/icons/calendar-check.js'
import FlagTriangleRight from 'lucide-vue-next/dist/esm/icons/flag-triangle-right.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import CalendarHeart from 'lucide-vue-next/dist/esm/icons/calendar-heart.js'
import Route from 'lucide-vue-next/dist/esm/icons/route.js'
import ListTodo from 'lucide-vue-next/dist/esm/icons/list-todo.js'
import ShieldCheck from 'lucide-vue-next/dist/esm/icons/shield-check.js'
import Timer from 'lucide-vue-next/dist/esm/icons/timer.js'
import Camera from 'lucide-vue-next/dist/esm/icons/camera.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import CheckSquare from 'lucide-vue-next/dist/esm/icons/square-check-big.js'
import Compass from 'lucide-vue-next/dist/esm/icons/compass.js'
import Copy from 'lucide-vue-next/dist/esm/icons/copy.js'
import Crown from 'lucide-vue-next/dist/esm/icons/crown.js'
import Flag from 'lucide-vue-next/dist/esm/icons/flag.js'
import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
import GitBranch from 'lucide-vue-next/dist/esm/icons/git-branch.js'
import Heart from 'lucide-vue-next/dist/esm/icons/heart.js'
import Layers from 'lucide-vue-next/dist/esm/icons/layers.js'
import Medal from 'lucide-vue-next/dist/esm/icons/medal.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Rocket from 'lucide-vue-next/dist/esm/icons/rocket.js'
import Sparkles from 'lucide-vue-next/dist/esm/icons/sparkles.js'
import Star from 'lucide-vue-next/dist/esm/icons/star.js'
import Sunrise from 'lucide-vue-next/dist/esm/icons/sunrise.js'
import Target from 'lucide-vue-next/dist/esm/icons/target.js'
import Trophy from 'lucide-vue-next/dist/esm/icons/trophy.js'
import UserCircle2 from 'lucide-vue-next/dist/esm/icons/circle-user-round.js'
import Zap from 'lucide-vue-next/dist/esm/icons/zap.js'
import { mergeActivityCounts } from '~/utils/analyticsMath'
import { isHabitCompletedForOccurrence } from '~/utils/reminderSchedule'
import { upgradeAvatarUrl } from '~/utils/avatarUrl'

const MAX_AVATAR_DIMENSION = 250
const AVATAR_QUALITY = 0.92
const AVATAR_OUTPUT_SIZE = MAX_AVATAR_DIMENSION

const authStore = useAuthStore()
const tasksStore = useTasksStore()
const userStore = useUserStore()
const branchesStore = useBranchesStore()
const { success, warning } = useNotification()

const fileInput = ref<HTMLInputElement | null>(null)
const isSaving = ref(false)
const isEditing = ref(false)
const identityRef = ref<HTMLElement | null>(null)
const nameError = ref('')
const formError = ref('')

const form = reactive({
  name: '',
  email: '',
  bio: '',
  avatar: '',
})

const draft = reactive({
  name: '',
  email: '',
  bio: '',
})

watch(
  () => authStore.currentUser,
  (user) => {
    if (isEditing.value) return
    form.name = user?.name || userStore.profile.name
    form.email = user?.email || userStore.profile.email
    form.bio = user?.bio || userStore.profile.bio
    form.avatar = upgradeAvatarUrl(user?.avatar || userStore.profile.avatar || '')
  },
  { immediate: true, deep: true }
)

const heatmapShellRef = ref<HTMLElement | null>(null)
const HEAT_GAP_PX = 3
const HEAT_MIN_PX = 4
const fitHeatCols = ref(53)
const heatSizePx = ref(10)
let heatResizeObserver: ResizeObserver | null = null

function updateHeatLayout() {
  const el = heatmapShellRef.value
  if (!el) return
  const width = el.clientWidth
  if (width <= 0) return

  const cols = Math.min(yearWeeks.value, Math.max(
    1, Math.floor((width + HEAT_GAP_PX) / (HEAT_MIN_PX + HEAT_GAP_PX)),
  ))
  const available = (width - (cols - 1) * HEAT_GAP_PX) / cols
  fitHeatCols.value = cols
  heatSizePx.value = Math.max(0, available)
}

const heatmapStyle = computed(() => ({
  '--heat-size': `${heatSizePx.value}px`,
  '--heat-gap': `${HEAT_GAP_PX}px`,
  '--heat-cols': heatCols.value,
}))

onMounted(() => {
  void syncProfile()

  heatResizeObserver = new ResizeObserver(() => updateHeatLayout())
  if (heatmapShellRef.value) {
    heatResizeObserver.observe(heatmapShellRef.value)
    updateHeatLayout()
  } else {
    requestAnimationFrame(() => {
      if (heatmapShellRef.value) {
        heatResizeObserver?.observe(heatmapShellRef.value)
        updateHeatLayout()
      }
    })
  }
})

onUnmounted(() => {
  heatResizeObserver?.disconnect()
  heatResizeObserver = null
})

const displayName = computed(() => form.name.trim() || userStore.displayName || 'Без имени')
const profileEmail = computed(() => form.email.trim() || authStore.currentUser?.email || '')
const profileUserCodeRaw = computed(() => {
  const user = authStore.currentUser
  const code = String(user?.code || '').trim()
  if (/^\d{6,12}$/.test(code)) return code
  const id = String(user?.id || '').trim()
  if (/^\d{6,12}$/.test(id)) return id
  return ''
})
const profileUserCode = computed(() =>
  profileUserCodeRaw.value
    ? profileUserCodeRaw.value.replace(/(\d{4})(?=\d)/g, '$1 ').trim()
    : ''
)

async function copyProfileId() {
  if (!profileUserCodeRaw.value || !import.meta.client) return
  try {
    await navigator.clipboard.writeText(profileUserCodeRaw.value)
    success('ID скопирован')
  } catch {
    warning('Не удалось скопировать ID')
  }
}
const displayBio = computed(() => form.bio.trim())

type BadgeItem = {
  id: string
  title: string
  description: string
  icon: Component
  earned: boolean
  current: number
  target: number
  percent: number
  color: string
}

function makeBadge(
  id: string,
  title: string,
  description: string,
  icon: Component,
  current: number,
  target: number,
  color: string
): BadgeItem {
  const safeTarget = Math.max(1, target)
  const clamped = Math.max(0, current)
  const earned = clamped >= safeTarget
  return {
    id,
    title,
    description,
    icon,
    earned,
    current: Math.min(clamped, safeTarget),
    target: safeTarget,
    percent: Math.min(100, Math.round((clamped / safeTarget) * 100)),
    color,
  }
}

const selectedAchievement = ref<BadgeItem | null>(null)

function openAchievement(badge: BadgeItem) {
  selectedAchievement.value = badge
}

const currentYear = computed(() => new Date().getFullYear())

const historyMap = computed(() =>
  mergeActivityCounts({
    history: tasksStore.completedTasksHistory || [],
    log: tasksStore.completionLog || [],
    tasks: tasksStore.tasks || [],
  })
)

const activeDaysCount = computed(() =>
  [...historyMap.value.values()].filter(count => count > 0).length
)

const yearCells = computed(() => {
  const year = currentYear.value
  const start = new Date(year, 0, 1)
  const startOffset = start.getDay()
  const cells: { level: number; title: string; month?: string }[] = []
  const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'short' })

  for (let i = 0; i < startOffset; i += 1) {
    cells.push({ level: 0, title: '' })
  }

  const end = new Date(year, 11, 31)
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const key = localDateKey(d)
    const count = historyMap.value.get(key) || 0
    const level = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4
    cells.push({
      level,
      title: heatCellLabel(key, count),
      month: d.getDate() === 1 ? monthFormat.format(d).replace(/\.$/, '') : undefined,
    })
  }

  return cells
})

const yearWeeks = computed(() => Math.max(1, Math.ceil(yearCells.value.length / 7)))

const heatCols = computed(() => Math.min(fitHeatCols.value, yearWeeks.value))

const heatmapCells = computed(() => {
  const cells = yearCells.value
  const weeks = heatCols.value
  const totalWeeks = Math.ceil(cells.length / 7)
  const startWeek = Math.max(0, totalWeeks - weeks)
  return cells.slice(startWeek * 7)
})

const heatmapMonths = computed(() =>
  heatmapCells.value.flatMap((cell, index) => cell.month
    ? [{ label: cell.month, column: Math.floor(index / 7) + 1 }]
    : []),
)

const heatmapAside = computed(() =>
  heatCols.value < yearWeeks.value
    ? `${heatCols.value} нед.`
    : String(currentYear.value)
)

const heatmapAriaLabel = computed(() =>
  heatCols.value < yearWeeks.value
    ? `Активность за последние ${heatCols.value} недель`
    : `Активность за ${currentYear.value}`
)

watch(yearWeeks, () => {
  requestAnimationFrame(() => updateHeatLayout())
})

const yearTotal = computed(() => {
  const prefix = `${currentYear.value}-`
  let total = 0
  for (const [date, count] of historyMap.value.entries()) {
    if (date.startsWith(prefix)) total += count
  }
  return total
})

const yearHeading = computed(() => {
  const count = yearTotal.value
  const form = new Intl.PluralRules('ru-RU').select(count)
  const unit = form === 'one' ? 'выполнение' : form === 'few' ? 'выполнения' : 'выполнений'
  return count.toLocaleString('ru-RU') + ' ' + unit + ' за год'
})

const weekDays = computed(() => {
  const days: { count: number }[] = []
  const today = new Date()
  for (let i = 6; i >= 0; i -= 1) {
    const date = new Date(today)
    date.setDate(today.getDate() - i)
    days.push({ count: historyMap.value.get(localDateKey(date)) || 0 })
  }
  return days
})

const weekTotal = computed(() => weekDays.value.reduce((sum, day) => sum + day.count, 0))
const todayCount = computed(() => weekDays.value[weekDays.value.length - 1]?.count || 0)

const activityStreak = computed(() => {
  const cursor = new Date()
  if (!(historyMap.value.get(localDateKey(cursor)) || 0)) {
    cursor.setDate(cursor.getDate() - 1)
  }
  let streak = 0
  while (historyMap.value.get(localDateKey(cursor)) || 0) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
})

const habitCount = computed(() => tasksStore.getHabits().length)
const dayKey = useDayKey()
const habitsDoneToday = computed(() => {
  return tasksStore.getHabits().filter(habit =>
    isHabitCompletedForOccurrence(habit, tasksStore.completionLog, dayKey.value)
  ).length
})
const branchCount = computed(() => branchesStore.branches.length)
const completedMilestones = computed(
  () =>
    branchesStore.branches.reduce(
      (sum, branch) =>
        sum + branch.milestones.filter((milestone) => milestone.status === 'completed').length,
      0
    )
)
const archivedCount = computed(() => tasksStore.getArchivedTasks().length)
const yearHorizonCount = computed(
  () => tasksStore.tasks.filter((task) => task.type === 'TASK_YEAR').length
)

const primaryBadges = computed<BadgeItem[]>(() => [
  makeBadge('lvl1', 'Искра', 'Достигните 1-го уровня. Костёр начинается с искры.', Zap, userStore.level, 1, '#f59e0b'),
  makeBadge('lvl3', 'Разгон', 'Достигните 3-го уровня. Первый разгон уже позади.', Gauge, userStore.level, 3, '#fb7185'),
  makeBadge('lvl5', 'Опора', 'Достигните 5-го уровня. Привычки уже работают на тебя.', Trophy, userStore.level, 5, '#38bdf8'),
  makeBadge('lvl8', 'Корона', 'Достигните 8-го уровня. Корона не мешает закрывать задачи.', Crown, userStore.level, 8, '#fbbf24'),
  makeBadge('tasks10', 'Десятка', 'Выполните 10 задач. Две руки уже не справляются со счётом.', CheckSquare, userStore.completedTasksCount, 10, '#4caf7f'),
  makeBadge('tasks25', 'Четверть пути', 'Выполните 25 задач. Это уже не пробный заход.', Target, userStore.completedTasksCount, 25, '#22d3ee'),
  makeBadge('tasks50', 'Полсотни', 'Выполните 50 задач. Полсотни поводов сказать себе «неплохо».', Rocket, userStore.completedTasksCount, 50, '#818cf8'),
  makeBadge('tasks100', 'Сотня', 'Выполните 100 задач. У этого списка уже трёхзначная история.', Star, userStore.completedTasksCount, 100, '#eab308'),
  makeBadge('silver', 'Серебро', 'Наберите 1 000 очков лиги. Бронза может передохнуть.', Medal, userStore.leaguePoints, 1000, '#c0c0c0'),
  makeBadge('gold', 'Золото', 'Наберите 3 000 очков лиги. Золото здесь не пылится в сейфе.', Award, userStore.leaguePoints, 3000, '#ffd700'),
  makeBadge('platinum', 'Платина', 'Наберите 6 000 очков лиги. За этой отметкой начинается платиновая лига.', Gem, userStore.leaguePoints, 6000, '#e5e4e2'),
  makeBadge('today', 'Сегодня', 'Отметьте хотя бы одно выполнение сегодня. У сегодняшней клетки появится цвет.', CalendarDays, todayCount.value, 1, '#34d399'),
  makeBadge('week', 'Недельный ритм', 'Отметьте 5 выполнений за последние 7 дней. Не обязательно делать всё в понедельник.', CalendarRange, weekTotal.value, 5, '#f97316'),
  makeBadge('year', 'Год в работе', 'Отметьте первое выполнение в этом году. Первый пиксель большой картины.', Sparkles, yearTotal.value, 1, '#2dd4bf'),
  makeBadge('habit-day', 'Привычка дня', 'Отметьте выполнение одной привычки сегодня. Повторение учит лучше обещаний.', Heart, habitsDoneToday.value, 1, '#f43f5e'),
  makeBadge('habits3', 'Три привычки', 'Добавьте 3 привычки. Три небольших ритуала вместо одного грандиозного плана.', Layers, habitCount.value, 3, '#c084fc'),
  makeBadge('branch1', 'Первая ветка', 'Создайте первую ветку на доске. У идеи наконец появятся корни.', GitBranch, branchCount.value, 1, '#60a5fa'),
  makeBadge('branch3', 'Архитектор', 'Создайте 3 ветки на досках. Три направления проще различить, когда у каждого своё место.', Compass, branchCount.value, 3, '#818cf8'),
  makeBadge('stage', 'Этап пройден', 'Завершите первый этап. Цель стала на один этап ближе.', Flag, completedMilestones.value, 1, '#4ade80'),
  makeBadge('streak3', 'Серия', 'Отмечайте выполнения 3 дня подряд. Третий день превращает пару удач в серию.', Sunrise, activityStreak.value, 3, '#fb923c'),
  makeBadge('streak7', 'Марафон', 'Отмечайте выполнения 7 дней подряд. Целая неделя без кнопки «потом».', Flame, activityStreak.value, 7, '#ef4444'),
  makeBadge('archive', 'Архив в порядке', 'Перенесите одну задачу в архив. Убрать с глаз не значит выбросить.', Archive, archivedCount.value, 1, '#94a3b8'),
  makeBadge('year-horizon', 'Годовой горизонт', 'Добавьте одну задачу на год. Не всё важное укладывается в эту неделю.', Telescope, yearHorizonCount.value, 1, '#facc15'),
  makeBadge('lvl15', 'Высота взята', 'Достигните 15-го уровня. Тут уже хочется сфотографировать вид.', Mountain, userStore.level, 15, '#67e8f9'),
  makeBadge('tasks250', 'Четверть тысячи', 'Выполните 250 задач. Список уже потянет на собрание сочинений.', BookCheck, userStore.completedTasksCount, 250, '#a78bfa'),
  makeBadge('tasks500', 'Полтысячи', 'Выполните 500 задач. Каждая галочка когда-то была строчкой в списке.', ListChecks, userStore.completedTasksCount, 500, '#fbbf24'),
  makeBadge('streak14', 'Две недели', 'Отмечайте выполнения 14 дней подряд. Ритм пережил два понедельника.', CalendarCheck, activityStreak.value, 14, '#2dd4bf'),
  makeBadge('stages25', 'Знаю маршрут', 'Завершите 25 этапов. Большая цель не обязана помещаться в один шаг.', FlagTriangleRight, completedMilestones.value, 25, '#fb923c'),
  makeBadge('activeDays30', 'Месяц дел', 'Отметьте выполнение в 30 разных днях. Не подряд: выходные тоже часть плана.', CalendarHeart, activeDaysCount.value, 30, '#f472b6'),
  makeBadge('stages10', 'Десять этапов', 'Завершите 10 этапов. У большого дела теперь десять маленьких финалов.', Route, completedMilestones.value, 10, '#38bdf8'),
  makeBadge('branches10', 'Крона', 'Создайте 10 веток на досках. Теперь это уже не кустик.', ListTodo, branchCount.value, 10, '#4ade80'),
  makeBadge('league10000', 'Лига 10 000', 'Наберите 10 000 очков лиги. Счётчик освоил пятизначные числа.', ShieldCheck, userStore.leaguePoints, 10000, '#818cf8'),
  makeBadge('habits7', 'Семь привычек', 'Добавьте 7 привычек. Не нужно начинать все семь в понедельник.', Timer, habitCount.value, 7, '#facc15'),
])

const earnedBadges = computed(() => primaryBadges.value.filter(badge => badge.earned).length)

function localDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function heatCellLabel(key: string, count: number) {
  const [year, month, day] = key.split('-').map(Number)
  const label = new Date(year, month - 1, day).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
  })
  if (!count) return label
  const mod100 = count % 100
  const mod10 = count % 10
  const unit =
    mod100 >= 11 && mod100 <= 14
      ? 'выполнений'
      : mod10 === 1
        ? 'выполнение'
        : mod10 >= 2 && mod10 <= 4
          ? 'выполнения'
          : 'выполнений'
  return `${label} · ${count} ${unit}`
}

function triggerFileInput() {
  fileInput.value?.click()
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('file read failed'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image load failed'))
    image.src = src
  })
}

async function compressAvatar(file: File): Promise<string> {
  const rawDataUrl = await readFileAsDataUrl(file)
  const image = await loadImage(rawDataUrl)
  const side = Math.min(image.width, image.height)
  const sx = Math.max(0, Math.round((image.width - side) / 2))
  const sy = Math.max(0, Math.round((image.height - side) / 2))
  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_OUTPUT_SIZE
  canvas.height = AVATAR_OUTPUT_SIZE
  const context = canvas.getContext('2d')
  if (!context) return rawDataUrl
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    image,
    sx,
    sy,
    side,
    side,
    0,
    0,
    AVATAR_OUTPUT_SIZE,
    AVATAR_OUTPUT_SIZE
  )
  const preferPng = file.type === 'image/png' || file.type === 'image/webp'
  if (preferPng) return canvas.toDataURL('image/png')
  return canvas.toDataURL('image/jpeg', AVATAR_QUALITY)
}

async function persistAvatar() {
  const payload = {
    name: (form.name || userStore.profile.name || authStore.currentUser?.name || '').trim(),
    email: (form.email || userStore.profile.email || authStore.currentUser?.email || '').trim(),
    bio: form.bio.trim(),
    avatar: form.avatar,
  }
  if (!payload.name) payload.name = payload.email.split('@')[0] || 'Пользователь COF Board'
  try {
    if (authStore.isAuthenticated) {
      const result = await authStore.updateProfile(payload)
      if (!result.success) {
        formError.value = result.error || 'Не удалось сохранить фото'
        return
      }
    } else {
      userStore.updateProfile(payload)
    }
    success(form.avatar ? 'Фото профиля сохранено' : 'Фото профиля убрано')
  } catch {
    formError.value = 'Не удалось сохранить фото'
  }
}

async function handleAvatarChange(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    form.avatar = await compressAvatar(file)
    formError.value = ''
    await persistAvatar()
  } catch {
    formError.value = 'Не удалось обработать изображение'
  }
}

async function removeAvatar() {
  form.avatar = ''
  formError.value = ''
  await persistAvatar()
}

function startEditing() {
  draft.name = form.name
  draft.email = form.email
  draft.bio = form.bio
  nameError.value = ''
  formError.value = ''
  isEditing.value = true
  nextTick(() => identityRef.value?.querySelector<HTMLInputElement>('#profile-name')?.focus())
}


function cancelEditing() {
  form.name = draft.name
  form.email = draft.email
  form.bio = draft.bio
  nameError.value = ''
  formError.value = ''
  isEditing.value = false
  focusEditButton()
}

function focusEditButton() {
  nextTick(() => identityRef.value?.querySelector<HTMLButtonElement>('[data-profile-edit]')?.focus())
}

async function syncProfile() {
  if (!authStore.isAuthenticated) return
  const result = await authStore.refreshSession()
  if (!result.success) warning(result.error || 'Не удалось обновить профиль')
}

async function saveProfile() {
  if (isSaving.value) return
  nameError.value = ''
  formError.value = ''

  const payload = {
    name: form.name.trim(),
    email: form.email.trim(),
    bio: form.bio.trim(),
    avatar: form.avatar,
  }

  if (!payload.name) {
    nameError.value = 'Укажите имя'
    return
  }

  isSaving.value = true
  try {
    if (authStore.isAuthenticated) {
      const result = await authStore.updateProfile(payload)
      if (!result.success) {
        formError.value = result.error || 'Не удалось сохранить'
        return
      }
    } else {
      userStore.updateProfile(payload)
    }
    form.name = payload.name
    form.email = payload.email
    form.bio = payload.bio
    isEditing.value = false
    focusEditButton()
    success('Профиль сохранён')
  } finally {
    isSaving.value = false
  }
}

</script>

<style scoped lang="scss">
.profile {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 100%;
  max-width: 100%;
  min-width: 0;

  overflow: visible;
}

.profile-bento {
  @include ui-content-reveal;
  display: grid;

  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-areas:
    'avatar identity identity'
    'heat heat heat'
    'badges badges badges';
  gap: var(--space-3);
  width: 100%;
  flex: 0 0 auto;
  min-height: 0;
  align-items: stretch;
  align-content: start;
}

.tile {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  min-height: 0;
  height: auto;
  align-self: stretch;
  overflow: hidden;
  padding: var(--space-4);
}

.profile-widgets {
  display: contents;
}

.mobile-profile-intro {
  display: none;
}

.tile--avatar {
  grid-area: avatar;
  align-items: center;
  justify-content: center;
}

.tile--identity {
  grid-area: identity;
  padding: var(--space-3);
}

.identity-photo {
  display: flex;
  flex-direction: column;
  align-items: center;
  align-self: start;
  gap: var(--space-1);
}

.identity-data {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
}

.identity-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);

  h2 {
    margin: 0;
    font-size: var(--text-md);
  }
}

.tile--badges {
  grid-area: badges;
  justify-self: stretch;
  width: 100%;
  gap: var(--space-2);
  padding: var(--space-4);

}

.tile--heatmap {
  --heat-size: 10px;
  --heat-gap: var(--space-1);
  --heat-legend-size: 10px;
  grid-area: heat;
  align-self: start;
  gap: var(--space-2);
  width: 100%;
  justify-content: flex-start;
}

.tile-head {
  @include card-head;
  align-items: flex-start;
  gap: var(--space-2);

  h2 {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.tile-head__title {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
}

.tile-head__icon {
  @include card-head-icon;
  border: var(--ui-border);
  background: color-mix(in srgb, var(--widget-mark) 13%, var(--color-surface-1));
  color: var(--widget-mark);

  svg {
    width: var(--space-4);
    height: var(--space-4);
  }
}

.tile--heatmap {
  --widget-mark: var(--color-accent);
}

.tile--badges {
  --widget-mark: var(--color-warning);
}

.tile-head__copy {
  min-inline-size: 0;

  h2 {
    margin: 0;
    overflow: visible;
    white-space: normal;
    line-height: var(--leading-tight);
  }

  p {
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    line-height: var(--leading-normal);
  }
}

.tile-head__aside {
  @include meta-text;
  flex: 0 0 auto;
  max-width: 40%;
  overflow: hidden;
  font-weight: var(--weight-medium);
  letter-spacing: 0.02em;
  text-transform: lowercase;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.avatar-upload {
  position: relative;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  inline-size: calc(var(--space-16) + var(--space-4));
  aspect-ratio: 1;
  padding: 0;
  overflow: hidden;
  border: none;
  border-radius: calc(var(--radius-lg) - var(--space-1));
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  cursor: pointer;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.avatar-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  gap: var(--space-1);
  justify-items: center;
  background: color-mix(in srgb, var(--color-bg) 55%, transparent);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  opacity: 0;
  transition: opacity var(--transition-standard);
}

@media (hover: hover) and (pointer: fine) {
  .avatar-upload:hover .avatar-overlay {
    opacity: 1;
  }
}

.avatar-upload:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
  outline-offset: 2px;

  .avatar-overlay {
    opacity: 1;
  }
}

.profile-id {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  width: max-content;
  max-width: 100%;
  min-width: 0;
  padding: var(--space-1);
  padding-inline-start: var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
}

.profile-id__label {
  flex-shrink: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.profile-id__value {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text-primary);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
}

.profile-id__copy {
  flex: 0 0 auto;
}

.readme-form {
  display: grid;
  flex: 1;
  gap: var(--space-3);
  align-content: start;
  min-height: 0;
}

.info-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  margin: 0;
}

.info-item {
  display: grid;
  align-content: start;
  gap: var(--space-1);
  min-inline-size: 0;

  dt {
    @include meta-text;
  }

  dd {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .info-item__empty {
    color: var(--color-text-secondary);
  }
}

.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.readme-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.readme-actions {
  justify-content: flex-end;
}

.form-error {
  margin: 0;
  color: var(--color-error);
  font-size: var(--text-sm);
}

.badge-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr));
  gap: var(--space-1);
  min-inline-size: 0;
}

.badge {
  min-block-size: var(--touch-target);
  min-inline-size: 0;
  padding: var(--space-2);
  border-radius: var(--radius-md);
  text-align: start;

  &.variant-ghost {
    border: var(--ui-border);
    background: color-mix(in srgb, var(--color-text-primary) 3%, transparent);
  }

  :deep(.label) {
    justify-content: flex-start;
    inline-size: 100%;
  }

  &.variant-ghost.is-in-progress {
    border-color: color-mix(in srgb, var(--ui-border-color) 60%, transparent);
    background: transparent;
  }

  &:focus-visible {
    outline-offset: -2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &.variant-ghost:hover:not(:disabled):not([data-disabled]) {
      background: color-mix(in srgb, var(--color-text-primary) 7%, transparent);
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .badge__medal {
      transition: translate var(--transition-surface-in);
    }

    &:focus-visible .badge__medal {
      translate: 0 calc(-1 * var(--space-1) / 2);
    }

    @media (hover: hover) and (pointer: fine) {
      &:hover .badge__medal {
        translate: 0 calc(-1 * var(--space-1) / 2);
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    &:active:not(:disabled):not([data-disabled]):not([data-loading]) {
      transform: none;
    }
  }
}

.badge__medal {
  position: relative;
  display: grid;
  flex: 0 0 auto;
  place-items: center;
}

.badge__earned {
  position: absolute;
  inset-inline-end: calc(-1 * var(--space-1));
  inset-block-end: 0;
  display: grid;
  place-items: center;
  inline-size: var(--space-4);
  block-size: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-1);
  color: var(--color-success);
}

.badge__icon {
  display: grid;
  place-items: center;
  flex: 0 0 var(--space-7);
  inline-size: var(--space-7);
  block-size: var(--space-7);
  border-radius: var(--radius-xs);
  color: var(--color-text-secondary);
  background: var(--color-surface-2);

  .is-in-progress & {
    background: color-mix(in srgb, var(--color-text-secondary) 5%, transparent);
    color: var(--color-text-muted);
  }

  .is-earned & {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--badge-color) 20%, var(--color-surface-2));
  }
}

.badge__copy {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
  line-height: var(--leading-tight);

  strong {
    @include text-ellipsis;
    color: var(--color-text-primary);
    font-size: var(--text-xs);
  }

  .badge__status {
    justify-self: start;
    font-weight: var(--weight-medium);
    font-variant-numeric: tabular-nums;
  }
}

.achievement-card {
  display: grid;
  gap: var(--space-3);
}

.achievement-card__text {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.achievement-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

.achievement-card__track {
  block-size: var(--space-1);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: var(--color-surface-2);

  i {
    display: block;
    block-size: 100%;
    border-radius: inherit;
    background: var(--color-accent);
    transform-origin: left center;

    @media (prefers-reduced-motion: no-preference) {
      animation: achievement-fill var(--transition-surface-in) both;
    }
  }
}

@keyframes achievement-fill {
  from { scale: 0 1; }
  to { scale: 1 1; }
}

.heatmap-shell {
  display: flex;
  flex: 0 0 auto;
  justify-content: flex-start;
  inline-size: 100%;
  min-inline-size: 0;
  overflow: hidden;
}

.heatmap {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(7, var(--heat-size));
  grid-auto-columns: var(--heat-size);
  gap: var(--heat-gap);
  width: max-content;
  max-width: 100%;
  height: max-content;
  min-width: 0;
  min-height: 0;
}

.heat-cell {
  width: var(--heat-size);
  height: var(--heat-size);
  box-sizing: border-box;
  border-radius: max(2px, calc(var(--heat-size) * 0.2));
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.heatmap-legend i {
  width: var(--heat-legend-size);
  height: var(--heat-legend-size);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.heat-cell[data-level='1'],
.heatmap-legend i[data-level='1'] {
  background: color-mix(in srgb, var(--color-accent) 25%, var(--color-surface-2));
}

.heat-cell[data-level='2'],
.heatmap-legend i[data-level='2'] {
  background: color-mix(in srgb, var(--color-accent) 45%, var(--color-surface-2));
}

.heat-cell[data-level='3'],
.heatmap-legend i[data-level='3'] {
  background: color-mix(in srgb, var(--color-accent) 68%, var(--color-surface-2));
}

.heat-cell[data-level='4'],
.heatmap-legend i[data-level='4'] {
  background: var(--color-accent);
}

.heatmap-legend {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-1);
  flex: 0 0 auto;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.desktop-profile-name {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-xl);
  line-height: var(--leading-tight);
  overflow-wrap: anywhere;
}

.heatmap-layout {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  max-inline-size: 100%;
}

.heatmap-months {
  display: none;
}

@include desktop {
  .profile-bento {
    grid-template-columns: minmax(10rem, 0.9fr) repeat(3, minmax(0, 1fr));
    grid-template-areas:
      'avatar identity identity identity'
      'heat heat heat heat'
      'badges badges badges badges';
  }

  .tile--avatar {
    justify-content: flex-start;
    padding: var(--space-2);
  }

  .identity-photo {
    align-self: stretch;
  }

  .avatar-upload {
    inline-size: min(100%, 10rem);
    aspect-ratio: 1;
    border-radius: var(--radius-md);

    img {
      position: absolute;
      inset: 0;
    }
  }

  .tile--identity {
    padding-inline: var(--space-4);
  }

  .info-item dd {
    max-inline-size: 65ch;
  }

  .badge-grid {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 7.25rem), 1fr));
    gap: var(--space-2);
  }

  .badge {
    display: inline-flex;
    padding: var(--space-3) var(--space-2);

    :deep(.label) {
      flex-direction: column;
      justify-content: center;
      gap: var(--space-2);
      text-align: center;
    }
  }

  .badge__icon {
    inline-size: var(--space-11);
    block-size: var(--space-11);
    border: var(--ui-border);
    border-radius: var(--radius-full);

    .is-earned & {
      border-color: color-mix(in srgb, var(--badge-color) 45%, var(--ui-border-color));
      background: color-mix(in srgb, var(--badge-color) 25%, var(--color-surface-2));
    }
  }

  .badge__copy {
    align-content: center;
    justify-items: center;
    max-inline-size: 100%;

    strong {
      @include text-ellipsis;
      max-inline-size: 100%;
      text-align: center;
    }

    .badge__status { justify-self: center; }
  }

  .heatmap-months {
    display: grid;
    grid-template-columns: repeat(var(--heat-cols), var(--heat-size));
    gap: var(--heat-gap);
    color: var(--color-text-secondary);
    font-size: var(--text-2xs);
    line-height: 1;
    white-space: nowrap;

    span {
      grid-row: 1;
    }
  }

}

@include tablet {
  .profile-bento {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-areas:
      'avatar identity'
      'heat heat'
      'badges badges';
  }
}

@include mobile {
  .profile-bento {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'avatar'
      'identity'
      'widgets';
    gap: var(--space-3);
    min-inline-size: 0;
  }

  .tile--avatar,
  .tile--identity:not(.is-editing) {
    padding: 0;
    border: 0;
    background: transparent;
    backdrop-filter: none;
  }

  .tile--avatar {
    gap: var(--space-2);
    padding-block-start: var(--space-4);
  }

  .identity-photo {
    align-self: center;
    max-inline-size: 100%;
  }

  .avatar-upload {
    inline-size: calc(var(--space-16) + var(--space-6));
    border-radius: var(--radius-full);
  }

  .mobile-profile-intro {
    display: grid;
    justify-items: center;
    gap: var(--space-1);
    inline-size: min(100%, 30rem);
    min-inline-size: 0;
    padding-inline: var(--space-3);
    text-align: center;
    overflow-wrap: anywhere;

    h1 {
      margin: 0;
      color: var(--color-text-primary);
      font-size: var(--text-xl);
      line-height: var(--leading-tight);
    }

    p {
      margin: 0;
      color: var(--color-text-secondary);
      font-size: var(--text-sm);
      line-height: var(--leading-normal);
    }

    .mobile-profile-intro__bio {
      margin-block-start: var(--space-1);
      white-space: pre-wrap;
    }
  }

  .tile--identity:not(.is-editing) {
    .identity-heading {
      justify-content: stretch;
    }

    [data-profile-edit] {
      inline-size: 100%;
      min-block-size: var(--touch-target);
    }

    .identity-heading h2,
    .desktop-profile-name,
    .info-grid {
      display: none;
    }

    .form-error {
      text-align: center;
    }
  }

  .tile--identity.is-editing {
    padding: var(--space-3);
  }

  .profile-widgets {
    @include ui-matte-surface;
    grid-area: widgets;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-inline-size: 0;
    margin-block-start: 0;
    padding: var(--space-4) var(--space-3);
    border: var(--ui-border);
    border-radius: var(--radius-xl);

    > .tile {
      inline-size: 100%;
      padding: 0;
      border: 0;
      background: transparent;
      backdrop-filter: none;
    }

    > .tile + .tile {
      padding-block-start: var(--space-3);
      border-block-start: var(--ui-border);
      border-radius: 0;
    }
  }

  .tile-head {
    flex-wrap: wrap;
  }

  .tile-head__title {
    flex: 1 1 100%;
  }

  .tile-head__aside {
    max-inline-size: 100%;
    margin-inline-start: auto;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .badge-grid {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
    gap: var(--space-2);
  }

  .badge {
    inline-size: 100%;
    min-block-size: calc(var(--touch-target) + var(--space-8));
    padding: var(--space-3) var(--space-2);

    :deep(.label) {
      flex-direction: column;
      justify-content: center;
      gap: var(--space-2);
      white-space: normal;
      text-align: center;
    }
  }

  .badge__copy {
    justify-items: center;
    max-inline-size: 100%;

    strong {
      max-inline-size: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
      text-align: center;
    }

    .badge__status {
      justify-self: center;
    }
  }

  .heatmap-legend {
    justify-content: center;
    flex-wrap: wrap;
  }

  .pair {
    grid-template-columns: minmax(0, 1fr);
  }

  .readme-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
