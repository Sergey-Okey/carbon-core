import type { SqlClient } from './database'

/** Delete strictly individual live data inside the account deletion transaction.
 * Shared objects, relationship records, billing, reviews and historical backup
 * archives require a separate retention/ownership decision and are untouched.
 * Delivery subscriptions for shared tasks are individual preferences, not the
 * shared task or other members' subscriptions. Older installations may not
 * have all optional feature tables. Never suppress errors from existing tables.
 */
export async function deleteAccountPersonalData(sql: SqlClient, userId: string, email: string): Promise<void> {
  const tables = (await sql`SELECT
    to_regclass('cof_user_backups') IS NOT NULL AS backups,
    to_regclass('cof_push_subscriptions') IS NOT NULL AS push,
    to_regclass('cof_notification_preferences') IS NOT NULL AS preferences,
    to_regclass('cof_notifications') IS NOT NULL AS notifications,
    to_regclass('cof_notification_rules') IS NOT NULL AS rules,
    to_regclass('cof_reminders') IS NOT NULL AS reminders,
    to_regclass('cof_reminder_subscriptions') IS NOT NULL AS subscriptions,
    to_regclass('cof_reminder_events') IS NOT NULL AS events,
    to_regclass('cof_board_presence') IS NOT NULL AS presence,
    to_regclass('cof_password_reset_tokens') IS NOT NULL AS reset_tokens,
    to_regclass('cof_pending_registrations') IS NOT NULL AS pending_registrations`)[0]

  // Delete every row by the locked account's owner key, never by board/task ID.
  if (tables.backups) await sql`DELETE FROM cof_user_backups WHERE user_id = ${userId}`
  if (tables.push) await sql`DELETE FROM cof_push_subscriptions WHERE user_id = ${userId}`
  if (tables.events) await sql`DELETE FROM cof_reminder_events WHERE user_id = ${userId}`
  if (tables.subscriptions) await sql`DELETE FROM cof_reminder_subscriptions WHERE user_id = ${userId}`
  if (tables.preferences) await sql`DELETE FROM cof_notification_preferences WHERE user_id = ${userId}`
  if (tables.notifications) await sql`DELETE FROM cof_notifications WHERE user_id = ${userId}`
  if (tables.rules) await sql`DELETE FROM cof_notification_rules WHERE user_id = ${userId}`
  if (tables.reminders) await sql`DELETE FROM cof_reminders WHERE user_id = ${userId}`
  if (tables.presence) await sql`DELETE FROM cof_board_presence WHERE user_id = ${userId}`
  if (tables.reset_tokens) await sql`DELETE FROM cof_password_reset_tokens WHERE user_id = ${userId}`
  if (tables.pending_registrations && email) {
    await sql`DELETE FROM cof_pending_registrations WHERE email = ${email}`
  }
}
