/**
 * Lighter images on slow connections — runs synchronously in `<head>` before body rendering.
 *
 * Responsibilities:
 * - When the browser reports Save-Data or a 2G/3G effective connection (the Network
 *   Information API, Chromium only), divide every length in a lazy image's `sizes` by
 *   the device pixel ratio. The browser then picks the `srcset` copy that matches the
 *   layout at 1x instead of at full pixel density. Layout is unchanged: the image's
 *   width and height attributes and CSS decide its size, not `sizes`.
 * - The parser inserts images after this script runs, so a MutationObserver rewrites
 *   them as they arrive, before a lazy image is near enough to the viewport to load.
 *   Eager images have already chosen a file by then and are left alone.
 */

interface NetworkInformation {
  saveData?: boolean
  effectiveType?: string
}

/**
 * Split a `sizes` value on commas that are not inside parentheses, so
 * `min(64vw, 1600px)` stays whole.
 */
function splitSizes(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < value.length; i++) {
    const char = value[i]
    if (char === '(') {
      depth++
    }
    else if (char === ')') {
      depth--
    }
    else if (char === ',' && depth === 0) {
      parts.push(value.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(value.slice(start).trim())
  return parts
}

/**
 * Divide the length of each `(media) length` entry by `ratio`, keeping the media condition.
 */
function scaleSizes(sizes: string, ratio: number): string {
  return splitSizes(sizes).map((entry) => {
    let condition = ''
    let length = entry
    if (entry.startsWith('(')) {
      let depth = 0
      for (let i = 0; i < entry.length; i++) {
        if (entry[i] === '(') {
          depth++
        }
        else if (entry[i] === ')' && --depth === 0) {
          condition = `${entry.slice(0, i + 1)} `
          length = entry.slice(i + 1).trim()
          break
        }
      }
    }
    return `${condition}calc(${length} / ${ratio})`
  }).join(', ')
}

export function initSaveData() {
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection
  const ratio = window.devicePixelRatio || 1
  const slow = connection?.saveData || /(?:^|-)(?:2g|3g)$/.test(connection?.effectiveType ?? '')
  if (!slow || ratio <= 1)
    return

  const scale = (img: HTMLImageElement) => {
    if (img.loading !== 'lazy' || !img.srcset || !img.sizes || 'sizesScaled' in img.dataset)
      return
    img.sizes = scaleSizes(img.sizes, ratio)
    img.dataset.sizesScaled = ''
  }
  const observer = new MutationObserver((records) => {
    records.forEach((record) => {
      record.addedNodes.forEach((node) => {
        if (node instanceof HTMLImageElement)
          scale(node)
        else if (node instanceof Element)
          node.querySelectorAll('img').forEach(scale)
      })
    })
  })
  observer.observe(document.documentElement, { childList: true, subtree: true })
  document.addEventListener('DOMContentLoaded', () => {
    observer.disconnect()
    document.querySelectorAll('img').forEach(scale)
  }, { once: true })
}
