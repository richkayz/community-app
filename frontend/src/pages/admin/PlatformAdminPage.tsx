import { useCallback, useEffect, useState } from 'react'
import { Activity, BriefcaseBusiness, CircleAlert, LayoutDashboard, Search, ShieldCheck, UsersRound } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom'
import { platformAdminApi, type PlatformOverview } from '../../features/platform-admin/platformAdmin.api'
import { useAuth } from '../../features/auth/useAuth'
import './platform-admin.css'

function AdminGate() {
  const { status } = useAuth()
  if (status === 'checking') return <main className="pa-loading">Loading secure administration session…</main>
  if (status !== 'authenticated') return <Navigate to="/login" replace />
  return <Outlet />
}

function AdminShell() {
  const { logout } = useAuth()
  return <div className="pa-shell"><aside className="pa-sidebar"><Link to="/admin" className="pa-brand"><span>CL</span><strong>CommunityLink<small>PLATFORM CONTROL</small></strong></Link><p className="pa-nav-label">ADMINISTRATION</p><nav><NavLink end to="/admin"><LayoutDashboard />Overview</NavLink><NavLink to="/admin/members"><UsersRound />Members</NavLink><NavLink to="/admin/communities"><ShieldCheck />Communities</NavLink><NavLink to="/admin/opportunities"><BriefcaseBusiness />Opportunities</NavLink><NavLink to="/admin/reports"><CircleAlert />Reports</NavLink><NavLink to="/admin/activity"><Activity />Audit activity</NavLink></nav><button className="pa-signout" onClick={() => void logout()}>Sign out</button></aside><main className="pa-main"><header className="pa-top"><div><small>COMMUNITYLINK / PLATFORM</small><h1>Administration</h1></div><Link to="/member/home">Return to CommunityLink</Link></header><Outlet /></main></div>
}

function OverviewPage() {
  const [data, setData] = useState<PlatformOverview | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { void platformAdminApi.overview().then(setData).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Unable to load overview.')) }, [])
  if (error) return <p className="pa-error" role="alert">{error}</p>
  if (!data) return <p className="pa-loading">Loading platform records…</p>
  const cards = [{ title: 'Registered members', value: data.members.total, foot: `${data.members.active} active · ${data.members.suspended} suspended`, icon: UsersRound }, { title: 'Communities', value: data.communities.total, foot: `${data.communities.active} active`, icon: ShieldCheck }, { title: 'Opportunities', value: data.opportunities.total, foot: `${data.opportunities.open} open`, icon: BriefcaseBusiness }, { title: 'Pending reports', value: data.pendingReports, foot: `${data.pendingVerifications} verification requests`, icon: CircleAlert }]
  return <section className="pa-page"><div className="pa-welcome"><div><span>PLATFORM OVERVIEW</span><h2>Good day, administrator.</h2><p>Review current activity and moderation queues across CommunityLink.</p></div><div className="pa-welcome-icon"><LayoutDashboard /></div></div><div className="pa-cards">{cards.map(({ title, value, foot, icon: Icon }) => <article className="pa-card" key={title}><div><span>{title}</span><strong>{value.toLocaleString()}</strong><small>{foot}</small></div><i><Icon /></i></article>)}</div><section className="pa-panel"><header><div><h2>Recent administrative activity</h2><p>Latest actions recorded by the platform.</p></div><Link to="/admin/activity">View audit log</Link></header><div className="pa-activity">{data.activity.length ? data.activity.map((item) => <div key={item.id}><span className="pa-activity-icon"><Activity size={17} /></span><span><strong>{item.action.replaceAll('.', ' ')}</strong><small>{item.actor?.profile?.displayName ?? 'System'} · {item.targetType}</small></span><time>{new Date(item.createdAt).toLocaleString()}</time></div>) : <p className="pa-empty">No administrative activity recorded yet.</p>}</div></section></section>
}

function RecordsPage({ kind }: { kind: 'members' | 'communities' | 'opportunities' | 'reports' | 'activity' }) {
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<unknown[]>([])
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setError('')
    try {
      const result = kind === 'members' ? await platformAdminApi.members(search) : kind === 'communities' ? await platformAdminApi.communities(search) : kind === 'opportunities' ? await platformAdminApi.opportunities(search) : kind === 'reports' ? await platformAdminApi.reports() : await platformAdminApi.audit()
      setRows(result)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load records.') }
  }, [kind, search])
  useEffect(() => { void Promise.resolve().then(load) }, [load])
  async function run(action: () => Promise<unknown>, message: string) { if (!window.confirm(message)) return; try { await action(); await load() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Action failed.') } }
  const titles = { members: 'Member management', communities: 'Community oversight', opportunities: 'Opportunity oversight', reports: 'Report queue', activity: 'Audit activity' }
  const searchable = ['members', 'communities', 'opportunities'].includes(kind)
  return <section className="pa-page"><div className="pa-page-heading"><div><span>PLATFORM RECORDS</span><h2>{titles[kind]}</h2><p>Search and review live records from the CommunityLink database.</p></div>{searchable && <label className="pa-search"><Search /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${kind}…`} /></label>}</div>{error && <p className="pa-error" role="alert">{error}</p>}<div className="pa-table-wrap"><table className="pa-table"><thead><tr>{kind === 'members' ? <><th>Member</th><th>Status</th><th>Platform role</th><th>Joined</th><th>Actions</th></> : kind === 'communities' ? <><th>Community</th><th>Category</th><th>Owner</th><th>Status</th><th>Actions</th></> : kind === 'opportunities' ? <><th>Listing</th><th>Approval</th><th>Organisation check</th><th>Status</th><th>Actions</th></> : kind === 'reports' ? <><th>Reported item</th><th>Reason</th><th>Details</th><th>Filed</th><th>Actions</th></> : <><th>Action</th><th>Target</th><th>Administrator</th><th>Date</th></>}</tr></thead><tbody>{rows.map((row) => {
    // The rows come from four independently typed admin endpoints, so render their common JSON shape here.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = row as Record<string, any>
    return <tr key={r.id}>{kind === 'members' ? <><td><strong>{r.profile?.displayName ?? 'Member'}</strong><small>{r.email ?? 'Email not provided'}</small></td><td><span className={`pa-status ${String(r.status).toLowerCase()}`}>{r.status}</span></td><td>{r.platformRoleAssignments?.map((role: { role: string }) => role.role).join(', ') || 'Member'}</td><td>{new Date(r.createdAt).toLocaleDateString()}</td><td className="pa-actions"><button onClick={() => void run(() => platformAdminApi.setMemberStatus(r.id, r.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'), `${r.status === 'SUSPENDED' ? 'Restore' : 'Suspend'} this account?`)}>{r.status === 'SUSPENDED' ? 'Restore' : 'Suspend'}</button><button onClick={() => void run(() => platformAdminApi.assignRole(r.id, 'PLATFORM_ADMIN'), 'Grant Platform Admin role to this member?')}>Grant admin</button>{r.platformRoleAssignments?.map((role: { role: 'SUPER_ADMIN' | 'PLATFORM_ADMIN' }) => <button key={role.role} onClick={() => void run(() => platformAdminApi.revokeRole(r.id, role.role), `Revoke ${role.role}?`)}>Revoke {role.role.replace('_', ' ')}</button>)}</td></> : kind === 'communities' ? <><td><strong>{r.name}</strong><small>/{r.slug}</small></td><td>{r.category.name}</td><td>{r.memberships?.[0]?.user?.profile?.displayName ?? 'Not listed'}</td><td><span className={`pa-status ${String(r.status).toLowerCase()}`}>{r.status}</span></td><td className="pa-actions"><button onClick={() => void run(() => platformAdminApi.setCommunityStatus(r.id, r.status === 'PAUSED' ? 'ACTIVE' : 'PAUSED'), `${r.status === 'PAUSED' ? 'Restore' : 'Suspend'} this community?`)}>{r.status === 'PAUSED' ? 'Restore' : 'Suspend'}</button><button onClick={() => void run(() => platformAdminApi.setCommunityStatus(r.id, 'ARCHIVED'), 'Archive this community?')}>Archive</button></td></> : kind === 'opportunities' ? <><td><strong>{r.title}</strong><small>{r.organisationName}</small></td><td>{r.approvalStatus}</td><td>{r.organisationVerification}</td><td><span className={`pa-status ${String(r.status).toLowerCase()}`}>{r.status}</span></td><td className="pa-actions"><button onClick={() => void run(() => platformAdminApi.moderateOpportunity(r.id, 'APPROVED'), 'Approve this listing?')}>Approve</button><button onClick={() => void run(() => platformAdminApi.moderateOpportunity(r.id, 'REJECTED'), 'Reject this listing?')}>Reject</button><button onClick={() => void run(() => platformAdminApi.moderateOpportunity(r.id, 'CLOSED'), 'Close this listing?')}>Close</button></td></> : kind === 'reports' ? <><td>{r.targetType}<small>{r.targetId}</small></td><td>{r.category}</td><td>{r.details}</td><td>{new Date(r.createdAt).toLocaleDateString()}</td><td className="pa-actions"><button onClick={() => void run(() => platformAdminApi.reviewReport(r.id, 'ACTIONED'), 'Mark this report actioned?')}>Actioned</button><button onClick={() => void run(() => platformAdminApi.reviewReport(r.id, 'DISMISSED'), 'Dismiss this report?')}>Dismiss</button></td></> : <><td>{r.action}</td><td>{r.targetType} · {r.targetId ?? '—'}</td><td>{r.actor?.profile?.displayName ?? r.actor?.email ?? 'System'}</td><td>{new Date(r.createdAt).toLocaleString()}</td></>}</tr>
  })}</tbody></table>{!rows.length && <p className="pa-empty">No records found.</p>}</div></section>
}

export function PlatformAdminPage() {
  return <Routes><Route element={<AdminGate />}><Route element={<AdminShell />}><Route index element={<OverviewPage />} /><Route path="members" element={<RecordsPage kind="members" />} /><Route path="communities" element={<RecordsPage kind="communities" />} /><Route path="opportunities" element={<RecordsPage kind="opportunities" />} /><Route path="reports" element={<RecordsPage kind="reports" />} /><Route path="activity" element={<RecordsPage kind="activity" />} /></Route></Route></Routes>
}
