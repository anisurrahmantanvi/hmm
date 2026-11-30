import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useMe } from '@/app/AuthProvider'
import { Avatar } from '@/components/ui/Avatar'
import { fetchStoryGroups, type StoryGroup } from '@/services/stories'

/** Row of friends' active stories at the top of the feed. The first bubble adds (or opens) my own story. */
export function StoryTray() {
  const me = useMe()
  const [groups, setGroups] = useState<StoryGroup[] | null>(null)
  useEffect(() => {
    let off = false
    void fetchStoryGroups(me.id).then((g) => !off && setGroups(g)).catch(() => !off && setGroups([]))
    return () => { off = true }
  }, [me.id])
  if (groups === null) return null
  const mine = groups.find((g) => g.author.id === me.id)
  const others = groups.filter((g) => g.author.id !== me.id)
  const nm = (u: { display_name: string | null; username: string }) => u.display_name || u.username
  const bgOf = (g: StoryGroup): React.CSSProperties => {
    const st = g.stories[g.stories.length - 1]
    if (st?.image_url) return { backgroundImage: `url("${st.image_url}")` }
    return { background: st?.bg || 'linear-gradient(160deg,#2f6b3a,#7fb53a)' }
  }
  const card = (g: StoryGroup, label: string) => (
    <Link key={g.author.id} to={`/stories/${g.author.id}`} className={`hv-sc${g.allSeen ? ' is-seen' : ''}`} style={bgOf(g)} aria-label={`${label}'s story`}>
      <span className="hv-sc__ring"><Avatar src={g.author.avatar_url} name={nm(g.author)} size="sm" /></span>
      {!g.stories[g.stories.length - 1]?.image_url && g.stories[g.stories.length - 1]?.body ? <span className="hv-sc__txt">{g.stories[g.stories.length - 1].body}</span> : null}
      <span className="hv-sc__name">{label}</span>
    </Link>
  )
  return (
    <section className="hv-stories" aria-label="Stories">
      <div className="hv-stories__row">
        <Link to="/stories/new" className="hv-sc hv-sc--create" aria-label="Create story">
          <span className="hv-sc__top"><Avatar src={me.avatar_url} name={nm(me)} size="xl" /></span>
          <span className="hv-sc__plus"><Plus size={20} aria-hidden /></span>
          <span className="hv-sc__label">Create story</span>
        </Link>
        {mine ? card(mine, 'Your story') : null}
        {others.map((g) => card(g, nm(g.author)))}
      </div>
    </section>
  )
}
