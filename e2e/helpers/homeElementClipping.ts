import type { Locator } from '@playwright/test'

// Visibility alone does not detect content clipped by nested book frames.
export async function clipping(locator: Locator) {
  return locator.evaluate((node) => {
    const box = node.getBoundingClientRect()
    let left = Math.max(0, box.left), top = Math.max(0, box.top)
    let right = Math.min(innerWidth, box.right), bottom = Math.min(innerHeight, box.bottom)
    for (let parent = node.parentElement; parent; parent = parent.parentElement) {
      const css = getComputedStyle(parent), rect = parent.getBoundingClientRect()
      if (/(auto|scroll|hidden|clip)/.test(css.overflowX)) {
        left = Math.max(left, rect.left + parent.clientLeft)
        right = Math.min(right, rect.left + parent.clientLeft + parent.clientWidth)
      }
      if (/(auto|scroll|hidden|clip)/.test(css.overflowY)) {
        top = Math.max(top, rect.top + parent.clientTop)
        bottom = Math.min(bottom, rect.top + parent.clientTop + parent.clientHeight)
      }
    }
    const area = box.width * box.height
    return { clipped: area ? 1 - Math.max(0, right - left) * Math.max(0, bottom - top) / area : 1, width: box.width, height: box.height }
  })
}
