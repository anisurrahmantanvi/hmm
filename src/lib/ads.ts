import { Capacitor, registerPlugin } from '@capacitor/core'

/**
 * TEST ADS ONLY. Uses Google's public demo ad unit, so nothing here earns money and nothing can harm an AdMob account.
 * Real ad units are added later, after the privacy policy, consent screen and Play Data safety form are updated.
 * Works only in the Android app; does nothing on the web.
 */
interface AdMobApi {
  initialize(o: { initializeForTesting: boolean }): Promise<void>
  showBanner(o: { adId: string; adSize: string; position: string; margin: number; isTesting: boolean }): Promise<void>
  removeBanner(): Promise<void>
  prepareInterstitial(o: { adId: string; isTesting: boolean }): Promise<void>
  showInterstitial(): Promise<void>
}
const AdMob = registerPlugin<AdMobApi>('AdMob')
const KEY = 'iconnecto.testAds'
const GOOGLE_DEMO_BANNER = 'ca-app-pub-3940256099942544/6300978111'
const GOOGLE_DEMO_INTERSTITIAL = 'ca-app-pub-3940256099942544/1033173712'
/** The account's real app id (4689125784702304~6555177666) is in the Android manifest. Real ad unit ids go here later; until then only Google's demo units are used. */
const UNITS = { banner: GOOGLE_DEMO_BANNER, interstitial: GOOGLE_DEMO_INTERSTITIAL }
/** Real ads for everyone stay OFF until ad units, privacy policy, consent screen and the Play Data safety form are done. */
const ADS_LIVE_FOR_ALL = false as boolean
const TESTING = !ADS_LIVE_FOR_ALL

export const adsAvailable = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('AdMob')

export function testAdsOn(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

let ready = false
export async function showTestBanner(): Promise<void> {
  if (!adsAvailable()) return
  try {
    if (!ready) { await AdMob.initialize({ initializeForTesting: TESTING }); ready = true }
    await AdMob.showBanner({ adId: UNITS.banner, adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER', margin: 64, isTesting: TESTING })
  } catch { /* ignore: ads are optional */ }
}

export async function hideTestBanner(): Promise<void> {
  if (!adsAvailable()) return
  try { await AdMob.removeBanner() } catch { /* ignore */ }
}

export async function setTestAds(on: boolean): Promise<void> {
  try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* ignore */ }
  if (on) await showTestBanner()
  else await hideTestBanner()
}

/** Ads show only where people browse (feed, Explore, Reels), never in chats, calls or Safe Deal. */
export const adPage = (path: string) => path === '/' || path.startsWith('/reels') || path.startsWith('/discover')
export const adsActive = () => ADS_LIVE_FOR_ALL || testAdsOn()

let reelsSeen = 0
let lastInterstitial = 0
/** Call once per reel watched. After every 6 reels (and at least 3 minutes apart) one skippable full-screen ad is shown. */
export async function noteReelViewed(): Promise<void> {
  if (!adsAvailable() || !adsActive()) return
  reelsSeen += 1
  if (reelsSeen < 6 || Date.now() - lastInterstitial < 180_000) return
  reelsSeen = 0
  lastInterstitial = Date.now()
  try {
    if (!ready) { await AdMob.initialize({ initializeForTesting: TESTING }); ready = true }
    await AdMob.prepareInterstitial({ adId: UNITS.interstitial, isTesting: TESTING })
    await AdMob.showInterstitial()
  } catch { /* ignore: ads are optional */ }
}
