<template>
  <div class="gallery">
    <header class="gallery__head" data-reveal>
      <div class="gallery__intro">
        <AppBadge variant="eyebrow" size="sm">служебная · дизайн-система</AppBadge>
        <h1 class="gallery__title">Дизайн-система Core of Life</h1>
        <p class="gallery__lead">
          Токены, поверхности и компоненты, из которых собрано приложение.
          Сверяйтесь с эталоном здесь, а не по памяти.
        </p>
        <div class="gallery__stats">
          <div class="gallery__stat">
            <span class="gallery__stat-value">21</span>
            <span class="gallery__stat-label">компонент</span>
          </div>
          <div class="gallery__stat">
            <span class="gallery__stat-value">3</span>
            <span class="gallery__stat-label">брейкпоинта</span>
          </div>
          <div class="gallery__stat">
            <span class="gallery__stat-value">3</span>
            <span class="gallery__stat-label">состояния</span>
          </div>
          <div class="gallery__stat">
            <span class="gallery__stat-value">4–64</span>
            <span class="gallery__stat-label">px · шкала</span>
          </div>
        </div>
      </div>
      <div class="gallery__theme">
        <ThemeToggleButton />
        <span class="gallery__theme-label">{{ themeLabel }}</span>
      </div>
    </header>

    <nav class="gallery__nav" aria-label="Разделы витрины">
      <a class="gallery__nav-link" href="#tokens">tokens</a>
      <a class="gallery__nav-link" href="#base">base</a>
      <a class="gallery__nav-link" href="#primitives">primitives</a>
      <a class="gallery__nav-link" href="#forms">forms</a>
      <a class="gallery__nav-link" href="#layers">layers</a>
    </nav>

    <section id="tokens" class="gallery__section" aria-labelledby="gallery-heading-tokens">
      <div class="gallery__section-head" data-reveal>
        <span class="gallery__kicker">01 · tokens</span>
        <h2 id="gallery-heading-tokens" class="gallery__section-title">Токены</h2>
        <p class="gallery__hint">
          Фундамент: цвета, радиусы, отступы и типографика. Каждое значение живёт
          в assets/styles/tokens — здесь только свотчи через var(), без hex.
        </p>
      </div>

      <div class="gallery__grid">
        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">Цвета</h3>
          <p class="gallery__note">Фон, поверхности, текст, статусы и ранги.</p>
          <div class="gallery__swatches">
            <div v-for="c in colorSwatches" :key="c.token" class="gallery__swatch">
              <span class="gallery__swatch-chip" :style="{ background: c.value }" aria-hidden="true"></span>
              <span class="gallery__swatch-label">{{ c.label }}</span>
              <code class="gallery__swatch-var">{{ c.token }}</code>
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">Радиусы</h3>
          <p class="gallery__note">Три уровня и полный круг. Вложенные — концентрические.</p>
          <div class="gallery__radii">
            <div v-for="r in radiusSwatches" :key="r.token" class="gallery__radius-item">
              <span class="gallery__radius-chip" :style="{ borderRadius: r.value }" aria-hidden="true"></span>
              <span class="gallery__state">{{ r.label }}</span>
            </div>
          </div>
          <div class="gallery__nest-demo">
            <span class="gallery__nest-demo-inner">вложенный</span>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">Отступы</h3>
          <p class="gallery__note">Сетка 4px: от space-1 до space-16.</p>
          <ul class="gallery__space">
            <li v-for="s in spaceScale" :key="s.token" class="gallery__space-item">
              <span class="gallery__space-bar" :style="{ width: s.value }" aria-hidden="true"></span>
              <span class="gallery__state">{{ s.label }}</span>
            </li>
          </ul>
        </GlassCard>

        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">Типографика</h3>
          <p class="gallery__note">Display, заголовки, текст и подписи на токенах.</p>
          <div class="gallery__type">
            <span class="gallery__type-sample" style="font-size: var(--heading-display)">Display</span>
            <span class="gallery__type-sample" style="font-size: var(--heading-1-size)">Заголовок 1</span>
            <span class="gallery__type-sample" style="font-size: var(--heading-2-size)">Заголовок 2</span>
            <span class="gallery__type-sample" style="font-size: var(--heading-3-size)">Заголовок 3</span>
            <span class="gallery__type-sample" style="font-size: var(--body-size)">Основной текст</span>
            <span class="gallery__type-sample" style="font-size: var(--caption-size)">Подпись</span>
          </div>
        </GlassCard>
      </div>
    </section>

    <section id="base" class="gallery__section" aria-labelledby="gallery-heading-base">
      <div class="gallery__section-head" data-reveal>
        <span class="gallery__kicker">02 · base</span>
        <h2 id="gallery-heading-base" class="gallery__section-title">Каркас и поверхности</h2>
        <p class="gallery__hint">
          Что смотреть: варианты стеклянной поверхности, логотип, кнопка агента,
          быстрые действия и вход в меню профиля.
        </p>
      </div>

      <div class="gallery__grid">
        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">GlassCard</h3>
          <p class="gallery__note">
            Три варианта поверхности и opt-in <code>no-padding</code>, когда
            паддинг задаёт содержимое.
          </p>
          <div class="gallery__stage gallery__row">
            <GlassCard variant="glass" class="gallery__tile">glass</GlassCard>
            <GlassCard variant="frosted" class="gallery__tile">frosted</GlassCard>
            <GlassCard variant="surface" class="gallery__tile">surface</GlassCard>
            <GlassCard no-padding class="gallery__tile">
              <span class="gallery__tile-bare">no-padding</span>
            </GlassCard>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">Шапка: бренд и действия</h3>
          <p class="gallery__note">
            HeaderBrand, HeaderAgentButton в двух состояниях и HeaderQuickActions
            с демо-доступом и без.
          </p>
          <div class="gallery__stage gallery__row">
            <div class="gallery__sample">
              <HeaderBrand />
            </div>
            <div class="gallery__sample">
              <HeaderAgentButton
                :expanded="agentExpanded"
                @toggle="agentExpanded = !agentExpanded"
              />
              <span class="gallery__state">{{ agentExpanded ? 'раскрыт' : 'свёрнут' }}</span>
            </div>
            <div class="gallery__sample">
              <HeaderQuickActions />
            </div>
            <div class="gallery__sample">
              <HeaderQuickActions is-demo />
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">HeaderUserMenu</h3>
          <p class="gallery__note">
            Кнопка с аватаром и без. Открытая панель профиля — оверлей, поэтому
            полный заход по оверлеям идёт следующим шагом.
          </p>
          <div class="gallery__stage gallery__row">
            <div class="gallery__sample">
              <HeaderUserMenu :open="profileOpen" @toggle="profileOpen = !profileOpen" />
              <span class="gallery__state">{{ profileOpen ? 'панель открыта' : 'панель закрыта' }}</span>
            </div>
            <div class="gallery__sample">
              <HeaderUserMenu :open="false" avatar="/favicon.svg" />
              <span class="gallery__state">с аватаром</span>
            </div>
          </div>
        </GlassCard>
      </div>
    </section>

    <section id="primitives" class="gallery__section" aria-labelledby="gallery-heading-primitives">
      <div class="gallery__section-head" data-reveal>
        <span class="gallery__kicker">03 · primitives</span>
        <h2 id="gallery-heading-primitives" class="gallery__section-title">Примитивы</h2>
        <p class="gallery__hint">
          Что смотреть: кнопки во всех вариантах и размерах, живые переключатели
          и поля в обычном, недоступном и ошибочном состоянии.
        </p>
      </div>

      <div class="gallery__grid">
        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">AppButton</h3>
          <p class="gallery__note">
            Пять вариантов, два размера, загрузка, недоступность и кнопка с одной
            иконкой.
          </p>
          <div class="gallery__stage">
            <div class="gallery__row">
              <AppButton variant="primary" type="button">Основная</AppButton>
              <AppButton variant="secondary" type="button">Вторичная</AppButton>
              <AppButton variant="danger" type="button">Опасная</AppButton>
              <AppButton variant="ghost" type="button">Призрачная</AppButton>
              <AppButton variant="link" type="button">Ссылка</AppButton>
            </div>
            <div class="gallery__row">
              <AppButton variant="secondary" size="sm" type="button">Размер sm</AppButton>
              <AppButton variant="secondary" size="md" type="button">Размер md</AppButton>
              <AppButton variant="primary" type="button" loading>Загрузка</AppButton>
              <AppButton variant="secondary" type="button" disabled>Недоступна</AppButton>
              <AppButton
                variant="ghost"
                type="button"
                icon-only
                aria-label="Открыть настройки"
              >
                <Settings :size="18" aria-hidden="true" />
              </AppButton>
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppBadge</h3>
          <p class="gallery__note">Все тона и два размера.</p>
          <div class="gallery__stage">
            <div class="gallery__row">
              <AppBadge variant="neutral">neutral</AppBadge>
              <AppBadge variant="accent">accent</AppBadge>
              <AppBadge variant="success">success</AppBadge>
              <AppBadge variant="warning">warning</AppBadge>
              <AppBadge variant="error">error</AppBadge>
              <AppBadge variant="eyebrow">eyebrow</AppBadge>
            </div>
            <div class="gallery__row">
              <AppBadge size="sm">Размер sm</AppBadge>
              <AppBadge size="md">Размер md</AppBadge>
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppSwitch</h3>
          <p class="gallery__note">Включён, выключен и недоступен.</p>
          <div class="gallery__stage">
            <div class="gallery__field-row">
              <span class="gallery__state">Включён</span>
              <AppSwitch v-model="switchOn" aria-label="Показывать привычки" />
            </div>
            <div class="gallery__field-row">
              <span class="gallery__state">Выключен</span>
              <AppSwitch v-model="switchOff" aria-label="Показывать архив" />
            </div>
            <div class="gallery__field-row">
              <span class="gallery__state">Недоступен</span>
              <AppSwitch v-model="switchDisabled" disabled aria-label="Синхронизация недоступна" />
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppCheckbox</h3>
          <p class="gallery__note">Снят, отмечен, недоступен и с ошибкой.</p>
          <div class="gallery__stage">
            <AppCheckbox v-model="checkboxOff" label="Напомнить вечером" />
            <AppCheckbox v-model="checkboxOn" label="Повторять каждую неделю" />
            <AppCheckbox v-model="checkboxDisabled" label="Общая доска" disabled />
            <AppCheckbox v-model="checkboxInvalid" label="Согласие" invalid />
          </div>
        </GlassCard>

        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">AppInput</h3>
          <p class="gallery__note">
            Обычное, малое, недоступное, ошибочное и многострочное поле.
          </p>
          <div class="gallery__stage">
            <div class="gallery__items">
              <AppFormField label="Обычное" for-id="gallery-input-plain">
                <AppInput id="gallery-input-plain" v-model="inputPlain" placeholder="Например, разобрать бэклог" />
              </AppFormField>
              <AppFormField label="Малое" for-id="gallery-input-small">
                <AppInput id="gallery-input-small" v-model="inputSmall" size="sm" />
              </AppFormField>
              <AppFormField label="Недоступное" for-id="gallery-input-disabled">
                <AppInput id="gallery-input-disabled" v-model="inputDisabled" disabled />
              </AppFormField>
              <AppFormField label="Ошибочное" for-id="gallery-input-invalid" error="Слишком длинное название">
                <AppInput id="gallery-input-invalid" v-model="inputInvalid" invalid />
              </AppFormField>
              <AppFormField label="Многострочное" for-id="gallery-input-multiline">
                <AppInput id="gallery-input-multiline" v-model="inputMultiline" multiline :rows="3" />
              </AppFormField>
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppSpinner</h3>
          <p class="gallery__note">
            Единственный индикатор загрузки в приложении — кружок, вращающийся
            по кругу. Стоит в кнопках, на загрузочном экране и на переходе между
            экранами.
          </p>
          <div class="gallery__stage">
            <div class="gallery__row">
              <AppSpinner shape="circle" size="sm" label="Загрузка списка" />
              <AppSpinner shape="circle" size="md" label="Загрузка отчёта" />
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">ThemeToggleButton</h3>
          <p class="gallery__note">
            Переключатель темы: тот же, что в шапке витрины. Подпись рядом
            показывает текущее значение, страница переключается вместе с ним.
          </p>
          <div class="gallery__stage gallery__row">
            <ThemeToggleButton />
            <span class="gallery__state">{{ themeLabel }}</span>
          </div>
        </GlassCard>
      </div>
    </section>

    <section id="forms" class="gallery__section" aria-labelledby="gallery-heading-forms">
      <div class="gallery__section-head" data-reveal>
        <span class="gallery__kicker">04 · forms</span>
        <h2 id="gallery-heading-forms" class="gallery__section-title">Формы</h2>
        <p class="gallery__hint">
          Что смотреть: три состояния формы целиком — обычное, загрузка и ошибка,
          плюс пустое состояние у списков.
        </p>
      </div>

      <div class="gallery__grid">
        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">Три состояния формы</h3>
          <p class="gallery__note">
            Один набор полей в трёх колонках: обычное, отправка и ошибка
            с текстом. Слева поле живое, его можно набрать.
          </p>
          <div class="gallery__states">
            <div class="gallery__state-col">
              <AppBadge variant="neutral" size="sm">обычное</AppBadge>
              <AppFormField label="Название задачи" for-id="gallery-state-plain" hint="До 80 символов">
                <AppInput id="gallery-state-plain" v-model="formPlain" placeholder="Например, разобрать бэклог" />
              </AppFormField>
              <AppButton variant="primary" type="button">Сохранить</AppButton>
            </div>

            <div class="gallery__state-col">
              <AppBadge variant="accent" size="sm">загрузка</AppBadge>
              <AppFormField label="Название задачи" for-id="gallery-state-loading">
                <AppInput id="gallery-state-loading" v-model="formLoading" disabled />
              </AppFormField>
              <AppButton variant="primary" type="button" loading>Сохранить</AppButton>
            </div>

            <div class="gallery__state-col">
              <AppBadge variant="error" size="sm">ошибка</AppBadge>
              <AppFormField
                label="Название задачи"
                for-id="gallery-state-error"
                error="Задача с таким названием уже есть"
              >
                <AppInput id="gallery-state-error" v-model="formError" invalid />
              </AppFormField>
              <AppButton variant="primary" type="button">Сохранить</AppButton>
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppFormField</h3>
          <p class="gallery__note">
            Подпись с подсказкой и та же подпись с ошибкой.
          </p>
          <div class="gallery__stage">
            <AppFormField label="Дедлайн" for-id="gallery-field-hint" hint="Можно изменить позже">
              <AppInput id="gallery-field-hint" v-model="fieldValue" placeholder="Сегодня, 18:00" />
            </AppFormField>
            <AppFormField label="Дедлайн" for-id="gallery-field-error" error="Дата раньше сегодняшней">
              <AppInput id="gallery-field-error" v-model="fieldValue" invalid />
            </AppFormField>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">AppSelect</h3>
          <p class="gallery__note">
            Обычный, недоступный и с ошибкой. Меню открывается по клику.
          </p>
          <div class="gallery__stage">
            <div class="gallery__items">
              <AppFormField label="Раздел" for-id="gallery-select-plain">
                <AppSelect id="gallery-select-plain" v-model="selectValue" :options="selectOptions" />
              </AppFormField>
              <AppFormField label="Раздел" for-id="gallery-select-empty">
                <AppSelect
                  id="gallery-select-empty"
                  v-model="selectEmpty"
                  :options="selectOptions"
                  placeholder="Ничего не выбрано"
                />
              </AppFormField>
              <AppFormField label="Раздел" for-id="gallery-select-disabled">
                <AppSelect id="gallery-select-disabled" v-model="selectValue" :options="selectOptions" disabled />
              </AppFormField>
              <AppFormField
                label="Раздел"
                for-id="gallery-select-error"
                error="Выберите раздел из списка"
              >
                <AppSelect id="gallery-select-error" v-model="selectEmpty" :options="selectOptions" />
              </AppFormField>
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppSearch</h3>
          <p class="gallery__note">
            Нажмите на поле: раскроется панель. Первое поле находит моки, второе
            показывает пустой результат «Ничего не найдено».
          </p>
          <div class="gallery__stage">
            <AppSearch
              v-model="searchQuery"
              aria-label="Поиск по задачам"
              placeholder="Задача или ветка"
              :results="searchResults"
            />
            <AppSearch
              v-model="emptyQuery"
              aria-label="Поиск без результатов"
              placeholder="Здесь ничего не найдётся"
              :results="[]"
            />
            <AppSearch
              v-model="disabledQuery"
              aria-label="Поиск недоступен"
              placeholder="Поиск отключён"
              disabled
            />
          </div>
        </GlassCard>

        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">AppDatePicker и AppTimePicker</h3>
          <p class="gallery__note">
            Пустое и заполненное значение, календарь и список времени
            открываются по клику.
          </p>
          <div class="gallery__stage">
            <div class="gallery__items">
              <AppFormField label="Дата">
                <AppDatePicker v-model="dateEmpty" placeholder="Дата не выбрана" />
              </AppFormField>
              <AppFormField label="Дата">
                <AppDatePicker v-model="dateValue" />
              </AppFormField>
              <AppTimePicker id="gallery-time-empty" v-model="timeEmpty" label="Время не выбрано" />
              <AppTimePicker id="gallery-time-fill" v-model="timeValue" label="Время напоминания" />
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppColorPicker</h3>
          <p class="gallery__note">
            Выбранный цвет, невыбранный набор и радиогруппа с подписью. Цвета —
            только токены.
          </p>
          <div class="gallery__stage">
            <AppColorPicker v-model="accentValue" :options="colorOptions" label="Цвет акцента" />
            <AppColorPicker v-model="accentEmpty" :options="colorOptions" label="Цвет без выбора" />
          </div>
        </GlassCard>

        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">AppCustomColorPicker</h3>
          <p class="gallery__note">
            Полный вид с подписью, компактный и встроенный. Нажатие открывает
            модалку с колесом — оверлеи целиком идут следующим заходом.
          </p>
          <div class="gallery__stage">
            <div class="gallery__row">
              <div class="gallery__sample gallery__sample--column">
                <AppCustomColorPicker v-model="customColor" label="Цвет привычки" />
                <span class="gallery__state">полный</span>
              </div>
              <div class="gallery__sample gallery__sample--column">
                <AppCustomColorPicker v-model="customColor" label="Компактный" compact />
                <span class="gallery__state">compact</span>
              </div>
              <div class="gallery__sample gallery__sample--column">
                <AppCustomColorPicker v-model="customColor" label="Встроенный" inline />
                <span class="gallery__state">inline</span>
              </div>
            </div>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppIconPicker</h3>
          <p class="gallery__note">
            Выбранная иконка и пустой выбор. Кнопка «Ещё» раскрывает панель со
            всеми группами.
          </p>
          <div class="gallery__stage">
            <AppIconPicker v-model="iconValue" />
            <AppIconPicker v-model="iconEmpty" />
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">AppNoteContent</h3>
          <p class="gallery__note">
            Разметка заметки и пустое состояние, когда текста нет.
          </p>
          <div class="gallery__stage">
            <AppNoteContent :source="noteSource" />
            <AppNoteContent :source="''" empty-text="Описания пока нет" />
          </div>
        </GlassCard>

        <GlassCard class="gallery__card gallery__card--wide">
          <h3 class="gallery__card-title">Пустое состояние списка</h3>
          <p class="gallery__note">
            Что показываем, когда данных нет: причина, действие и спокойный тон.
          </p>
          <div class="gallery__stage gallery__empty">
            <span class="gallery__empty-icon" aria-hidden="true">
              <CircleDashed :size="28" />
            </span>
            <p class="gallery__empty-title">Задач пока нет</p>
            <p class="gallery__empty-text">
              Добавьте первую задачу — она появится здесь и на доске целей.
            </p>
            <AppButton variant="primary" type="button">Добавить задачу</AppButton>
          </div>
        </GlassCard>
      </div>
    </section>

    <section id="layers" class="gallery__section" aria-labelledby="gallery-heading-layers">
      <div class="gallery__section-head" data-reveal>
        <span class="gallery__kicker">05 · layers</span>
        <h2 id="gallery-heading-layers" class="gallery__section-title">Глобальные слои и оболочки</h2>
        <p class="gallery__hint">
          Что смотреть: эти поверхности уже подняты приложением. Витрина их не
          дублирует — второй экземпляр дал бы два курсора и двойные уведомления.
        </p>
      </div>

      <div class="gallery__grid">
        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">Живут на каждой странице</h3>
          <ul class="gallery__list">
            <li><strong>CustomCursor</strong> — свой курсор; проверяется наведением на плашки ниже.</li>
            <li><strong>ToastContainer</strong> — общая очередь уведомлений приложения.</li>
            <li><strong>AppLaunchScreen</strong> — стартует один раз при загрузке приложения.</li>
            <li><strong>PageLoadingOverlay</strong> — показывает переход между маршрутами.</li>
          </ul>
          <div class="gallery__stage gallery__row">
            <span class="gallery__cursor" data-cursor="pointer">pointer</span>
            <span class="gallery__cursor" data-cursor="text">text</span>
            <span class="gallery__cursor" data-cursor="precision">precision</span>
            <span class="gallery__cursor" data-cursor="grab">grab</span>
          </div>
        </GlassCard>

        <GlassCard class="gallery__card">
          <h3 class="gallery__card-title">Каркасы со своими сторами</h3>
          <p class="gallery__note">
            TheHeader, TheNavbar и NotificationCenter читают сторы аккаунта,
            интерфейса и досок. Служебная страница их не поднимает, поэтому
            смотрим каркас на живых экранах.
          </p>
          <div class="gallery__stage gallery__row">
            <NuxtLink class="gallery__link" to="/onboarding">Онбординг</NuxtLink>
            <NuxtLink class="gallery__link" to="/terms">Условия</NuxtLink>
            <NuxtLink class="gallery__link" to="/privacy">Конфиденциальность</NuxtLink>
            <NuxtLink class="gallery__link" to="/roadmap">Roadmap</NuxtLink>
            <NuxtLink class="gallery__link" to="/support">Поддержка</NuxtLink>
          </div>
          <p class="gallery__note">
            <strong>PublicInfoPage</strong> — оболочка инфо-страниц: у неё
            собственный <code>&lt;main&gt;</code>, внутрь витрины её не вложить.
            Живые примеры — «Условия», «Конфиденциальность», «Поддержка».
          </p>
        </GlassCard>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { CircleDashed, Settings } from 'lucide-vue-next'
import type { AppSelectOption } from '~/types/ui.types'

definePageMeta({ layout: false })

useSeoMeta({
  title: 'Дизайн-система — служебная страница',
  description:
    'Внутренняя витрина Core of Life: токены, поверхности и компоненты в одном месте. В поиске не индексируется.',
  robots: 'noindex, nofollow',
})



const settingsStore = useSettingsStore()



let revealObserver: IntersectionObserver | null = null

onMounted(() => {
  document.documentElement.classList.add('is-gallery')
  document.body.classList.add('is-gallery')

  const items = Array.from(document.querySelectorAll<HTMLElement>('.gallery [data-reveal]'))
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-in'))
    return
  }

  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in')
          revealObserver?.unobserve(entry.target)
        }
      }
    },
    { threshold: 0.12 }
  )

  items.forEach((el) => revealObserver?.observe(el))
})

onBeforeUnmount(() => {
  document.documentElement.classList.remove('is-gallery')
  document.body.classList.remove('is-gallery')
  revealObserver?.disconnect()
})

const themeLabel = computed(() =>
  settingsStore.theme === 'dark' ? 'Тёмная тема' : 'Светлая тема'
)

type GallerySearchResult = {
  id: string
  label: string
  kind?: string
}

const selectOptions: AppSelectOption[] = [
  { value: 'board', label: 'Доска целей' },
  { value: 'tasks', label: 'Задачи' },
  { value: 'habits', label: 'Привычки' },
  { value: 'focus', label: 'Фокус-сессии' },
]

const searchResults: GallerySearchResult[] = [
  { id: 'task-backlog', label: 'Разобрать бэклог', kind: 'Задача' },
  { id: 'task-call', label: 'Созвон с командой', kind: 'Задача' },
  { id: 'branch-health', label: 'Ветка «Здоровье»', kind: 'Ветка' },
]

const colorOptions = [
  { label: 'Акцент', value: 'var(--color-accent)' },
  { label: 'Успех', value: 'var(--color-success)' },
  { label: 'Предупреждение', value: 'var(--color-warning)' },
  { label: 'Ошибка', value: 'var(--color-error)' },
]

const noteSource = [
  '**План на день**',
  '- [x] Разобрать бэклог',
  '- Написать заметку о витрине',
  '',
  '1. Собрать скриншоты',
  '2. Показать команде',
].join('\n')

const colorSwatches = [
  { label: 'Фон', token: '--color-bg', value: 'var(--color-bg)' },
  { label: 'Поверхность 1', token: '--color-surface-1', value: 'var(--color-surface-1)' },
  { label: 'Поверхность 2', token: '--color-surface-2', value: 'var(--color-surface-2)' },
  { label: 'Поверхность 3', token: '--color-surface-3', value: 'var(--color-surface-3)' },
  { label: 'Текст основной', token: '--color-text-primary', value: 'var(--color-text-primary)' },
  { label: 'Текст вторичный', token: '--color-text-secondary', value: 'var(--color-text-secondary)' },
  { label: 'Текст приглушённый', token: '--color-text-muted', value: 'var(--color-text-muted)' },
  { label: 'Акцент', token: '--color-accent', value: 'var(--color-accent)' },
  { label: 'Успех', token: '--color-success', value: 'var(--color-success)' },
  { label: 'Предупреждение', token: '--color-warning', value: 'var(--color-warning)' },
  { label: 'Ошибка', token: '--color-error', value: 'var(--color-error)' },
  { label: 'Бронза', token: '--bronze', value: 'var(--bronze)' },
  { label: 'Серебро', token: '--silver', value: 'var(--silver)' },
  { label: 'Золото', token: '--gold', value: 'var(--gold)' },
  { label: 'Платина', token: '--platinum', value: 'var(--platinum)' },
]

const radiusSwatches = [
  { label: 'sm · 8px', token: '--radius-sm', value: 'var(--radius-sm)' },
  { label: 'md · 16px', token: '--radius-md', value: 'var(--radius-md)' },
  { label: 'lg · 24px', token: '--radius-lg', value: 'var(--radius-lg)' },
  { label: 'full · 999px', token: '--radius-full', value: 'var(--radius-full)' },
]

const spaceScale = [
  { label: 'space-1 · 4px', token: '--space-1', value: 'var(--space-1)' },
  { label: 'space-2 · 8px', token: '--space-2', value: 'var(--space-2)' },
  { label: 'space-3 · 12px', token: '--space-3', value: 'var(--space-3)' },
  { label: 'space-4 · 16px', token: '--space-4', value: 'var(--space-4)' },
  { label: 'space-6 · 24px', token: '--space-6', value: 'var(--space-6)' },
  { label: 'space-8 · 32px', token: '--space-8', value: 'var(--space-8)' },
  { label: 'space-12 · 48px', token: '--space-12', value: 'var(--space-12)' },
  { label: 'space-16 · 64px', token: '--space-16', value: 'var(--space-16)' },
]

const agentExpanded = ref(false)
const profileOpen = ref(false)

const switchOn = ref(true)
const switchOff = ref(false)
const switchDisabled = ref(true)

const checkboxOff = ref(false)
const checkboxOn = ref(true)
const checkboxDisabled = ref(true)
const checkboxInvalid = ref(false)

const inputPlain = ref('Разобрать бэклог')
const inputSmall = ref('Мелочь')
const inputDisabled = ref('Разобрать бэклог')
const inputInvalid = ref('Очень длинное название задачи, которое не влезает в лимит')
const inputMultiline = ref('Что сделать и почему это важно')

const formPlain = ref('Разобрать бэклог')
const formLoading = ref('Разобрать бэклог')
const formError = ref('Разобрать бэклог')
const fieldValue = ref('Сегодня, 18:00')

const selectValue = ref('board')
const selectEmpty = ref('')

const searchQuery = ref('')
const emptyQuery = ref('')
const disabledQuery = ref('')

const dateValue = ref('2026-10-12')
const dateEmpty = ref('')
const timeValue = ref('09:30')
const timeEmpty = ref('')

const accentValue = ref('var(--color-accent)')
const accentEmpty = ref('')
const customColor = ref('var(--color-accent)')

const iconValue = ref('book-open')
const iconEmpty = ref('')
</script>

<style scoped lang="scss">
.gallery {
  max-width: 76rem;
  margin-inline: auto;
  padding: clamp(var(--space-6), 4vw, var(--space-12)) var(--space-4) var(--space-16);
  background: var(--color-bg);
  color: var(--color-text-primary);
  font-size: var(--body-size);
  line-height: var(--body-leading);
}

.gallery__head {
  display: flex;
  flex-wrap: wrap;
  gap: var(--panel-gap);
  align-items: flex-start;
  justify-content: space-between;
  margin-block-end: var(--space-6);

  @include mobile {
    flex-direction: column;
  }
}

.gallery__intro {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  max-width: 44rem;
}

.gallery__title {
  margin: 0;
  font-size: var(--heading-display);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--heading-display-tracking);
  line-height: var(--heading-display-leading);
}

.gallery__lead {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-md);
}

.gallery__theme {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  @include surface-panel;
  @include nest-shell(var(--radius-full), var(--space-1));
  padding-inline-end: var(--space-3);
}

.gallery__theme-label {
  color: var(--color-text-secondary);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
}

.gallery__nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-block-end: var(--space-6);
  @include surface-panel;
  @include nest-shell(var(--radius-full), var(--space-1));
}

.gallery__nav-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height-sm);
  padding-inline: var(--space-4);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  text-decoration: none;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-accent) 10%, transparent);
      color: var(--color-text-primary);
    }
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 2px;
  }

  @include mobile {
    min-height: var(--touch-target);
  }
}

.gallery__section {
  margin-block-start: var(--space-10);
}

.gallery__section-head {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-block-end: var(--space-4);
  padding-block-end: var(--space-3);
  border-block-end: var(--ui-border);
}

.gallery__section-title {
  margin: 0;
  font-size: var(--heading-2-size);
  font-weight: var(--heading-2-weight);
  letter-spacing: var(--heading-2-tracking);
  line-height: var(--heading-2-leading);
}

.gallery__hint {
  margin: 0;
  max-width: 52ch;
  color: var(--color-text-secondary);
}

.gallery__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: var(--panel-gap);
  align-items: start;
  align-content: start;
}

.gallery__card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.gallery__card--wide {
  grid-column: span 2;

  @include tablet {
    grid-column: span 1;
  }

  @include mobile {
    grid-column: span 1;
  }
}

.gallery__card-title {
  margin: 0;
  font-size: var(--heading-3-size);
  font-weight: var(--heading-3-weight);
  letter-spacing: var(--heading-3-tracking);
  line-height: var(--heading-3-leading);
}

.gallery__note {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
}

.gallery__stage {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-surface-2) 55%, transparent);
}

.gallery__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}


.gallery__items {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
  gap: var(--space-3);
  align-items: start;
  min-width: 0;
}


.gallery__field-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-width: 0;
}

.gallery__sample {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  @include nest-shell(var(--radius-sm), var(--space-2));
  border: var(--ui-border);
}

.gallery__sample--column {
  flex-direction: column;
  align-items: flex-start;
}

.gallery__state {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  line-height: var(--caption-leading);
  white-space: nowrap;
}

.gallery__tile {
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: var(--caption-size);
}

.gallery__tile-bare {
  display: block;
  padding: var(--space-4);
}

.gallery__states {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: var(--panel-gap);
}

.gallery__state-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  @include nest-shell(var(--radius-md), var(--space-3));
  border: var(--ui-border);
}

.gallery__list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding-inline-start: var(--space-5);
  color: var(--color-text-secondary);
  font-size: var(--caption-size);
  line-height: var(--caption-leading);
}

.gallery__cursor {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  @include nest-item;
  border: var(--ui-border);
}

.gallery__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--touch-target);
  padding-inline: var(--space-3);
  border-radius: var(--radius-full);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  text-decoration: none;
  transition: background var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    }
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 2px;
  }
}

.gallery__empty {
  align-items: center;
  text-align: center;
}

.gallery__empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--touch-target);
  height: var(--touch-target);
  color: var(--color-text-muted);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 10%, transparent);
}

.gallery__empty-title {
  margin: 0;
  font-size: var(--heading-3-size);
  font-weight: var(--heading-3-weight);
}

.gallery__empty-text {
  margin: 0;
  max-width: 32ch;
  color: var(--color-text-secondary);
}

.gallery__note code {
  padding-inline: var(--space-1);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  font-size: var(--text-xs);
}



.gallery__kicker {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
}



.gallery [data-reveal] {
  opacity: 0;
  transform: translate3d(0, var(--space-4), 0);
  transition:
    opacity var(--duration-emphasized) var(--ease-emphasized),
    transform var(--duration-emphasized) var(--ease-emphasized);
}

.gallery [data-reveal].is-in {
  opacity: 1;
  transform: none;
}

@media (prefers-reduced-motion: reduce) {
  .gallery [data-reveal] {
    opacity: 1;
    transform: none;
    transition: none;
  }
}

/* — Hero-статистика — */

.gallery__stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-6);
  margin: 0;
  margin-block-start: var(--space-3);
}

.gallery__stat {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.gallery__stat-value {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--heading-2-size);
  font-weight: var(--weight-semibold);
  letter-spacing: var(--heading-2-tracking);
  line-height: var(--leading-none);
  font-variant-numeric: tabular-nums;
}

.gallery__stat-label {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

/* — Секция токенов — */

.gallery__swatches {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  gap: var(--space-2);
  align-items: start;
}

.gallery__swatch {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.gallery__swatch-chip {
  width: var(--space-6);
  height: var(--space-6);
  flex-shrink: 0;
  border: var(--ui-border);
  border-radius: var(--radius-sm);
}

.gallery__swatch-label {
  min-width: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  @include text-ellipsis;
}

.gallery__swatch-var {
  margin-inline-start: auto;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  white-space: nowrap;
}

.gallery__radii {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-2);
  align-items: start;
}

.gallery__radius-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.gallery__radius-chip {
  width: var(--space-11);
  height: var(--space-11);
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
}

.gallery__nest-demo {
  margin-block-start: var(--space-3);
  @include nest-shell(var(--radius-lg), var(--space-3));
  border: var(--ui-border);
}

.gallery__nest-demo-inner {
  display: grid;
  place-items: center;
  min-height: var(--space-8);
  @include nest-item;
  border: var(--ui-border);
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.gallery__space {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.gallery__space-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.gallery__space-bar {
  height: var(--space-2);
  flex-shrink: 0;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 35%, transparent);
}

.gallery__type {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.gallery__type-sample {
  color: var(--color-text-primary);
  line-height: var(--leading-tight);
}
</style>
