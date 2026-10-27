import type { Task } from './task.types'
import type { PortSlotCounts } from '../utils/boardPorts.ts'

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


export interface BoardDoc {
  id: string
  name: string
  icon: string
  markerColor?: string
  branches: Branch[]
  edges: unknown[]
  
  tasks?: Task[]
  
  updatedAt?: string
  
  revision?: number
  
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
      /** Сколько хендлов рендерить на каждой стороне карточки (разводка портов). */
      portSlots?: PortSlotCounts
    }
  | {
      type: 'milestone'
      branchId: string
      milestone: Milestone
      branchIcon?: string
      branchColor?: string
      /** Сколько хендлов рендерить на каждой стороне карточки (разводка портов). */
      portSlots?: PortSlotCounts
    }
