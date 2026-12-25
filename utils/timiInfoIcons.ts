import Sun from 'lucide-vue-next/dist/esm/icons/sun.js'
import Cloud from 'lucide-vue-next/dist/esm/icons/cloud.js'
import Rain from 'lucide-vue-next/dist/esm/icons/cloud-rain.js'
import Snow from 'lucide-vue-next/dist/esm/icons/snowflake.js'
import Thermometer from 'lucide-vue-next/dist/esm/icons/thermometer.js'
import Timer from 'lucide-vue-next/dist/esm/icons/timer.js'
import Location from 'lucide-vue-next/dist/esm/icons/map-pin.js'
import Food from 'lucide-vue-next/dist/esm/icons/utensils.js'
import Calculator from 'lucide-vue-next/dist/esm/icons/calculator.js'
import Info from 'lucide-vue-next/dist/esm/icons/info.js'
import Image from 'lucide-vue-next/dist/esm/icons/image.js'
import Video from 'lucide-vue-next/dist/esm/icons/video.js'
import { timiIcon } from './timiIcons'
import type { TimiInfoKind } from '../shared/timiNativeInfo'

const extraIcons: Record<string, typeof Sun> = { sun: Sun, cloud: Cloud, rain: Rain, snow: Snow, thermometer: Thermometer, timer: Timer, location: Location, food: Food, calculator: Calculator, info: Info, image: Image, video: Video }
export const TIMI_INFO_GLYPH: Record<TimiInfoKind, string> = {
  metric: 'chart', progress: 'target', comparison: 'chart', ranking: 'trophy', timeline: 'clock', schedule: 'calendar', weather: 'cloud',
  budget: 'wallet', checklist: 'list', recipe: 'food', nutrition: 'leaf', facts: 'book', definition: 'info', 'pros-cons': 'layers',
  places: 'location', quote: 'book', summary: 'list', conversion: 'calculator', countdown: 'timer', chart: 'chart',
}
export function timiInfoIcon(name?: string) {
  return name && Object.hasOwn(extraIcons, name) ? extraIcons[name] : timiIcon(name)
}
