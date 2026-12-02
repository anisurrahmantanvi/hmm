import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Users } from 'lucide-react'
import { useMe } from '@/app/AuthProvider'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { EmptyState, ListSkeleton } from '@/components/ui/Feedback'
import { useToast } from '@/components/ui/Toast'
import { UserList } from '@/components/profile/UserList'
import { useAsync } from '@/hooks/common'
import { errorMessage } from '@/lib/supabase'
import { cancelFriendRequest, friendStatesAmong, listFriendRequests, listFriends, respondFriendRequest, sendFriendRequest, type FriendState } from '@/services/friends'
import { suggestedProfiles } from '@/services/profiles'
import type { Page, ProfileLite } from '@/types/db'

type Tab = 'suggestions' | 'friends'

function PersonCard({ p, primary, secondary }: { p: ProfileLite; primary: React.ReactNode; secondary?: React.ReactNode }) {
  const name = p.display_name || p.username
  return (
    <div className="fr-card">
      <Link to={`/u/${p.username}`} aria-label={`Open ${name}`} className="fr-card__pic"><Avatar src={p.avatar_url} name={name} size="xl" /></Link>
      <div className="fr-card__body">
        <Link to={`/u/${p.username}`} className="fr-card__name truncate">{name}</Link>
        <span className="small muted truncate">@{p.username}</span>
        <div className="fr-card__btns">{primary}{secondary}</div>
      </div>
    </div>
  )
}

/** Friends tab: requests to answer on top, then Suggestions or Your friends. */
export default function FriendsPage() {
  const me = useMe()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('suggestions')
  const reqs = useAsync(() => listFriendRequests(me.id), [me.id], `freq:${me.id}`)
  const sugg = useAsync(() => suggestedProfiles(me.id, 30), [me.id], `sugg:${me.id}`)
  const [busy, setBusy] = useState<string | null>(null)
  const [sent, setSent] = useState<Set<string>>(new Set())
  const [gone, setGone] = useState<Set<string>>(new Set())

  useEffect(() => {
    const ids = (sugg.data ?? []).map((p) => p.id)
    if (!ids.length) return
    void friendStatesAmong(me.id, ids).then((m) => setSent(new Set([...m].filter(([, s]) => s === ('requested' as FriendState)).map(([id]) => id)))).catch(() => undefined)
  }, [sugg.data, me.id])

  const answer = async (id: string, accept: boolean) => {
    setBusy(id)
    try {
      await respondFriendRequest(id, accept)
      reqs.setData((prev) => (prev ? prev.filter((r) => r.requester.id !== id) : prev))
      toast.show(accept ? 'You are now friends' : 'Request deleted')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const toggleAdd = async (id: string) => {
    setBusy(id)
    try {
      if (sent.has(id)) {
        await cancelFriendRequest(id)
        setSent((prev) => { const n = new Set(prev); n.delete(id); return n })
      } else {
        const r = await sendFriendRequest(id)
        if (r === 'requested') setSent((prev) => new Set(prev).add(id))
        else setGone((prev) => new Set(prev).add(id))
      }
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const mine = useCallback((cursor: string | null): Promise<Page<ProfileLite>> => listFriends(me.id, cursor), [me.id])
  const list = (sugg.data ?? []).filter((p) => !gone.has(p.id))

  return (
    <div className="fr">
      <header className="fr-head">
        <h1>Friends</h1>
        <Link to="/discover?tab=people" className="fr-search" aria-label="Find people"><Search size={26} /></Link>
      </header>
      <div className="fr-chips" role="tablist" aria-label="Friends">
        <button type="button" role="tab" aria-selected={tab === 'suggestions'} className="fr-chip" onClick={() => setTab('suggestions')}>Suggestions</button>
        <button type="button" role="tab" aria-selected={tab === 'friends'} className="fr-chip" onClick={() => setTab('friends')}>Your friends</button>
      </div>

      {reqs.data && reqs.data.length ? (
        <section aria-label="Friend requests">
          <h2 className="fr-title">Friend requests <span>{reqs.data.length}</span></h2>
          {reqs.data.map(({ requester }) => (
            <PersonCard
              key={requester.id}
              p={requester}
              primary={<Button variant="primary" loading={busy === requester.id} onClick={() => void answer(requester.id, true)}>Confirm</Button>}
              secondary={<Button variant="glass" disabled={busy === requester.id} onClick={() => void answer(requester.id, false)}>Delete</Button>}
            />
          ))}
        </section>
      ) : null}

      {tab === 'suggestions' ? (
        <section aria-label="Suggestions">
          {sugg.loading ? <ListSkeleton rows={3} /> : list.length ? list.map((p) => (
            <PersonCard
              key={p.id}
              p={p}
              primary={<Button variant={sent.has(p.id) ? 'glass' : 'primary'} loading={busy === p.id} onClick={() => void toggleAdd(p.id)}>{sent.has(p.id) ? 'Requested' : 'Add friend'}</Button>}
              secondary={<Button variant="glass" disabled={busy === p.id} onClick={() => setGone((prev) => new Set(prev).add(p.id))}>Remove</Button>}
            />
          )) : <EmptyState icon={<Users size={28} />} title="No suggestions right now" body="Use the search to find people." />}
        </section>
      ) : (
        <section aria-label="Your friends">
          <UserList fetchPage={mine} showFollow={false} empty={{ icon: <Users size={28} />, title: 'No friends yet', body: 'Add people from Suggestions and they will show up here.' }} />
        </section>
      )}
    </div>
  )
}
