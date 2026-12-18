import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useBranchesStore } from '~/stores/branches.store'
import { portHandleId } from '~/utils/boardPorts'

function fixture() {
  const board = useBranchesStore()
  const first = board.addBranch('Первая ветка', 'target')
  const second = board.addBranch('Вторая ветка', 'target')
  const a = board.addMilestone(first.id, 'А')
  const next = board.addMilestone(first.id, 'Продолжение А')
  const b = board.addMilestone(second.id, 'Б')
  return { board, first, second, a, next, b }
}

describe('Связь не меняет принадлежность этапов', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('добавляет линию между ветками, не удаляя связи цепочки', () => {
    const { board, first, second, a, next, b } = fixture()
    const before = board.edges.map((edge) => edge.id)
    expect(board.connectNodes(a.id, b.id)).toEqual({ ok: true })
    expect(board.branches.find((item) => item.id === first.id)?.milestones.map((node) => node.id))
      .toEqual([a.id, next.id])
    expect(board.branches.find((item) => item.id === second.id)?.milestones.map((node) => node.id))
      .toEqual([b.id])
    expect(board.edges.map((edge) => edge.id)).toEqual(expect.arrayContaining(before))
    expect(board.edges).toHaveLength(before.length + 1)
    expect(board.edges.some((edge) => edge.source === a.id && edge.target === b.id)).toBe(true)
  })

  it('соединяет самостоятельный этап с веткой без неявного переноса', () => {
    const { board, first } = fixture()
    const standalone = board.createStandaloneMilestone({ name: 'Самостоятельный' })
    const container = board.branches.find((item) => item.milestones.some((node) => node.id === standalone.id))!
    const before = board.edges.length
    expect(board.connectNodes(first.id, standalone.id)).toEqual({ ok: true })
    expect(board.branches.find((item) => item.id === container.id)?.detached).toBe(true)
    expect(board.edges).toHaveLength(before + 1)
  })

  it('отклоняет дубликат при переподключении и оставляет старую линию без изменений', () => {
    const { board, first, a, next, b } = fixture()
    expect(board.connectNodes(a.id, b.id, undefined, undefined, 'parallel')).toEqual({ ok: true })
    const current = board.edges.find((edge) => edge.source === a.id && edge.target === b.id)!
    const wholeBoard = board.edges.map(({ id, source, target }) => ({ id, source, target }))
    expect(board.reconnectEdge(current.id, a.id, next.id).ok).toBe(false)
    expect(board.edges.map(({ id, source, target }) => ({ id, source, target }))).toEqual(wholeBoard)
    expect(board.reconnectEdge(current.id, first.id, b.id, portHandleId(first.id, 'bottom'))).toEqual({ ok: true })
    expect(board.edges.find((edge) => edge.id === current.id)).toMatchObject({
      source: first.id,
      target: b.id,
      sourceHandle: portHandleId(first.id, 'bottom'),
      data: { edgeType: 'parallel' },
    })
    expect(board.edges).toHaveLength(wholeBoard.length)
  })

  it('переносит цепочку только отдельной командой и не идёт через чужие ветки', () => {
    const { board, first, second, a, next, b } = fixture()
    const third = board.addBranch('Третья ветка', 'target')
    const unrelated = board.addMilestone(first.id, 'Отдельный', { x: 660, y: 170 })
    const chainEdge = board.edges.find((edge) => edge.source === next.id && edge.target === unrelated.id)!
    board.removeEdge(chainEdge.id)
    expect(board.connectNodes(a.id, b.id)).toEqual({ ok: true })
    expect(board.connectNodes(b.id, unrelated.id)).toEqual({ ok: true })

    board.moveMilestoneToBranch(a.id, third.id)
    expect(board.branches.find((item) => item.id === first.id)?.milestones.map((node) => node.id)).toEqual([unrelated.id])
    expect(board.branches.find((item) => item.id === second.id)?.milestones.map((node) => node.id)).toEqual([b.id])
    expect(board.branches.find((item) => item.id === third.id)?.milestones.map((node) => node.id)).toEqual([a.id, next.id])
    expect(board.edges.some((edge) => edge.source === b.id && edge.target === unrelated.id)).toBe(true)
  })
})
