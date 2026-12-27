/** A locally applied row is not a server receipt. Keep all result surfaces on
 * the same policy, including legacy history that has no recorded status. */
type ActionRow = { kind: string; boardChange?: boolean }
export type TimiActionReceiptStatus = 'verified' | 'pending' | 'unverifiable' | 'expired'

export function timiActionPresentation(actions: readonly ActionRow[], receiptStatus?: TimiActionReceiptStatus) {
  const warnings = actions.filter(action => action.kind === 'warn').length
  const successful = actions.length - warnings
  const serverVerified = receiptStatus === 'verified'
  const confirmed = serverVerified ? successful : 0
  const local = successful - confirmed
  const heading = !successful ? 'Изменения не внесены'
    : serverVerified ? warnings ? 'Изменения сохранены частично' : 'Изменения сохранены'
      : receiptStatus ? 'Сохранение не подтверждено' : 'Локальные изменения'
  const compactHeading = !successful ? 'Не выполнено'
    : serverVerified ? actions.some(action => action.boardChange && action.kind !== 'warn') ? 'На доске' : 'Готово'
      : receiptStatus ? 'Не подтверждено' : 'Локально'
  return { warnings, confirmed, local, heading, compactHeading, serverVerified }
}
