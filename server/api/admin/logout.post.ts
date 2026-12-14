import { setResponseStatus } from 'h3'
import { clearAdminSession } from '../../utils/adminAuth'

export default defineEventHandler((event) => {
  clearAdminSession(event)
  setResponseStatus(event, 204)
})
