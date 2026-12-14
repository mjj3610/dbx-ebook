/** 找到阅读线所在的页，间距和尾部留白计入前一页。 */
export function readScrollPosition(
  viewport: HTMLElement,
  pages: Iterable<[number, HTMLElement]>,
  inset = 0,
): { index: number; offset: number; height: number } | undefined {
  const origin = viewport.getBoundingClientRect().top + inset
  let nearest: { index: number; offset: number; height: number } | undefined
  for (const [index, element] of pages) {
    const { top, height } = element.getBoundingClientRect()
    if (!height) continue
    const offset = origin - top
    if (offset >= 0 && offset < height) return { index, offset, height }
    if (!nearest || (nearest.offset < 0 ? offset > nearest.offset : offset >= 0 && offset < nearest.offset)) {
      nearest = { index, offset, height }
    }
  }
  if (nearest) nearest.offset = Math.max(0, nearest.offset)
  return nearest
}

export function restoreScrollPosition(viewport: HTMLElement, page: HTMLElement, fraction: number, inset = 0): void {
  const { top, height } = page.getBoundingClientRect()
  const offset = Math.min(Math.max(fraction, 0) * height, Math.max(height - 1, 0))
  viewport.scrollTop += Math.ceil(top - viewport.getBoundingClientRect().top - inset + offset)
}
