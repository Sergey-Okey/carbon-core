import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppColorPicker from '~/components/ui/forms/AppColorPicker.vue'
import AppCustomColorPicker from '~/components/ui/forms/AppCustomColorPicker.vue'

const options = [
  { label: 'Синий', value: '#2563EB' },
  { label: 'Зелёный', value: '#16A34A' },
]

describe('AppColorPicker', () => {
  it('отдаёт выбранный цвет и помечает активный свотч', async () => {
    const picked: string[] = []
    const wrapper = mount(AppColorPicker, {
      props: {
        modelValue: '#2563EB',
        options,
        label: 'Системные цвета',
        'onUpdate:modelValue': (value: string) => picked.push(value),
      },
    })

    expect(wrapper.findAll('.swatch')).toHaveLength(options.length)
    expect(wrapper.findAll('.swatch.active')).toHaveLength(1)

    await wrapper.findAll('.swatch')[1].trigger('click')
    expect(picked).toEqual(['#16A34A'])
  })

  it('держит роль радиогруппы и метку для скринридера', () => {
    const wrapper = mount(AppColorPicker, {
      props: { modelValue: '#2563EB', options, label: 'Системные цвета' },
    })

    const group = wrapper.find('[role="radiogroup"]')
    expect(group.exists()).toBe(true)
    expect(group.attributes('aria-label')).toBe('Системные цвета')
  })
})

describe('AppCustomColorPicker', () => {
  it('показывает сохранённые свои цвета', () => {
    localStorage.setItem('cof-saved-colors', JSON.stringify(['#16a34a', '#0d9488']))

    const wrapper = mount(AppCustomColorPicker, {
      props: { modelValue: '#16a34a', inline: true },
    })

    const dots = wrapper.findAll('.quick-dot')
    expect(dots).toHaveLength(2)
    expect(dots[0].attributes('style')).toContain('--custom-color: #16a34a')

    localStorage.removeItem('cof-saved-colors')
  })

  it('помечает активный быстрый цвет', () => {
    localStorage.setItem('cof-saved-colors', JSON.stringify(['#16a34a']))

    const wrapper = mount(AppCustomColorPicker, {
      props: { modelValue: '#16a34a', inline: true },
    })

    expect(wrapper.findAll('.quick-dot.active')).toHaveLength(1)

    localStorage.removeItem('cof-saved-colors')
  })

  it('на чистом профиле подсказывает, что сохранённых цветов пока нет', () => {
    localStorage.removeItem('cof-saved-colors')

    const wrapper = mount(AppCustomColorPicker, {
      props: { modelValue: '#16a34a', inline: true },
    })

    expect(wrapper.find('.quick-strip').exists()).toBe(false)
    expect(wrapper.get('.quick-empty').text()).toContain('Сохранённых цветов пока нет')
  })

  it('в компактном виде подсказку не показывает', () => {
    localStorage.removeItem('cof-saved-colors')

    const wrapper = mount(AppCustomColorPicker, {
      props: { modelValue: '#16a34a', inline: true, compact: true },
    })

    expect(wrapper.find('.quick-empty').exists()).toBe(false)
  })
})
