import {
  guardLeafletZoomEndAfterRemove,
  releaseLeafletZoomBeforeUnmount,
} from '@/components/trips/planning/TripPlanMapFocus'

type ZoomMap = {
  _animatingZoom: boolean
  _mapPane?: { _leaflet_pos: { x: number; y: number } }
  stop: () => void
  _onZoomTransitionEnd: (this: ZoomMap) => void
  __metravelZoomEndGuarded?: boolean
  __metravelZoomReleaseTurn?: boolean
}

/** Тот же порядок, что в Leaflet 1.9: флаг, затем чтение `_mapPane._leaflet_pos`. */
const leafletZoomEnd = function (this: ZoomMap) {
  if (!this._animatingZoom) return
  this._animatingZoom = false
  void this._mapPane!._leaflet_pos
}

const zoomingMap = (): ZoomMap => ({
  _animatingZoom: true,
  _mapPane: { _leaflet_pos: { x: 4, y: 8 } },
  stop() {},
  _onZoomTransitionEnd: leafletZoomEnd,
})

describe('TripPlanMapFocus zoom unmount (#4263)', () => {
  it('таймер, уже захвативший обработчик Leaflet, после снятия карты не читает слой', () => {
    const map = zoomingMap()
    const captured = map._onZoomTransitionEnd.bind(map)

    releaseLeafletZoomBeforeUnmount(map)
    delete map._mapPane

    expect(map._animatingZoom).toBe(false)
    expect(() => captured()).not.toThrow()
  })

  it('обработчик, поставленный после установки защиты, без слоя выходит и со слоем выполняет Leaflet', () => {
    const map = zoomingMap()
    let reads = 0
    map._onZoomTransitionEnd = function (this: ZoomMap) {
      if (!this._animatingZoom) return
      this._animatingZoom = false
      reads += this._mapPane!._leaflet_pos.x
    }
    guardLeafletZoomEndAfterRemove(map)

    map._onZoomTransitionEnd()
    expect(reads).toBe(4)

    map._animatingZoom = true
    delete map._mapPane
    expect(() => map._onZoomTransitionEnd()).not.toThrow()
    expect(reads).toBe(4)
    expect(map._animatingZoom).toBe(false)
  })

  it('повторный cleanup в том же снятии не вызывает stop второй раз', () => {
    const map = zoomingMap()
    const stop = jest.fn()
    map.stop = stop

    releaseLeafletZoomBeforeUnmount(map)
    releaseLeafletZoomBeforeUnmount(map)

    expect(stop).toHaveBeenCalledTimes(1)
    expect(map._animatingZoom).toBe(false)
  })

  it('после сброса защёлки новая карта снова вызывает stop', () => {
    const map = zoomingMap()
    const stop = jest.fn()
    map.stop = stop

    releaseLeafletZoomBeforeUnmount(map)
    map.__metravelZoomReleaseTurn = false
    releaseLeafletZoomBeforeUnmount(map)

    expect(stop).toHaveBeenCalledTimes(2)
  })

  it('stop во время зума не прячет исключение, если сам stop падает', () => {
    const map = zoomingMap()
    map.stop = () => {
      throw new Error('stop failed')
    }

    expect(() => releaseLeafletZoomBeforeUnmount(map)).toThrow('stop failed')
    expect(map._animatingZoom).toBe(false)
  })
})
