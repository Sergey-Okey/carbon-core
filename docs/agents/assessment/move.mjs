export function initial(column) {
  return { column, target: null, pending: null, version: 0, error: null }
}

export function step(state, event) {
  const unchanged = { state, request: null }

  if (state.pending !== null) {
    if (event.id !== state.pending) return unchanged

    if (event.type === 'success') {
      return {
        state: { ...state, column: state.target, target: null, pending: null, error: null },
        request: null,
      }
    }
    if (event.type === 'failure') {
      return { state: { ...state, pending: null, error: event.error }, request: null }
    }
    return unchanged
  }

  if (event.type === 'select' || event.type === 'cancel') {
    const target = event.type === 'cancel' || event.to === state.column ? null : event.to
    return { state: { ...state, target, error: null }, request: null }
  }

  if (event.type === 'confirm' && state.target !== null) {
    const id = state.version + 1
    return {
      state: { ...state, pending: id, version: id, error: null },
      request: { id, to: state.target },
    }
  }

  return unchanged
}
