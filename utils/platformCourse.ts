export type CourseLessonId = 'board'|'tasks'|'calendar'|'timi'|'analytics'|'profile'|'sharing'
export const COURSE_NEW_ACCOUNT_WINDOW = 24 * 60 * 60 * 1000
export function shouldOfferPlatformCourse(createdAt: unknown, now: number, emptyWorkspace: boolean): boolean {
  const created = typeof createdAt === 'string' ? Date.parse(createdAt) : NaN
  return emptyWorkspace && Number.isFinite(created) && created <= now && now - created <= COURSE_NEW_ACCOUNT_WINDOW
}
