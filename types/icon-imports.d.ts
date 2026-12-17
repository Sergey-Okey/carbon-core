declare module 'lucide-vue-next/dist/esm/icons/*.js' {
  import type { FunctionalComponent, SVGAttributes } from 'vue'

  type IconProps = Partial<SVGAttributes> & {
    size?: number | string
    strokeWidth?: number | string
    absoluteStrokeWidth?: boolean
    'absolute-stroke-width'?: boolean
  }

  const icon: FunctionalComponent<IconProps>
  export default icon
}

declare module '*.vue.mjs' {
  import type { DefineComponent } from 'vue'

  const icon: DefineComponent<{
    weight?: 'thin' | 'light' | 'regular' | 'bold' | 'fill' | 'duotone'
    size?: string | number
    color?: string
    mirrored?: boolean
  }>
  export default icon
}

declare module '@tabler/icons-vue/dist/esm/icons/*.mjs' {
  import type { FunctionalComponent, SVGAttributes } from 'vue'

  type IconProps = Partial<Omit<SVGAttributes, 'stroke'>> & {
    size?: string | number
    stroke?: string | number
    title?: string
  }

  const icon: FunctionalComponent<IconProps>
  export default icon
}
