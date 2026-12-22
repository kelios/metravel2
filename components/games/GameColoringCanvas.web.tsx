import Feather from '@expo/vector-icons/Feather'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb'
import { labelColoringRegions, paintColoringRegion, renderColoringRegions, type Paint } from './coloringRegions'

const { spacing, touchTarget, radii } = DESIGN_TOKENS
const SIZE = 720
const PALETTE = [
  { key: 'red', rgb: [236, 84, 100] },
  { key: 'orange', rgb: [255, 157, 73] },
  { key: 'yellow', rgb: [255, 223, 91] },
  { key: 'green', rgb: [107, 196, 123] },
  { key: 'blue', rgb: [89, 169, 240] },
  { key: 'purple', rgb: [162, 129, 219] },
  { key: 'pink', rgb: [241, 150, 203] },
  { key: 'brown', rgb: [161, 119, 89] },
] as const

type DrawingPage = {
  original: ImageData
  output: ImageData
  regions: ReturnType<typeof labelColoringRegions>
  context: CanvasRenderingContext2D
}

export default function GameColoringCanvas({ src, filename }: { src: string; filename: string }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const colorNames = {
    red: t('gamesStatic:coloringRed'),
    orange: t('gamesStatic:coloringOrange'),
    yellow: t('gamesStatic:coloringYellow'),
    green: t('gamesStatic:coloringGreen'),
    blue: t('gamesStatic:coloringBlue'),
    purple: t('gamesStatic:coloringPurple'),
    pink: t('gamesStatic:coloringPink'),
    brown: t('gamesStatic:coloringBrown'),
  }
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<DrawingPage | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [downloadFailed, setDownloadFailed] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [selected, setSelected] = useState(0)
  const [cursor, setCursor] = useState({ x: SIZE / 2, y: SIZE / 2, visible: false })
  const [history, setHistory] = useState<readonly Paint[]>(() => [new Map()])
  const paint = history[history.length - 1]
  const canUndo = history.length > 1

  useEffect(() => {
    const image = new Image()
    let alive = true
    image.src = src
    void image.decode().then(() => {
      if (!alive) return
      const context = canvas.current?.getContext('2d', { willReadFrequently: true })
      if (!context || image.naturalWidth !== SIZE || image.naturalHeight !== SIZE) throw new Error('Unqualified coloring raster')
      context.drawImage(image, 0, 0)
      const original = context.getImageData(0, 0, SIZE, SIZE)
      const regions = labelColoringRegions(original.data, SIZE, SIZE)
      if (regions.count < 2) throw new Error('Coloring raster has no regions')
      drawing.current = { original, regions, context, output: context.createImageData(SIZE, SIZE) }
      setReady(true)
    }).catch(() => { if (alive) setFailed(true) })
    return () => { alive = false; drawing.current = null }
  }, [src])

  useEffect(() => {
    const page = drawing.current
    if (!ready || !page) return
    renderColoringRegions(page.original.data, page.output.data, page.regions, paint)
    page.context.putImageData(page.output, 0, 0)
  }, [ready, paint])

  function fill(x: number, y: number) {
    const region = drawing.current?.regions.labels[y * SIZE + x]
    if (!region || region < 0) return
    setHistory(previous => {
      const last = previous[previous.length - 1]
      const next = paintColoringRegion(last, region, PALETTE[selected].rgb)
      return next === last ? previous : [...previous.slice(-63), next]
    })
  }

  function handleCanvasClick(event: MouseEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width || !box.height) return
    const x = Math.floor((event.clientX - box.left) * SIZE / box.width)
    const y = Math.floor((event.clientY - box.top) * SIZE / box.height)
    if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) fill(x, y)
  }

  function save() {
    setDownloadFailed(false)
    canvas.current?.toBlob(blob => {
      if (!blob || !downloadBlobOnWeb(blob, filename)) setDownloadFailed(true)
    }, 'image/png')
  }

  if (failed) return <Body accessibilityRole="alert">{t('gamesStatic:coloringUnavailable')}</Body>
  return (
    <View style={styles.editor}>
      {!ready && <Body accessibilityLiveRegion="polite">{t('gamesStatic:coloringLoading')}</Body>}
      {ready && <View accessibilityLabel={t('gamesStatic:coloringPalette')} style={styles.row}>
        {PALETTE.map(({ key, rgb }, index) => (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected === index }}
            accessibilityLabel={colorNames[key]}
            onPress={() => setSelected(index)}
            style={[styles.swatch, {
              backgroundColor: `rgb(${rgb.join(',')})`,
              borderColor: selected === index ? colors.text : colors.border,
            }]}
          >
            {selected === index && <Feather name="check" size={20} color={colors.overlay} aria-hidden />}
          </Pressable>
        ))}
      </View>}
      <div style={{ position: 'relative', display: ready ? 'block' : 'none', width: '100%' }}>
        <canvas
          ref={canvas}
          width={SIZE}
          height={SIZE}
          role="application"
          aria-label={t('gamesStatic:coloringBoard')}
          tabIndex={0}
          data-testid="game-coloring-canvas"
          style={{ display: 'block', width: '100%', aspectRatio: '1 / 1', cursor: 'crosshair', borderRadius: radii.md }}
          onClick={handleCanvasClick}
          onFocus={() => setCursor(previous => ({ ...previous, visible: true }))}
          onBlur={() => setCursor(previous => ({ ...previous, visible: false }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              fill(cursor.x, cursor.y)
              return
            }
            const delta: Record<string, readonly [number, number]> = {
              ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8],
            }
            const movement = delta[event.key]
            if (!movement) return
            event.preventDefault()
            setCursor(previous => ({
              x: Math.max(0, Math.min(SIZE - 1, previous.x + movement[0])),
              y: Math.max(0, Math.min(SIZE - 1, previous.y + movement[1])),
              visible: true,
            }))
          }}
        />
        {cursor.visible && <span aria-hidden style={{
          position: 'absolute', pointerEvents: 'none', transform: 'translate(-50%, -50%)',
          left: `${100 * cursor.x / SIZE}%`, top: `${100 * cursor.y / SIZE}%`,
          width: 16, height: 16, borderRadius: '50%', border: `2px solid ${colors.primary}`, backgroundColor: colors.surface,
        }} />}
      </div>
      {ready && <ButtonGroup>
        <Button variant="soft" icon={<Feather name="rotate-ccw" size={16} />}
          label={t('gamesStatic:coloringUndo')} disabled={!canUndo} onPress={() => setHistory(previous => previous.length > 1 ? previous.slice(0, -1) : previous)} />
        <Button variant="soft" icon={<Feather name="x-circle" size={16} />}
          label={t('gamesStatic:coloringClear')} disabled={paint.size === 0} onPress={() => setConfirm(true)} />
        <Button icon={<Feather name="download" size={16} />} label={t('gamesStatic:coloringSave')} onPress={save} />
      </ButtonGroup>}
      {downloadFailed && <Body accessibilityRole="alert">{t('gamesStatic:coloringDownloadError')}</Body>}
      {confirm && <ConfirmDialog visible onClose={() => setConfirm(false)} onConfirm={() => {
        setHistory([new Map()])
        setConfirm(false)
      }} title={t('gamesStatic:coloringClearQuestion')} message={t('gamesStatic:coloringClearMessage')}
        confirmText={t('gamesStatic:coloringClear')} />}
    </View>
  )
}

const styles = StyleSheet.create({
  editor: { flexBasis: '100%', width: '100%', gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  swatch: {
    width: touchTarget.minWidth, height: touchTarget.minHeight, borderRadius: radii.sm,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center',
  },
})
