export type TimiDockBox = Readonly<{ left: number; top: number; width: number; height: number }>

export function timiDockOrigin(button: TimiDockBox, drawer: TimiDockBox) {
  if (
    ![button.left, button.top, button.width, button.height, drawer.left, drawer.top, drawer.width, drawer.height].every(Number.isFinite) ||
    Math.min(button.width, button.height, drawer.width, drawer.height) <= 0
  ) return null

  return {
    x: button.left - drawer.left,
    y: button.top - drawer.top,
    scaleX: button.width / drawer.width,
    scaleY: button.height / drawer.height,
  }
}
