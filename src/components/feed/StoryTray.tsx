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
  return (
    <section className="hv-stories" aria-label="Stories">
      <div className="hv-stories__row">
        <div className="hv-story hv-story--add">
          <Link to="/stories/new" aria-label="Add to your story" className="hv-story__pic">
            <Avatar src={me.avatar_url} name={nm(me)} size="xl" />
            <span className="hv-story__plus"><Plus size={16} aria-hidden /></span>
          </Link>
          <span className="hv-story__name">Add Story</span>
        </div>
        {mine ? (
          <Link to={`/stories/${me.id}`} className={`hv-story hv-story--card${mine.allSeen ? ' is-seen' : ''}`} aria-label="Open your story">
            <span className="hv-story__pic"><Avatar src={me.avatar_url} name={nm(me)} size="xl" /></span>
            <span className="hv-story__name">Your story</span>
          </Link>
        ) : null}
        {others.map((g) => (
          <Link key={g.author.id} to={`/stories/${g.author.id}`} className={`hv-story hv-story--card${g.allSeen ? ' is-seen' : ''}`} aria-label={`${nm(g.author)}'s story`}>
            <span className="hv-story__pic"><Avatar src={g.author.avatar_url} name={nm(g.author)} size="xl" /></span>
            <span className="hv-story__name">{nm(g.author)}</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
