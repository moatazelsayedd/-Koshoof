/**
 * Capture the best available GPS fix (lower accuracy value = better).
 * Uses watchPosition briefly, then falls back to getCurrentPosition.
 */
export type GeoCaptureResult = {
  latitude: number
  longitude: number
  /** Horizontal accuracy radius in meters (W3C Geolocation API). */
  accuracy: number
}

export type GeoCaptureOptions = {
  timeoutMs?: number
  maxWaitMs?: number
  /** Stop early when accuracy is at or below this value (meters). */
  targetAccuracyMeters?: number
  enableHighAccuracy?: boolean
}

export function captureBestPosition(
  options: GeoCaptureOptions = {},
): Promise<GeoCaptureResult> {
  const {
    timeoutMs = 20_000,
    maxWaitMs = 22_000,
    targetAccuracyMeters = 35,
    enableHighAccuracy = true,
  } = options

  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('GEO_UNSUPPORTED'))
      return
    }

    let best: GeolocationPosition | null = null
    let watchId: number | null = null
    let settled = false

    const geoOptions: PositionOptions = {
      enableHighAccuracy,
      timeout: timeoutMs,
      maximumAge: 0,
    }

    const settle = (pos: GeolocationPosition) => {
      if (settled) return
      settled = true
      if (watchId != null) navigator.geolocation.clearWatch(watchId)
      resolve({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      })
    }

    const onPosition = (pos: GeolocationPosition) => {
      if (!best || pos.coords.accuracy < best.coords.accuracy) {
        best = pos
      }
      if (pos.coords.accuracy <= targetAccuracyMeters) {
        settle(pos)
      }
    }

    const onError = (err: GeolocationPositionError) => {
      if (best) {
        settle(best)
        return
      }
      if (watchId != null) navigator.geolocation.clearWatch(watchId)
      reject(err)
    }

    watchId = navigator.geolocation.watchPosition(onPosition, onError, geoOptions)

    window.setTimeout(() => {
      if (settled) return
      if (best) {
        settle(best)
        return
      }
      if (watchId != null) navigator.geolocation.clearWatch(watchId)
      navigator.geolocation.getCurrentPosition(onPosition, onError, geoOptions)
    }, maxWaitMs)
  })
}

/** Rough device hint for UX copy (laptop Wi‑Fi fixes are often 50–500m off). */
export function isLikelyDesktop(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent.toLowerCase()
  const coarse =
    !/android|iphone|ipad|ipod|mobile/i.test(ua) &&
    (navigator.maxTouchPoints ?? 0) < 2
  return coarse
}
