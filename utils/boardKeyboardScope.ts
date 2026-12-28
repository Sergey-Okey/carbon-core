export interface BoardKeyboardScope {
  path: string
  activeNav: string
  mobile: boolean
  hasWrapper: boolean
  defaultPrevented: boolean
  composing: boolean
  fromCanvas: boolean
  interactive: boolean
  overlayOpen: boolean
}

/** The mounted but hidden graph is not an editor for other app sections. */
export function canHandleBoardShortcut(scope: BoardKeyboardScope): boolean {
  return scope.path === '/app' && scope.activeNav === 'board' && !scope.mobile &&
    scope.hasWrapper && !scope.defaultPrevented && !scope.composing &&
    scope.fromCanvas && !scope.interactive && !scope.overlayOpen
}
