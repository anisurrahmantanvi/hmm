import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, Users } from 'lucide-react'
import { useMe } from '@/app/AuthProvider'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { ListSkeleton } from '@/components/ui/Feedback'
import { PageHeader } from '@/components/ui/PageHeader'
import { useToast } from '@/components/ui/Toast'
import { UserList } from '@/components/profile/UserList'
import { useAsync } from '@/hooks/common'
import { errorMessage } from '@/lib/supabase'
import { listFriendRequests, listFriends, respondFriendRequest } from '@/services/friends'
import { suggestedProfiles } from '@/services/profiles'
import type { Page, ProfileLite } from '@/types/db'

/** Friends tab: requests to answer, people you may know, and your friends. */
export default function FriendsPage() {
  const me = useMe()
  const toast = useToast()
  const reqs = useAsync(() => listFriendRequests(me.id), [me.id])
  const [busy, setBusy] = useState<string | null>(null)
  const answer = async (id: string, accept: boolean) => {
    setBusy(id)
    try {
      await respondFriendRequest(id, accept)
      reqs.setData((prev) => (prev ? prev.filter((r) => r.requester.id !== id) : prev))
      toast.show(accept ? 'You are now friends' : 'Request declined')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const sugg = useCallback(async (): Promise<Page<ProfileLite>> => ({ items: await suggestedProfiles(me.id, 12), nextCursor: null }), [me.id])
  const mine = useCallback((cursor: string | null) => listFriends(me.id, cursor), [me.id])

  return (
    <>
      <PageHeader
        title="Friends"
        actions={<Link to="/discover?tab=people" className="hv-round" style={{ width: 40, height: 40 }} aria-label="Find people"><Search size={18} /></Link>}
      />
      <div className="stack">
        <section aria-label="Friend requests">
          <h2 className="section-title">Friend requests{reqs.data?.length ? ` (${reqs.data.length})` : ''}</h2>
          {reqs.loading ? <ListSkeleton rows={2} /> : reqs.data && reqs.data.length ? (
            <div className="glass">
              {reqs.data.map(({ requester }) => (
                <div key={requester.id} className="list-row">
                  <Link to={`/u/${requester.username}`} aria-label="Open profile"><Avatar src={requester.avatar_url} name={requester.display_name ?? requester.username} /></Link>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <strong className="truncate" style={{ display: 'block' }}>{requester.display_name || requester.username}</strong>
                    <span className="small muted truncate" style={{ display: 'block' }}>@{requester.username}</span>
                  </span>
                  <Button variant="primary" size="sm" loading={busy === requester.id} onClick={() => void answer(requester.id, true)}>Accept</Button>
                  <Button variant="glass" size="sm" disabled={busy === requester.id} onClick={() => void answer(requester.id, false)}>Decline</Button>
                </div>
              ))}
            </div>
          ) : <p className="small muted">No new requests.</p>}
        </section>

        <section aria-label="People you may know">
          <h2 className="section-title">People you may know</h2>
          <UserList fetchPage={sugg} empty={{ icon: <Users size={28} />, title: 'No suggestions right now', body: 'Search for people to add as friends.' }} />
        </section>

        <section aria-label="Your friends">
          <h2 className="section-title">Your friends</h2>
          <UserList fetchPage={mine} showFollow={false} empty={{ icon: <Users size={28} />, title: 'No friends yet', body: 'Add people above and they will show up here.' }} />
        </section>
      </div>
    </>
  )
}
