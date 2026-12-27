import type { ComputedRef, InjectionKey } from 'vue'

export type FieldAccessibility = Readonly<{
  controlId?: string
  describedBy?: string
  invalid: boolean
}>

// Only the matching control ID inherits a field's semantics; unrelated nested
// controls (password visibility, secondary actions) must not inherit errors.
export const formFieldContext: InjectionKey<ComputedRef<FieldAccessibility>> = Symbol('cof-form-field')
