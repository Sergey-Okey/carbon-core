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

const ICONS: Record<string, unknown> = {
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
}

export function timiIcon(name?: string) {
  return (name && ICONS[name]) || Sparkles
}
