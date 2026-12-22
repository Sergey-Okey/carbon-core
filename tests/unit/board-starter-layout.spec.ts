import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import BoardStart from '~/components/guided/BoardStart.vue'

describe('Board starter composition', () => {
  it('uses the goal label, actual submit control and a contextual counter within the composer', async () => {
    setActivePinia(createPinia())
    const wrapper = mount(BoardStart, {
      props: { boardId: 'board', owner: 'demo', demo: true },
      global: { stubs: { TimiHeroOrb: true } },
    })
    const input = wrapper.get('textarea#board-start-goal')
    const composer = wrapper.get('.board-start__composer')
    expect(wrapper.get('h2 label').attributes('for')).toBe('board-start-goal')
    expect(composer.get('textarea').element).toBe(input.element)
    expect(composer.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    const counter = composer.get('#board-start-limit')
    expect(counter.classes()).not.toContain('is-visible')
    await input.trigger('focus')
    expect(counter.classes()).toContain('is-visible')
    await input.setValue('Launch a useful project')
    expect(composer.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    await input.trigger('blur')
    expect(counter.classes()).not.toContain('is-visible')
    await input.setValue('x'.repeat(10000))
    expect(counter.classes()).toContain('is-visible')
    expect(counter.classes()).toContain('is-invalid')
    expect(input.attributes('aria-invalid')).toBe('true')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[role="alert"]').attributes('id')).toBe('board-start-error')
    expect(wrapper.emitted('begin')).toBeUndefined()
    await wrapper.get('.board-start__actions button').trigger('click')
    expect(wrapper.emitted('skip')).toHaveLength(1)
    wrapper.unmount()
  })
})
