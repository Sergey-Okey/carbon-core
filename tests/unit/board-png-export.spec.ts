import { h, render } from 'vue'
import { expect, it, vi } from 'vitest'
import type { Branch } from '~/types/branch.types'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'
import { BOARD_EXPORT_TOO_LARGE, exportBoardImage } from '~/utils/exportBoardImage'
import type { Task } from '~/types/task.types'

class RecordedPath {
  constructor(readonly data = '') {}
}

function actualIconPaths(name: string, done: boolean): string[] {
  const host = document.createElement('div')
  try {
    render(h(boardIconComponent(name), { size: 18, weight: boardIconWeight(done) }), host)
    expect(host.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 256 256')
    return Array.from(host.querySelectorAll('svg path'), path => path.getAttribute('d')!)
  } finally { render(null, host) }
}

it.each([
  { bg: '#121212', surface: '#1e1e1e', dim: '#adadad', success: '#4caf7f' },
  { bg: '#f5f5f5', surface: '#ffffff', dim: '#4a4a4a', success: '#00703c' },
])('exports a flat themed background, real stored icons and connected bottom ports ($bg)', async (theme) => {
  const root = document.documentElement
  const previous = root.getAttribute('style')
  const filled: { data: string; color: string }[] = []
  const strokes: string[] = []
  const backgrounds: string[] = []
  const ctx = {
    fillStyle: '', strokeStyle: '', globalAlpha: 1,
    measureText: (text: string) => ({ width: text.length * 7 }),
    beginPath: vi.fn(), moveTo: vi.fn(), arcTo: vi.fn(), arc: vi.fn(), closePath: vi.fn(),
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), setLineDash: vi.fn(), fillText: vi.fn(),
    fill: (path?: RecordedPath) => { if (path) filled.push({ data: path.data, color: ctx.fillStyle }) },
    stroke: (path?: RecordedPath) => { if (path) strokes.push(path.data) },
    fillRect: () => { backgrounds.push(ctx.fillStyle) },
  }
  vi.stubGlobal('Path2D', RecordedPath)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,fixture')
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const branch: Branch = {
    id: 'b', displayName: 'Кофейня', icon: 'coffee', markerColor: '#123456',
    description: '', taskIds: [], order: 0, position: { x: 0, y: 0 },
    milestones: [
      { id: 'm1', name: 'Книга', icon: 'book-open', markerColor: '#654321', status: 'pending', taskIds: [], position: { x: 0, y: 400 } },
      { id: 'm2', name: 'Готово', icon: 'coffee', status: 'completed', taskIds: [], position: { x: 400, y: 400 } },
    ],
  }
  const expected = [
    ...actualIconPaths('coffee', false).map(data => ({ data, color: '#123456' })),
    ...actualIconPaths('book-open', false).map(data => ({ data, color: '#654321' })),
    ...actualIconPaths('coffee', true).map(data => ({ data, color: theme.success })),
  ]
  expect(new Set(expected.map(x => x.data)).size).toBeGreaterThanOrEqual(3)
  try {
    for (const [name, value] of [['--bg', theme.bg], ['--color-surface-1', theme.surface], ['--dim', theme.dim], ['--success', theme.success]]) {
      root.style.setProperty(name, value!)
    }
    await exportBoardImage({
      branches: [branch], tasks: [],
      edges: [
        { id: 'e1', source: 'b', target: 'm1', sourceHandle: 'bottom-source', targetHandle: 'top-target' },
        { id: 'e2', source: 'm2', target: 'b', sourceHandle: 'top-source', targetHandle: 'bottom-target' },
      ],
    })
    expect(backgrounds).toEqual([theme.bg])
    // Only the two milestone markers use arc(); a dotted grid would add hundreds of calls.
    expect(ctx.arc).toHaveBeenCalledTimes(2)
    expect(filled).toEqual(expected)
    // Header 94px + gap10px + detail102px = actual expanded bottom 206px.
    expect(strokes[0]).toMatch(/^M120,206 C/)
    expect(strokes[1]).toMatch(/ 120,206$/)
    expect(download).toHaveBeenCalledTimes(1)
    expect(document.querySelector('a[download^="carbon-board-"]')).toBeNull()
  } finally {
    if (previous === null) root.removeAttribute('style')
    else root.setAttribute('style', previous)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})

it('exports every detail line and task, but refuses an oversized bitmap before creating it', async () => {
  const text: string[] = []
  const ctx = {
    fillStyle: '', strokeStyle: '', globalAlpha: 1,
    measureText: (value: string) => ({ width: value.length * 7 }),
    beginPath: vi.fn(), moveTo: vi.fn(), arcTo: vi.fn(), arc: vi.fn(), closePath: vi.fn(),
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), setLineDash: vi.fn(),
    fill: vi.fn(), stroke: vi.fn(), fillRect: vi.fn(),
    fillText: (value: string) => text.push(value),
  }
  vi.stubGlobal('Path2D', RecordedPath)
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  const bitmap = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,fixture')
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const tasks: Task[] = Array.from({ length: 14 }, (_, i) => ({
    id: 'task-' + i, title: 'Задача ' + (i + 1), type: 'TASK_DAY', tagIds: [],
    description: '', done: false, createdAt: 0, updatedAt: 0,
  }))
  const longWord = 'д'.repeat(60)
  const description = Array.from({ length: 12 }, (_, i) => 'Описание' + i).join(' ') + ' ' + longWord + ' КОНЕЦ'
  const branch: Branch = {
    id: 'b', displayName: 'Полный экспорт', icon: 'coffee', description, order: 0,
    taskIds: tasks.map(task => task.id), milestones: [], position: { x: 0, y: 0 },
  }
  try {
    await exportBoardImage({ branches: [branch], tasks, edges: [] })
    for (let i = 1; i <= 14; i++) expect(text).toContain(`${i}. Задача ${i}`)
    expect(text.some(line => line.includes('КОНЕЦ'))).toBe(true)
    expect(text.join('').replace(/[^д]/g, '').length).toBeGreaterThanOrEqual(60)
    expect(text.some(line => line.includes('+ ещё'))).toBe(false)
    expect(bitmap).toHaveBeenCalledTimes(1)
    expect(download).toHaveBeenCalledTimes(1)
    getContext.mockClear()
    bitmap.mockClear()
    download.mockClear()
    await expect(exportBoardImage({
      branches: [branch, { ...branch, id: 'far', position: { x: 100_000, y: 0 } }], tasks, edges: [],
    })).rejects.toThrow(BOARD_EXPORT_TOO_LARGE)
    expect(getContext).toHaveBeenCalledTimes(1) // measure only; no oversized canvas context
    expect(bitmap).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
  } finally {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
})
