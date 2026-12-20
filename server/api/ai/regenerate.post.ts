import { defineEventHandler } from 'h3'
import { runTimiAct } from './act.post'

export default defineEventHandler((event) => runTimiAct(event, true))
