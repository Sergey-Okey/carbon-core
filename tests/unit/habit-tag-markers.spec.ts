import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import HabitTagMarkers from '~/components/task/HabitTagMarkers.vue'

const tags = Array.from({ length: 6 }, (_, index) => ({ id: String(index), name: 'Тег ' + (index + 1), color: '#6248ff', order: index }))

describe('habit tag markers', () => {
  it('keeps names accessible using markers and one overflow counter without changing tags', async () => {
    const wrapper = mount(HabitTagMarkers, { props: { tags }, attachTo: document.body })
    try {
      expect(wrapper.findAll('.habit-tag-marker__dot')).toHaveLength(3)
      expect(wrapper.get('.habit-tag-marker--overflow').text()).toBe('+3')
      const first = wrapper.get('button[aria-label="Тег 1"]')
      expect(first.text()).toBe('')
      await first.trigger('focus')
      expect(document.querySelector('.habit-tag-label')?.textContent).toBe('Тег 1')
      await wrapper.get('.habit-tag-marker--overflow').trigger('click')
      expect(document.querySelector('.habit-tag-label')?.textContent).toBe('Тег 4 · Тег 5 · Тег 6')
      expect(tags).toHaveLength(6)
    } finally { wrapper.unmount() }
  })
})