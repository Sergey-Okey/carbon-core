import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AgentComposer from '~/components/ai/AgentComposer.vue'

// Лок на проводку, а не на разметку: раньше кнопка была type="submit" вне
// формы, и клик ничего не отправлял. Тест жмёт настоящую кнопку и Enter.
describe('AgentComposer', () => {
  it('клик по кнопке отправляет ровно один submit', async () => {
    const wrapper = mount(AgentComposer, {
      props: { modelValue: 'Привет', placeholder: 'Цель или вопрос…', busy: false },
    })

    await wrapper.get('.agent-composer .app-button').trigger('click')

    expect(wrapper.emitted('submit')).toHaveLength(1)
  })

  it('Enter в textarea отправляет ровно один submit, без двойного', async () => {
    const wrapper = mount(AgentComposer, {
      props: { modelValue: 'Привет', placeholder: 'Цель или вопрос…', busy: false },
    })

    await wrapper.get('textarea').trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('submit')).toHaveLength(1)
  })

  it('в busy-состоянии кнопка disabled и клик не отправляет', async () => {
    const wrapper = mount(AgentComposer, {
      props: { modelValue: 'Привет', placeholder: 'Цель или вопрос…', busy: true },
    })

    const button = wrapper.get('.agent-composer .app-button')
    expect(button.attributes('disabled')).toBeDefined()

    await button.trigger('click')

    expect(wrapper.emitted('submit')).toBeUndefined()
  })
})
