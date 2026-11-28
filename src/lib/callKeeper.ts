import { Capacitor, registerPlugin } from '@capacitor/core'

interface CallKeeperApi {
  start(o: { name: string; video: boolean }): Promise<void>
  stop(): Promise<void>
  secure(o: { on: boolean }): Promise<void>
}
const plugin = registerPlugin<CallKeeperApi>('CallKeeper')
const ok = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CallKeeper')

/** Android app only: keep the call alive while the user is in another app. Silently does nothing on the web. */
export function startCallKeeper(name: string, video: boolean) {
  if (ok()) void plugin.start({ name, video }).catch(() => undefined)
}
export function stopCallKeeper() {
  if (ok()) void plugin.stop().catch(() => undefined)
}

/** Android app (new build) only: block screenshots while a private screen is open. The web cannot do this. */
export function setScreenSecure(on: boolean) {
  if (ok()) void plugin.secure({ on }).catch(() => undefined)
}
