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
