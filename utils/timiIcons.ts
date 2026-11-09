import {
  Calendar,
  Check,
  Clock,
  Flame,
  Heart,
  Leaf,
  List,
  Rocket,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
  Wallet,
  Zap,
} from 'lucide-vue-next'

/** Белый список тот же, что на сервере: чужие имена не рендерим. */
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
