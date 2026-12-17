<template>
  <section class="profile" :class="{ 'is-entered': entered }" aria-label="Профиль">
    <div class="profile-bento">
      <article class="tile tile--avatar" style="--enter-i: 0">
        <button
          class="avatar-upload"
          type="button"
          aria-label="Сменить фото профиля"
          @click="triggerFileInput"
        >
          <img v-if="form.avatar" :src="form.avatar" alt="" />
          <UserCircle2 v-else :size="72" />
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
        <AppButton
          v-if="form.avatar"
          type="button"
          variant="link"
          class="avatar-remove"
          @click="removeAvatar"
        >
          Убрать фото
        </AppButton>
        <div v-if="profileUserCode" class="profile-id">
          <span class="profile-id__label">ID</span>
          <code class="profile-id__value" :title="profileUserCodeRaw">{{ profileUserCode }}</code>
          <button
            type="button"
            class="profile-id__copy"
            aria-label="Скопировать ID"
            @click="copyProfileId"
          >
            <Copy :size="14" aria-hidden="true" />
          </button>
        </div>
      </article>

      <article class="tile tile--readme" style="--enter-i: 1">
        <div class="readme-body">
          <template v-if="!isEditing">
            <div class="info-grid">
              <div class="info-item">
                <span>Имя</span>
                <strong>{{ displayName }}</strong>
              </div>
              <div class="info-item">
                <span>Email</span>
                <strong>{{ displayEmail }}</strong>
              </div>
            </div>

            <div class="info-item info-item--bio">
              <span>О себе</span>
              <p>{{ displayBio }}</p>
            </div>
          </template>

          <form v-else id="profile-form" class="readme-form" @submit.prevent="saveProfile">
            
            <button type="submit" hidden></button>
            <div class="pair">
              <AppFormField
                hide-label
                label="Имя"
                for-id="profile-name"
                :required="true"
                :error="nameError || undefined"
              >
                <AppInput
                  id="profile-name"
                  placeholder="Имя"
                  v-model="form.name"
                  size="lg"
                  type="text"
                  maxlength="40"
                  autocomplete="name"
                  :invalid="Boolean(nameError)"
                />
              </AppFormField>
              <AppFormField hide-label label="Email" for-id="profile-email">
                <AppInput
                  id="profile-email"
                  placeholder="Электронная почта"
                  v-model="form.email"
                  size="lg"
                  type="email"
                  autocomplete="email"
                />
              </AppFormField>
            </div>

            <AppFormField hide-label label="О себе" for-id="profile-bio">
              <AppInput
                id="profile-bio"
                v-model="form.bio"
                size="lg"
                multiline
                :rows="4"
                maxlength="240"
                placeholder="Коротко о себе"
              />
            </AppFormField>

            <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
          </form>

          <div class="readme-actions">
            <div class="readme-actions__left">
              <template v-if="!isEditing">
                <AppButton size="lg" type="button" variant="secondary" @click="startEditing">
                  <Pencil :size="16" />
                  Изменить
                </AppButton>
              </template>
              <template v-else>
                <AppButton
                  size="lg"
                  type="button"
                  variant="primary"
                  :loading="isSaving"
                  @click="saveProfile"
                >
                  Сохранить
                </AppButton>
                <AppButton size="lg" type="button" variant="ghost" @click="cancelEditing">
                  Отмена
                </AppButton>
              </template>
            </div>
            <div class="readme-actions__right">
              <AppButton type="button" variant="secondary" @click="logout">
                <LogOut :size="16" />
                Выйти
              </AppButton>
              <AppButton type="button" variant="danger" @click="deleteAccount">
                <Trash2 :size="16" />
                Удалить
              </AppButton>
            </div>
          </div>
        </div>
      </article>

      
      <article class="tile tile--badges" style="--enter-i: 2">
        <header class="tile-head">
          <div class="tile-head__title">
            <span class="tile-head__icon" aria-hidden="true"><Award :size="16" /></span>
            <h2>Достижения</h2>
          </div>
        </header>
        <div class="badge-grid">
          <button
            v-for="badge in primaryBadges"
            :key="badge.id"
            type="button"
            class="badge"
            :class="{ locked: !badge.earned }"
            :style="{ '--badge-color': badge.color }"
            :aria-label="badge.title"
            @click="openAchievement(badge)"
          >
            <component :is="badge.icon" class="badge__icon" aria-hidden="true" />
          </button>
        </div>
      </article>

      <article class="tile tile--heatmap" style="--enter-i: 3">
        <header class="tile-head">
          <div class="tile-head__title">
            <span class="tile-head__icon" aria-hidden="true"><CalendarDays :size="16" /></span>
            <h2>{{ yearTotal }} выполнений за год</h2>
          </div>
          <span class="tile-head__aside">{{ heatmapAside }}</span>
        </header>
        <div ref="heatmapShellRef" class="heatmap-shell">
          <div
            class="heatmap"
            role="img"
            :aria-label="heatmapAriaLabel"
            :style="heatmapStyle"
          >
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
        <div class="heatmap-legend">
          <span>Меньше</span>
          <i data-level="0" />
          <i data-level="1" />
          <i data-level="2" />
          <i data-level="3" />
          <i data-level="4" />
          <span>Больше</span>
        </div>
      </article>

      
      <article class="tile tile--activity" style="--enter-i: 4">
        <header class="tile-head">
          <div class="tile-head__title">
            <span class="tile-head__icon" aria-hidden="true"><Flame :size="16" /></span>
            <h2>Активность</h2>
          </div>
        </header>

        <div class="stat-rows">
          <div class="stat-row">
            <span>Сегодня</span>
            <strong>{{ todayCount }}</strong>
          </div>
          <div class="stat-row">
            <span>За неделю</span>
            <strong>{{ weekTotal }}</strong>
          </div>
          <div class="stat-row">
            <span>Всего</span>
            <strong>{{ userStore.completedTasksCount }}</strong>
          </div>
        </div>

        <div class="tile-foot">
          <span><CheckSquare :size="14" /> {{ activeTasks }} активных</span>
        </div>
      </article>

      <article class="tile tile--access" style="--enter-i: 5">
        <header class="tile-head">
          <div class="tile-head__title">
            <span class="tile-head__icon" aria-hidden="true"><ShieldCheck :size="16" /></span>
            <h2>Доступ</h2>
          </div>
          <button
            v-if="accessStore.isDemo"
            type="button"
            class="demo-exit"
            @click="exitDemoToRegister"
          >
            Демо
          </button>
          <span v-else class="tile-head__aside">{{ accessTitle }}</span>
        </header>

        <div class="stat-rows">
          <div class="stat-row">
            <span>Режим</span>
            <strong :class="{ 'is-demo': accessStore.isDemo }">{{ accessTitle }}</strong>
          </div>
          <div v-if="expiresLabel" class="stat-row">
            <span>Истекает</span>
            <strong>{{ expiresLabel }}</strong>
          </div>
          <div v-if="providerLabel" class="stat-row">
            <span>Вход</span>
            <strong>{{ providerLabel }}</strong>
          </div>
          <div v-if="createdLabel" class="stat-row">
            <span>Создан</span>
            <strong>{{ createdLabel }}</strong>
          </div>
        </div>

        <p class="tile-note">{{ accessNote }}</p>
        <AppButton
          v-if="accessStore.isDemo"
          type="button"
          variant="danger"
          class="demo-exit-cta"
          @click="exitDemoToRegister"
        >
          Завершить демо
        </AppButton>
      </article>

      <article class="tile tile--account" style="--enter-i: 6">
        <header class="tile-head">
          <div class="tile-head__title">
            <span class="tile-head__icon" aria-hidden="true"><UserCircle2 :size="16" /></span>
            <h2>Профиль</h2>
          </div>
          <span class="tile-head__aside">ур. {{ userStore.level }}</span>
        </header>

        <div class="stat-rows">
          <div class="stat-row">
            <span>Уровень</span>
            <strong>{{ userStore.level }}</strong>
          </div>
          <div class="stat-row">
            <span>Лига</span>
            <strong>{{ userStore.league }}</strong>
          </div>
          <div class="stat-row">
            <span>Очки лиги</span>
            <strong>{{ Math.round(userStore.leaguePoints) }}</strong>
          </div>
          <div class="stat-row">
            <span>До след. ур.</span>
            <strong>{{ userStore.currentProgress }}/{{ userStore.tasksForNextLevel }}</strong>
          </div>
        </div>

        <div class="level-bar" aria-hidden="true">
          <i :style="{ width: `${Math.min(100, levelPercent)}%` }" />
        </div>
      </article>
    </div>

    <AppModal
      v-if="selectedAchievement"
      :title="selectedAchievement.title"
      size="sm"
      close-on-backdrop
      @close="selectedAchievement = null"
    >
      <div
        class="achievement-card"
        :style="{ '--badge-color': selectedAchievement.color }"
      >
        <div
          class="achievement-card__icon"
          :class="{ locked: !selectedAchievement.earned }"
          :style="{ '--badge-color': selectedAchievement.color }"
        >
          <component :is="selectedAchievement.icon" :size="36" aria-hidden="true" />
        </div>
        <p class="achievement-card__text">{{ selectedAchievement.description }}</p>
        <div class="achievement-card__progress">
          <div class="achievement-card__meta">
            <span>{{ selectedAchievement.earned ? 'Получено' : 'Прогресс' }}</span>
            <strong>{{ selectedAchievement.current }}/{{ selectedAchievement.target }}</strong>
          </div>
          <div
            class="achievement-card__track"
            role="progressbar"
            :aria-valuenow="selectedAchievement.percent"
            aria-valuemin="0"
            aria-valuemax="100"
          >
            <i :style="{ width: `${selectedAchievement.percent}%` }" />
          </div>
          <p class="achievement-card__remain">{{ selectedAchievement.remainText }}</p>
        </div>
      </div>
    </AppModal>
  </section>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
import Award from 'lucide-vue-next/dist/esm/icons/award.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import Camera from 'lucide-vue-next/dist/esm/icons/camera.js'
import CheckSquare from 'lucide-vue-next/dist/esm/icons/square-check-big.js'
import Compass from 'lucide-vue-next/dist/esm/icons/compass.js'
import Copy from 'lucide-vue-next/dist/esm/icons/copy.js'
import Crown from 'lucide-vue-next/dist/esm/icons/crown.js'
import Flag from 'lucide-vue-next/dist/esm/icons/flag.js'
import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
import GitBranch from 'lucide-vue-next/dist/esm/icons/git-branch.js'
import Heart from 'lucide-vue-next/dist/esm/icons/heart.js'
import Layers from 'lucide-vue-next/dist/esm/icons/layers.js'
import LogOut from 'lucide-vue-next/dist/esm/icons/log-out.js'
import Medal from 'lucide-vue-next/dist/esm/icons/medal.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Rocket from 'lucide-vue-next/dist/esm/icons/rocket.js'
import ShieldCheck from 'lucide-vue-next/dist/esm/icons/shield-check.js'
import Sparkles from 'lucide-vue-next/dist/esm/icons/sparkles.js'
import Star from 'lucide-vue-next/dist/esm/icons/star.js'
import Sunrise from 'lucide-vue-next/dist/esm/icons/sunrise.js'
import Target from 'lucide-vue-next/dist/esm/icons/target.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Trophy from 'lucide-vue-next/dist/esm/icons/trophy.js'
import UserCircle2 from 'lucide-vue-next/dist/esm/icons/circle-user-round.js'
import Zap from 'lucide-vue-next/dist/esm/icons/zap.js'
import { getLocalDateKey, mergeActivityCounts } from '~/utils/analyticsMath'
import { upgradeAvatarUrl } from '~/utils/avatarUrl'

const MAX_AVATAR_DIMENSION = 250
const AVATAR_QUALITY = 0.92
const AVATAR_OUTPUT_SIZE = MAX_AVATAR_DIMENSION

const accessStore = useAccessStore()
const authStore = useAuthStore()
const tasksStore = useTasksStore()
const userStore = useUserStore()
const branchesStore = useBranchesStore()
const { confirm } = useConfirm()
const { success, warning, info } = useNotification()
const router = useRouter()

async function exitDemoToRegister() {
  const ok = await confirm(
    'Завершить демо-режим и перейти к регистрации? Локальные демо-данные будут сброшены.'
  )
  if (!ok) return
  accessStore.leaveDemo()
  sessionStorage.setItem('cof-workspace-fresh', '1')
  sessionStorage.setItem('cof-exit-demo', '1')
  window.location.assign('/register')
}

const fileInput = ref<HTMLInputElement | null>(null)
const entered = ref(false)
const isSaving = ref(false)
const isEditing = ref(false)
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
  const height = el.clientHeight
  if (width <= 0 || height <= 0) return

  let cols = yearWeeks.value
  while (
    cols > 1 &&
    (width - (cols - 1) * HEAT_GAP_PX) / cols < HEAT_MIN_PX
  ) {
    cols -= 1
  }

  
  let size = Math.min(
    (width - (cols - 1) * HEAT_GAP_PX) / cols,
    (height - 6 * HEAT_GAP_PX) / 7
  )
  size = Math.max(HEAT_MIN_PX, size)

  const maxCols = Math.max(
    1,
    Math.floor((width + HEAT_GAP_PX) / (size + HEAT_GAP_PX))
  )
  cols = Math.min(yearWeeks.value, maxCols)
  size = Math.max(
    HEAT_MIN_PX,
    Math.min(
      (width - (cols - 1) * HEAT_GAP_PX) / cols,
      (height - 6 * HEAT_GAP_PX) / 7
    )
  )

  fitHeatCols.value = cols
  heatSizePx.value = Math.floor(size * 100) / 100
}

const heatmapStyle = computed(() => ({
  '--heat-size': `${heatSizePx.value}px`,
  '--heat-gap': `${HEAT_GAP_PX}px`,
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

  requestAnimationFrame(() => {
    entered.value = true
  })
})

onUnmounted(() => {
  heatResizeObserver?.disconnect()
  heatResizeObserver = null
})

const displayName = computed(() => form.name.trim() || userStore.displayName || 'Без имени')
const displayEmail = computed(() => form.email.trim() || authStore.currentUser?.email || 'Не указан')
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
const displayBio = computed(
  () => form.bio.trim() || 'Пока без описания — добавьте пару строк о себе.'
)

type BadgeItem = {
  id: string
  title: string
  description: string
  icon: Component
  earned: boolean
  current: number
  target: number
  percent: number
  remainText: string
  color: string
}

function stepsLeft(remain: number) {
  if (remain <= 0) return 'Уже получено.'
  const mod100 = remain % 100
  const mod10 = remain % 10
  if (mod100 >= 11 && mod100 <= 14) return `До цели осталось ${remain} шагов.`
  if (mod10 === 1) return `До цели остался ${remain} шаг.`
  if (mod10 >= 2 && mod10 <= 4) return `До цели осталось ${remain} шага.`
  return `До цели осталось ${remain} шагов.`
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
    remainText: stepsLeft(Math.max(0, safeTarget - clamped)),
    color,
  }
}

const selectedAchievement = ref<BadgeItem | null>(null)

function openAchievement(badge: BadgeItem) {
  selectedAchievement.value = badge
}

const levelPercent = computed(() =>
  Math.max(0, Math.min(100, userStore.levelProgressPercent || 0))
)

const accessTitle = computed(() => {
  if (accessStore.isDemo) return 'Демо'
  if (accessStore.hasSubscription || authStore.subscription.active) return 'Подписка'
  return 'Гость'
})

const accessNote = computed(() => {
  if (accessStore.isDemo) return 'Данные могут не сохраниться после сессии.'
  if (accessStore.hasSubscription || authStore.subscription.active) {
    return 'Полный доступ к разделам приложения.'
  }
  return 'Оформите доступ, чтобы сохранять прогресс.'
})

const expiresLabel = computed(() => {
  const expiresAt = authStore.subscription.expiresAt || accessStore.expiresAt
  return expiresAt ? formatDate(expiresAt) : ''
})

const providerLabel = computed(() => {
  const provider = authStore.currentUser?.provider
  if (provider === 'google') return 'Google'
  if (provider === 'yandex') return 'Яндекс'
  if (provider === 'local') return 'Email'
  return ''
})

const createdLabel = computed(() => {
  if (!authStore.currentUser?.createdAt) return ''
  return formatDate(authStore.currentUser.createdAt)
})

const activeTasks = computed(
  () => tasksStore.tasks.filter((task) => !task.done).length
)

const currentYear = computed(() => new Date().getFullYear())

const historyMap = computed(() =>
  mergeActivityCounts({
    history: tasksStore.completedTasksHistory || [],
    log: tasksStore.completionLog || [],
    tasks: tasksStore.tasks || [],
  })
)

const yearCells = computed(() => {
  const year = currentYear.value
  const start = new Date(year, 0, 1)
  const startOffset = start.getDay()
  const cells: { level: number; title: string }[] = []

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
  return tasksStore.getHabits().filter((habit) => {
    if (!habit.lastCompletedAt) return false
    return getLocalDateKey(new Date(habit.lastCompletedAt)) === dayKey.value
  }).length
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
  makeBadge('lvl1', 'Искра', 'Откройте первый уровень. С него начинается любая длинная работа.', Zap, userStore.level, 1, '#f59e0b'),
  makeBadge('lvl3', 'Разгон', 'Дойдите до третьего уровня и закрепите ритм.', Flame, userStore.level, 3, '#fb7185'),
  makeBadge('lvl5', 'Опора', 'Пятый уровень. Система уже держит дисциплину.', Trophy, userStore.level, 5, '#38bdf8'),
  makeBadge('lvl8', 'Корона', 'Восьмой уровень — редкий рубеж устойчивой работы.', Crown, userStore.level, 8, '#fbbf24'),
  makeBadge('tasks10', 'Десятка', 'Закройте 10 задач, чтобы почувствовать ход работы.', CheckSquare, userStore.completedTasksCount, 10, '#4caf7f'),
  makeBadge('tasks25', 'Четверть пути', '25 выполненных задач — это уже не случайность.', Target, userStore.completedTasksCount, 25, '#22d3ee'),
  makeBadge('tasks50', 'Полсотни', '50 задач. Делать становится привычкой.', Rocket, userStore.completedTasksCount, 50, '#818cf8'),
  makeBadge('tasks100', 'Сотня', '100 закрытых задач. Это уже характер.', Star, userStore.completedTasksCount, 100, '#eab308'),
  makeBadge('silver', 'Серебро', 'Наберите 1000 очков лиги, чтобы выйти из бронзы.', Medal, userStore.leaguePoints, 1000, '#c0c0c0'),
  makeBadge('gold', 'Золото', '3000 очков лиги открывают золотой ранг.', Award, userStore.leaguePoints, 3000, '#ffd700'),
  makeBadge('platinum', 'Платина', '6000 очков лиги — верхняя лига приложения.', Trophy, userStore.leaguePoints, 6000, '#e5e4e2'),
  makeBadge('today', 'Сегодня', 'Закройте хотя бы одну задачу сегодня.', CalendarDays, todayCount.value, 1, '#34d399'),
  makeBadge('week', 'Недельный ритм', 'Пять выполнений за неделю держат форму.', Flame, weekTotal.value, 5, '#f97316'),
  makeBadge('year', 'Год в работе', 'Любая активность в этом году уже считается.', Sparkles, yearTotal.value, 1, '#2dd4bf'),
  makeBadge('habit-day', 'Привычка дня', 'Отметьте привычку хотя бы раз сегодня.', Heart, habitsDoneToday.value, 1, '#f43f5e'),
  makeBadge('habits3', 'Три привычки', 'Держите три активные привычки.', Layers, habitCount.value, 3, '#c084fc'),
  makeBadge('branch1', 'Первая ветка', 'Создайте первую ветку на доске.', GitBranch, branchCount.value, 1, '#60a5fa'),
  makeBadge('branch3', 'Архитектор', 'Соберите три ветки направления.', Compass, branchCount.value, 3, '#818cf8'),
  makeBadge('stage', 'Этап пройден', 'Закройте хотя бы один этап.', Flag, completedMilestones.value, 1, '#4ade80'),
  makeBadge('streak3', 'Серия', 'Три дня подряд с выполнениями.', Sunrise, activityStreak.value, 3, '#fb923c'),
  makeBadge('streak7', 'Марафон', 'Семь дней подряд с выполнениями.', Flame, activityStreak.value, 7, '#ef4444'),
  makeBadge('archive', 'Архив в порядке', 'Отправьте задачу в архив, не удаляя её.', Archive, archivedCount.value, 1, '#94a3b8'),
  makeBadge('year-horizon', 'Годовой горизонт', 'Поставьте хотя бы одну задачу на год.', Star, yearHorizonCount.value, 1, '#facc15'),
])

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

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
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
}

function cancelEditing() {
  form.name = draft.name
  form.email = draft.email
  form.bio = draft.bio
  nameError.value = ''
  formError.value = ''
  isEditing.value = false
}

async function syncProfile() {
  if (!authStore.isAuthenticated) return
  const result = await authStore.refreshSession()
  if (!result.success) warning(result.error || 'Не удалось обновить профиль')
}

async function saveProfile() {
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
    success('Профиль сохранён')
  } finally {
    isSaving.value = false
  }
}

async function logout() {
  await authStore.logout()
  info('Вы вышли из аккаунта')
  await router.push('/auth')
}

async function deleteAccount() {
  if (!authStore.isAuthenticated) {
    const ok = await confirm('Очистить локальный профиль?', { confirmLabel: 'Очистить' })
    if (!ok) return
    userStore.resetProfile()
    info('Локальный профиль очищен')
    return
  }

  const ok = await confirm('Удалить аккаунт безвозвратно?')
  if (!ok) return

  const result = await authStore.deleteAccount()
  if (!result.success) {
    formError.value = result.error || 'Не удалось удалить аккаунт'
    return
  }

  info('Аккаунт удалён')
  await router.push('/auth')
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
  display: grid;
  
  grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr);
  grid-template-areas:
    'avatar readme readme'
    'badges heat   heat'
    'activity access account';
  gap: var(--space-3);
  width: 100%;
  flex: 0 0 auto;
  min-height: 0;
  align-items: stretch;
  align-content: start;
}

.tile {
  @include surface-panel;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  min-height: 0;
  height: auto;
  align-self: stretch;
  overflow: hidden;
  padding: var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  opacity: 0;
  transform: translateY(10px);
}

.profile.is-entered .tile {
  animation: profile-panel-in 380ms ease-out both;
  animation-delay: calc(var(--enter-i, 0) * 50ms);
}

@keyframes profile-panel-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tile {
    opacity: 1;
    transform: none;
  }

  .profile.is-entered .tile {
    animation: none;
  }
}

.tile--avatar {
  grid-area: avatar;
  align-items: center;
  justify-content: center;
  justify-self: start;
  align-self: stretch;
  width: max-content;
  max-width: 100%;
  gap: var(--space-2);
  padding: var(--space-4);
}

.tile--readme {
  grid-area: readme;
  width: 100%;
  min-height: 0;
}

.tile--badges {
  grid-area: badges;
  justify-self: stretch;
  width: 100%;
  gap: var(--space-2);
  padding: var(--space-4);

  .badge-grid {
    margin-top: auto;
    margin-bottom: auto;
  }
}

.tile--heatmap {
  --heat-size: 10px;
  --heat-gap: var(--space-1);
  --heat-legend-size: 10px;
  grid-area: heat;
  gap: var(--space-3);
  width: 100%;
  justify-content: flex-start;

  .tile-head h2 {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .heatmap-legend {
    margin-top: auto;
  }
}

.tile--activity {
  grid-area: activity;
  width: 100%;
}

.tile--access {
  grid-area: access;
  width: 100%;
}

.tile--account {
  grid-area: account;
  width: 100%;
}

.tile-head {
  @include card-head;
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
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.tile-head__icon {
  @include card-head-icon;
  width: var(--space-7);
  height: var(--space-7);

  svg {
    width: var(--space-4);
    height: var(--space-4);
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

.stat-rows {
  display: flex;
  flex-direction: column;
  flex: 0 1 auto;
  min-height: 0;
  gap: 0;
}

.stat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex: 0 0 auto;
  min-height: var(--space-8);
  padding-block: var(--space-1);
  border-bottom: var(--ui-border);

  &:last-child {
    border-bottom: none;
  }

  span {
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    line-height: var(--leading-tight);
  }

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    text-align: right;
    overflow-wrap: break-word;
  }
}

.tile-foot {
  @include meta-text;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3) var(--space-4);
  flex: 0 0 auto;
  margin-top: auto;
  padding-top: var(--space-3);
  border-top: var(--ui-border);

  span {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
}

.tile-note {
  @include meta-text;
  flex: 0 0 auto;
  margin-top: auto;
  padding-top: var(--space-3);
  border-top: var(--ui-border);
}

.demo-exit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--space-7);
  padding-inline: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--color-error) 45%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-error) 16%, transparent);
  color: var(--color-error);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  cursor: pointer;
  transition: background var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-error) 24%, transparent);
    }
  }
}

.stat-row strong.is-demo {
  color: var(--color-error);
}

.demo-exit-cta {
  margin-top: auto;
  width: 100%;
}

.level-bar {
  width: 100%;
  height: 6px;
  flex: 0 0 auto;
  margin-top: auto;
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);

  i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--color-text-primary);
  }
}

.avatar-upload {
  position: relative;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 250px;
  max-width: 100%;
  aspect-ratio: 1;
  padding: 0;
  overflow: hidden;
  border: none;
  border-radius: calc(var(--radius-lg) - 4px);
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

.avatar-remove {
  flex-shrink: 0;
  width: 100%;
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
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: var(--space-7);
  height: var(--space-7);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 1px;
  }
}

.readme-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 1;
  min-height: 0;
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
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
}

.info-item {
  display: grid;
  gap: var(--space-2);
  min-width: 0;

  span {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-weight: var(--weight-medium);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  strong {
    color: var(--color-text-primary);
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    overflow-wrap: break-word;
  }

  p {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-md);
    line-height: var(--leading-normal);
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }

  &--bio {
    p {
      color: var(--color-text-secondary);
    }
  }
}

.pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-3);
}

.readme-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  flex: 0 0 auto;
  margin-top: auto;
}

.readme-actions__left,
.readme-actions__right {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.readme-actions__right {
  margin-inline-start: auto;
}

.form-error {
  margin: 0;
  color: var(--color-error);
  font-size: var(--text-sm);
}

.badge-grid {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  grid-auto-rows: minmax(var(--touch-target), auto);
  place-items: center;
  gap: var(--space-2);
  min-height: 0;
  overflow: visible;
}

.badge,
.achievement-card__icon {
  --badge-color: var(--color-accent);
  position: relative;
  display: grid;
  place-items: center;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--badge-color) 42%, var(--ui-border-color));
  background: color-mix(in srgb, var(--badge-color) 18%, var(--glass-surface));
  color: var(--badge-color);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--badge-color) 10%, transparent);
}

.badge {
  box-sizing: border-box;
  width: 100%;
  max-width: 52px;
  aspect-ratio: 1 / 1;
  margin: 0;
  padding: 0;
  border-radius: var(--radius-full);
  cursor: pointer;

  &.locked {
    opacity: 0.38;
    filter: grayscale(0.7);
    color: var(--color-text-muted);
    border-color: var(--ui-border-color);
    background: var(--color-surface-2);
    box-shadow: none;
  }
}

.badge__icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

.achievement-card {
  display: grid;
  justify-items: center;
  gap: var(--space-4);
  text-align: center;
}

.achievement-card__icon {
  width: var(--space-16);
  height: var(--space-16);
  border-radius: var(--radius-full);

  &.locked {
    opacity: 0.45;
    filter: grayscale(0.5);
    color: var(--color-text-muted);
  }
}

.achievement-card__track i {
  background: var(--badge-color, var(--color-accent));
}

.achievement-card__text {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.achievement-card__progress {
  display: grid;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
}

.achievement-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.achievement-card__track {
  height: var(--space-2);
  overflow: hidden;
  border-radius: var(--radius-full);
  background: var(--color-surface-2);

  i {
    display: block;
    height: 100%;
    background: var(--color-accent);
  }
}

.achievement-card__remain {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.heatmap-shell {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-width: 0;
  min-height: 0;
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
  max-height: 100%;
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
  background: color-mix(in srgb, var(--color-text-primary) 22%, transparent);
}

.heat-cell[data-level='2'],
.heatmap-legend i[data-level='2'] {
  background: color-mix(in srgb, var(--color-text-primary) 40%, transparent);
}

.heat-cell[data-level='3'],
.heatmap-legend i[data-level='3'] {
  background: color-mix(in srgb, var(--color-text-primary) 62%, transparent);
}

.heat-cell[data-level='4'],
.heatmap-legend i[data-level='4'] {
  background: var(--color-text-primary);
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

@include tablet {
  .profile-bento {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas:
      'avatar readme'
      'badges heat'
      'activity access'
      'account account';
    gap: var(--space-3);
    align-items: stretch;
    align-content: start;
  }

  .tile--avatar {
    display: flex;
    justify-self: start;
    width: max-content;
    align-self: stretch;
  }

  .tile {
    height: auto;
    align-self: stretch;
  }

  .tile--heatmap,
  .tile--readme,
  .tile--activity,
  .tile--access,
  .tile--account {
    width: 100%;
  }

  .avatar-upload {
    width: 250px;
    max-width: 100%;
  }

  .badge-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-auto-rows: minmax(var(--touch-target), auto);
    overflow: visible;
    flex: 0 0 auto;
  }

  .readme-actions {
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .readme-actions__right {
    margin-inline-start: 0;
  }
}

@include mobile {
  .profile-bento {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'avatar'
      'readme'
      'badges'
      'heat'
      'activity'
      'access'
      'account';
    gap: var(--space-3);
    align-items: start;
    align-content: start;
  }

  .tile--avatar {
    display: flex;
    min-height: 0;
    justify-self: stretch;
    inline-size: 100%;
    max-width: 100%;
    padding: var(--space-3);
  }

  .tile {
    height: auto;
    align-self: stretch;
    padding: var(--space-3);
  }

  .avatar-upload {
    width: min(250px, 100%);
    max-width: 100%;
  }

  .avatar-remove {
    max-inline-size: min(250px, 100%);
  }

  .tile--heatmap {
    padding: var(--space-3);
  }

  .info-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .badge-grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-auto-rows: minmax(var(--touch-target), auto);
  }

  .readme-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .readme-actions__left,
  .readme-actions__right {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin-inline-start: 0;
  }

  .readme-actions__left:has(> :only-child) {
    grid-template-columns: minmax(0, 1fr);
  }

  .readme-actions :deep(.app-button) {
    width: 100%;
  }
}
</style>
