import { Capacitor, registerPlugin } from '@capacitor/core'

interface CallKeeperApi {
  start(o: { name: string; video: boolean }): Promise<void>
  stop(): Promise<void>
  secure(o: { on: boolean }): Promise<void>
  setSpeaker(o: { on: boolean }): Promise<void>
}
const plugin = registerPlugin<CallKeeperApi>('CallKeeper')
const ok = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CallKeeper')

/** Android app only: keep the call alive while the user is in another app. Silently does nothing on the web. */
export function startCallKeeper(name: string, video: boolean) {
  if (ok()) void plugin.start({ name, video }).catch(() => undefined)
}
export function stopCallKeeper() {
  speakerNow = null
  if (ok()) void plugin.stop().catch(() => undefined)
}

/** True in the Android app build that can choose between the loudspeaker and the earpiece. */
export function canRouteCallAudio(): boolean { return ok() }
/** Android app only: loudspeaker (true) or quiet earpiece / headset (false). */
let speakerNow: boolean | null = null
export function currentCallSpeaker(): boolean | null { return speakerNow }
export function setCallSpeaker(on: boolean) {
  speakerNow = on
  if (ok()) void plugin.setSpeaker({ on }).catch(() => undefined)
}

/** Android app (new build) only: block screenshots while a private screen is open. The web cannot do this. */
export function setScreenSecure(on: boolean) {
  if (ok()) void plugin.secure({ on }).catch(() => undefined)
}
