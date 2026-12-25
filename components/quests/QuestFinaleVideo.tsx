import React, { lazy, memo, Suspense } from 'react'
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import type { VideoViewProps } from 'expo-video'

import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { translate as i18nT } from '@/i18n'
import type { NativeQuestVideoProps, QuestFinaleVideoProps } from './QuestFinaleVideo.types'

export const NativeQuestVideoLazy = lazy(() =>
  // expo-video belongs to the native owner; the web platform pair never imports it.
  Promise.resolve(import('expo-video')).then((module) => ({
    default: memo(function NativeQuestVideo(props: NativeQuestVideoProps) {
      const uri = typeof props.source === 'string' ? props.source : props.source?.uri ?? null
      const sourceVisitRef = React.useRef({ uri, revision: 0 })
      if (sourceVisitRef.current.uri !== uri) {
        sourceVisitRef.current = { uri, revision: sourceVisitRef.current.revision + 1 }
      }
      const sourceRevision = sourceVisitRef.current.revision
      const [firstFrameRevision, setFirstFrameRevision] = React.useState<number | null>(null)
      const player = module.useVideoPlayer(uri, (p: any) => {
        p.loop = !!props.isLooping
        // Ролик без звука, но автозапуск без `muted` остановил бы музыку игрока.
        p.muted = true
      })
      // Системный плеер iOS до запуска показывает кадр без кнопки «Пуск», и видео
      // выглядит картинкой. До запуска и после конца показываем свою кнопку. На Android
      // остановленный плеер сам держит панель с «Пуском», своя кнопка закрыла бы её.
      const [phase, setPhase] = React.useState<{ revision: number; ended: boolean } | null>(null)
      const ended = phase?.revision === sourceRevision && phase.ended
      const showPlayButton = Platform.OS === 'ios' && (phase?.revision !== sourceRevision || ended)

      const { shouldPlay } = props
      React.useEffect(() => {
        if (!player || !shouldPlay) return
        let active = true
        const start = (reduceMotion: boolean) => {
          if (active && !reduceMotion) player.play()
        }
        AccessibilityInfo.isReduceMotionEnabled().then(start, () => start(false))
        return () => { active = false }
      }, [player, shouldPlay, sourceRevision])

      React.useEffect(() => {
        if (!player) return
        const mark = (hasEnded: boolean) => {
          if (sourceVisitRef.current.revision === sourceRevision) setPhase({ revision: sourceRevision, ended: hasEnded })
        }
        const playing = player.addListener('playingChange', (payload: { isPlaying: boolean }) => {
          if (payload.isPlaying) mark(false)
        })
        const finished = player.addListener('playToEnd', () => mark(true))
        return () => {
          playing?.remove?.()
          finished?.remove?.()
        }
      }, [player, sourceRevision])

      const { onError } = props
      React.useEffect(() => {
        if (!player || !onError) return
        const sub = player.addListener('statusChange', (payload: any) => {
          if (sourceVisitRef.current.revision === sourceRevision && payload?.status === 'error') onError()
        })
        return () => sub?.remove?.()
      }, [player, onError, sourceRevision])

      const { onPlayingChange } = props
      React.useEffect(() => {
        if (!player || !onPlayingChange) return
        const notify = (playing: boolean) => {
          if (sourceVisitRef.current.revision === sourceRevision) onPlayingChange(playing)
        }
        notify(Boolean(player.playing))
        const playing = player.addListener('playingChange', (payload: { isPlaying: boolean }) => {
          notify(payload.isPlaying)
        })
        const ended = player.addListener('playToEnd', () => notify(false))
        return () => {
          playing?.remove?.()
          ended?.remove?.()
        }
      }, [player, onPlayingChange, sourceRevision])

      // The shared typecheck selects Expo's web declaration; this owner uses native SDK props.
      const VideoView = module.VideoView as React.ComponentType<VideoViewProps>
      return (
        <View style={props.style}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            nativeControls={props.useNativeControls !== false}
            onFirstFrameRender={() => {
              if (sourceVisitRef.current.revision === sourceRevision) setFirstFrameRevision(sourceRevision)
            }}
          />
          {props.usePoster && props.posterSource && firstFrameRevision !== sourceRevision ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <ImageCardMedia
                source={props.posterSource}
                fit="contain"
                width="100%"
                style={StyleSheet.absoluteFill}
                showImmediately
                testID="quest-video-poster"
              />
            </View>
          ) : null}
          {showPlayButton ? (
            <Pressable
              onPress={() => (ended ? player.replay() : player.play())}
              style={styles.playLayer}
              accessibilityRole="button"
              accessibilityLabel={i18nT('quests:components.quests.QuestFinaleVideo.play')}
              testID="quest-video-play"
            >
              <View style={styles.playBadge}>
                <Feather name="play" size={28} color={DESIGN_TOKENS.colors.textOnDark} />
              </View>
            </Pressable>
          ) : null}
        </View>
      )
    }),
  }))
)

const styles = StyleSheet.create({
  playLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    // Треугольник визуально смещён влево.
    paddingLeft: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: DESIGN_TOKENS.colors.mediaCaptionOverlay,
  },
})

export default function QuestFinaleVideo({
  source,
  posterSource,
  usePoster,
  fallback,
  onNativeError,
  onPlayingChange,
}: QuestFinaleVideoProps) {
  return (
    <Suspense fallback={fallback}>
      <NativeQuestVideoLazy
        source={source}
        posterSource={posterSource}
        usePoster={usePoster}
        style={StyleSheet.absoluteFill}
        useNativeControls
        shouldPlay
        isLooping={false}
        onError={onNativeError}
        onPlayingChange={onPlayingChange}
      />
    </Suspense>
  )
}
