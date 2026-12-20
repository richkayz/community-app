import { useEffect, useRef, useState } from 'react'
import { Bell, BriefcaseBusiness, ChevronDown, CircleHelp, Coins, HeartHandshake, House, LogOut, Menu, MessageSquareText, PackageCheck, Plus, Search, Settings, UsersRound, Wrench, X } from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Brand } from '../components/branding/Brand'
import { MobileBottomNavigation } from '../components/navigation/ResponsiveNavigation'
import { useAuth } from '../features/auth/useAuth'
import { communityApi, type CommunityMembership } from '../features/communities/community.api'
import { opportunityApi, type OpportunityRecord } from '../features/opportunities/opportunity.api'
import '../styles/member.css'

const sidebarLinks = [
  { label: 'Dashboard', suffix: '/home', icon: House },
  { label: 'Communities', suffix: '/communities', icon: UsersRound },
  { label: 'Opportunities', suffix: '/opportunities', icon: BriefcaseBusiness },
  { label: 'Get Help', suffix: '/support', icon: HeartHandshake },
  { label: 'Services & Skills', suffix: '/services', icon: Wrench },
  { label: 'Resources', suffix: '/resources', icon: PackageCheck },
  { label: 'Contributions', suffix: '/contributions', icon: Coins },
  { label: 'Messages', suffix: '/messages', icon: MessageSquareText },
  { label: 'Notifications', suffix: '/notifications', icon: Bell },
]
type SearchResult = { name: string; detail: string; suffix: string }

export function MemberLayout() {
  const navigate = useNavigate()
  const { member, logout } = useAuth()
  const basePath = '/member'
  const [menuOpen, setMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [communities, setCommunities] = useState<CommunityMembership[]>([])
  const [selectedCommunity, setSelectedCommunity] = useState('')
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const accountName = member?.displayName ?? 'CommunityLink member'
  const initials = accountName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()

  useEffect(() => {
    let active = true
    void communityApi.mine().then((result) => { if (active) { const joined = result.memberships.filter((membership) => membership.status === 'ACTIVE'); setCommunities(joined); setSelectedCommunity(joined[0]?.community.id ?? '') } }).catch(() => { if (active) setCommunities([]) })
    return () => { active = false }
  }, [])
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); searchRef.current?.focus() }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])
  useEffect(() => {
    const term = query.trim()
    if (term.length < 2) return
    let active = true
    const timer = window.setTimeout(() => {
      setSearching(true)
      void Promise.all([communityApi.discover({ search: term }), opportunityApi.discover({ search: term, page: 1, pageSize: 5 })]).then(([foundCommunities, foundOpportunities]) => {
        if (active) setMatches([
          ...foundCommunities.slice(0, 3).map((item): SearchResult => ({ name: item.name, detail: `Community · ${item.category.name}`, suffix: `/communities/${item.id}` })),
          ...foundOpportunities.items.slice(0, 3).map((item: OpportunityRecord): SearchResult => ({ name: item.title, detail: `Opportunity · ${item.organisationName}`, suffix: `/opportunities/${item.id}` })),
        ])
      }).catch(() => { if (active) setMatches([]) }).finally(() => { if (active) setSearching(false) })
    }, 220)
    return () => { active = false; window.clearTimeout(timer) }
  }, [query])

  async function signOut() {
    setLogoutError(''); setLoggingOut(true)
    try { await logout(); navigate('/login', { replace: true }) }
    catch (cause) { setLogoutError(cause instanceof Error ? cause.message : 'Unable to sign out. Please try again.') }
    finally { setLoggingOut(false) }
  }

  return <div className="member-app">
    <aside className={`member-sidebar${menuOpen ? ' sidebar-open' : ''}`}>
      <div className="sidebar-brand"><Brand light /></div>
      <nav className="sidebar-navigation" aria-label="Member dashboard">
        {sidebarLinks.map(({ label, suffix, icon: Icon }, index) => <NavLink key={label} to={`${basePath}${suffix}`} className={({ isActive }) => `sidebar-link${isActive ? ' sidebar-link-active' : ''}${index === 7 || index === 8 ? ' sidebar-link-separated' : ''}`} onClick={() => setMenuOpen(false)}><Icon /><span>{label}</span></NavLink>)}
      </nav>
      <div className="sidebar-switch"><label htmlFor="community-switch">My communities</label><div className="community-switch-wrap"><span className="community-switch-avatar"><UsersRound size={16} /></span><select id="community-switch" aria-label="Open a community" value={selectedCommunity} onChange={(event) => navigate(`${basePath}/communities/${event.target.value}`)}><option value="" disabled>{communities.length ? 'Choose a community' : 'No active communities'}</option>{communities.map(({ community }) => <option key={community.id} value={community.id}>{community.name}</option>)}</select><ChevronDown size={16} /></div></div>
      <nav className="sidebar-bottom" aria-label="Account links"><NavLink to={`${basePath}/settings`} className={({ isActive }) => `sidebar-link${isActive ? ' sidebar-link-active' : ''}`} onClick={() => setMenuOpen(false)}><Settings /><span>Account security</span></NavLink><NavLink to={`${basePath}/help`} className={({ isActive }) => `sidebar-link${isActive ? ' sidebar-link-active' : ''}`} onClick={() => setMenuOpen(false)}><CircleHelp /><span>Help &amp; Support</span></NavLink><button className="sidebar-link sidebar-sign-out" type="button" onClick={() => void signOut()} disabled={loggingOut}><LogOut /><span>{loggingOut ? 'Signing out…' : 'Sign out'}</span></button></nav>
    </aside>
    {menuOpen && <button className="sidebar-scrim" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
    <div className="member-main">
      <header className="member-topbar">
        <button className="member-menu-toggle" type="button" aria-label={menuOpen ? 'Close dashboard menu' : 'Open dashboard menu'} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
        <div className="member-mobile-brand"><Brand /></div>
        <label className="global-search"><Search aria-hidden="true" /><input ref={searchRef} type="search" value={query} onChange={(event) => { setQuery(event.target.value); if (event.target.value.trim().length < 2) { setMatches([]); setSearching(false) } }} placeholder="Search communities and opportunities…" aria-label="Search communities and opportunities" /><kbd>Ctrl K</kbd>
          {query.trim().length >= 2 && <div className="search-results">{searching ? <p className="member-search-state">Searching…</p> : matches.length ? matches.map((item) => <Link to={`${basePath}${item.suffix}`} key={item.suffix} onClick={() => setQuery('')}><span>{item.name}<small>{item.detail}</small></span><Search size={15} /></Link>) : <p className="member-search-state">No matching communities or opportunities.</p>}</div>}
        </label>
        <Link className="member-create-button" to={`${basePath}/create`}><Plus size={19} /> <span>Create announcement</span></Link>
        <Link className="member-notification-button" to={`${basePath}/notifications`} aria-label="Notifications"><Bell /></Link>
        <Link className="member-account" to={`${basePath}/profile`}><span className="member-avatar">{initials}</span><span><strong>{accountName}</strong><small><i /> Signed in</small></span><ChevronDown size={17} /></Link>
      </header>
      <div className="member-content">{logoutError && <p className="member-action-error" role="alert">{logoutError}</p>}<Outlet context={{ basePath, member }} /></div>
    </div>
    <MobileBottomNavigation isAuthenticated basePath={basePath} />
  </div>
}
