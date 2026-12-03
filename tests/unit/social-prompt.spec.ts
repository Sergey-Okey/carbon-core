import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import SocialSubscribePrompt from '~/components/base/SocialSubscribePrompt.vue'
import { SOCIAL_PROMPT_STORAGE_KEY } from '~/utils/socialLinks'
import { useAnalytics } from '~/composables/useAnalytics'

// Состояние согласия — модульный синглтон, общего сброса к «pending» у него нет.
// Поэтому сценарий «баннер cookie не закрыт» проверяется первым, а дальше
// плашка уже живёт с решённым согласием.
const { acceptConsent } = useAnalytics()

describe('SocialSubscribePrompt', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('молчит, пока баннер cookie не закрыт', async () => {
    const wrapper = mount(SocialSubscribePrompt, { props: { delay: 1000 } })

    await vi.advanceTimersByTimeAsync(1500)

    expect(wrapper.find('.social-prompt').exists()).toBe(false)
    wrapper.unmount()
  })

  it('появляется, когда про cookie ответили, и закрывается крестиком навсегда', async () => {
    const wrapper = mount(SocialSubscribePrompt, { props: { delay: 1000 } })

    acceptConsent()
    await nextTick()
    await vi.advanceTimersByTimeAsync(1500)

    const prompt = wrapper.get('.social-prompt')
    expect(prompt.text()).toContain('Подпишитесь на нас в соцсетях')
    expect(prompt.findAll('.social-links__link')).toHaveLength(2)

    expect(prompt.attributes('aria-label')).toBe('Подписка на соцсети COF Board')
    expect(wrapper.get('.social-prompt__close').attributes('aria-label')).toBe(
      'Скрыть приглашение подписаться'
    )

    await wrapper.get('.social-prompt__close').trigger('click')
    expect(wrapper.find('.social-prompt').exists()).toBe(false)
    expect(localStorage.getItem(SOCIAL_PROMPT_STORAGE_KEY)).toBe('1')
    wrapper.unmount()
  })

  it('отказавшийся однажды больше приглашения не видит', async () => {
    localStorage.setItem(SOCIAL_PROMPT_STORAGE_KEY, '1')
    const wrapper = mount(SocialSubscribePrompt, { props: { delay: 1000 } })

    await vi.advanceTimersByTimeAsync(1500)

    expect(wrapper.find('.social-prompt').exists()).toBe(false)
    wrapper.unmount()
  })

  it('Escape прячет плашку так же, как крестик', async () => {
    const wrapper = mount(SocialSubscribePrompt, { props: { delay: 1000 } })
    await vi.advanceTimersByTimeAsync(1500)
    expect(wrapper.find('.social-prompt').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()

    expect(wrapper.find('.social-prompt').exists()).toBe(false)
    wrapper.unmount()
  })
})
