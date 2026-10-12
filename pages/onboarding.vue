<template>
  <div class="onboarding" :class="{ 'is-reduced': reducedMotion }">
    <div class="scroll-progress" aria-hidden="true">
      <span class="scroll-progress__fill" :style="{ transform: `scaleX(${progress})` }" />
    </div>

    <header class="top-bar">
      <div class="brand">
        <span class="brand__mark" aria-hidden="true">COF</span>
        <AppBadge size="sm" variant="accent">beta</AppBadge>
      </div>
      <div class="top-bar__actions">
        <button class="skip-btn" type="button" @click="finishOnboarding">
          Пропустить
          <ChevronRight :size="16" aria-hidden="true" />
        </button>
        <ThemeToggleButton />
      </div>
    </header>

    <nav class="scene-nav" aria-label="Разделы страницы">
      <span class="scene-counter meta-caps">{{ sceneNumber }} / {{ String(scenes.length).padStart(2, '0') }}</span>
      <button
        v-for="scene in scenes"
        :key="scene.id"
        type="button"
        class="scene-dot"
        :class="{ active: activeSceneId === scene.id }"
        :aria-label="scene.title"
        :aria-current="activeSceneId === scene.id ? 'true' : undefined"
        @click="scrollToScene(scene.id)"
      >
        <span class="scene-dot__mark" aria-hidden="true" />
        <span class="scene-dot__text">{{ scene.nav }}</span>
      </button>
      <div class="scene-arrows">
        <button type="button" class="round-btn" aria-label="Предыдущий раздел" @click="stepScene(-1)">
          <ChevronUp :size="16" aria-hidden="true" />
        </button>
        <button type="button" class="round-btn" aria-label="Следующий раздел" @click="stepScene(1)">
          <ChevronDown :size="16" aria-hidden="true" />
        </button>
      </div>
    </nav>

    <div ref="scrollContainer" class="scroll-container" @scroll.passive="handleScroll">
      <!-- 1. Hero -->
      <section id="scene-hero" class="scene scene--hero" aria-labelledby="hero-title">
        <div class="scene__inner hero-grid">
          <div class="hero-copy">
            <p class="kicker reveal" data-reveal>Core of Life</p>
            <h1 id="hero-title" class="hero-title reveal" data-reveal style="--reveal-i: 1">
              Соберите жизнь как доску
            </h1>
            <p class="scene-lede reveal" data-reveal style="--reveal-i: 2">
              Ветки — направления. Этапы — шаги. Задачи и привычки крепятся к этапам,
              а прогресс считается сам.
            </p>
            <div class="hero-actions reveal" data-reveal style="--reveal-i: 3">
              <AppButton variant="primary" @click="finishOnboarding">
                <Rocket :size="18" aria-hidden="true" />
                Создать аккаунт
              </AppButton>
              <AppButton variant="secondary" @click="startDemo">
                <Play :size="18" aria-hidden="true" />
                Посмотреть демо
              </AppButton>
            </div>
            <ul class="hero-rule reveal" data-reveal style="--reveal-i: 4">
              <li v-for="rule in threeRules" :key="rule.label">
                <strong>{{ rule.number }}</strong>
                <span>{{ rule.label }}</span>
              </li>
            </ul>
          </div>

          <div class="hero-visual reveal" data-reveal style="--reveal-i: 2">
            <div class="hero-orbit" aria-hidden="true">
              <span class="hero-orbit__core">
                <span class="hero-orbit__pulse" />
              </span>
              <span class="hero-orbit__ring ring-1">
                <i v-for="mark in orbitMarks[0]" :key="`a-${mark}`" class="hero-orbit__mark"
                  :style="{ '--mark-i': mark, '--mark-color': 'var(--color-success)' }" />
              </span>
              <span class="hero-orbit__ring ring-2">
                <i v-for="mark in orbitMarks[1]" :key="`b-${mark}`" class="hero-orbit__mark"
                  :style="{ '--mark-i': mark, '--mark-color': 'var(--color-warning)' }" />
              </span>
              <span class="hero-orbit__ring ring-3">
                <i v-for="mark in orbitMarks[2]" :key="`c-${mark}`" class="hero-orbit__mark"
                  :style="{ '--mark-i': mark, '--mark-color': 'var(--gold)' }" />
              </span>
            </div>
            <ul class="hero-tags" aria-label="Примеры тегов задач">
              <li v-for="(tag, index) in heroTags" :key="tag" class="hero-tag"
                :style="{ '--tag-i': index }">
                <Hash :size="12" aria-hidden="true" />
                {{ tag }}
              </li>
            </ul>
          </div>
        </div>

        <button class="scroll-hint" type="button" @click="scrollToScene('scene-board')">
          Дальше
          <ChevronDown :size="16" aria-hidden="true" />
        </button>
      </section>

      <!-- 2. Доска: ветки, этапы, прогресс -->
      <section id="scene-board" class="scene" aria-labelledby="board-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Доска</p>
            <h2 id="board-title" class="scene-title">Каждое дело — ветка</h2>
            <p class="scene-lede">
              Создайте ветку, разбейте её на этапы, привяжите задачи и привычки.
              Даши на карточке показывают, сколько закрыто, а главная ветка
              собирает прогресс со всех этапов.
            </p>
          </header>

          <GlassCard class="board-stage reveal" data-reveal variant="frosted" no-padding style="--reveal-i: 1">
            <div class="board-top">
              <div class="board-tabs" role="group" aria-label="Доски">
                <button
                  v-for="board in boards"
                  :key="board.id"
                  type="button"
                  class="board-tab"
                  :class="{ active: board.id === activeBoardId }"
                  :aria-label="board.name"
                  :aria-pressed="board.id === activeBoardId"
                  :style="{ '--board-mark': board.color }"
                  @click="activeBoardId = board.id"
                >
                  <component :is="boardIconComponent(board.icon)" :size="16" weight="regular" aria-hidden="true" />
                  <RadioTower v-if="board.shared" class="board-tab__live" :size="10" aria-hidden="true" />
                </button>
                <button type="button" class="board-tab board-tab--add" aria-label="Новая доска">
                  <Plus :size="14" aria-hidden="true" />
                </button>
              </div>
              <div class="board-status">
                <span class="board-status__dot" aria-hidden="true" />
                {{ activeBoard?.shared ? 'Общая доска · 3 участника' : 'Личная доска' }}
              </div>
            </div>

            <div class="board-canvas">
              <svg class="board-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path
                  v-for="link in boardLinks"
                  :key="link.id"
                  :d="link.path"
                  class="board-link"
                  :style="{ '--link-delay': `${link.delay}ms`, '--link-color': link.color }"
                />
              </svg>

              <article
                v-for="node in boardNodes"
                :key="node.id"
                class="board-node"
                :class="{ 'is-complete': node.done >= node.tasks }"
                :style="{
                  left: `${node.x}%`,
                  top: `${node.y}%`,
                  '--node-color': node.color,
                  '--node-delay': `${node.delay}ms`,
                }"
              >
                <div class="board-node__head">
                  <span class="board-node__icon" aria-hidden="true">
                    <component :is="boardIconComponent(node.icon)" :size="18" weight="regular" />
                  </span>
                  <span class="board-node__marker" aria-hidden="true" />
                  <button type="button" class="board-node__edit" :aria-label="`Изменить ${node.name}`">
                    <PenSquare :size="14" aria-hidden="true" />
                  </button>
                </div>
                <div class="board-node__title">
                  <h3>{{ node.name }}</h3>
                  <button type="button" class="board-node__toggle" :aria-label="`Развернуть ${node.name}`">
                    <ChevronDown :size="16" aria-hidden="true" />
                  </button>
                </div>
                <div class="board-node__foot">
                  <template v-if="node.kind === 'branch'">
                    <div class="progress-dashes" role="progressbar" :aria-label="`Задачи ветки ${node.name}`"
                      :aria-valuenow="node.done" aria-valuemin="0" :aria-valuemax="node.tasks">
                      <span v-for="dash in node.tasks" :key="dash" class="dash"
                        :class="{ filled: dash <= node.done }" />
                    </div>
                    <p class="board-node__meta">
                      {{ node.done }} / {{ node.tasks }} задач
                      <template v-if="node.done >= node.tasks"> · выполнена</template>
                    </p>
                  </template>
                  <template v-else>
                    <div class="habit-chips">
                      <span class="habit-chip">
                        <Flame :size="12" aria-hidden="true" />
                        {{ node.completions }} вып.
                      </span>
                      <span class="habit-chip">серия {{ node.streak }}</span>
                    </div>
                    <p class="board-node__meta">{{ node.tasks }} задач · {{ node.done }} закрыто</p>
                  </template>
                </div>
              </article>

              <div
                v-for="cursor in presenceCursors"
                :key="cursor.id"
                class="board-cursor"
                :style="{ '--cursor-color': cursor.color, '--cursor-delay': `${cursor.delay}ms` }"
                aria-hidden="true"
              >
                <svg viewBox="0 0 32 38">
                  <path d="M5.6 4.8C4.35 3.95 2.8 5 3.1 6.45L7.65 31.9C7.95 33.55 10.1 33.9 10.95 32.45L16.95 23.2C17.55 22.3 18.5 21.8 19.6 21.75L27.65 21.6C29.35 21.55 29.9 19.35 28.5 18.4L5.6 4.8Z" />
                </svg>
                <span class="board-cursor__label">{{ cursor.name }}</span>
              </div>
            </div>

            <div class="board-toolbar" role="toolbar" aria-label="Инструменты доски">
              <span class="board-toolbar__search">
                <SearchIcon :size="16" aria-hidden="true" />
                Поиск
              </span>
              <span class="board-toolbar__divider" aria-hidden="true" />
              <span class="board-toolbar__item" data-tooltip="Сбросить вид"><Maximize :size="18" aria-hidden="true" /></span>
              <span class="board-toolbar__item" data-tooltip="Выровнять доску"><LayoutGrid :size="18" aria-hidden="true" /></span>
              <span class="board-toolbar__item" data-tooltip="Экспорт в PNG"><ImageDown :size="18" aria-hidden="true" /></span>
              <span class="board-toolbar__divider" aria-hidden="true" />
              <span class="board-toolbar__item is-accent" data-tooltip="Новая ветка"><Plus :size="18" aria-hidden="true" /></span>
              <span class="board-toolbar__item is-accent" data-tooltip="Новый этап"><PlusCircle :size="18" aria-hidden="true" /></span>
              <span class="board-toolbar__item" data-tooltip="Переместить этап"><FolderInput :size="18" aria-hidden="true" /></span>
            </div>
          </GlassCard>

          <ul class="board-notes">
            <li v-for="(note, index) in boardNotes" :key="note.title" class="board-note reveal" data-reveal
              :style="{ '--reveal-i': index + 1 }">
              <span class="board-note__icon" aria-hidden="true">
                <component :is="note.icon" :size="18" />
              </span>
              <div>
                <h3>{{ note.title }}</h3>
                <p>{{ note.text }}</p>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <!-- 3. Пять шагов от идеи к выполнению -->
      <section id="scene-flow" class="scene" aria-labelledby="flow-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Путь</p>
            <h2 id="flow-title" class="scene-title">Пять шагов от идеи к выполнению</h2>
            <p class="scene-lede">
              Доска, ветка, этапы, привязка задач и привычек, выполнение.
              Ниже — те же формы, что и в приложении.
            </p>
          </header>

          <div class="flow-layout">
            <ol class="flow-steps reveal" data-reveal style="--reveal-i: 1">
              <li v-for="(step, index) in flowSteps" :key="step.key">
                <button
                  type="button"
                  class="flow-step"
                  :class="{ active: step.key === activeStepKey, done: index < activeStepIndex }"
                  :aria-pressed="step.key === activeStepKey"
                  @click="selectStep(step.key)"
                >
                  <span class="flow-step__index" aria-hidden="true">{{ index + 1 }}</span>
                  <span class="flow-step__copy">
                    <strong>{{ step.title }}</strong>
                    <em>{{ step.note }}</em>
                  </span>
                  <Check v-if="index < activeStepIndex" :size="14" aria-hidden="true" />
                </button>
              </li>
              <li class="flow-meter" aria-hidden="true">
                <span class="flow-meter__fill" :style="{ transform: `scaleX(${flowProgress})` }" />
              </li>
            </ol>

            <GlassCard class="flow-preview reveal" data-reveal variant="glass" style="--reveal-i: 2">
              <div class="preview-head">
                <div class="preview-head__copy">
                  <h3>{{ activeStep.title }}</h3>
                  <p>{{ activeStep.caption }}</p>
                </div>
                <AppBadge size="sm" variant="neutral">{{ activeStep.badge }}</AppBadge>
              </div>

              <div class="preview-body">
                <!-- Доска -->
                <div v-if="activeStepKey === 'board'" class="preview-board">
                  <div class="preview-board__mark" :style="{ '--preview-mark': previewBoard.color }">
                    <component :is="boardIconComponent(previewBoard.icon)" :size="28" weight="fill" aria-hidden="true" />
                  </div>
                  <div class="preview-board__copy">
                    <strong>{{ previewBoard.name }}</strong>
                    <em>Иконка и цвет появятся во вкладках справа</em>
                  </div>
                </div>

                <!-- Ветка -->
                <div v-else-if="activeStepKey === 'branch'" class="preview-fields">
                  <AppFormField label="Название" for-id="flow-branch-name">
                    <AppInput id="flow-branch-name" v-model="flowBranch.name" placeholder="Например: Здоровье" />
                  </AppFormField>
                  <AppFormField label="Описание" for-id="flow-branch-description">
                    <AppInput id="flow-branch-description" v-model="flowBranch.description" multiline :rows="2"
                      placeholder="Коротко о направлении" />
                  </AppFormField>
                  <AppFormField label="Цвет маркера">
                    <AppCustomColorPicker v-model="flowBranch.color" label="Выбрать цвет" compact />
                  </AppFormField>
                </div>

                <!-- Этап -->
                <div v-else-if="activeStepKey === 'milestone'" class="preview-fields">
                  <AppFormField label="Название" for-id="flow-milestone-name">
                    <AppInput id="flow-milestone-name" v-model="flowMilestone.name" placeholder="Название этапа" />
                  </AppFormField>
                  <AppFormField label="Иконка">
                    <AppIconPicker v-model="flowMilestone.icon" />
                  </AppFormField>
                  <AppFormField label="Цвет маркера">
                    <AppCustomColorPicker v-model="flowMilestone.color" label="Выбрать цвет" compact />
                  </AppFormField>
                </div>

                <!-- Привязки -->
                <div v-else-if="activeStepKey === 'bind'" class="preview-fields">
                  <AppFormField label="Привычки">
                    <ul class="bind-list">
                      <li v-for="habit in bindHabits" :key="habit.title" class="bind-item">
                        <span class="bind-item__dot" :style="{ '--bind-color': habit.color }" aria-hidden="true" />
                        {{ habit.title }}
                        <Check :size="14" aria-hidden="true" />
                      </li>
                    </ul>
                  </AppFormField>
                  <AppFormField label="Задачи">
                    <ul class="bind-list">
                      <li v-for="task in bindTasks" :key="task" class="bind-item">
                        <span class="bind-item__dot" :style="{ '--bind-color': 'var(--color-accent)' }" aria-hidden="true" />
                        {{ task }}
                      </li>
                    </ul>
                  </AppFormField>
                </div>

                <!-- Выполнение -->
                <div v-else class="preview-run">
                  <div class="run-row" v-for="row in runRows" :key="row.title">
                    <span class="run-row__check" :class="{ done: row.done }" aria-hidden="true">
                      <Check v-if="row.done" :size="12" />
                    </span>
                    <span class="run-row__title">{{ row.title }}</span>
                    <span class="run-row__meta">{{ row.meta }}</span>
                  </div>
                  <div class="run-total">
                    <div class="run-total__head">
                      <span>Прогресс ветки</span>
                      <strong>{{ runPercent }}%</strong>
                    </div>
                    <div class="run-total__track" role="progressbar" aria-label="Прогресс ветки" :aria-valuenow="runPercent"
                      aria-valuemin="0" aria-valuemax="100">
                      <span class="run-total__fill" :style="{ width: `${runPercent}%` }" />
                    </div>
                  </div>
                </div>
              </div>

              <template #footer>
                <div class="preview-foot">
                  <span>Шаг {{ activeStepIndex + 1 }} из {{ flowSteps.length }}</span>
                  <AppButton size="sm" variant="secondary" @click="nextStep">
                    Дальше
                    <ArrowRight :size="14" aria-hidden="true" />
                  </AppButton>
                </div>
              </template>
            </GlassCard>
          </div>
        </div>
      </section>

      <!-- 4. Задачи: форма, правка, колор-пикер -->
      <section id="scene-tasks" class="scene" aria-labelledby="tasks-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Задачи</p>
            <h2 id="tasks-title" class="scene-title">Задача за двадцать секунд</h2>
            <p class="scene-lede">
              Название, описание, когда, теги. Цвет маркера — системный или свой.
              Всё, что вы введёте, сразу появляется в карточке.
            </p>
          </header>

          <div class="task-demo">
            <GlassCard class="task-form reveal" data-reveal variant="glass" style="--reveal-i: 1">
              <div class="task-form__mode" role="radiogroup" aria-label="Режим формы">
                <button
                  v-for="mode in taskModes"
                  :key="mode.key"
                  type="button"
                  class="mode-chip"
                  :class="{ active: taskMode === mode.key }"
                  role="radio"
                  :aria-checked="taskMode === mode.key"
                  @click="taskMode = mode.key"
                >
                  {{ mode.label }}
                </button>
              </div>

              <section class="sheet-form__section" aria-labelledby="demo-main">
                <h3 id="demo-main" class="sheet-form__title">Основное</h3>
                <div class="sheet-form__stack">
                  <AppFormField label="Название" for-id="demo-task-title">
                    <AppInput id="demo-task-title" v-model="taskDraft.title" placeholder="Что сделать?"
                      autocomplete="off" />
                  </AppFormField>
                  <AppFormField label="Описание" for-id="demo-task-description">
                    <AppInput id="demo-task-description" v-model="taskDraft.description" multiline :rows="2"
                      placeholder="Детали, ссылки, критерий готовности" />
                  </AppFormField>
                </div>
              </section>

              <section class="sheet-form__section" aria-labelledby="demo-when">
                <h3 id="demo-when" class="sheet-form__title">Когда</h3>
                <div class="sheet-form__grid">
                  <AppFormField label="Тип" for-id="demo-task-type">
                    <AppSelect id="demo-task-type" v-model="taskDraft.type" :options="taskTypeOptions" />
                  </AppFormField>
                  <AppFormField label="Время" for-id="demo-task-time">
                    <AppInput id="demo-task-time" v-model="taskDraft.time" type="time" />
                  </AppFormField>
                </div>
              </section>

              <section class="sheet-form__section" aria-labelledby="demo-tags">
                <h3 id="demo-tags" class="sheet-form__title">Теги</h3>
                <div class="tags-cloud">
                  <button
                    v-for="tag in demoTagOptions"
                    :key="tag.id"
                    type="button"
                    class="tag-btn"
                    :class="{ active: taskDraft.tags.includes(tag.id) }"
                    :aria-pressed="taskDraft.tags.includes(tag.id)"
                    :style="{ '--tag-color': tag.color }"
                    @click="toggleTag(tag.id)"
                  >
                    <span class="tag-dot" aria-hidden="true" />
                    <span class="tag-name">{{ tag.name }}</span>
                  </button>
                </div>
              </section>

              <section class="sheet-form__section" aria-labelledby="demo-look">
                <h3 id="demo-look" class="sheet-form__title">Вид</h3>
                <div class="sheet-form__stack">
                  <AppFormField label="Системные цвета">
                    <AppColorPicker v-model="taskDraft.accent" :options="accentOptions" label="Системные цвета" />
                  </AppFormField>
                  <AppFormField label="Свои цвета">
                    <AppCustomColorPicker inline :model-value="taskDraft.accent"
                      :active="isCustomAccent" @update:model-value="setTaskAccent" />
                  </AppFormField>
                </div>
              </section>

              <div class="sheet-form__toggles">
                <div class="sheet-form__toggle">
                  <span>Создать ветку по задаче</span>
                  <AppSwitch v-model="taskDraft.createBranch" aria-label="Создать ветку по задаче" />
                </div>
                <div class="sheet-form__toggle">
                  <span>Привязать к этапу «База»</span>
                  <AppSwitch v-model="taskDraft.bindMilestone" aria-label="Привязать к этапу" />
                </div>
              </div>

              <div class="sheet-form__actions">
                <AppButton variant="secondary">Отмена</AppButton>
                <AppButton variant="primary">{{ taskMode === 'create' ? 'Создать' : 'Сохранить' }}</AppButton>
              </div>
            </GlassCard>

            <div class="task-side">
              <article class="task-card reveal" data-reveal style="--reveal-i: 2"
                :style="{ '--task-color': taskDraft.accent }">
                <header class="task-card__head">
                  <span class="task-card__type">
                    <Clock :size="14" aria-hidden="true" />
                    {{ activeTaskType.label }}
                  </span>
                  <span class="task-card__time">{{ taskDraft.time || '—' }}</span>
                </header>
                <h3 class="task-card__title">{{ taskDraft.title || 'Новая задача' }}</h3>
                <p class="task-card__text">
                  {{ taskDraft.description || 'Описание появится здесь.' }}
                </p>
                <ul v-if="activeTags.length" class="task-card__tags">
                  <li v-for="tag in activeTags" :key="tag.id" :style="{ '--tag-color': tag.color }">
                    <span class="tag-dot" aria-hidden="true" />
                    {{ tag.name }}
                  </li>
                </ul>
                <div class="task-card__foot">
                  <div class="progress-dashes" aria-hidden="true">
                    <span v-for="dash in 5" :key="dash" class="dash" :class="{ filled: dash <= 3 }" />
                  </div>
                  <span class="task-card__meta">
                    {{ taskDraft.bindMilestone ? 'Этап «База»' : 'Без этапа' }}
                    <template v-if="taskDraft.createBranch"> · ветка по задаче</template>
                  </span>
                </div>
              </article>

              <ul class="task-facts">
                <li v-for="fact in taskFacts" :key="fact.title" class="task-fact reveal" data-reveal
                  :style="{ '--reveal-i': fact.order }">
                  <span class="task-fact__icon" aria-hidden="true">
                    <component :is="fact.icon" :size="16" />
                  </span>
                  <div>
                    <h3>{{ fact.title }}</h3>
                    <p>{{ fact.text }}</p>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <!-- 5. Общая доска -->
      <section id="scene-together" class="scene" aria-labelledby="together-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Вместе</p>
            <h2 id="together-title" class="scene-title">Общая доска в реальном времени</h2>
            <p class="scene-lede">
              Пригласите друзей, выдайте роли и работайте на одной ветке.
              Курсоры, правки и завершённые этапы видны сразу.
            </p>
          </header>

          <GlassCard class="together-stage reveal" data-reveal variant="frosted" no-padding style="--reveal-i: 1">
            <div class="together-head">
              <div class="together-head__copy">
                <span class="board-tab is-static" :style="{ '--board-mark': 'var(--color-success)' }">
                  <component :is="boardIconComponent('users')" :size="16" weight="regular" aria-hidden="true" />
                </span>
                <div>
                  <strong>Доска «Здоровье»</strong>
                  <em>Владелец: вы · ещё 2 участника</em>
                </div>
              </div>
              <div class="together-avatars" role="group" aria-label="Участники">
                <span v-for="member in members" :key="member.id" class="together-avatar"
                  :style="{ '--member-color': member.color }" :title="member.name">
                  {{ member.initials }}
                </span>
                <button type="button" class="together-invite" aria-label="Пригласить участника">
                  <Plus :size="14" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div class="together-body">
              <ul class="role-list" aria-label="Роли участников">
                <li v-for="member in members" :key="`${member.id}-role`" class="role-item">
                  <span class="role-item__avatar" :style="{ '--member-color': member.color }">{{ member.initials }}</span>
                  <span class="role-item__name">
                    {{ member.name }}
                    <em>{{ member.role }}</em>
                  </span>
                  <span class="role-item__state" :class="member.stateKind">{{ member.state }}</span>
                </li>
              </ul>

              <div class="together-board">
                <div class="together-board__head">
                  <span class="live-dot" aria-hidden="true" />
                  Синхронизация включена
                </div>
                <div class="together-board__rows">
                  <div v-for="row in sharedRows" :key="row.title" class="shared-row" :class="{ armed: row.armed }">
                    <span class="shared-row__avatar" :style="{ '--member-color': row.color }">{{ row.initials }}</span>
                    <span class="shared-row__title">{{ row.title }}</span>
                    <span class="shared-row__time">{{ row.time }}</span>
                  </div>
                </div>
              </div>
            </div>
          </GlassCard>

          <ul class="together-notes">
            <li v-for="(note, index) in togetherNotes" :key="note.title" class="together-note reveal" data-reveal
              :style="{ '--reveal-i': index + 1 }">
              <h3>{{ note.title }}</h3>
              <p>{{ note.text }}</p>
            </li>
          </ul>
        </div>
      </section>

      <!-- 6. Аналитика: овальная карусель виджетов -->
      <section id="scene-analytics" class="scene" aria-labelledby="analytics-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Аналитика</p>
            <h2 id="analytics-title" class="scene-title">Цифры, которые считаются сами</h2>
            <p class="scene-lede">
              Виджеты собираются в дашборд и меняются местами. Ниже — овальная
              карусель: выберите виджет, чтобы рассмотреть.
            </p>
          </header>

          <div class="orbit-layout">
            <GlassCard class="orbit-focus reveal" data-reveal variant="glass" style="--reveal-i: 1">
              <div class="widget-shell__head">
                <div class="widget-shell__title">
                  <span class="widget-shell__icon" aria-hidden="true">
                    <component :is="activeWidget.icon" :size="16" />
                  </span>
                  <div class="widget-shell__copy">
                    <h3>{{ activeWidget.title }}</h3>
                    <p>{{ activeWidget.subtitle }}</p>
                  </div>
                </div>
                <AppBadge size="sm" variant="neutral">{{ activeWidget.aside }}</AppBadge>
              </div>

              <div class="widget-body" role="img" :aria-label="activeWidget.aria">
                <div v-if="activeWidget.key === 'week'" class="bars">
                  <span v-for="bar in weekBars" :key="bar.label" class="bar"
                    :style="{ '--bar-h': `${bar.value}%`, '--bar-i': bar.index }">
                    <i />
                    <em>{{ bar.label }}</em>
                  </span>
                </div>

                <div v-else-if="activeWidget.key === 'habits'" class="habit-rings">
                  <span v-for="ring in habitRings" :key="ring.label" class="habit-ring"
                    :style="{ '--ring-value': `${ring.value * 3.6}deg`, '--ring-color': ring.color }">
                    <i />
                    <em>{{ ring.label }}</em>
                    <strong>{{ ring.value }}%</strong>
                  </span>
                </div>

                <div v-else-if="activeWidget.key === 'radar'" class="radar">
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <polygon v-for="level in 3" :key="level" :points="radarPolygon(level / 3)" class="radar-grid" />
                    <polygon :points="radarPolygon(0.72)" class="radar-area" />
                    <line v-for="axis in radarAxes" :key="axis.label" x1="50" y1="50"
                      :x2="axis.x" :y2="axis.y" class="radar-axis" />
                  </svg>
                  <ul class="radar-labels">
                    <li v-for="axis in radarAxes" :key="`l-${axis.label}`">{{ axis.label }}</li>
                  </ul>
                </div>

                <div v-else-if="activeWidget.key === 'heat'" class="heat-grid" aria-hidden="true">
                  <span v-for="cell in heatCells" :key="cell.index" class="heat-cell"
                    :style="{ '--heat-level': cell.level }" />
                </div>

                <div v-else-if="activeWidget.key === 'weight'" class="weight-chart">
                  <svg viewBox="0 0 310 130" role="presentation" aria-hidden="true">
                    <path :d="weightPath" class="weight-line" />
                    <circle v-for="point in weightPoints" :key="`${point.x}-${point.y}`" :cx="point.x" :cy="point.y"
                      :r="point.label ? 5 : 2.5" class="weight-point" :class="{ major: Boolean(point.label) }" />
                  </svg>
                  <div class="weight-meta">
                    <span class="meta-caps">252,4 · 1 авг</span>
                    <span class="meta-caps">250,1 · сейчас</span>
                  </div>
                  <p class="weight-note">
                    Дефицит идёт с 24-го числа. До 231 — около двух недель,
                    в дни заездов держим сытость.
                  </p>
                </div>

                <div v-else class="hours">
                  <span v-for="hour in hourBars" :key="hour.label" class="hour"
                    :style="{ '--hour-h': `${hour.value}%` }">
                    <i />
                    <em>{{ hour.label }}</em>
                  </span>
                </div>
              </div>

              <footer class="widget-foot">
                <span>{{ activeWidget.footNote }}</span>
                <span class="widget-foot__trend">
                  <TrendingUp :size="14" aria-hidden="true" />
                  {{ activeWidget.trend }}
                </span>
              </footer>
            </GlassCard>

            <div ref="orbitStage" class="orbit-stage reveal" data-reveal style="--reveal-i: 2">
              <div class="orbit-track" aria-hidden="true">
                <span class="orbit-ring orbit-ring--outer" />
                <span class="orbit-ring orbit-ring--inner" />
              </div>
              <button
                v-for="(widget, index) in widgets"
                :key="widget.key"
                :ref="(el) => bindOrbitNode(el, index)"
                type="button"
                class="orbit-node"
                :class="{ active: widget.key === activeWidgetKey }"
                :aria-label="widget.title"
                :aria-pressed="widget.key === activeWidgetKey"
                @click="focusWidget(widget.key)"
              >
                <span class="orbit-node__icon" aria-hidden="true">
                  <component :is="widget.icon" :size="18" />
                </span>
                <span class="orbit-node__label">{{ widget.title }}</span>
                <span class="orbit-node__value">{{ widget.value }}</span>
              </button>
              <span class="orbit-center" aria-hidden="true">
                <Sparkles :size="20" />
              </span>
            </div>

            <div class="orbit-controls">
              <button type="button" class="round-btn" aria-label="Предыдущий виджет" @click="stepWidget(-1)">
                <ArrowLeft :size="16" aria-hidden="true" />
              </button>
              <span class="meta-caps">
                {{ String(activeWidgetIndex).padStart(2, '0') }} / {{ String(widgets.length).padStart(2, '0') }}
              </span>
              <button type="button" class="round-btn" aria-label="Следующий виджет" @click="stepWidget(1)">
                <ArrowRight :size="16" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 7. Агент -->
      <section id="scene-agent" class="scene" aria-labelledby="agent-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Агент</p>
            <h2 id="agent-title" class="scene-title">Скажите цель — получите план</h2>
            <p class="scene-lede">
              Агент видит доску: собирает ветку, дробит её на этапы, привязывает
              задачи и привычки. Вы только проверяете.
            </p>
          </header>

          <div class="agent-layout">
            <GlassCard class="agent-demo reveal" data-reveal variant="glass" style="--reveal-i: 1">
              <header class="agent-head">
                <span class="agent-mark" aria-hidden="true">
                  <Sparkles :size="17" />
                </span>
                <div class="agent-head__copy">
                  <h3>Агент</h3>
                  <p>{{ agentTyping ? 'собирает план' : 'готов к работе' }}</p>
                </div>
                <span class="agent-context">
                  <GitBranch :size="14" aria-hidden="true" />
                  Доска «Здоровье»
                  <Check :size="13" aria-hidden="true" />
                </span>
              </header>

              <div class="agent-thread" role="log" aria-live="polite">
                <div v-for="row in visibleRows" :key="row.id" class="agent-row" :class="row.role">
                  <div class="agent-bubble">
                    <p>{{ row.text }}</p>
                    <div v-if="row.links" class="agent-links">
                      <span v-for="link in row.links" :key="link.label" class="agent-link">
                        <span class="agent-link__kind">{{ link.kind }}</span>
                        <span class="agent-link__name">{{ link.label }}</span>
                      </span>
                    </div>
                  </div>
                </div>
                <div v-if="agentTyping" class="agent-row assistant">
                  <div class="agent-bubble is-waiting" role="status" aria-label="Агент печатает">
                    <span class="agent-typing" aria-hidden="true"><i /><i /><i /></span>
                  </div>
                </div>
              </div>

              <div class="agent-chips" role="group" aria-label="Подсказки">
                <span v-for="hint in agentHints" :key="hint" class="agent-chip">{{ hint }}</span>
              </div>

              <div class="agent-composer">
                <span class="agent-composer__field">Собери план на неделю</span>
                <AppButton variant="primary" size="sm" icon-only aria-label="Отправить">
                  <Send :size="16" aria-hidden="true" />
                </AppButton>
              </div>
            </GlassCard>

            <div class="agent-side">
              <article class="agent-result reveal" data-reveal style="--reveal-i: 2">
                <header class="agent-result__head">
                  <GitBranch :size="16" aria-hidden="true" />
                  <div>
                    <h3>Полумарафон</h3>
                    <p>Ветка создана агентом</p>
                  </div>
                  <AppBadge size="sm" variant="success">готова</AppBadge>
                </header>
                <ol class="agent-result__steps">
                  <li v-for="step in agentPlan" :key="step.title" class="agent-step">
                    <span class="agent-step__mark" aria-hidden="true" />
                    <span class="agent-step__copy">
                      <strong>{{ step.title }}</strong>
                      <em>{{ step.note }}</em>
                    </span>
                    <span class="agent-step__count">{{ step.count }}</span>
                  </li>
                </ol>
              </article>

              <ul class="agent-capabilities">
                <li v-for="capability in agentCapabilities" :key="capability.title" class="capability reveal"
                  data-reveal :style="{ '--reveal-i': capability.order }">
                  <span class="capability__icon" aria-hidden="true">
                    <component :is="capability.icon" :size="16" />
                  </span>
                  <div>
                    <h3>{{ capability.title }}</h3>
                    <p>{{ capability.text }}</p>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <!-- 8. Фокус: pomodoro и свои таймеры -->
      <section id="scene-focus" class="scene" aria-labelledby="focus-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Фокус</p>
            <h2 id="focus-title" class="scene-title">Pomodoro и свои таймеры</h2>
            <p class="scene-lede">
              Готовые режимы, свой интервал, счёт сессий за день. Таймер можно
              запустить прямо здесь.
            </p>
          </header>

          <div class="focus-layout">
            <GlassCard class="focus-session reveal" data-reveal variant="glass" style="--reveal-i: 1">
              <div class="timer-stage">
                <svg viewBox="0 0 220 220" class="timer-ring" role="img" aria-label="Кольцо таймера">
                  <g class="ring-ticks">
                    <line v-for="tick in ringTicks" :key="tick.index" x1="110" y1="15" x2="110" y2="29"
                      :class="{ active: tick.active }" :transform="`rotate(${tick.angle} 110 110)`" />
                  </g>
                </svg>
                <div class="timer-center">
                  <span class="timer-center__icon" aria-hidden="true">
                    <Target :size="24" />
                  </span>
                  <strong>{{ formattedTime }}</strong>
                  <span>{{ isRunning ? 'идёт сессия' : 'готов к старту' }}</span>
                </div>
              </div>

              <div class="timer-actions">
                <AppButton variant="primary" @click="toggleTimer">
                  <Pause v-if="isRunning" :size="16" aria-hidden="true" />
                  <Play v-else :size="16" aria-hidden="true" />
                  {{ isRunning ? 'Пауза' : 'Старт' }}
                </AppButton>
                <AppButton variant="secondary" @click="resetTimer">
                  <RotateCcw :size="16" aria-hidden="true" />
                  Сброс
                </AppButton>
              </div>

              <div class="session-progress">
                <div class="session-progress__meta">
                  <span>Сессия</span>
                  <span>{{ sessionPercent }}%</span>
                </div>
                <div class="session-progress__track" role="progressbar" aria-label="Прогресс сессии"
                  :aria-valuenow="sessionPercent" aria-valuemin="0" aria-valuemax="100">
                  <span class="session-progress__fill" :style="{ width: `${sessionPercent}%` }" />
                </div>
              </div>
            </GlassCard>

            <div class="focus-side">
              <GlassCard class="focus-modes reveal" data-reveal variant="glass" style="--reveal-i: 2">
                <header class="preview-head">
                  <div class="preview-head__copy">
                    <h3>Режимы</h3>
                    <p>Пресеты и свой таймер</p>
                  </div>
                  <AppBadge size="sm" variant="neutral">{{ presets.length }} режима</AppBadge>
                </header>

                <div class="preset-strip" role="radiogroup" aria-label="Режимы фокуса">
                  <div
                    v-for="(preset, index) in presets"
                    :key="preset.key"
                    class="preset-chip"
                    :class="{ active: preset.key === activePresetKey, custom: preset.custom }"
                  >
                    <button type="button" class="preset-chip__select" role="radio"
                      :aria-checked="preset.key === activePresetKey" :aria-label="`${preset.label}, ${preset.minutes} мин`"
                      @click="setPreset(preset.key)">
                      <span class="preset-chip__index" aria-hidden="true">{{ index + 1 }}</span>
                      <span class="preset-chip__copy">
                        <span class="preset-chip__label">{{ preset.label }}</span>
                        <em>мин</em>
                      </span>
                    </button>
                    <input class="preset-chip__value" type="number" inputmode="numeric" min="1" max="180"
                      :value="preset.minutes" :aria-label="`Минуты для режима ${preset.label}`"
                      @focus="setPreset(preset.key)" @change="onPresetMinutes(preset.key, $event)" />
                    <button v-if="preset.custom" type="button" class="preset-chip__menu"
                      :aria-label="`Удалить режим ${preset.label}`" @click="removePreset(preset.key)">
                      <Trash2 :size="14" aria-hidden="true" />
                    </button>
                  </div>
                  <button type="button" class="preset-add" @click="addPreset">
                    <Plus :size="16" aria-hidden="true" />
                    Свой таймер
                  </button>
                </div>
              </GlassCard>

              <GlassCard class="focus-score reveal" data-reveal variant="glass" style="--reveal-i: 3">
                <div class="score-row">
                  <span class="score-row__icon" aria-hidden="true"><Flame :size="18" /></span>
                  <div>
                    <strong>{{ completedSessions }}</strong>
                    <span>{{ sessionWord }} сегодня</span>
                  </div>
                </div>
                <p class="score-note">
                  Счётчик дня сохраняется сам. Серия растёт, пока вы закрываете хотя бы одну сессию.
                </p>
              </GlassCard>
            </div>
          </div>
        </div>
      </section>

      <!-- 9. Профиль -->
      <section id="scene-profile" class="scene" aria-labelledby="profile-title">
        <div class="scene__inner">
          <header class="scene-head reveal" data-reveal>
            <p class="kicker">Профиль</p>
            <h2 id="profile-title" class="scene-title">Прогресс, ранги и достижения</h2>
            <p class="scene-lede">
              Очки лиги, серии, теплокарта активности и доступ — всё в одном месте,
              без лишних экранов.
            </p>
          </header>

          <div class="profile-bento">
            <article class="tile tile--avatar reveal" data-reveal style="--reveal-i: 1">
              <span class="avatar-frame" aria-hidden="true">
                <UserCircle2 :size="72" />
              </span>
              <div class="profile-id">
                <span class="profile-id__label">ID</span>
                <code class="profile-id__value">COF-8421</code>
                <button type="button" class="profile-id__copy" aria-label="Скопировать ID">
                  <Copy :size="14" aria-hidden="true" />
                </button>
              </div>
            </article>

            <article class="tile tile--readme reveal" data-reveal style="--reveal-i: 2">
              <div class="info-grid">
                <div class="info-item">
                  <span>Имя</span>
                  <strong>Сергей</strong>
                </div>
                <div class="info-item">
                  <span>Лига</span>
                  <strong>Золото · 3 120 очков</strong>
                </div>
              </div>
              <div class="info-item info-item--bio">
                <span>О себе</span>
                <p>Собираю привычки по правилу трёх и держу фокус по 50 минут.</p>
              </div>
            </article>

            <article class="tile tile--badges reveal" data-reveal style="--reveal-i: 3">
              <h3 class="tile__title">Достижения</h3>
              <ul class="badge-list">
                <li v-for="badge in badges" :key="badge.title" class="badge-item">
                  <span class="badge-item__icon" :style="{ '--badge-color': badge.color }" aria-hidden="true">
                    <component :is="badge.icon" :size="16" />
                  </span>
                  <div class="badge-item__copy">
                    <strong>{{ badge.title }}</strong>
                    <em>{{ badge.hint }}</em>
                    <div class="badge-item__track" aria-hidden="true">
                      <span :style="{ width: `${badge.percent}%` }" />
                    </div>
                  </div>
                </li>
              </ul>
            </article>

            <article class="tile tile--heat reveal" data-reveal style="--reveal-i: 4">
              <h3 class="tile__title">Активность</h3>
              <div class="heat-grid" aria-hidden="true">
                <span v-for="cell in profileHeat" :key="cell.index" class="heat-cell"
                  :style="{ '--heat-level': cell.level }" />
              </div>
              <p class="tile__note">18 дней подряд с выполнениями</p>
            </article>
          </div>
        </div>
      </section>

      <!-- 10. Финал -->
      <section id="scene-final" class="scene scene--final" aria-labelledby="final-title">
        <div class="scene__inner final-inner">
          <p class="kicker reveal" data-reveal>Core of Life</p>
          <h2 id="final-title" class="final-title reveal" data-reveal style="--reveal-i: 1">
            Начните сегодня
          </h2>
          <p class="scene-lede reveal" data-reveal style="--reveal-i: 2">
            Создайте три задачи и почувствуйте, как фокус меняет всё.
          </p>
          <div class="hero-actions reveal" data-reveal style="--reveal-i: 3">
            <AppButton variant="primary" @click="finishOnboarding">
              <Rocket :size="18" aria-hidden="true" />
              Создать аккаунт
            </AppButton>
            <AppButton variant="secondary" @click="startDemo">
              <Play :size="18" aria-hidden="true" />
              Посмотреть демо
            </AppButton>
          </div>
          <footer class="final-links">
            <NuxtLink to="/roadmap">План развития</NuxtLink>
            <NuxtLink to="/privacy">Конфиденциальность</NuxtLink>
            <NuxtLink to="/terms">Условия</NuxtLink>
            <NuxtLink to="/support">Поддержка</NuxtLink>
          </footer>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Flame,
  FolderInput,
  GitBranch,
  Hash,
  Heart,
  ImageDown,
  Layers,
  LayoutGrid,
  LineChart,
  Maximize,
  Palette,
  Pause,
  PenSquare,
  Play,
  Plus,
  PlusCircle,
  RadioTower,
  Rocket,
  RotateCcw,
  Search as SearchIcon,
  Send,
  Sparkles,
  Target,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  UserCircle2,
  Users,
  Zap,
} from '~/utils/icons'
import { boardIconComponent } from '~/utils/boardIcons'
import { seedDemoWorkspaceIfNeeded } from '~/utils/demoSeed'
import type { AppSelectOption } from '~/types/ui.types'

definePageMeta({
  layout: false,
})

useSeoMeta({
  title: 'Управление задачами, привычками и целями',
  description:
    'Core of Life объединяет задачи, привычки, цели, аналитику и фокус в одном приложении.',
  ogTitle: 'Core of Life',
  ogDescription:
    'Управляйте задачами, привычками, целями и фокусом в едином личном пространстве.',
  ogType: 'website',
  twitterCard: 'summary',
  robots: 'index, follow',
})

useHead({
  script: [
    {
      type: 'application/ld+json',
      innerHTML: JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Core of Life',
        applicationCategory: 'ProductivityApplication',
        operatingSystem: 'Web',
        description:
          'Приложение для управления задачами, привычками, целями, аналитикой и фокусом.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      }),
    },
  ],
})

const onboardingStore = useOnboardingStore()
const accessStore = useAccessStore()
const authStore = useAuthStore()
const router = useRouter()

const scrollContainer = ref<HTMLElement | null>(null)
const progress = ref(0)
const activeSceneId = ref('scene-hero')
const reducedMotion = ref(false)

const scenes = [
  { id: 'scene-hero', nav: 'Начало', title: 'Соберите жизнь как доску' },
  { id: 'scene-board', nav: 'Доска', title: 'Каждое дело — ветка' },
  { id: 'scene-flow', nav: 'Путь', title: 'Пять шагов от идеи к выполнению' },
  { id: 'scene-tasks', nav: 'Задачи', title: 'Задача за двадцать секунд' },
  { id: 'scene-together', nav: 'Вместе', title: 'Общая доска в реальном времени' },
  { id: 'scene-analytics', nav: 'Аналитика', title: 'Цифры, которые считаются сами' },
  { id: 'scene-agent', nav: 'Агент', title: 'Скажите цель — получите план' },
  { id: 'scene-focus', nav: 'Фокус', title: 'Pomodoro и свои таймеры' },
  { id: 'scene-profile', nav: 'Профиль', title: 'Прогресс, ранги и достижения' },
  { id: 'scene-final', nav: 'Старт', title: 'Начните сегодня' },
]

const threeRules = [
  { number: 3, label: 'задачи на день' },
  { number: 3, label: 'на неделю' },
  { number: 3, label: 'на месяц' },
  { number: 3, label: 'на год' },
]

const heroTags = ['фокус', 'привычки', 'цели', 'работа', 'спорт', 'учёба']
const orbitMarks = [
  [0, 2, 4, 6, 8],
  [1, 3, 5, 7],
  [0, 3, 6],
]

/* ---------- Доска ---------- */

type BoardNode = {
  id: string
  kind: 'branch' | 'milestone'
  name: string
  icon: string
  color: string
  tasks: number
  done: number
  completions: number
  streak: number
  x: number
  y: number
  delay: number
}

const boards = [
  { id: 'life', name: 'Жизнь', icon: 'home', color: 'var(--color-accent)', shared: false },
  { id: 'health', name: 'Здоровье', icon: 'heart-pulse', color: 'var(--color-success)', shared: true },
  { id: 'product', name: 'Продукт', icon: 'rocket', color: 'var(--color-warning)', shared: false },
]
const activeBoardId = ref('life')
const activeBoard = computed(() => boards.find((board) => board.id === activeBoardId.value))

const boardNodes: BoardNode[] = [
  {
    id: 'root',
    kind: 'branch',
    name: 'Главная ветка',
    icon: 'home',
    color: 'var(--color-accent)',
    tasks: 9,
    done: 4,
    completions: 0,
    streak: 0,
    x: 14,
    y: 50,
    delay: 0,
  },
  {
    id: 'base',
    kind: 'milestone',
    name: 'База',
    icon: 'target',
    color: 'var(--color-success)',
    tasks: 5,
    done: 3,
    completions: 21,
    streak: 6,
    x: 48,
    y: 22,
    delay: 90,
  },
  {
    id: 'volume',
    kind: 'milestone',
    name: 'Объём',
    icon: 'timer',
    color: 'var(--color-warning)',
    tasks: 4,
    done: 1,
    completions: 12,
    streak: 3,
    x: 48,
    y: 76,
    delay: 180,
  },
  {
    id: 'habits',
    kind: 'branch',
    name: 'Привычки',
    icon: 'heart-pulse',
    color: 'var(--gold)',
    tasks: 3,
    done: 3,
    completions: 0,
    streak: 0,
    x: 82,
    y: 50,
    delay: 270,
  },
]

const boardLinks = computed(() => {
  const find = (id: string) => boardNodes.find((node) => node.id === id)!
  const pairs: Array<[string, string, string]> = [
    ['root', 'base', 'var(--color-success)'],
    ['root', 'volume', 'var(--color-warning)'],
    ['base', 'habits', 'var(--gold)'],
  ]

  return pairs.map(([from, to, color], index) => {
    const a = find(from)
    const b = find(to)
    const midX = (a.x + b.x) / 2
    return {
      id: `${from}-${to}`,
      color,
      delay: index * 220,
      path: `M ${a.x} ${a.y} C ${midX} ${a.y}, ${midX} ${b.y}, ${b.x} ${b.y}`,
    }
  })
})

const presenceCursors = [
  { id: 'anna', name: 'Аня', initials: 'А', color: 'var(--color-success)', delay: 0 },
  { id: 'mark', name: 'Марк', initials: 'М', color: 'var(--color-warning)', delay: 1400 },
]

const boardNotes = [
  {
    icon: GitBranch,
    title: 'Ветка — направление',
    text: 'Здоровье, продукт, учёба. У каждой ветки своя иконка, цвет маркера и описание.',
  },
  {
    icon: Target,
    title: 'Этап — шаг внутри ветки',
    text: 'Этапы связываются между собой, а задачи и привычки крепятся к нужному этапу.',
  },
  {
    icon: TrendingUp,
    title: 'Прогресс собирается сам',
    text: 'Главная ветка читает этапы и показывает, сколько закрыто за день, неделю, месяц и год.',
  },
]

/* ---------- Пять шагов ---------- */

type FlowStep = {
  key: 'board' | 'branch' | 'milestone' | 'bind' | 'run'
  title: string
  note: string
  caption: string
  badge: string
}

const flowSteps: FlowStep[] = [
  {
    key: 'board',
    title: 'Создайте доску',
    note: 'Название, иконка, цвет',
    caption: 'Отдельная доска под каждое направление: работа, здоровье, учёба.',
    badge: 'Шаг 1',
  },
  {
    key: 'branch',
    title: 'Добавьте ветку',
    note: 'Смысл и маркер',
    caption: 'Ветка — это цель или направление. Внутри неё появится дерево этапов.',
    badge: 'Шаг 2',
  },
  {
    key: 'milestone',
    title: 'Разбейте на этапы',
    note: 'Шаги внутри ветки',
    caption: 'Этап — отрезок пути. У него своя иконка, цвет и описание.',
    badge: 'Шаг 3',
  },
  {
    key: 'bind',
    title: 'Привяжите задачи и привычки',
    note: 'Что делать внутри этапа',
    caption: 'Задачи и привычки крепятся к этапу. Пустые этапы видно сразу.',
    badge: 'Шаг 4',
  },
  {
    key: 'run',
    title: 'Выполняйте',
    note: 'Даши и проценты',
    caption: 'Отмечайте выполненное: даши заполняются, ветка считает прогресс.',
    badge: 'Шаг 5',
  },
]

const activeStepKey = ref<FlowStep['key']>('board')
const activeStepIndex = computed(() =>
  Math.max(
    0,
    flowSteps.findIndex((step) => step.key === activeStepKey.value)
  )
)
const activeStep = computed(() => flowSteps[activeStepIndex.value])
const flowProgress = computed(() => (activeStepIndex.value + 1) / flowSteps.length)

const previewBoard = reactive({
  name: 'Здоровье',
  icon: 'heart-pulse',
  color: 'var(--color-success)',
})
const flowBranch = reactive({
  name: 'Полумарафон',
  description: '12 недель до старта',
  color: 'var(--color-success)',
})
const flowMilestone = reactive({
  name: 'База',
  icon: 'target',
  color: 'var(--color-warning)',
})
const bindHabits = [
  { title: 'Зарядка 20 минут', color: 'var(--color-success)' },
  { title: 'Сон до 23:30', color: 'var(--gold)' },
]
const bindTasks = ['Кросс 6 км', 'Силовая 40 минут', 'Растяжка после бега']
const runRows = [
  { title: 'Кросс 6 км', meta: 'сегодня', done: true },
  { title: 'Растяжка 10 минут', meta: 'сегодня', done: true },
  { title: 'Силовая 40 минут', meta: 'завтра', done: false },
  { title: 'Сон до 23:30', meta: 'привычка', done: true },
]
const runPercent = computed(() =>
  Math.round((runRows.filter((row) => row.done).length / runRows.length) * 100)
)

function selectStep(key: FlowStep['key']) {
  activeStepKey.value = key
}

function nextStep() {
  const next = flowSteps[(activeStepIndex.value + 1) % flowSteps.length]
  activeStepKey.value = next.key
}

/* ---------- Задачи ---------- */

const taskModes = [
  { key: 'create' as const, label: 'Создание' },
  { key: 'edit' as const, label: 'Редактирование' },
]
const taskMode = ref<'create' | 'edit'>('create')

const taskTypeOptions: AppSelectOption[] = [
  { label: 'Сегодня', value: 'TODAY' },
  { label: 'На дату', value: 'SCHEDULED' },
  { label: 'Привычка', value: 'HABIT' },
]

const accentOptions = [
  { label: 'Акцент', value: 'var(--color-accent)' },
  { label: 'Успех', value: 'var(--color-success)' },
  { label: 'Внимание', value: 'var(--color-warning)' },
  { label: 'Ошибка', value: 'var(--color-error)' },
  { label: 'Золото', value: 'var(--gold)' },
]

const demoTagOptions = [
  { id: 'focus', name: '#фокус', color: 'var(--color-accent)' },
  { id: 'health', name: '#здоровье', color: 'var(--color-success)' },
  { id: 'work', name: '#работа', color: 'var(--color-warning)' },
  { id: 'study', name: '#учёба', color: 'var(--gold)' },
  { id: 'home', name: '#дом', color: 'var(--color-error)' },
]

const taskDraft = reactive({
  title: 'Кросс 6 км',
  description: 'Спокойный темп, пульс до 150. Растяжка после.',
  type: 'TODAY',
  time: '07:30',
  tags: ['health', 'focus'] as string[],
  accent: 'var(--color-success)',
  createBranch: false,
  bindMilestone: true,
})

const activeTaskType = computed(
  () => taskTypeOptions.find((option) => option.value === taskDraft.type) ?? taskTypeOptions[0]
)
const activeTags = computed(() =>
  demoTagOptions.filter((tag) => taskDraft.tags.includes(tag.id))
)
const isCustomAccent = computed(
  () => !accentOptions.some((option) => option.value === taskDraft.accent)
)

const taskFacts = [
  {
    order: 3,
    icon: Layers,
    title: 'Форма одна на всё',
    text: 'Создание и правка идут через одну форму: меняется только заголовок и кнопка.',
  },
  {
    order: 4,
    icon: Palette,
    title: 'Цвет маркера',
    text: 'Системная палитра или свой цвет из круга. Выбор сразу виден на карточке.',
  },
  {
    order: 5,
    icon: Zap,
    title: 'Быстрые действия',
    text: 'Теги, время, ветка по задаче и привязка к этапу — на одном экране.',
  },
]

function toggleTag(id: string) {
  taskDraft.tags = taskDraft.tags.includes(id)
    ? taskDraft.tags.filter((tag) => tag !== id)
    : [...taskDraft.tags, id]
}

function setTaskAccent(color: string) {
  taskDraft.accent = color
}

/* ---------- Общая доска ---------- */

const members = [
  { id: 'me', name: 'Сергей', initials: 'С', role: 'Владелец', state: 'редактирует', stateKind: 'is-edit', color: 'var(--color-accent)' },
  { id: 'anna', name: 'Аня', initials: 'А', role: 'Редактор', state: 'на доске', stateKind: 'is-online', color: 'var(--color-success)' },
  { id: 'mark', name: 'Марк', initials: 'М', role: 'Зритель', state: 'смотрит', stateKind: 'is-view', color: 'var(--color-warning)' },
]

const sharedRows = [
  { initials: 'А', color: 'var(--color-success)', title: 'Этап «Объём»: добавила задачу «Темповый бег 8 км»', time: 'сейчас', armed: true },
  { initials: 'М', color: 'var(--color-warning)', title: 'Отметил «Кросс 6 км» выполненным', time: '2 мин', armed: false },
  { initials: 'А', color: 'var(--color-success)', title: 'Сдвинула привычку «Сон до 23:30» на этап «База»', time: '9 мин', armed: false },
]

const togetherNotes = [
  { title: 'Роли и доступ', text: 'Владелец, редактор, зритель. Права проверяются на каждое изменение.' },
  { title: 'Живые курсоры', text: 'Видно, кто где на доске. Курсор гаснет, когда человек уходит.' },
  { title: 'История правок', text: 'Список изменений по участникам: кто что добавил и когда.' },
]

/* ---------- Аналитика ---------- */

type WidgetKey = 'week' | 'habits' | 'radar' | 'heat' | 'hours' | 'weight'

type Widget = {
  key: WidgetKey
  title: string
  subtitle: string
  aside: string
  value: string
  aria: string
  trend: string
  footNote: string
  icon: Component
}

const widgets: Widget[] = [
  {
    key: 'week',
    title: 'Прогресс недели',
    subtitle: 'Закрытые задачи по дням',
    aside: '7 дней',
    value: '31',
    aria: 'Столбцы закрытых задач по дням недели',
    trend: '+12%',
    footNote: 'Лучший день — среда',
    icon: BarChart3,
  },
  {
    key: 'habits',
    title: 'Привычки',
    subtitle: 'Выполнение за 30 дней',
    aside: '4 привычки',
    value: '78%',
    aria: 'Кольца выполнения привычек',
    trend: '+6%',
    footNote: 'Серия 18 дней',
    icon: Flame,
  },
  {
    key: 'radar',
    title: 'Баланс направлений',
    subtitle: 'Радар по веткам',
    aside: '5 веток',
    value: '0,72',
    aria: 'Радар распределения усилий по веткам',
    trend: '+4%',
    footNote: 'Здоровье догоняет работу',
    icon: Target,
  },
  {
    key: 'heat',
    title: 'Теплокарта',
    subtitle: 'Активность за 12 недель',
    aside: '84 дня',
    value: '62',
    aria: 'Теплокарта активности по дням',
    trend: '+9%',
    footNote: 'Пустых дней — 11',
    icon: LayoutGrid,
  },
  {
    key: 'hours',
    title: 'Часы фокуса',
    subtitle: 'Когда вы продуктивны',
    aside: '24 часа',
    value: '4,5 ч',
    aria: 'Столбцы фокус-сессий по часам',
    trend: '+21%',
    footNote: 'Пик — 9:00 и 20:00',
    icon: LineChart,
  },
  {
    key: 'weight',
    title: 'Вес',
    subtitle: 'Динамика за 30 дней',
    aside: '30 дней',
    value: '250,1',
    aria: 'Линия динамики веса с отметками начала и конца',
    trend: '−2,3',
    footNote: 'Дефицит идёт с 24-го числа',
    icon: TrendingUp,
  },
]

const activeWidgetKey = ref<WidgetKey>('week')
const activeWidget = computed(
  () => widgets.find((widget) => widget.key === activeWidgetKey.value) ?? widgets[0]
)

const weekBars = [
  { label: 'пн', value: 48, index: 0 },
  { label: 'вт', value: 66, index: 1 },
  { label: 'ср', value: 92, index: 2 },
  { label: 'чт', value: 54, index: 3 },
  { label: 'пт', value: 74, index: 4 },
  { label: 'сб', value: 38, index: 5 },
  { label: 'вс', value: 30, index: 6 },
]

const habitRings = [
  { label: 'Зарядка', value: 86, color: 'var(--color-success)' },
  { label: 'Чтение', value: 72, color: 'var(--gold)' },
  { label: 'Сон', value: 64, color: 'var(--color-accent)' },
  { label: 'Вода', value: 90, color: 'var(--color-warning)' },
]

const radarAxes = [
  { label: 'Здоровье', x: 50, y: 10 },
  { label: 'Работа', x: 88, y: 38 },
  { label: 'Учёба', x: 74, y: 86 },
  { label: 'Дом', x: 26, y: 86 },
  { label: 'Отдых', x: 12, y: 38 },
]

function radarPolygon(scale: number) {
  return radarAxes
    .map((axis) => `${50 + (axis.x - 50) * scale},${50 + (axis.y - 50) * scale}`)
    .join(' ')
}

function heatLevel(index: number) {
  const wave = Math.sin(index * 1.7) + Math.cos(index * 0.6)
  if (wave > 1.1) return 4
  if (wave > 0.4) return 3
  if (wave > -0.2) return 2
  if (wave > -0.9) return 1
  return 0
}

const heatCells = Array.from({ length: 84 }, (_, index) => ({ index, level: heatLevel(index) }))
const profileHeat = Array.from({ length: 48 }, (_, index) => ({
  index,
  level: heatLevel(index + 7),
}))

const hourBars = [
  { label: '6', value: 18 },
  { label: '9', value: 88 },
  { label: '12', value: 62 },
  { label: '15', value: 48 },
  { label: '18', value: 70 },
  { label: '21', value: 96 },
]

const orbitStage = ref<HTMLElement | null>(null)
const orbitNodes: HTMLElement[] = []
const orbitPhase = ref(0)
let orbitFrame: number | null = null

function bindOrbitNode(el: Element | ComponentPublicInstance | null, index: number) {
  if (el instanceof HTMLElement) orbitNodes[index] = el
}

function placeOrbitNodes(phase: number) {
  const stage = orbitStage.value
  if (!stage) return
  const radiusX = stage.clientWidth / 2 - orbitNodes[0]?.offsetWidth / 2 || 0
  const radiusY = stage.clientHeight / 2 - orbitNodes[0]?.offsetHeight / 2 || 0

  orbitNodes.forEach((node, index) => {
    if (!node) return
    const angle = phase + (index / orbitNodes.length) * Math.PI * 2
    const x = Math.cos(angle) * radiusX
    const y = Math.sin(angle) * radiusY
    node.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px))`
  })
}

function spinOrbit() {
  orbitPhase.value += 0.0022
  placeOrbitNodes(orbitPhase.value)
  orbitFrame = window.requestAnimationFrame(spinOrbit)
}

function focusWidget(key: WidgetKey) {
  activeWidgetKey.value = key
  orbitPhase.value = (widgets.findIndex((widget) => widget.key === key) / widgets.length) * Math.PI * 2
  placeOrbitNodes(orbitPhase.value)
}

function stepWidget(direction: 1 | -1) {
  const index = widgets.findIndex((widget) => widget.key === activeWidgetKey.value)
  const next = widgets[(index + direction + widgets.length) % widgets.length]
  focusWidget(next.key)
}

const activeWidgetIndex = computed(() =>
  Math.max(
    1,
    widgets.findIndex((widget) => widget.key === activeWidgetKey.value) + 1
  )
)

const weightPoints = [
  { x: 22, y: 42, label: '252,4' },
  { x: 96, y: 44, label: '' },
  { x: 168, y: 78, label: '' },
  { x: 232, y: 74, label: '' },
  { x: 288, y: 104, label: '250,1' },
]

const weightPath = 'M 22 42 C 70 40, 120 76, 168 78 C 210 80, 250 98, 288 104'

/* ---------- Агент ---------- */

type AgentRow = {
  id: string
  role: 'user' | 'assistant'
  text: string
  links?: Array<{ kind: string; label: string }>
}

const agentRows: AgentRow[] = [
  {
    id: 'ask',
    role: 'user' as const,
    text: 'Подготовь меня к полумарафону за 12 недель. Тренировки утром, три раза в неделю.',
  },
  {
    id: 'answer',
    role: 'assistant' as const,
    text: 'Собрал ветку «Полумарафон» на доске «Здоровье»: три этапа по четыре недели, девять задач и две привычки. Цвет маркера — зелёный, конфликтов по времени нет.',
    links: [
      { kind: 'Ветка', label: 'Полумарафон' },
      { kind: 'Этап', label: 'База, 4 недели' },
      { kind: 'Задачи', label: '9 задач' },
    ],
  },
]

const agentHints = ['План на неделю', 'Разбей цель на этапы', 'Что горит сегодня']
const agentTyping = ref(true)
const visibleRowCount = ref(0)
const visibleRows = computed(() => agentRows.slice(0, visibleRowCount.value))
const agentStarted = ref(false)

const agentPlan = [
  { title: 'База', note: '4 недели · лёгкий бег', count: '9 задач' },
  { title: 'Объём', note: '4 недели · длинные кроссы', count: '7 задач' },
  { title: 'Пик и разгрузка', note: '4 недели · темп и восстановление', count: '5 задач' },
]

const agentCapabilities = [
  {
    order: 3,
    icon: Users,
    title: 'Видит доску',
    text: 'Учитывает ветки, этапы, привычки и занятость, прежде чем что-то создать.',
  },
  {
    order: 4,
    icon: Sparkles,
    title: 'Планирует сам',
    text: 'Раскладывает цель по неделям, расставляет приоритеты и предлагает время.',
  },
  {
    order: 5,
    icon: Check,
    title: 'Спрашивает подтверждение',
    text: 'Перед массовыми правками показывает, что именно изменит.',
  },
]

/* ---------- Таймер ---------- */

type Preset = { key: string; label: string; minutes: number; custom: boolean }

const presets = ref<Preset[]>([
  { key: 'pomodoro', label: 'Pomodoro', minutes: 25, custom: false },
  { key: 'deep', label: 'Глубокий', minutes: 50, custom: false },
  { key: 'sprint', label: 'Спринт', minutes: 90, custom: false },
])
const activePresetKey = ref('pomodoro')
const secondsLeft = ref(25 * 60)
const isRunning = ref(false)
const completedSessions = ref(3)
let timerId: number | null = null

const activePreset = computed(
  () => presets.value.find((preset) => preset.key === activePresetKey.value) ?? presets.value[0]
)
const totalSeconds = computed(() => activePreset.value.minutes * 60)
const sessionPercent = computed(() =>
  totalSeconds.value === 0
    ? 0
    : Math.min(100, Math.round(((totalSeconds.value - secondsLeft.value) / totalSeconds.value) * 100))
)
const formattedTime = computed(() => {
  const minutes = Math.floor(secondsLeft.value / 60)
  const seconds = secondsLeft.value % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
})
const sessionWord = computed(() => {
  const count = completedSessions.value
  if (count % 10 === 1 && count % 100 !== 11) return 'сессия'
  if ([2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100)) return 'сессии'
  return 'сессий'
})

const ringTicks = computed(() =>
  Array.from({ length: 60 }, (_, index) => ({
    index,
    angle: index * 6,
    active: index / 60 <= sessionPercent.value / 100,
  }))
)

function setPreset(key: string) {
  activePresetKey.value = key
  secondsLeft.value = activePreset.value.minutes * 60
}

function onPresetMinutes(key: string, event: Event) {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  const target = presets.value.find((preset) => preset.key === key)
  if (!target || !Number.isFinite(value)) return
  target.minutes = Math.min(180, Math.max(1, Math.round(value)))
  if (key === activePresetKey.value) secondsLeft.value = target.minutes * 60
}

function addPreset() {
  const index = presets.value.filter((preset) => preset.custom).length + 1
  const key = `custom-${Date.now()}`
  presets.value = [
    ...presets.value,
    { key, label: index === 1 ? 'Свой' : `Свой ${index}`, minutes: 15, custom: true },
  ]
  setPreset(key)
}

function removePreset(key: string) {
  presets.value = presets.value.filter((preset) => preset.key !== key)
  if (activePresetKey.value === key) setPreset(presets.value[0].key)
}

function toggleTimer() {
  isRunning.value = !isRunning.value
}

function resetTimer() {
  isRunning.value = false
  secondsLeft.value = totalSeconds.value
}

function tick() {
  if (!isRunning.value) return
  if (secondsLeft.value > 0) {
    secondsLeft.value -= 1
    return
  }
  completedSessions.value += 1
  secondsLeft.value = totalSeconds.value
  isRunning.value = false
}

/* ---------- Профиль ---------- */

const badges = [
  {
    title: 'Серия',
    hint: '3 дня подряд',
    percent: 100,
    icon: Flame,
    color: 'var(--color-warning)',
  },
  {
    title: 'Марафон',
    hint: '7 дней подряд',
    percent: 71,
    icon: Trophy,
    color: 'var(--gold)',
  },
  {
    title: 'Золото',
    hint: '3 000 очков лиги',
    percent: 96,
    icon: Zap,
    color: 'var(--color-success)',
  },
  {
    title: 'Хранитель',
    hint: '30 привычек закрыто',
    percent: 44,
    icon: Heart,
    color: 'var(--color-error)',
  },
]

/* ---------- Системное ---------- */

function finishOnboarding() {
  onboardingStore.markAsSeen()
  if (authStore.isAuthenticated) {
    router.push('/')
    return
  }
  router.push('/register')
}

function startDemo() {
  onboardingStore.markAsSeen()
  accessStore.wipeLocalWorkspace({ markFresh: false })
  accessStore.startDemo()
  void seedDemoWorkspaceIfNeeded().finally(() => {
    router.push('/')
  })
}

function scrollToScene(id: string) {
  const container = scrollContainer.value
  const target = document.getElementById(id)
  if (!container || !target) return
  container.scrollTo({ top: target.offsetTop, behavior: reducedMotion.value ? 'auto' : 'smooth' })
  activeSceneId.value = id
}

const sceneNumber = computed(() => {
  const index = scenes.findIndex((scene) => scene.id === activeSceneId.value)
  return String((index < 0 ? 0 : index) + 1).padStart(2, '0')
})

function stepScene(direction: 1 | -1) {
  const index = scenes.findIndex((scene) => scene.id === activeSceneId.value)
  const next = scenes[Math.min(scenes.length - 1, Math.max(0, index + direction))]
  if (next) scrollToScene(next.id)
}

function handleScroll() {
  const container = scrollContainer.value
  if (!container) return
  const scrollable = container.scrollHeight - container.clientHeight
  progress.value = scrollable > 0 ? Math.min(1, container.scrollTop / scrollable) : 0

  const probe = container.scrollTop + container.clientHeight * 0.4
  let current = scenes[0].id
  for (const scene of scenes) {
    const element = document.getElementById(scene.id)
    if (element && element.offsetTop <= probe) current = scene.id
  }
  activeSceneId.value = current
  if (current === 'scene-agent') startAgentSequence()
}

function handleKeydown(event: KeyboardEvent) {
  const tag = (event.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

  const index = scenes.findIndex((scene) => scene.id === activeSceneId.value)
  if (event.key === 'ArrowDown' || event.key === 'PageDown') {
    event.preventDefault()
    const next = scenes[Math.min(scenes.length - 1, index + 1)]
    if (next) scrollToScene(next.id)
    return
  }
  if (event.key === 'ArrowUp' || event.key === 'PageUp') {
    event.preventDefault()
    const prev = scenes[Math.max(0, index - 1)]
    if (prev) scrollToScene(prev.id)
    return
  }
  if (event.key === 'Home') {
    event.preventDefault()
    scrollToScene(scenes[0].id)
    return
  }
  if (event.key === 'End') {
    event.preventDefault()
    scrollToScene(scenes[scenes.length - 1].id)
  }
}

let revealObserver: IntersectionObserver | null = null
let agentTimeouts: number[] = []

function startAgentSequence() {
  if (agentStarted.value) return
  agentStarted.value = true
  const timings = reducedMotion.value ? [0, 0, 0] : [400, 1600, 3200]
  agentTimeouts = timings.map((delay, index) =>
    window.setTimeout(() => {
      if (index === 0) visibleRowCount.value = 1
      if (index === 1) {
        agentTyping.value = true
      }
      if (index === 2) {
        agentTyping.value = false
        visibleRowCount.value = agentRows.length
      }
    }, delay)
  )
}

onMounted(() => {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = query.matches
  query.addEventListener('change', (event) => {
    applyMotionPreference(event.matches)
  })

  handleScroll()
  window.addEventListener('keydown', handleKeydown)

  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in')
          revealObserver?.unobserve(entry.target)
        }
      }
    },
    { threshold: 0.18, root: scrollContainer.value }
  )
  document.querySelectorAll('[data-reveal]').forEach((element) => revealObserver?.observe(element))

  if (!reducedMotion.value) {
    timerId = window.setInterval(tick, 1000)
    orbitFrame = window.requestAnimationFrame(spinOrbit)
  } else {
    visibleRowCount.value = agentRows.length
    agentTyping.value = false
    agentStarted.value = true
    placeOrbitNodes(orbitPhase.value)
  }

  window.addEventListener('resize', handleResize)
})

function handleResize() {
  placeOrbitNodes(orbitPhase.value)
}

function applyMotionPreference(matches: boolean) {
  reducedMotion.value = matches
  if (matches) {
    if (orbitFrame !== null) {
      window.cancelAnimationFrame(orbitFrame)
      orbitFrame = null
    }
    if (timerId !== null) {
      window.clearInterval(timerId)
      timerId = null
    }
    visibleRowCount.value = agentRows.length
    agentTyping.value = false
    agentStarted.value = true
    placeOrbitNodes(orbitPhase.value)
    return
  }

  if (orbitFrame === null) orbitFrame = window.requestAnimationFrame(spinOrbit)
  if (timerId === null) timerId = window.setInterval(tick, 1000)
}

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', handleResize)
  revealObserver?.disconnect()
  agentTimeouts.forEach((id) => window.clearTimeout(id))
  if (timerId !== null) window.clearInterval(timerId)
  if (orbitFrame !== null) window.cancelAnimationFrame(orbitFrame)
})
</script>

<style scoped lang="scss">
.onboarding {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: var(--color-bg);
  color: var(--color-text-primary);

  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(120% 80% at 82% 12%, color-mix(in srgb, var(--color-accent) 12%, transparent), transparent 62%),
      radial-gradient(90% 70% at 12% 88%, color-mix(in srgb, var(--color-success) 10%, transparent), transparent 60%);
    pointer-events: none;
  }
}

.scroll-container {
  position: absolute;
  inset: 0;
  overflow-x: hidden;
  overflow-y: auto;
  scroll-behavior: smooth;
  overscroll-behavior-y: contain;
}

.is-reduced .scroll-container {
  scroll-behavior: auto;
}

.scroll-progress {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  height: 3px;
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  z-index: 6;
}

.scroll-progress__fill {
  display: block;
  height: 100%;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--color-accent), var(--color-success));
  transition: transform var(--duration-fast) var(--ease-standard);
}

.top-bar {
  position: absolute;
  inset-block-start: 0;
  inset-inline: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
  padding: var(--space-3) var(--panel-padding);
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.brand__mark {
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  letter-spacing: 0.12em;
  color: var(--color-text-primary);
}

.top-bar__actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.skip-btn {
  @include surface-panel;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--touch-target);
  padding-inline: var(--space-4);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    border-color var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
  }
}

.scene-nav {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-end: var(--space-4);
  z-index: 5;
  display: grid;
  gap: var(--space-2);
  transform: translateY(-50%);
}

.scene-dot {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  min-height: var(--space-6);
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
    border-radius: var(--radius-sm);
  }
}

.scene-dot__mark {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 22%, transparent);
  transition:
    background var(--transition-standard),
    transform var(--transition-standard);
}

.scene-dot__text {
  @include text-ellipsis;
  max-width: 0;
  overflow: hidden;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  opacity: 0;
  white-space: nowrap;
  transition:
    max-width var(--transition-standard),
    opacity var(--transition-standard);
}

.scene-dot.active {
  color: var(--color-text-primary);

  .scene-dot__mark {
    background: var(--color-accent);
    transform: scale(1.3);
  }
}

.scene-nav:hover .scene-dot__text,
.scene-dot:focus-visible .scene-dot__text {
  max-width: 9rem;
  opacity: 1;
}

.scene-counter {
  justify-self: end;
  padding-bottom: var(--space-2);
  border-bottom: var(--ui-border);
}

.scene-arrows {
  display: grid;
  gap: var(--space-2);
  justify-items: end;
  padding-top: var(--space-2);
  border-top: var(--ui-border);
}

.meta-caps {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.16em;
  line-height: var(--leading-none);
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.round-btn {
  display: grid;
  place-items: center;
  width: var(--touch-target);
  height: var(--touch-target);
  padding: 0;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
  color: var(--color-text-primary);
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard),
    box-shadow var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    box-shadow: 0 0 20px color-mix(in srgb, var(--color-accent) 18%, transparent);
  }

  &:active {
    transform: scale(0.94);
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
  }
}

.scene {
  position: relative;
  display: grid;
  place-items: center;
  min-height: 100%;
  padding: var(--space-16) var(--panel-padding) var(--space-12);
}

.scene__inner {
  display: grid;
  gap: var(--space-8);
  width: min(100%, 1120px);
  min-width: 0;
}

.scene-head {
  display: grid;
  gap: var(--space-3);
  max-width: 62ch;
}

.kicker {
  @include meta-text;
  margin: 0;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.14em;
}

.scene-title {
  @include heading-2;
  margin: 0;
}

.scene-lede {
  @include body-text;
  margin: 0;
  color: var(--color-text-secondary);
}

.reveal {
  opacity: 0;
  transform: translate3d(0, var(--space-4), 0);
  transition:
    opacity var(--duration-emphasized) var(--ease-emphasized),
    transform var(--duration-emphasized) var(--ease-emphasized);
  transition-delay: calc(var(--reveal-i, 0) * 70ms);
}

.reveal.is-in {
  opacity: 1;
  transform: none;
}

.is-reduced .reveal {
  opacity: 1;
  transform: none;
  transition: none;
}

/* Hero */

.hero-grid {
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  align-items: center;
  gap: var(--space-12);
}

.hero-copy {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.hero-title {
  margin: 0;
  font-size: var(--heading-hero);
  font-weight: var(--weight-semibold);
  line-height: var(--heading-display-leading);
  letter-spacing: var(--heading-display-tracking);
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}

.hero-rule {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    @include nest-shell(var(--radius-md), var(--space-2));
    display: grid;
    gap: var(--space-1);
    border: var(--ui-border);
    background: var(--glass-surface);
  }

  strong {
    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
    color: var(--color-text-primary);
  }

  span {
    @include meta-text;
    color: var(--color-text-muted);
  }
}

.hero-visual {
  position: relative;
  display: grid;
  place-items: center;
  min-height: var(--space-16);
  min-width: 0;
}

.hero-orbit {
  position: relative;
  display: grid;
  place-items: center;
  width: calc(var(--space-16) * 3);
  height: calc(var(--space-16) * 3);
}

.hero-orbit__core {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--space-12);
  height: var(--space-12);
  border-radius: var(--radius-full);
  background: radial-gradient(circle at 35% 30%, color-mix(in srgb, var(--color-accent) 60%, transparent), transparent 70%);
  border: var(--ui-border);
  box-shadow: 0 0 40px color-mix(in srgb, var(--color-accent) 18%, transparent);
}

.hero-orbit__pulse {
  width: var(--space-4);
  height: var(--space-4);
  border-radius: var(--radius-full);
  background: var(--color-accent);
  animation: core-pulse 4s var(--ease-standard) infinite;
}

.hero-orbit__ring {
  position: absolute;
  inset: 0;
  margin: auto;
  border-radius: var(--radius-full);
  border: var(--ui-border);
  animation: ring-spin linear infinite;
}

.ring-1 {
  --ring-radius: calc(var(--space-16) * 0.8);
  width: calc(var(--space-16) * 1.6);
  height: calc(var(--space-16) * 1.6);
  animation-duration: 26s;
}

.ring-2 {
  --ring-radius: calc(var(--space-16) * 1.1);
  width: calc(var(--space-16) * 2.2);
  height: calc(var(--space-16) * 2.2);
  animation-duration: 38s;
  animation-direction: reverse;
}

.ring-3 {
  --ring-radius: calc(var(--space-16) * 1.4);
  width: calc(var(--space-16) * 2.8);
  height: calc(var(--space-16) * 2.8);
  animation-duration: 52s;
}

.hero-orbit__mark {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 50%;
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--mark-color);
  transform: translate(-50%, -50%) rotate(calc(var(--mark-i) * 45deg))
    translateY(calc(var(--ring-radius) * -1));
}

.hero-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin: var(--space-4) 0 0;
  padding: 0;
  list-style: none;
}

.hero-tag {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--space-6);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  animation: tag-float 9s var(--ease-standard) infinite;
  animation-delay: calc(var(--tag-i) * -1.2s);
}

.scroll-hint {
  @include meta-text;
  position: absolute;
  inset-block-end: var(--space-6);
  inset-inline-start: 50%;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--space-6);
  padding-inline: var(--space-3);
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  cursor: pointer;
  transform: translateX(-50%);
}

@keyframes core-pulse {
  0%,
  100% {
    transform: scale(1);
    opacity: 1;
  }

  50% {
    transform: scale(0.7);
    opacity: 0.6;
  }
}

@keyframes ring-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes tag-float {
  0%,
  100% {
    transform: translateY(0);
  }

  50% {
    transform: translateY(calc(var(--space-1) * -1));
  }
}

/* Доска */

.board-stage {
  display: grid;
  gap: 0;
  overflow: hidden;
}

.board-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
  padding: var(--space-3) var(--space-4);
  border-bottom: var(--ui-border);
}

.board-tabs {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.board-tab {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--space-9);
  height: var(--space-9);
  padding: 0;
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    background var(--transition-standard),
    border-color var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
  }

  &.active {
    color: var(--board-mark);
    border-color: color-mix(in srgb, var(--board-mark) 45%, transparent);
    background: color-mix(in srgb, var(--board-mark) 12%, transparent);
  }
}

.board-tab__live {
  position: absolute;
  inset-block-end: calc(var(--space-1) * -1);
  inset-inline-end: calc(var(--space-1) * -1);
  color: var(--color-success);
}

.board-tab--add {
  border-style: dashed;
}

.board-status {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.board-status__dot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-success);
  animation: core-pulse 3s var(--ease-standard) infinite;
}

.board-canvas {
  position: relative;
  aspect-ratio: 16 / 9;
  background-image: radial-gradient(color-mix(in srgb, var(--color-text-primary) 8%, transparent) 1px, transparent 0);
  background-size: var(--space-6) var(--space-6);
}

.board-links {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.board-link {
  fill: none;
  stroke: var(--link-color);
  stroke-width: 1.5;
  stroke-dasharray: 6 6;
  vector-effect: non-scaling-stroke;
  opacity: 0.75;
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--link-color) 45%, transparent));
  animation: link-flow 2.4s linear infinite;
  animation-delay: var(--link-delay);
}

.board-node {
  position: absolute;
  display: grid;
  gap: var(--space-2);
  width: 26%;
  min-width: 0;
  padding: var(--panel-padding);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--board-card-surface);
  transform: translate(-50%, -50%);
  transition:
    border-color var(--transition-standard),
    transform var(--transition-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--node-color) 45%, transparent);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--node-color) 22%, transparent),
      0 16px 40px color-mix(in srgb, var(--node-color) 18%, transparent);
    transform: translate(-50%, -50%) scale(1.02);
  }
}

.board-node__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.board-node__icon {
  display: grid;
  place-items: center;
  color: var(--node-color);
}

.board-node__marker {
  width: var(--space-1);
  height: var(--space-4);
  margin-inline-start: auto;
  border-radius: var(--radius-full);
  background: var(--node-color);
}

.board-node__edit {
  display: grid;
  place-items: center;
  width: var(--space-6);
  height: var(--space-6);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.board-node__title {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;

  h3 {
    @include heading-3;
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    font-size: var(--text-sm);
  }
}

.board-node__toggle {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-5);
  height: var(--space-5);
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.board-node__foot {
  display: grid;
  gap: var(--space-2);
  margin-top: auto;
}

.board-node__meta {
  @include meta-text;
  margin: 0;
}

.progress-dashes {
  display: flex;
  gap: var(--space-1);
  width: 100%;
}

.dash {
  flex: 1;
  height: 3px;
  border-radius: var(--radius-full);
  background: var(--ui-border-color);
  transition:
    background var(--transition-standard),
    box-shadow var(--transition-standard);

  &.filled {
    background: var(--node-color, var(--color-accent));
    box-shadow: 0 0 10px color-mix(in srgb, var(--node-color, var(--color-accent)) 60%, transparent);
  }
}

.habit-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.habit-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
}

.board-node.is-complete {
  border-color: color-mix(in srgb, var(--color-success) 40%, transparent);
}

.board-cursor {
  position: absolute;
  left: 18%;
  top: 62%;
  display: flex;
  align-items: flex-start;
  gap: var(--space-1);
  color: var(--cursor-color);
  animation: cursor-drift 18s var(--ease-standard) infinite;
  animation-delay: var(--cursor-delay);

  svg {
    width: var(--space-5);
    height: var(--space-6);
    fill: currentColor;
    filter: drop-shadow(0 2px 6px color-mix(in srgb, var(--color-bg) 60%, transparent));
  }
}

.board-cursor__label {
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: var(--cursor-color);
  color: var(--color-text-inverse);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
}

.board-cursor:nth-of-type(2) {
  left: 62%;
  top: 30%;
}

.board-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-3);
  border-top: var(--ui-border);
  background: var(--board-toolbar-surface);
}

.board-toolbar__search {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.board-toolbar__divider {
  width: 1px;
  height: var(--space-5);
  background: var(--ui-border-color);
}

.board-toolbar__item {
  display: grid;
  place-items: center;
  width: var(--control-height-md);
  height: var(--control-height-md);
  border-radius: var(--radius-sm);
  color: var(--color-text-secondary);

  &.is-accent {
    color: var(--color-accent);
  }
}

@keyframes link-flow {
  to {
    stroke-dashoffset: -24;
  }
}

@keyframes cursor-drift {
  0% {
    left: 18%;
    top: 62%;
  }

  25% {
    left: 56%;
    top: 34%;
  }

  50% {
    left: 34%;
    top: 14%;
  }

  75% {
    left: 66%;
    top: 68%;
  }

  100% {
    left: 18%;
    top: 62%;
  }
}

.board-notes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--panel-gap);
  margin: 0;
  padding: 0;
  list-style: none;
}

.board-note {
  @include nest-shell(var(--radius-md), var(--panel-padding));
  display: flex;
  gap: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);

  h3 {
    @include heading-3;
    margin: 0;
    font-size: var(--text-sm);
  }

  p {
    @include body-text;
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }
}

.board-note__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-text-primary);
}

/* Пять шагов */

.flow-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
  gap: var(--space-8);
  align-items: start;
}

.flow-steps {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.flow-step {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  border: var(--ui-border);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
  }

  &.active {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }

  &.done {
    color: var(--color-text-primary);
  }
}

.flow-step__index {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-6);
  height: var(--space-6);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
}

.flow-step.active .flow-step__index {
  background: var(--color-accent);
  color: var(--color-text-inverse);
}

.flow-step__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  strong {
    @include text-ellipsis;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  em {
    @include text-ellipsis;
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-style: normal;
  }
}

.flow-meter {
  position: relative;
  height: var(--space-1);
  margin-top: var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  overflow: hidden;
}

.flow-meter__fill {
  display: block;
  height: 100%;
  transform-origin: left center;
  background: var(--color-accent);
  box-shadow: 0 0 12px color-mix(in srgb, var(--color-accent) 55%, transparent);
  transition: transform var(--duration-emphasized) var(--ease-emphasized);
}

.flow-preview {
  display: grid;
  gap: var(--space-4);
  min-height: 22rem;
}

.preview-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--panel-gap);
}

.preview-head__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  h3 {
    @include heading-3;
    margin: 0;
  }

  p {
    @include meta-text;
    margin: 0;
  }
}

.preview-body {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.preview-board {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: flex;
  align-items: center;
  gap: var(--space-3);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 8%, transparent);
}

.preview-board__mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--control-height-lg);
  height: var(--control-height-lg);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--preview-mark) 18%, transparent);
  color: var(--preview-mark);
}

.preview-board__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  strong {
    @include text-ellipsis;
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
  }

  em {
    @include meta-text;
    font-style: normal;
  }
}

.preview-fields {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.bind-list {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.bind-item {
  @include nest-item;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);

  svg {
    margin-inline-start: auto;
    color: var(--color-success);
  }
}

.bind-item__dot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--bind-color);
}

.preview-run {
  display: grid;
  gap: var(--space-2);
}

.run-row {
  @include nest-shell(var(--radius-sm), var(--space-2));
  display: flex;
  align-items: center;
  gap: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
}

.run-row__check {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-5);
  height: var(--space-5);
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  color: var(--color-text-inverse);

  &.done {
    background: var(--color-success);
    border-color: transparent;
  }
}

.run-row__title {
  @include text-ellipsis;
  min-width: 0;
  font-size: var(--text-sm);
}

.run-row__meta {
  @include meta-text;
  margin-inline-start: auto;
  flex: 0 0 auto;
}

.run-total {
  display: grid;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.run-total__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);

  strong {
    color: var(--color-text-primary);
    font-variant-numeric: tabular-nums;
  }
}

.run-total__track {
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  overflow: hidden;
}

.run-total__fill {
  display: block;
  height: 100%;
  border-radius: var(--radius-full);
  background: linear-gradient(90deg, var(--color-success), var(--color-accent));
  box-shadow: 0 0 14px color-mix(in srgb, var(--color-success) 45%, transparent);
  transition: width var(--duration-emphasized) var(--ease-emphasized);
}

.preview-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
  width: 100%;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

/* Задачи */

.task-demo {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: var(--space-8);
  align-items: start;
}

.task-form {
  display: grid;
  gap: var(--space-4);
}

.task-form__mode {
  display: inline-flex;
  gap: var(--space-1);
  padding: var(--space-1);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
  width: fit-content;
}

.mode-chip {
  @include nest-item;
  min-height: var(--control-height-sm);
  padding-inline: var(--space-4);
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &.active {
    background: var(--color-accent);
    color: var(--color-text-inverse);
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
  }
}

.sheet-form__section {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
  padding-top: var(--space-3);
  border-top: var(--ui-border);
}

.sheet-form__title {
  @include meta-text;
  margin: 0;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.1em;
}

.sheet-form__stack {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.sheet-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.tags-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.tag-btn {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  &.active {
    border-color: color-mix(in srgb, var(--tag-color) 50%, transparent);
    background: color-mix(in srgb, var(--tag-color) 14%, transparent);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
  }
}

.tag-dot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--tag-color);
}

.tag-name {
  @include text-ellipsis;
}

.sheet-form__toggles {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: var(--ui-border);
}

.sheet-form__toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
  min-height: var(--touch-target);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.sheet-form__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
}

.task-side {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.task-card {
  @include nest-shell(var(--radius-lg), var(--panel-padding));
  display: grid;
  gap: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--task-color) 42%, transparent);
  background: color-mix(in srgb, var(--task-color) 8%, var(--glass-surface-strong));
  transition: border-color var(--transition-standard);

  &:hover {
    border-color: var(--task-color);
  }
}

.task-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.task-card__type {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.task-card__time {
  font-variant-numeric: tabular-nums;
}

.task-card__title {
  @include heading-3;
  margin: 0;
}

.task-card__text {
  @include body-text;
  margin: 0;
  color: var(--color-text-secondary);
}

.task-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-full);
    color: var(--color-text-secondary);
    font-size: var(--text-2xs);
  }
}

.task-card__foot {
  display: grid;
  gap: var(--space-2);
  margin-top: auto;
}

.task-card__meta {
  @include meta-text;
}

.task-facts {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.task-fact {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: flex;
  gap: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);

  h3 {
    @include heading-3;
    margin: 0;
    font-size: var(--text-sm);
  }

  p {
    @include body-text;
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }
}

.task-fact__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}

/* Вместе */

.together-stage {
  display: grid;
  gap: 0;
  overflow: hidden;
}

.together-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
  padding: var(--space-3) var(--space-4);
  border-bottom: var(--ui-border);
}

.together-head__copy {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;

  strong {
    @include text-ellipsis;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  em {
    @include meta-text;
    font-style: normal;
  }
}

.board-tab.is-static {
  cursor: default;
  color: var(--board-mark);
  border-color: color-mix(in srgb, var(--board-mark) 45%, transparent);
  background: color-mix(in srgb, var(--board-mark) 12%, transparent);
}

.together-avatars {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.together-avatar {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-full);
  border: 2px solid var(--color-bg);
  background: color-mix(in srgb, var(--member-color) 24%, transparent);
  color: var(--member-color);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.together-invite {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  padding: 0;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.together-body {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: var(--space-6);
  padding: var(--space-4);
}

.role-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.role-item {
  @include nest-shell(var(--radius-md), var(--space-2));
  display: flex;
  align-items: center;
  gap: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
}

.role-item__avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--member-color) 22%, transparent);
  color: var(--member-color);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.role-item__name {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  font-size: var(--text-sm);

  em {
    @include meta-text;
    font-style: normal;
  }
}

.role-item__state {
  @include meta-text;
  margin-inline-start: auto;
  flex: 0 0 auto;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  border: var(--ui-border);

  &.is-edit {
    color: var(--color-warning);
  }

  &.is-online {
    color: var(--color-success);
  }

  &.is-view {
    color: var(--color-text-muted);
  }
}

.together-board {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: grid;
  gap: var(--space-3);
  min-width: 0;
  border: var(--ui-border);
  background: var(--board-details-surface);
}

.together-board__head {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.live-dot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-success);
  animation: core-pulse 2.4s var(--ease-standard) infinite;
}

.together-board__rows {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

.shared-row {
  @include nest-item;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  overflow: hidden;
  min-height: var(--control-height-md);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
  font-size: var(--text-xs);
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard);

  &.armed {
    border-color: color-mix(in srgb, var(--color-success) 45%, transparent);
    background: color-mix(in srgb, var(--color-success) 10%, transparent);
  }
}

.shared-row__avatar {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-6);
  height: var(--space-6);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--member-color) 24%, transparent);
  color: var(--member-color);
  font-weight: var(--weight-semibold);
}

.shared-row__title {
  @include text-ellipsis;
  min-width: 0;
}

.shared-row__time {
  @include meta-text;
  margin-inline-start: auto;
  flex: 0 0 auto;
}

.together-notes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--panel-gap);
  margin: 0;
  padding: 0;
  list-style: none;
}

.together-note {
  @include nest-shell(var(--radius-md), var(--panel-padding));
  border: var(--ui-border);
  background: var(--glass-surface);

  h3 {
    @include heading-3;
    margin: 0;
    font-size: var(--text-sm);
  }

  p {
    @include body-text;
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }
}

/* Аналитика */

.orbit-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.9fr);
  gap: var(--space-8);
  align-items: center;
}

.orbit-focus {
  display: grid;
  gap: var(--space-4);
  min-height: 20rem;
}

.widget-shell__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--panel-gap);
}

.widget-shell__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.widget-shell__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}

.widget-shell__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  h3 {
    @include heading-3;
    margin: 0;
    font-size: var(--text-sm);
  }

  p {
    @include meta-text;
    margin: 0;
  }
}

.widget-body {
  display: grid;
  place-items: center;
  min-height: 12rem;
  min-width: 0;
}

.bars {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  height: 12rem;
}

.bar {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-2);
  flex: 1 1 0;
  height: 100%;
  min-width: 0;

  i {
    display: block;
    width: 100%;
    height: var(--bar-h);
    min-height: var(--space-1);
    border-radius: var(--radius-sm);
    background: linear-gradient(180deg, color-mix(in srgb, var(--color-accent) 85%, transparent), color-mix(in srgb, var(--color-accent) 25%, transparent));
    transform-origin: bottom center;
    animation: bar-rise var(--duration-emphasized) var(--ease-emphasized) both;
    animation-delay: calc(var(--bar-i) * 60ms);
  }

  em {
    @include meta-text;
    font-style: normal;
  }
}

@keyframes bar-rise {
  from {
    transform: scaleY(0.15);
    opacity: 0.4;
  }

  to {
    transform: scaleY(1);
    opacity: 1;
  }
}

.habit-rings {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  width: 100%;
}

.habit-ring {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  min-width: 0;

  i {
    display: block;
    width: var(--control-height-lg);
    height: var(--control-height-lg);
    border-radius: var(--radius-full);
    background: conic-gradient(var(--ring-color) var(--ring-value), color-mix(in srgb, var(--color-text-primary) 12%, transparent) var(--ring-value));
    mask: radial-gradient(circle, transparent 54%, var(--color-bg) 56%);
    -webkit-mask: radial-gradient(circle, transparent 54%, var(--color-bg) 56%);
  }

  em {
    @include meta-text;
    font-style: normal;
  }

  strong {
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
  }
}

.radar {
  display: grid;
  gap: var(--space-3);
  justify-items: center;
  width: 100%;

  svg {
    width: min(100%, 16rem);
    height: auto;
  }
}

.radar-grid {
  fill: none;
  stroke: color-mix(in srgb, var(--color-text-primary) 12%, transparent);
  stroke-width: 0.6;
}

.radar-area {
  fill: color-mix(in srgb, var(--color-accent) 22%, transparent);
  stroke: var(--color-accent);
  stroke-width: 1;
}

.radar-axis {
  stroke: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  stroke-width: 0.5;
}

.radar-labels {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
}

.heat-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--space-1);
  width: 100%;
}

.heat-cell {
  aspect-ratio: 1;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-success) calc(var(--heat-level) * 22%), color-mix(in srgb, var(--color-text-primary) 8%, transparent));
  transition: background var(--transition-standard);
}

.hours {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  height: 12rem;
}

.hour {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-2);
  flex: 1 1 0;
  height: 100%;
  min-width: 0;

  i {
    display: block;
    width: 100%;
    height: var(--hour-h);
    min-height: var(--space-1);
    border-radius: var(--radius-sm);
    background: linear-gradient(180deg, var(--color-success), color-mix(in srgb, var(--color-success) 30%, transparent));
  }

  em {
    @include meta-text;
    font-style: normal;
  }
}

.widget-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--panel-gap);
  padding-top: var(--space-3);
  border-top: var(--ui-border);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.widget-foot__trend {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-success);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
}

.orbit-stage {
  position: relative;
  aspect-ratio: 1 / 1;
  width: 100%;
  max-width: 28rem;
  justify-self: center;
  min-width: 0;
}

.orbit-track {
  position: absolute;
  inset: 0;
}

.orbit-ring {
  position: absolute;
  inset: 0;
  margin: auto;
  border-radius: var(--radius-full);
  border: 1px dashed color-mix(in srgb, var(--color-text-primary) 14%, transparent);
}

.orbit-ring--outer {
  width: 92%;
  height: 78%;
}

.orbit-ring--inner {
  width: 56%;
  height: 46%;
}

.orbit-node {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 50%;
  display: grid;
  justify-items: center;
  gap: var(--space-1);
  width: 7.5rem;
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--glass-surface-strong);
  color: var(--color-text-secondary);
  font: inherit;
  cursor: pointer;
  backdrop-filter: var(--glass-filter);
  -webkit-backdrop-filter: var(--glass-filter);
  transition:
    border-color var(--transition-standard),
    color var(--transition-standard),
    box-shadow var(--transition-standard);

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
  }

  &.active {
    color: var(--color-text-primary);
    border-color: color-mix(in srgb, var(--color-accent) 50%, transparent);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--color-accent) 35%, transparent),
      0 0 28px color-mix(in srgb, var(--color-accent) 22%, transparent);
  }
}

.orbit-node__icon {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}

.orbit-node__label {
  @include text-ellipsis;
  max-width: 100%;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}

.orbit-node__value {
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}

.orbit-center {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 50%;
  display: grid;
  place-items: center;
  width: var(--control-height-lg);
  height: var(--control-height-lg);
  border-radius: var(--radius-full);
  border: var(--ui-border);
  background: var(--glass-surface-strong);
  color: var(--color-accent);
  transform: translate(-50%, -50%);
  box-shadow: 0 0 32px color-mix(in srgb, var(--color-accent) 20%, transparent);
  animation: core-pulse 5s var(--ease-standard) infinite;
}

.orbit-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  width: 100%;
  color: var(--color-text-muted);
}

.weight-chart {
  display: grid;
  gap: var(--space-3);
  width: 100%;
  min-width: 0;

  svg {
    width: 100%;
    height: auto;
  }
}

.weight-line {
  fill: none;
  stroke: var(--color-accent);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-dasharray: 420;
  stroke-dashoffset: 420;
  filter: drop-shadow(0 0 12px color-mix(in srgb, var(--color-accent) 55%, transparent));
  animation: line-draw var(--duration-emphasized) var(--ease-emphasized) forwards;
}

.weight-point {
  fill: var(--color-accent);

  &.major {
    fill: var(--color-text-primary);
    filter: drop-shadow(0 0 10px color-mix(in srgb, var(--color-accent) 75%, transparent));
  }
}

.weight-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.weight-note {
  @include body-text;
  margin: 0;
  color: var(--color-text-secondary);
}

@keyframes line-draw {
  to {
    stroke-dashoffset: 0;
  }
}

/* Агент */

.agent-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: var(--space-8);
  align-items: start;
}

.agent-demo {
  display: grid;
  gap: var(--space-4);
  min-height: 24rem;
}

.agent-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: var(--ui-border);
}

.agent-mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--control-height-md);
  height: var(--control-height-md);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 16%, transparent);
  color: var(--color-text-primary);
}

.agent-head__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  h3 {
    @include heading-3;
    margin: 0;
    font-size: var(--text-sm);
  }

  p {
    @include meta-text;
    margin: 0;
  }
}

.agent-context {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin-inline-start: auto;
  padding: var(--space-1) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
}

.agent-thread {
  display: grid;
  gap: var(--space-3);
  align-content: start;
  min-height: 12rem;
}

.agent-row {
  display: flex;

  &.user {
    justify-content: flex-end;
  }
}

.agent-bubble {
  @include nest-shell(var(--radius-md), var(--space-3));
  max-width: 88%;
  border: var(--ui-border);
  background: var(--glass-surface);

  p {
    @include body-text;
    margin: 0;
  }

  &.is-waiting {
    display: inline-flex;
    align-items: center;
  }
}

.agent-row.user .agent-bubble {
  background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  border-color: color-mix(in srgb, var(--color-accent) 35%, transparent);
}

.agent-typing {
  display: inline-flex;
  gap: var(--space-1);

  i {
    width: var(--space-2);
    height: var(--space-2);
    border-radius: var(--radius-full);
    background: var(--color-text-secondary);
    animation: typing-dot 1.2s var(--ease-standard) infinite;

    &:nth-child(2) {
      animation-delay: 0.15s;
    }

    &:nth-child(3) {
      animation-delay: 0.3s;
    }
  }
}

@keyframes typing-dot {
  0%,
  100% {
    transform: translateY(0);
    opacity: 0.5;
  }

  50% {
    transform: translateY(calc(var(--space-1) * -1));
    opacity: 1;
  }
}

.agent-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-3);
}

.agent-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
  font-size: var(--text-2xs);
}

.agent-link__kind {
  color: var(--color-text-muted);
}

.agent-link__name {
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
}

.agent-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.agent-chip {
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.agent-composer {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-1) var(--space-1) var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--glass-surface);
}

.agent-composer__field {
  @include text-ellipsis;
  flex: 1 1 auto;
  min-width: 0;
  color: var(--color-text-muted);
  font-size: var(--text-sm);
}

.agent-side {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.agent-result {
  @include nest-shell(var(--radius-lg), var(--panel-padding));
  display: grid;
  gap: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--color-success) 38%, transparent);
  background: color-mix(in srgb, var(--color-success) 8%, var(--glass-surface-strong));
}

.agent-result__head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;

  h3 {
    @include heading-3;
    margin: 0;
    font-size: var(--text-sm);
  }

  p {
    @include meta-text;
    margin: 0;
  }
}

.agent-result__steps {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.agent-step {
  @include nest-item;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--control-height-md);
  padding-inline: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
}

.agent-step__mark {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-success);
}

.agent-step__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  strong {
    @include text-ellipsis;
    font-size: var(--text-sm);
  }

  em {
    @include meta-text;
    font-style: normal;
  }
}

.agent-step__count {
  @include meta-text;
  margin-inline-start: auto;
  flex: 0 0 auto;
}

.agent-capabilities {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.capability {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: flex;
  gap: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);

  h3 {
    @include heading-3;
    margin: 0;
    font-size: var(--text-sm);
  }

  p {
    @include body-text;
    margin: var(--space-1) 0 0;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
  }
}

.capability__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}

/* Фокус */

.focus-layout {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: var(--space-8);
  align-items: start;
}

.focus-session {
  display: grid;
  gap: var(--space-4);
  justify-items: center;
}

.timer-stage {
  position: relative;
  display: grid;
  place-items: center;
  width: calc(var(--space-16) * 2.4);
  height: calc(var(--space-16) * 2.4);
  max-width: 100%;
}

.timer-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.ring-ticks line {
  stroke: color-mix(in srgb, var(--color-text-primary) 16%, transparent);
  stroke-width: 2;
  stroke-linecap: round;
  transition:
    stroke var(--transition-standard),
    filter var(--transition-standard);

  &.active {
    stroke: var(--color-accent);
    filter: drop-shadow(0 0 6px color-mix(in srgb, var(--color-accent) 60%, transparent));
  }
}

.timer-center {
  display: grid;
  justify-items: center;
  gap: var(--space-1);

  strong {
    font-size: var(--heading-1-size);
    font-weight: var(--weight-bold);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
  }

  span {
    @include meta-text;
  }
}

.timer-center__icon {
  display: grid;
  place-items: center;
  color: var(--color-accent);
}

.timer-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
}

.session-progress {
  display: grid;
  gap: var(--space-2);
  width: 100%;
}

.session-progress__meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.session-progress__track {
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  overflow: hidden;
}

.session-progress__fill {
  display: block;
  height: 100%;
  border-radius: var(--radius-full);
  background: linear-gradient(90deg, var(--color-accent), var(--color-success));
  box-shadow: 0 0 14px color-mix(in srgb, var(--color-accent) 50%, transparent);
  transition: width var(--duration-fast) linear;
}

.focus-side {
  display: grid;
  gap: var(--space-4);
  min-width: 0;
}

.focus-modes {
  display: grid;
  gap: var(--space-4);
}

.preset-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--space-2);
}

.preset-chip {
  @include nest-shell(var(--radius-md), var(--space-2));
  display: flex;
  align-items: center;
  gap: var(--space-2);
  border: var(--ui-border);
  background: var(--glass-surface);
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard);

  &.active {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }
}

.preset-chip__select {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex: 1 1 auto;
  min-width: 0;
  min-height: var(--control-height-md);
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 2px;
    border-radius: var(--radius-sm);
  }
}

.preset-chip__index {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-5);
  height: var(--space-5);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
}

.preset-chip.active .preset-chip__index {
  background: var(--color-accent);
  color: var(--color-text-inverse);
}

.preset-chip__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  .preset-chip__label {
    @include text-ellipsis;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    color: var(--color-text-primary);
  }

  em {
    @include meta-text;
    font-style: normal;
  }
}

.preset-chip__value {
  width: var(--space-12);
  min-height: var(--control-height-sm);
  padding-inline: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.preset-chip__menu {
  display: grid;
  place-items: center;
  width: var(--space-6);
  height: var(--space-6);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;

  &:hover {
    color: var(--color-error);
  }
}

.preset-add {
  @include nest-shell(var(--radius-md), var(--space-2));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  border: 1px dashed var(--ui-border-color);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;

  &:hover {
    color: var(--color-text-primary);
  }
}

.focus-score {
  display: grid;
  gap: var(--space-3);
}

.score-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);

  strong {
    font-size: var(--heading-2-size);
    font-weight: var(--weight-bold);
    font-variant-numeric: tabular-nums;
  }

  span {
    @include meta-text;
    display: block;
  }
}

.score-row__icon {
  display: grid;
  place-items: center;
  width: var(--space-10);
  height: var(--space-10);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-warning) 16%, transparent);
  color: var(--color-warning);
}

.score-note {
  @include meta-text;
  margin: 0;
}

/* Профиль */

.profile-bento {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--panel-gap);
}

.tile {
  @include nest-shell(var(--radius-lg), var(--panel-padding));
  display: grid;
  gap: var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
  min-width: 0;
}

.tile--avatar {
  align-content: start;
  justify-items: center;
}

.avatar-frame {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  color: var(--color-text-secondary);
}

.profile-id {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
}

.profile-id__label {
  @include meta-text;
  text-transform: uppercase;
}

.profile-id__value {
  @include text-ellipsis;
  flex: 1 1 auto;
  min-width: 0;
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.profile-id__copy {
  display: grid;
  place-items: center;
  width: var(--space-6);
  height: var(--space-6);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
}

.tile--readme {
  grid-column: span 3;
  align-content: start;
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.info-item {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  span {
    @include meta-text;
    text-transform: uppercase;
  }

  strong {
    @include text-ellipsis;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  p {
    @include body-text;
    margin: 0;
    color: var(--color-text-secondary);
  }
}

.tile--badges {
  grid-column: span 2;
  align-content: start;
}

.tile--heat {
  grid-column: span 2;
  align-content: start;
}

.tile__title {
  @include heading-3;
  margin: 0;
  font-size: var(--text-sm);
}

.tile__note {
  @include meta-text;
  margin: 0;
}

.badge-list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.badge-item {
  @include nest-item;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  background: var(--glass-surface);
}

.badge-item__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--badge-color) 18%, transparent);
  color: var(--badge-color);
}

.badge-item__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
  flex: 1 1 auto;

  strong {
    @include text-ellipsis;
    font-size: var(--text-sm);
  }

  em {
    @include meta-text;
    font-style: normal;
  }
}

.badge-item__track {
  height: 3px;
  margin-top: var(--space-1);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 12%, transparent);
  overflow: hidden;

  span {
    display: block;
    height: 100%;
    border-radius: var(--radius-full);
    background: var(--color-accent);
    box-shadow: 0 0 10px color-mix(in srgb, var(--color-accent) 55%, transparent);
  }
}

/* Финал */

.scene--final {
  align-items: center;
}

.final-inner {
  justify-items: center;
  text-align: center;
  gap: var(--space-4);
}

.final-title {
  margin: 0;
  font-size: var(--heading-display);
  font-weight: var(--weight-semibold);
  line-height: var(--heading-display-leading);
  letter-spacing: var(--heading-display-tracking);
}

.scene--final {
  &::before,
  &::after {
    content: '';
    position: absolute;
    inset-block-start: 50%;
    inset-inline-start: 50%;
    width: calc(var(--space-16) * 7);
    height: calc(var(--space-16) * 7);
    border: var(--ui-border);
    border-radius: var(--radius-full);
    transform: translate(-50%, -50%);
    pointer-events: none;
    opacity: 0.55;
  }

  &::after {
    width: calc(var(--space-16) * 10);
    height: calc(var(--space-16) * 10);
    opacity: 0.3;
  }
}

.final-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-4);
  margin-top: var(--space-6);
  padding-top: var(--space-4);
  border-top: var(--ui-border);
  width: 100%;

  a {
    @include inline-link;
    font-size: var(--text-xs);
    color: var(--color-text-muted);
  }
}

.is-reduced {
  .hero-orbit__pulse,
  .hero-orbit__ring,
  .hero-tag,
  .board-status__dot,
  .live-dot,
  .orbit-center,
  .agent-typing i,
  .bar i {
    animation: none;
  }

  .board-link {
    animation: none;
  }

  .board-cursor {
    animation: none;
  }
}

@include tablet {
  .hero-grid,
  .flow-layout,
  .task-demo,
  .orbit-layout,
  .agent-layout,
  .focus-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .profile-bento {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .tile--readme,
  .tile--badges,
  .tile--heat {
    grid-column: span 2;
  }

  .board-notes,
  .together-notes {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .together-body {
    grid-template-columns: minmax(0, 1fr);
  }

  .scene-nav {
    display: none;
  }
}

@include mobile {
  .scene {
    min-height: auto;
    padding: var(--space-12) var(--panel-padding) var(--space-10);
  }

  // Планшетные правила действуют с 768px, поэтому на телефоне сетки
  // возвращаем в одну колонку здесь же.
  .hero-grid,
  .flow-layout,
  .task-demo,
  .orbit-layout,
  .agent-layout,
  .focus-layout,
  .together-body {
    grid-template-columns: minmax(0, 1fr);
  }

  .hero-grid {
    gap: var(--space-8);
  }

  .hero-orbit {
    width: calc(var(--space-16) * 2.2);
    height: calc(var(--space-16) * 2.2);
  }

  .ring-1 {
    --ring-radius: calc(var(--space-16) * 0.55);
    width: calc(var(--space-16) * 1.1);
    height: calc(var(--space-16) * 1.1);
  }

  .ring-2 {
    --ring-radius: calc(var(--space-16) * 0.75);
    width: calc(var(--space-16) * 1.5);
    height: calc(var(--space-16) * 1.5);
  }

  .ring-3 {
    --ring-radius: calc(var(--space-16) * 0.95);
    width: calc(var(--space-16) * 1.9);
    height: calc(var(--space-16) * 1.9);
  }

  .hero-rule {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .board-canvas {
    aspect-ratio: auto;
    display: grid;
    gap: var(--space-2);
    padding: var(--space-3);
  }

  .board-links {
    display: none;
  }

  .board-node {
    position: static;
    width: 100%;
    transform: none;

    &:hover {
      transform: none;
    }
  }

  .board-cursor {
    display: none;
  }

  // Кольца финальной сцены шире телефона — уменьшаем, иначе появляется
  // горизонтальный скролл.
  .scene--final {
    &::before {
      width: calc(var(--space-16) * 4);
      height: calc(var(--space-16) * 4);
    }

    &::after {
      width: calc(var(--space-16) * 5.5);
      height: calc(var(--space-16) * 5.5);
    }
  }

  .board-toolbar {
    flex-wrap: wrap;
  }

  .board-notes,
  .together-notes,
  .habit-rings,
  .sheet-form__grid,
  .info-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .orbit-stage {
    max-width: 100%;
  }

  .orbit-node {
    width: 6.5rem;
  }

  .profile-bento {
    grid-template-columns: minmax(0, 1fr);
  }

  .tile--readme,
  .tile--badges,
  .tile--heat {
    grid-column: span 1;
  }

  .together-body {
    padding: var(--space-3);
  }

  .heat-grid {
    grid-template-columns: repeat(8, minmax(0, 1fr));
  }
}
</style>
