import { setResponseStatus } from 'h3'
import { clearAdminSession } from '../../utils/adminAuth'

export default defineEventHandler((event) => {
  // Полный отзыв сессии даёт версия (sv) при смене пароля или удалении админа;
  // logout убирает cookie на клиенте.
  clearAdminSession(event)
  setResponseStatus(event, 204)
})
