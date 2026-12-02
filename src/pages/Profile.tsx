import { useCallback, useEffect, useState } from 'react'
import { appUrl } from '@/lib/base'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Ban, Copy, Flag, Lock, LogOut, Menu, Phone, Settings, UserX, Video } from 'lucide-react'
import { useAuth, useMe } from '@/app/AuthProvider'
import { ComposerBar } from '@/components/feed/ComposerBar'
import { ReelStrip } from '@/components/feed/ReelStrip'
import { PostFeed } from '@/components/feed/PostFeed'
import { ProfileAbout } from '@/components/profile/ProfileAbout'
import { ProfileHeader } from '@/components/profile/ProfileHeader'
import type { MenuItem } from '@/components/ui/ActionMenu'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState, ErrorState, ListSkeleton, Skeleton } from '@/components/ui/Feedback'
import { PageHeader } from '@/components/ui/PageHeader'
import { useToast } from '@/components/ui/Toast'
import { useAsync } from '@/hooks/common'
import { errorMessage } from '@/lib/supabase'
import { getOrCreateDm } from '@/services/chat'
import { countFriends, getFriendState, type FriendState } from '@/services/friends'
import { getIsPrivate } from '@/services/privateAccount'
import { isRestricted, restrictUser, unrestrictUser } from '@/services/restrict'
import { blockUser, isBlockedByMe, unblockUser } from '@/services/moderation'
import { ProfileMusic } from '@/components/profile/ProfileMusic'
import { THEMES } from '@/lib/profileThemes'
import { getProfileStyle, DEFAULT_STYLE } from '@/services/profileStyle'
import { getProfileAbout, getProfileByUsername } from '@/services/profiles'

/** Profile backgrounds (themes and photos) are switched off on purpose. The code stays; set to true to bring them back. */
const SHOW_BACKGROUNDS = false as boolean

export default function ProfilePage() {
  const { username = '' } = useParams()
  const me = useMe()
  const navigate = useNavigate()
  const toast = useToast()
  const { signOut } = useAuth()
  const logOut = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const { data: profile, loading, error, reload } = useAsync(() => getProfileByUsername(username), [username], `prof:${username}`)
  const isMe = profile?.id === me.id
  // Optional details; if they cannot be loaded the About card still shows the joining date.
  const { data: about } = useAsync(() => (profile ? getProfileAbout(profile.id).catch(() => null) : Promise.resolve(null)), [profile?.id])

  const { data: styled } = useAsync(() => (profile ? getProfileStyle(profile.id) : Promise.resolve(null)), [profile?.id])
  const style = styled?.style ?? DEFAULT_STYLE
  const themeCss = THEMES.find((t) => t.id === style.theme)?.css ?? 'none'
  const wrapStyle: React.CSSProperties & Record<string, string> = {}
  if (style.accent) { wrapStyle['--accent'] = style.accent; wrapStyle['--accent-2'] = style.accent }
  if (SHOW_BACKGROUNDS && style.background_url) { wrapStyle.backgroundImage = `linear-gradient(rgba(0,0,0,.28), rgba(0,0,0,.28)), url("${style.background_url}")`; wrapStyle.backgroundSize = 'cover'; wrapStyle.backgroundPosition = 'center'; wrapStyle.backgroundAttachment = 'fixed' }
  else if (SHOW_BACKGROUNDS && themeCss !== 'none') wrapStyle.backgroundImage = themeCss
  const aboutCard = style.show_about ? <ProfileAbout about={about} joinedAt={profile?.created_at ?? ''} bio={profile?.bio} isMe={isMe} /> : null
  const [friendState, setFriendState] = useState<FriendState>('none')
  const [friendsCount, setFriendsCount] = useState<number | null>(null)
  const [isPrivate, setIsPrivate] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [restricted, setRestricted] = useState(false)
  const [messaging, setMessaging] = useState(false)
  const [confirmBlock, setConfirmBlock] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)

  const profileId = profile?.id ?? null
  useEffect(() => {
    if (!profileId || profileId === me.id) {
      setFriendState('none')
      setBlocked(false)
      setIsPrivate(false)
      return
    }
    let cancelled = false
    Promise.all([getFriendState(me.id, profileId), isBlockedByMe(me.id, profileId)])
      .then(([f, b]) => {
        if (cancelled) return
        setFriendState(f)
        setBlocked(b)
      })
      .catch(() => undefined) // the button falls back to "Add friend"; the server still rejects duplicates
    return () => {
      cancelled = true
    }
  }, [profileId, me.id])

  // Private-account details load on their own, so an older database simply shows an ordinary profile.
  useEffect(() => {
    if (!profileId || profileId === me.id) return
    let cancelled = false
    void getIsPrivate(profileId).then((priv) => {
      if (!cancelled) setIsPrivate(priv === true)
    })
    return () => {
      cancelled = true
    }
  }, [profileId, me.id])

  useEffect(() => {
    if (!profileId) return
    let cancelled = false
    void countFriends(profileId).then((n) => !cancelled && setFriendsCount(n))
    return () => {
      cancelled = true
    }
  }, [profileId, friendState])

  const onFriendStateChange = useCallback((s: FriendState) => setFriendState(s), [])

  const message = async () => {
    if (!profile) return
    setMessaging(true)
    try {
      navigate(`/messages/${await getOrCreateDm(profile.id)}`)
    } catch (e) {
      toast.error(errorMessage(e))
      setMessaging(false)
    }
  }

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(appUrl(`/u/${username}`))
      toast.show('Profile link copied')
    } catch {
      toast.error('Could not copy the link.')
    }
  }

  const toggleRestrict = async () => {
    if (!profile) return
    try {
      if (restricted) await unrestrictUser(me.id, profile.id)
      else await restrictUser(profile.id)
      setRestricted(!restricted)
      toast.show(restricted ? `Unrestricted @${profile.username}` : `Restricted @${profile.username}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  useEffect(() => {
    if (!profile || profile.id === me.id) return
    let off = false
    void isRestricted(me.id, profile.id).then((r) => !off && setRestricted(r)).catch(() => undefined)
    return () => { off = true }
  }, [profile?.id, me.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const unblock = async () => {
    if (!profile) return
    try {
      await unblockUser(me.id, profile.id)
      setBlocked(false)
      toast.show(`Unblocked @${profile.username}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const menu: MenuItem[] = profile
    ? isMe
      ? [
          { label: 'Settings & Privacy', icon: <Settings size={18} />, onSelect: () => navigate('/settings') },
          { label: 'Log Out', icon: <LogOut size={18} />, danger: true, onSelect: () => setConfirmLogout(true) },
        ]
      : [
          { label: 'Voice call', icon: <Phone size={18} />, hidden: blocked, onSelect: () => navigate(`/call/new?to=${profile.id}&type=audio`) },
          { label: 'Video call', icon: <Video size={18} />, hidden: blocked, onSelect: () => navigate(`/call/new?to=${profile.id}&type=video`) },
          { label: 'Copy profile link', icon: <Copy size={18} />, onSelect: () => void copyLink() },
          blocked
            ? { label: 'Unblock', icon: <UserX size={18} />, onSelect: () => void unblock() }
            : { label: 'Block', icon: <Ban size={18} />, danger: true, onSelect: () => setConfirmBlock(true) },
          { label: restricted ? 'Unrestrict' : 'Restrict', icon: <UserX size={18} />, hidden: blocked, onSelect: () => void toggleRestrict() },
          { label: 'Report', icon: <Flag size={18} />, danger: true, onSelect: () => navigate(`/report/user/${profile.id}`) },
        ]
    : []

  if (loading) {
    return (
      <>
        <PageHeader title={`@${username}`} back />
        <div className="glass profile-head" aria-busy="true" aria-label="Loading profile">
          <Skeleton width={96} height={96} radius="50%" />
          <Skeleton width="50%" height={20} />
          <Skeleton width="30%" />
        </div>
        <div style={{ marginTop: 16 }}><ListSkeleton rows={2} /></div>
      </>
    )
  }

  if (error) {
    return (
      <>
        <PageHeader title={`@${username}`} back />
        <ErrorState message={error} onRetry={reload} />
      </>
    )
  }

  if (!profile) {
    return (
      <>
        <PageHeader title="Profile" back />
        <EmptyState
          icon={<UserX size={28} />}
          title="User not found"
          body={`There is no account called @${username}, or it is not available to you.`}
          action={<Link to="/discover" className="btn btn--primary">Find people</Link>}
        />
      </>
    )
  }

  return (
    <>
      <PageHeader
        title={`@${profile.username}`}
        back={isMe ? undefined : true}
        actions={isMe ? <span className="page-header__actions"><Link to="/menu" className="icon-btn" aria-label="Menu"><Menu size={24} /></Link></span> : undefined}
      />
      <div className="stack feed-bleed profile-styled" style={wrapStyle}>
        <ProfileHeader
          profile={profile}
          isMe={isMe}
          friendState={friendState}
          onFriendStateChange={onFriendStateChange}
          friendsCount={friendsCount}
          isPrivate={isPrivate}
          onMessage={() => void message()}
          messaging={messaging}
          menu={isMe ? [] : menu}
          onAddStory={isMe ? () => navigate('/stories/new') : undefined}
        />

        {style.music_url ? <ProfileMusic url={style.music_url} title={style.music_title} /> : null}
        {style.layout === 'classic' ? aboutCard : null}

        {blocked ? (
          <div className="glass card col" role="status">
            <strong>You blocked @{profile.username}</strong>
            <p className="small muted">You can't see each other's posts or message one another. Unblock to see their posts again.</p>
            <div><Button variant="glass" size="sm" onClick={() => void unblock()}>Unblock</Button></div>
          </div>
        ) : !isMe && isPrivate && friendState !== 'friends' ? (
          <div className="glass card col" role="status" style={{ alignItems: 'center', textAlign: 'center' }}>
            <Lock size={28} aria-hidden />
            <strong>This account is private</strong>
            <p className="small muted">Send @{profile.username} a friend request to see their posts. They need to accept it first.</p>
          </div>
        ) : (
          <div>
          {isMe ? <ComposerBar /> : null}
          {style.show_reels ? <ReelStrip authorId={profile.id} title={isMe ? 'Your reels' : 'Reels'} /> : null}
          <PostFeed
            source={{ kind: 'author', authorId: profile.id }}
            empty={
              isMe
                ? {
                    title: "You haven't posted yet",
                    body: 'Share your first photo or thought.',
                    action: <Link to="/create" className="btn btn--primary">Create a post</Link>,
                  }
                : { title: 'No posts yet', body: `@${profile.username} hasn't shared anything yet.` }
            }
          />
          </div>
        )}
        {style.layout === 'about_last' ? aboutCard : null}
      </div>

      <ConfirmDialog
        open={confirmLogout}
        title="Log out?"
        message="You will be logged out of this account on this phone. Your account and data are not deleted."
        confirmLabel="Log out"
        onConfirm={logOut}
        onClose={() => setConfirmLogout(false)}
      />
      <ConfirmDialog
        open={confirmBlock}
        title={`Block @${profile.username}?`}
        message="They won't be able to message, call or follow you, and you won't see each other's posts. They are not told that you blocked them."
        confirmLabel="Block"
        danger
        onClose={() => setConfirmBlock(false)}
        onConfirm={async () => {
          await blockUser(profile.id)
          setBlocked(true)
          setFriendState('none')
          reload()
          toast.show(`Blocked @${profile.username}`)
        }}
      />
    </>
  )
}
