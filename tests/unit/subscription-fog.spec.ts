import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import SubscriptionFog from '~/components/ui/feedback/SubscriptionFog.vue'

vi.mock('~/composables/useSubscriptionAccess', () => ({
  useSubscriptionAccess: () => ({
    pending: ref(false), hasAccess: ref(false), checkFailed: ref(false), refresh: vi.fn(),
  }),
}))
vi.mock('~/stores/auth.store', () => ({
  useAuthStore: () => ({ isAuthenticated: false }),
}))

describe('subscription fog', () => {
  for (const [feature, title] of [['sharing', 'Общие доски'], ['appearance', 'Оформление'], ['timi', 'Тими']] as const) {
    it('shows a real central plan action for ' + feature, async () => {
      const w = mount(SubscriptionFog, {
        props: { feature },
        global: {
          stubs: {
            AppButton: {
              props: ['href'],
              template: '<component :is="href ? \'a\' : \'button\'" :href="href"><slot /></component>',
            },
            AppModal: { props: ['title'], template: '<div role="dialog" :aria-label="title"><slot/><slot name="footer"/></div>' },
          },
        },
      })
      expect(w.get('h2').text()).toBe(title)
      expect(w.get('.subscription-fog__preview').attributes('aria-hidden')).toBe('true')
      await w.get('button').trigger('click')
      expect(w.get('[role="dialog"]').text()).toContain('Оплата пока недоступна')
      expect(w.get('a').attributes('href')).toBe('/auth?mode=login')
      w.unmount()
    })
  }
})