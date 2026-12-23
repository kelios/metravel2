import { isTestEnvironment } from './shared'
/**
 * Проверяет, является ли data URL изображение почти полностью одноцветным (пустая карта).
 */
export async function isImageMostlyBlank(
  dataUrl: string,
  _origWidth: number,
  _origHeight: number,
): Promise<boolean> {
  if (typeof document === 'undefined') return false
  if (isTestEnvironment()) return false
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject()
      img.src = dataUrl
    })

    const sampleSize = 100
    const canvas = document.createElement('canvas')
    canvas.width = sampleSize
    canvas.height = sampleSize
    const ctx = canvas.getContext('2d')
    if (!ctx) return false

    ctx.drawImage(img, 0, 0, sampleSize, sampleSize)
    const imageData = ctx.getImageData(0, 0, sampleSize, sampleSize)
    const data = imageData.data

    const r0 = data[0],
      g0 = data[1],
      b0 = data[2]
    let sameCount = 0
    const totalPixels = sampleSize * sampleSize
    const threshold = 30

    for (let i = 0; i < data.length; i += 4) {
      if (
        Math.abs(data[i] - r0) < threshold &&
        Math.abs(data[i + 1] - g0) < threshold &&
        Math.abs(data[i + 2] - b0) < threshold
      ) {
        sameCount++
      }
    }

    return sameCount / totalPixels > 0.92
  } catch {
    return false
  }
}

/**
 * Загружает изображение по URL и конвертирует в data URI.
 */
export async function fetchImageAsDataUri(
  url: string,
  timeoutMs: number = 10000,
): Promise<string | null> {
  if (typeof document === 'undefined') return null
  if (!url || url.startsWith('data:')) return url || null

  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), timeoutMs)
      img.onload = () => {
        window.clearTimeout(timer)
        resolve()
      }
      img.onerror = () => {
        window.clearTimeout(timer)
        reject(new Error('load failed'))
      }
      img.src = url
    })

    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth || 800
    canvas.height = img.naturalHeight || 600
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}
