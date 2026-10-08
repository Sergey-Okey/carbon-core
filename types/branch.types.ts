import type { Task } from './task.types'

export type BranchId = 'FIN' | 'BODY' | 'MIND' | 'LDR' | (string & {})

export interface Milestone {
  id: string
  name: string
  description?: string
  icon?: string
  markerColor?: string
  backgroundColor?: string
  status: 'pending' | 'active' | 'completed'
  taskIds: string[]
  sourceTaskIds?: string[]
  position: { x: number; y: number }
  achieved?: boolean
  isManualPosition?: boolean
}

export interface Branch {
  id: BranchId
  displayName: string
  icon: string
  description?: string
  markerColor?: string
  backgroundColor?: string
  taskIds: string[]
  directTaskIds?: string[]
  milestones: Milestone[]
  order: number
  position?: { x: number; y: number }
  detached?: boolean
  isManualPosition?: boolean
}

/** One canvas among up to MAX_BOARDS local boards. */
export interface BoardDoc {
  id: string
  name: string
  icon: string
  markerColor?: string
  branches: Branch[]
  edges: unknown[]
  /** Linked task snapshots for shared-board sync (wire format). */
  tasks?: Task[]
  /** ISO timestamp for personal cloud sync / shared LWW. */
  updatedAt?: string
  /** Server-owned revision for shared-board writes. */
  revision?: number
  /** Shared board is hosted on the server and can be joined by invite. */
  shared?: boolean
  inviteCode?: string
  role?: 'owner' | 'member' | 'editor' | 'viewer' | 'copy'
}

export const MAX_BOARDS = 5

export type BranchNodeData =
  | {
      type: 'branch'
      branchId: string
      milestone: null
      branchIcon?: string
      branchColor?: string
    }
  | {
      type: 'milestone'
      branchId: string
      milestone: Milestone
      branchIcon?: string
      branchColor?: string
    }
