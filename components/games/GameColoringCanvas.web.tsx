import Feather from '@expo/vector-icons/Feather'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import { Body } from '@/components/ui/Typography'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb'
import {captureColoringExportScope,exportColoringPdf} from './coloringPdfExport.web'
import {useGameProgressStore} from '@/stores/gameProgressStore'
import {gameRecordForEdition} from '@/utils/games/gameProgressMerge'
import {ALL_COLORING_PALETTE,BASE_COLORING_PALETTE,swatchCheckColor} from './coloringPalette'
import {applyColoringPaint,currentColoringPaint,newColoringHistory,redoColoring,undoColoring} from './coloringHistory'
import {parseColoringDraft,serializeColoringDraft} from './coloringDraft'
import { labelColoringRegions, paintColoringRegion, eraseColoringRegion, renderColoringRegions } from './coloringRegions'

const { spacing, touchTarget, radii } = DESIGN_TOKENS
const SIZE = 720

type DrawingPage = {
  original: ImageData
  output: ImageData
  regions: ReturnType<typeof labelColoringRegions>
  context: CanvasRenderingContext2D
}

export default function GameColoringCanvas({ src, filename,owner,progressKey,edition }: { src: string; filename: string;owner:string;progressKey:string;edition:string }) {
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
    gray:t('gamesStatic:coloringGray'),
    navy:t('gamesStatic:coloringNavy'),
    mint:t('gamesStatic:coloringMint'),
    lavender:t('gamesStatic:coloringLavender'),
    peach:t('gamesStatic:coloringPeach'),
    cream:t('gamesStatic:coloringCream'),
    teal:t('gamesStatic:coloringTeal'),
    olive:t('gamesStatic:coloringOlive'),
  }
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<DrawingPage | null>(null)
  const [ready, setReady] = useState(false)
  const [draftFailed,setDraftFailed]=useState(false)
  const [failed, setFailed] = useState(false)
  const [downloadFailed, setDownloadFailed] = useState(false)
  const [pdfFailed,setPdfFailed]=useState(false)
  const [pdfBusy,setPdfBusy]=useState(false)
  const pdfOperation=useRef<object|null>(null)
  useLayoutEffect(()=>()=>{pdfOperation.current=null},[owner,progressKey,edition,src])
  const [confirm, setConfirm] = useState(false)
  const [extended,setExtended]=useState(false)
  const [selected, setSelected] = useState<number|'eraser'>(0)
  const [cursor, setCursor] = useState({ x: SIZE / 2, y: SIZE / 2, visible: false })
  const [history, setHistory] = useState(()=>newColoringHistory())
  const paint=currentColoringPaint(history)
  const canUndo=history.index>0
  const canRedo=history.index+1<history.entries.length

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
      const record=gameRecordForEdition(useGameProgressStore.getState().byOwner[owner]?.activities[progressKey],edition)
      const restored=parseColoringDraft(record.round,src,regions.count)
      if(restored)setHistory(newColoringHistory(restored))
      setReady(true)
    }).catch(() => { if (alive) setFailed(true) })
    return () => { alive = false; drawing.current = null }
  }, [src,owner,progressKey,edition])

  useEffect(() => {
    const page = drawing.current
    if (!ready || !page) return
    renderColoringRegions(page.original.data, page.output.data, page.regions, paint)
    page.context.putImageData(page.output, 0, 0)
  }, [ready, paint])

  useLayoutEffect(()=>{
    const page=drawing.current
    if(!ready||!page)return
    try{
      useGameProgressStore.getState().saveRound(owner,progressKey,edition,serializeColoringDraft(paint,src,page.regions.count))
      setDraftFailed(false)
    }catch{setDraftFailed(true)}
  },[paint,ready,owner,progressKey,edition,src])

  function fill(x: number, y: number) {
    const region = drawing.current?.regions.labels[y * SIZE + x]
    if (!region || region < 0) return
    setHistory(previous => {
      const current=currentColoringPaint(previous)
      const next=selected==='eraser'?eraseColoringRegion(current,region):paintColoringRegion(current,region,ALL_COLORING_PALETTE[selected].rgb)
      return applyColoringPaint(previous,next)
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

  async function savePdf(){
    const page=drawing.current
    const node=canvas.current
    if(!ready||!page||!node||pdfOperation.current)return
    const scopeCurrent=captureColoringExportScope(owner)
    if(!scopeCurrent())return
    const job={}
    pdfOperation.current=job
    const current=()=>pdfOperation.current===job&&scopeCurrent()
    setPdfBusy(true);setPdfFailed(false)
    try{
      // The exact current drawing, not the untouched catalog PDF or a stale canvas frame.
      renderColoringRegions(page.original.data,page.output.data,page.regions,paint)
      page.context.putImageData(page.output,0,0)
      await exportColoringPdf({current,
        readPng:()=>new Promise<Blob>((resolve,reject)=>node.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG unavailable')),'image/png')),
        loadBuilder:async()=>(await import('./coloredDrawingPdf.web')).buildColoredDrawingPdf,
        download:pdf=>downloadBlobOnWeb(new Blob([new Uint8Array(pdf).buffer],{type:'application/pdf'}),filename.replace(/\.png$/i,'-colored-a4.pdf')),
      })
    }catch{if(current())setPdfFailed(true)}
    finally{if(pdfOperation.current===job){pdfOperation.current=null;if(scopeCurrent())setPdfBusy(false)}}
  }

  if (failed) return <Body accessibilityRole="alert">{t('gamesStatic:coloringUnavailable')}</Body>
  return (
    <View style={styles.editor}>
      {!ready && <Body accessibilityLiveRegion="polite">{t('gamesStatic:coloringLoading')}</Body>}
      {ready && <View accessibilityLabel={t('gamesStatic:coloringPalette')} style={styles.row}>
        {(extended?ALL_COLORING_PALETTE:BASE_COLORING_PALETTE).map(({ key, rgb }, index) => (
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
            {selected === index && <Feather name="check" size={20} color={swatchCheckColor(rgb)} aria-hidden />}
          </Pressable>
        ))}
        <Pressable accessibilityRole="radio" accessibilityState={{checked:selected==='eraser'}}
          accessibilityLabel={t('gamesStatic:coloringEraser')} onPress={()=>setSelected('eraser')}
          style={[styles.eraser,{backgroundColor:colors.surface,borderColor:selected==='eraser'?colors.text:colors.border}]}
          testID="game-coloring-eraser">
          <Feather name="delete" size={18} color={colors.text} aria-hidden/>
          <Body variant="small">{t('gamesStatic:coloringEraser')}</Body>
        </Pressable>
      </View>}
      {ready&&<Button variant="soft" label={t(extended?'gamesStatic:coloringSimplePalette':'gamesStatic:coloringMoreColors')} expanded={extended}
        testID="game-coloring-extended" onPress={()=>{
          if(extended&&typeof selected==='number'&&selected>=BASE_COLORING_PALETTE.length)setSelected(0)
          setExtended(!extended)
        }}/>}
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
          label={t('gamesStatic:coloringUndo')} disabled={!canUndo} onPress={() => setHistory(undoColoring)} />
        <Button variant="soft" icon={<Feather name="rotate-cw" size={16} />}
          label={t('gamesStatic:coloringRedo')} disabled={!canRedo} onPress={()=>setHistory(redoColoring)} />
        <Button variant="soft" icon={<Feather name="x-circle" size={16} />}
          label={t('gamesStatic:coloringClear')} disabled={paint.size === 0} onPress={() => setConfirm(true)} />
        <Button icon={<Feather name="download" size={16} />} label={t('gamesStatic:coloringSave')} onPress={save} />
        <Button variant="outline" icon={<Feather name="file-text" size={16}/>} label={t('gamesStatic:coloringSavePdf')} loading={pdfBusy} onPress={()=>{void savePdf()}} testID="game-coloring-save-pdf"/>
      </ButtonGroup>}
      {pdfFailed&&<Body accessibilityRole="alert">{t('gamesStatic:coloringPdfFailed')}</Body>}
      {draftFailed && <Body accessibilityRole="alert">{t('gamesStatic:coloringDraftFailed')}</Body>}
      {downloadFailed && <Body accessibilityRole="alert">{t('gamesStatic:coloringDownloadError')}</Body>}
      {confirm && <ConfirmDialog visible onClose={() => setConfirm(false)} onConfirm={() => {
        setHistory(newColoringHistory())
        setConfirm(false)
      }} title={t('gamesStatic:coloringClearQuestion')} message={t('gamesStatic:coloringClearMessage')}
        confirmText={t('gamesStatic:coloringClear')} />}
    </View>
  )
}

const styles = StyleSheet.create({
  editor: { flexBasis: '100%', width: '100%', gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  eraser: {minHeight:touchTarget.minHeight,borderRadius:radii.sm,borderWidth:2,paddingHorizontal:spacing.sm,flexDirection:'row',alignItems:'center',gap:spacing.xs},
  swatch: {
    width: touchTarget.minWidth, height: touchTarget.minHeight, borderRadius: radii.sm,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center',
  },
})
