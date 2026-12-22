import Calendar from 'lucide-vue-next/dist/esm/icons/calendar.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import Clock from 'lucide-vue-next/dist/esm/icons/clock.js'
import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
import Heart from 'lucide-vue-next/dist/esm/icons/heart.js'
import Leaf from 'lucide-vue-next/dist/esm/icons/leaf.js'
import List from 'lucide-vue-next/dist/esm/icons/list.js'
import Rocket from 'lucide-vue-next/dist/esm/icons/rocket.js'
import Sparkles from 'lucide-vue-next/dist/esm/icons/sparkles.js'
import Star from 'lucide-vue-next/dist/esm/icons/star.js'
import Target from 'lucide-vue-next/dist/esm/icons/target.js'
import TrendingUp from 'lucide-vue-next/dist/esm/icons/trending-up.js'
import Trophy from 'lucide-vue-next/dist/esm/icons/trophy.js'
import Wallet from 'lucide-vue-next/dist/esm/icons/wallet.js'
import Zap from 'lucide-vue-next/dist/esm/icons/zap.js'

import Search from 'lucide-vue-next/dist/esm/icons/search.js'
import Book from 'lucide-vue-next/dist/esm/icons/book-open.js'
import Users from 'lucide-vue-next/dist/esm/icons/users.js'
import Briefcase from 'lucide-vue-next/dist/esm/icons/briefcase-business.js'
import Map from 'lucide-vue-next/dist/esm/icons/map.js'
import Settings from 'lucide-vue-next/dist/esm/icons/settings.js'
import Layers from 'lucide-vue-next/dist/esm/icons/layers.js'
import Shield from 'lucide-vue-next/dist/esm/icons/shield.js'
import ArrowRight from 'lucide-vue-next/dist/esm/icons/arrow-right.js'
import Pause from 'lucide-vue-next/dist/esm/icons/pause.js'
import Help from 'lucide-vue-next/dist/esm/icons/circle-question-mark.js'
import Brain from 'lucide-vue-next/dist/esm/icons/brain.js'
import { normalizeTimiIconId, type TimiOptionIconId } from '../shared/timiOptionIcons'

const ICONS: Record<TimiOptionIconId, typeof Sparkles> = {
  sparkles: Sparkles,
  target: Target,
  flame: Flame,
  clock: Clock,
  check: Check,
  chart: TrendingUp,
  wallet: Wallet,
  heart: Heart,
  star: Star,
  list: List,
  calendar: Calendar,
  zap: Zap,
  trophy: Trophy,
  rocket: Rocket,
  leaf: Leaf,
  search: Search,
  book: Book,
  users: Users,
  briefcase: Briefcase,
  map: Map,
  settings: Settings,
  layers: Layers,
  shield: Shield,
  'arrow-right': ArrowRight,
  pause: Pause,
  help: Help,
  brain: Brain,
}

export function timiIcon(name?: string) {
  const key = normalizeTimiIconId(name)
  return key ? ICONS[key] : Sparkles
}
