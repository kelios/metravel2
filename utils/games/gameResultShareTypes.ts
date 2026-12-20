import type { AdventCardSpec } from '@/utils/advent/adventShareImage'

export type GameShareResult = 'shared' | 'copied' | 'dismissed' | 'failed'

export type GameShareRequest = { title: string; text: string; url: string; image: Blob | null; filename: string }

/** `renderAdventCardPng`: карточка 1080×1350 поверх готового фона. */
export type GameCardRenderer = (spec: AdventCardSpec, artwork?: HTMLImageElement) => Blob | null
