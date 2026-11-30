import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUp, Bell, Plus, Search, Sparkles } from 'lucide-react'
import { useAuth } from '@/app/AuthProvider'
import { useBadges } from '@/app/BadgesProvider'
import { ComposerBar } from '@/components/feed/ComposerBar'
import { StoryTray } from '@/components/feed/StoryTray'
import { ReelStrip } from '@/components/feed/ReelStrip'
import { PostFeed } from '@/components/feed/PostFeed'
import { Button } from '@/components/ui/Button'
import { GlassPanel } from '@/components/ui/GlassPanel'
import { latestFeedTime } from '@/services/posts'
import { markOnboardingDone, onboardingDismissed } from '@/pages/auth/onboardingKey'

const POLL_MS = 30_000

export default function HomePage() {
  const { profile } = useAuth()
  const badges = useBadges()
  const [refreshKey, setRefreshKey] = useState(0)
  const [hasNew, setHasNew] = useState(false)
  const newest = useRef<string | null>(null)

  // Every ~30 s (while the app is visible) check whether someone posted something newer than what is on screen.
  useEffect(() => {
    let stop = false
    const check = async () => {
      if (document.hidden) return
      try {
        const latest = await latestFeedTime()
        if (stop || !latest) return
        if (newest.current === null) newest.current = latest
        else if (latest > newest.current) setHasNew(true)
      } catch {
        /* offline or signed out: try again on the next tick */
      }
    }
    void check()
    const id = window.setInterval(() => void check(), POLL_MS)
    return () => {
      stop = true
      window.clearInterval(id)
    }
  }, [])

  const showNew = useCallback(() => {
    newest.current = null
    setHasNew(false)
    setRefreshKey((k) => k + 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])
  const [tab, setTab] = useState<'all' | 'following' | 'foryou' | 'favorites'>('all')
  const [nudgeHidden, setNudgeHidden] = useState(onboardingDismissed)

  const showNudge = !!profile && !profile.avatar_url && !profile.bio && !nudgeHidden

  return (
    <>
      <header className="hv-head">
        <div className="grow">
          <h1 className="hv-logo">iConnecto</h1>
          <div className="hv-tag"><span>Connect</span><i>•</i><span>Share</span><i>•</i><span>Grow</span></div>
        </div>
        <Link to="/create" className="hv-round" aria-label="Create a post"><Plus size={24} /></Link>
        <Link to="/discover" className="hv-round" aria-label="Search"><Search size={21} /></Link>
        <Link to="/notifications" className="hv-round" aria-label={badges.unreadNotifications ? `Notifications, ${badges.unreadNotifications} unread` : 'Notifications'}>
          <Bell size={21} />
          {badges.unreadNotifications > 0 ? <span className="hv-badge" aria-hidden>{badges.unreadNotifications > 99 ? '99+' : badges.unreadNotifications}</span> : null}
        </Link>
      </header>

      <div className="stack feed-bleed home-v2">
        <StoryTray />
        <ComposerBar />
        <ReelStrip />
        {showNudge ? (
          <GlassPanel padded sheen>
            <div className="row">
              <Sparkles size={22} color="var(--accent)" aria-hidden />
              <div className="grow">
                <strong>Finish setting up your profile</strong>
                <div className="small muted">Add a photo and a bio so friends can recognise you.</div>
              </div>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <Link to="/onboarding" className="btn btn--primary btn--sm">Set up</Link>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  markOnboardingDone()
                  setNudgeHidden(true)
                }}
              >
                Not now
              </Button>
            </div>
          </GlassPanel>
        ) : null}

        {hasNew ? (
          <div className="new-posts">
            <Button variant="primary" size="sm" icon={<ArrowUp size={16} />} onClick={showNew}>New posts</Button>
          </div>
        ) : null}

        <div className="chip-row hv-chips" role="group" aria-label="Feed">
          {([['all', 'All'], ['following', 'Following'], ['foryou', 'For You'], ['favorites', 'Favorites']] as const).map(([id, label]) => (
            <button key={id} type="button" className="chip" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
        <PostFeed
          source={tab === 'favorites' ? { kind: 'favorites' } : tab === 'following' ? { kind: 'home' } : tab === 'foryou' ? { kind: 'discover' } : { kind: 'explore' }}
          refreshKey={refreshKey}
          empty={{
            icon: <Sparkles size={28} />,
            title: tab === 'favorites' ? 'No favorites yet' : tab === 'following' ? 'Nothing from people you follow yet' : 'Nothing here yet',
            body: tab === 'favorites' ? 'Add accounts from the post menu (Add to Favorites), then their latest posts show here.' : 'Be the first to share something.',
            action: <Link to="/create" className="btn btn--primary">Create a post</Link>,
          }}
        />
      </div>
    </>
  )
}
