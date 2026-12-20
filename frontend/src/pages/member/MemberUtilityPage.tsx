import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Bell, CalendarDays, HeartHandshake, MessageSquareText, PackageCheck, Sparkles, UsersRound, Wrench } from 'lucide-react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { communityApi, type CommunityMembership } from '../../features/communities/community.api'

type MemberContext = { basePath: string }
const pageDetails: Record<string, { icon: typeof UsersRound; eyebrow: string; title: string; description: string }> = {
  support: { icon: HeartHandshake, eyebrow: 'Neighbours helping neighbours', title: 'Get Help', description: 'Support request records are not connected to this member interface yet.' },
  services: { icon: Wrench, eyebrow: 'Practical knowledge', title: 'Services & Skills', description: 'Professional service listings are not connected to this member interface yet.' },
  resources: { icon: PackageCheck, eyebrow: 'Share what you can', title: 'Resources', description: 'Resource listings and exchanges are not connected to this member interface yet.' },
  contributions: { icon: HeartHandshake, eyebrow: 'Support community work', title: 'Contributions', description: 'Community contribution records are not connected to this member interface.' },
  events: { icon: CalendarDays, eyebrow: 'Meet and learn', title: 'Community Events', description: 'Community event records are not connected to this member interface yet.' },
  notifications: { icon: Bell, eyebrow: 'Stay up to date', title: 'Notifications', description: 'Notifications are not connected to the member interface yet.' },
  messages: { icon: MessageSquareText, eyebrow: 'Conversations', title: 'Messages', description: 'Private messaging is not connected to the member interface yet.' },
  help: { icon: Sparkles, eyebrow: 'We’re here to help', title: 'Help & Support', description: 'Member support requests are not connected to the member interface yet.' },
}

export function MemberUtilityPage({ page }: { page: string }) {
  const { basePath } = useOutletContext<MemberContext>()
  const navigate = useNavigate()
  const detail = pageDetails[page] ?? pageDetails.help!
  const Icon = detail.icon
  const [communities, setCommunities] = useState<CommunityMembership[]>([])
  const [communityId, setCommunityId] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [loading, setLoading] = useState(page === 'create')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (page !== 'create') return
    let active = true
    void communityApi.mine().then((result) => {
      const manageable = result.memberships.filter((entry) => entry.status === 'ACTIVE' && ['OWNER', 'ADMINISTRATOR'].includes(entry.role.name))
      if (active) { setCommunities(manageable); setCommunityId(manageable[0]?.community.id ?? '') }
    }).catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load communities.') }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [page])
  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!communityId) return
    setBusy(true); setError('')
    try { await communityApi.createAnnouncement(communityId, title, body); navigate(`${basePath}/communities/${communityId}`) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to publish the announcement.') }
    finally { setBusy(false) }
  }
  return <section className="member-utility-page"><div className="member-page-heading"><div><Link to={`${basePath}/home`} className="back-to-dashboard"><ArrowLeft /> Dashboard</Link><p className="member-eyebrow">{page === 'create' ? 'Share with a community' : detail.eyebrow}</p><h1>{page === 'create' ? 'Publish an announcement' : detail.title}</h1><p>{page === 'create' ? 'Publish a real announcement to a community you manage.' : detail.description}</p></div></div>
    {page === 'create' ? loading ? <p className="utility-empty-state" role="status">Loading your communities…</p> : communities.length ? <form className="create-post-card" onSubmit={(event) => void publish(event)}><label>Community<select required value={communityId} onChange={(event) => setCommunityId(event.target.value)}>{communities.map(({ community }) => <option value={community.id} key={community.id}>{community.name}</option>)}</select></label><label>Announcement title<input required minLength={3} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label><label>Message<textarea required maxLength={10000} rows={7} value={body} onChange={(event) => setBody(event.target.value)} /></label>{error && <p className="auth-notice auth-notice-error" role="alert">{error}</p>}<button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Publishing…' : 'Publish announcement'} <ArrowRight /></button></form> : <div className="utility-empty-state"><span><Icon /></span><h2>No communities available to manage</h2><p>Join a community or receive an administrator role before publishing announcements.</p><Link className="button button-outline" to={`${basePath}/communities`}>Explore communities <ArrowRight /></Link></div> : <div className="utility-empty-state"><span><Icon /></span><h2>This area is not connected yet</h2><p>{detail.description}</p><p>There are no records to display here.</p><Link className="button button-outline" to={`${basePath}/home`}>Back to dashboard <ArrowRight /></Link></div>}
  </section>
}
