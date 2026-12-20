import { useEffect, useState } from 'react'
import { ArrowRight, Bell, BriefcaseBusiness, CalendarDays, HeartHandshake, PackageCheck, UsersRound, Wrench } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import type { MemberSession } from '../../features/auth/auth.api'
import { communityApi, type CommunityAnnouncement, type CommunityMembership, type MembershipApplication } from '../../features/communities/community.api'
import { opportunityApi, type OpportunityApplicationRecord, type OpportunityRecord } from '../../features/opportunities/opportunity.api'

type MemberContext = { basePath: string; member?: MemberSession | null }
type DashboardData = { memberships: CommunityMembership[]; communityApplications: MembershipApplication[]; opportunities: OpportunityRecord[]; opportunityApplications: OpportunityApplicationRecord[]; announcements: Array<CommunityAnnouncement & { communityName: string; communityId: string }> }
const shortcuts = [
  { name: 'Opportunities', icon: BriefcaseBusiness, tone: 'blue', to: '/opportunities' },
  { name: 'Get Help', icon: HeartHandshake, tone: 'pink', to: '/support' },
  { name: 'Services', icon: Wrench, tone: 'orange', to: '/services' },
  { name: 'Resources', icon: PackageCheck, tone: 'green', to: '/resources' },
  { name: 'My Communities', icon: UsersRound, tone: 'purple', to: '/communities/mine' },
  { name: 'Notifications', icon: Bell, tone: 'neutral', to: '/notifications' },
  { name: 'Events', icon: CalendarDays, tone: 'blue', to: '/events' },
]

export function DashboardPage() {
  const { basePath, member } = useOutletContext<MemberContext>()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const [communities, opportunities, applications] = await Promise.all([communityApi.mine(), opportunityApi.discover({ page: 1, pageSize: 4 }), opportunityApi.myApplications()])
        const activeMemberships = communities.memberships.filter((entry) => entry.status === 'ACTIVE')
        const announcementLists = await Promise.all(activeMemberships.slice(0, 6).map(async (membership) => ({ membership, items: await communityApi.announcements(membership.community.id) })))
        if (active) setData({ memberships: activeMemberships, communityApplications: communities.applications, opportunities: opportunities.items, opportunityApplications: applications, announcements: announcementLists.flatMap(({ membership, items }) => items.map((item) => ({ ...item, communityName: membership.community.name, communityId: membership.community.id }))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4) })
      } catch (reason) { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load dashboard records.') }
      finally { if (active) setLoading(false) }
    }
    void load()
    return () => { active = false }
  }, [])
  const displayName = member?.displayName ?? 'CommunityLink member'
  const state = loading ? 'Loading your account activity…' : error ? error : ''
  return <div className="dashboard-page">
    <section className="welcome-banner"><div className="welcome-overlay" /><div className="welcome-copy"><p className="welcome-label">Your community space</p><h1>Welcome back, {displayName.split(/\s+/)[0]}</h1><p>Your communities, opportunities and account activity in one place.</p><div><Link to={`${basePath}/communities`} className="welcome-primary"><UsersRound /> Explore Communities <ArrowRight /></Link><Link to={`${basePath}/profile`} className="welcome-secondary">View your account <ArrowRight /></Link></div></div></section>
    <section className="shortcut-grid" aria-label="Dashboard shortcuts">{shortcuts.map(({ name, icon: Icon, tone, to }) => <Link className={`dashboard-shortcut tone-${tone}`} to={`${basePath}${to}`} key={name}><Icon /><strong>{name}</strong></Link>)}</section>
    <div className="dashboard-columns"><div className="dashboard-primary-column">
      <div className="dashboard-panel-grid">
        <section className="dashboard-panel"><div className="panel-heading"><h2>My Communities</h2><Link to={`${basePath}/communities/mine`}>See all <ArrowRight /></Link></div>{state ? <p className="op-dashboard-state" role={error ? 'alert' : 'status'}>{state}</p> : data?.memberships.length ? <div className="community-mini-list">{data.memberships.slice(0, 4).map((membership) => <Link to={`${basePath}/communities/${membership.community.id}`} className="community-mini" key={membership.id}><span className="dashboard-community-icon"><UsersRound /></span><span><strong>{membership.community.name}</strong><small>{membership.community.category.name} · {membership.role.name}</small></span><ArrowRight /></Link>)}</div> : <p className="op-dashboard-state">You have not joined a community yet. Explore communities to find a good fit.</p>}</section>
        <section className="dashboard-panel"><div className="panel-heading"><h2>Open Opportunities</h2><Link to={`${basePath}/opportunities`}>See all <ArrowRight /></Link></div>{state ? <p className="op-dashboard-state" role={error ? 'alert' : 'status'}>{state}</p> : data?.opportunities.length ? <div className="latest-list">{data.opportunities.slice(0, 3).map((item) => <Link to={`/opportunities/${item.id}`} className="latest-item" key={item.id}><span className="latest-icon tone-purple"><BriefcaseBusiness /></span><span><strong>{item.title}</strong><small>{item.category.label} · {item.location || item.workArrangement.toLowerCase()}</small></span><ArrowRight /></Link>)}</div> : <p className="op-dashboard-state">No approved opportunities are open right now.</p>}</section>
      </div>
      <div className="dashboard-panel-grid dashboard-lower-grid">
        <section className="dashboard-panel"><div className="panel-heading"><h2>Recent Announcements</h2><Link to={`${basePath}/communities/mine`}>My communities <ArrowRight /></Link></div>{state ? <p className="op-dashboard-state" role={error ? 'alert' : 'status'}>{state}</p> : data?.announcements.length ? <div className="dashboard-record-list">{data.announcements.map((announcement) => <article key={announcement.id}><span>{announcement.communityName} · {new Date(announcement.createdAt).toLocaleDateString()}</span><strong>{announcement.title}</strong><p>{announcement.body}</p></article>)}</div> : <p className="op-dashboard-state">No announcements have been shared in your communities yet.</p>}</section>
        <section className="dashboard-panel"><div className="panel-heading"><h2>My Applications</h2><Link to={`${basePath}/applications`}>View all <ArrowRight /></Link></div>{state ? <p className="op-dashboard-state" role={error ? 'alert' : 'status'}>{state}</p> : data?.opportunityApplications.length ? <div className="dashboard-record-list">{data.opportunityApplications.slice(0, 4).map((application) => <article key={application.id}><span>{application.status.replace('_', ' ').toLowerCase()} · {new Date(application.submittedAt).toLocaleDateString()}</span><strong>{application.opportunity.title}</strong><p>{application.opportunity.organisationName}</p></article>)}</div> : <p className="op-dashboard-state">You have not submitted any opportunity applications.</p>}</section>
      </div>
    </div><aside className="dashboard-aside">
      <section className="dashboard-panel profile-summary"><div className="panel-heading"><h2>My Account</h2><Link to={`${basePath}/profile`}>View profile <ArrowRight /></Link></div><div className="profile-summary-person"><span className="dashboard-account-avatar" aria-hidden="true">{displayName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span><span><strong>{displayName}</strong><small>{member?.email ?? member?.phone ?? 'Account contact not provided'}</small></span></div><div className="completeness-row"><span>Account status</span><strong>{member?.status.toLowerCase() ?? 'unavailable'}</strong></div><Link className="profile-edit-link" to={`${basePath}/profile`}>Account details <ArrowRight /></Link></section>
      <section className="dashboard-panel events-summary"><div className="panel-heading"><h2><Bell /> Notifications</h2><Link to={`${basePath}/notifications`}>Open <ArrowRight /></Link></div><p className="op-dashboard-state">Notifications are not connected to the member interface yet.</p></section>
      <section className="dashboard-panel events-summary"><div className="panel-heading"><h2><CalendarDays /> Events</h2><Link to={`${basePath}/events`}>Open <ArrowRight /></Link></div><p className="op-dashboard-state">Community events are not available in the member interface yet.</p></section>
      <section className="dashboard-panel events-summary"><div className="panel-heading"><h2><HeartHandshake /> Community support</h2><Link to={`${basePath}/support`}>Open <ArrowRight /></Link></div><p className="op-dashboard-state">Support request records are not connected to the member interface yet.</p></section>
    </aside></div>
  </div>
}
