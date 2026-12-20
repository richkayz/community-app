import { useEffect, useState } from 'react'
import { BriefcaseBusiness, CircleUserRound, House, Info, Mail, Plus, UserRoundPlus, UsersRound } from 'lucide-react'

export type NavigationMode = 'public' | 'member'

type NavigationItem = {
  label: string
  href: string
  icon: typeof House
  prominent?: boolean
}

const publicItems: NavigationItem[] = [
  { label: 'Home', href: '#home', icon: House },
  { label: 'Communities', href: '#communities', icon: UsersRound },
  { label: 'Join', href: '/join', icon: UserRoundPlus, prominent: true },
  { label: 'Opportunities', href: '#opportunities', icon: BriefcaseBusiness },
  { label: 'About', href: '#about', icon: Info },
]

// Kept as a distinct configuration for the authenticated shell. Account routes
// will be supplied by the real auth and member app when those exist.
const memberItems: NavigationItem[] = [
  { label: 'Home', href: '/member/home', icon: House },
  { label: 'Communities', href: '/member/communities', icon: UsersRound },
  { label: 'Create', href: '/member/create', icon: Plus, prominent: true },
  { label: 'Messages', href: '/member/messages', icon: Mail },
  { label: 'Profile', href: '/member/profile', icon: CircleUserRound },
]
const desktopPublicItems: NavigationItem[] = [
  { label: 'Home', href: '#home', icon: House },
  { label: 'Communities', href: '#communities', icon: UsersRound },
  { label: 'Opportunities', href: '#opportunities', icon: BriefcaseBusiness },
  { label: 'How It Works', href: '#how-it-works', icon: Info },
  { label: 'About', href: '#about', icon: Info },
]

function useActiveSection(items: NavigationItem[], basePath?: string) {
  const [active, setActive] = useState(() => {
    if (typeof window === 'undefined') return items[0]?.href ?? ''
    const currentPath = window.location.pathname
    const currentItem = items.find((item) => item.href === currentPath || (basePath && item.href.startsWith('/member/') && `${basePath}${item.href.slice('/member'.length)}` === currentPath))
    if (currentItem) return currentItem.href
    return items.some((item) => item.href === window.location.hash)
      ? window.location.hash
      : items[0]?.href ?? ''
  })

  useEffect(() => {
    const targets = items
      .map((item) => item.href)
      .filter((href) => href.startsWith('#'))
      .map((href) => document.querySelector<HTMLElement>(href))
      .filter((element): element is HTMLElement => element !== null)

    if (!targets.length) return

    const observer = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
      if (visible?.target instanceof HTMLElement && visible.target.id) {
        setActive(`#${visible.target.id}`)
      }
    }, { rootMargin: '-18% 0px -60% 0px', threshold: [0, 0.1, 0.25, 0.5] })

    targets.forEach((target) => observer.observe(target))
    return () => observer.disconnect()
  }, [items, basePath])

  return { active, setActive }
}

export function MobileBottomNavigation({ isAuthenticated = false, basePath }: { isAuthenticated?: boolean; basePath?: string }) {
  const items = isAuthenticated ? memberItems : publicItems
  const { active, setActive } = useActiveSection(items, basePath)

  return <nav className="mobile-bottom-nav" aria-label={isAuthenticated ? 'Member navigation' : 'Public navigation'}>
    <div className="mobile-bottom-nav-inner">
      {items.map(({ label, href, icon: Icon, prominent }) => {
        const destination = basePath && href.startsWith('/member/') ? `${basePath}${href.slice('/member'.length)}` : href
        const current = active === href || active === destination
        return <a
          className={`mobile-nav-item${prominent ? ' mobile-nav-prominent' : ''}${current ? ' is-active' : ''}`}
          href={destination}
          key={label}
          aria-current={current ? 'page' : undefined}
          onClick={() => setActive(destination)}
        >
          <span className="mobile-nav-icon"><Icon aria-hidden="true" /></span>
          <span className="mobile-nav-label">{label}</span>
        </a>
      })}
    </div>
  </nav>
}

export function DesktopNavigation({ isAuthenticated = false, onNavigate, className }: { isAuthenticated?: boolean; onNavigate?: () => void; className?: string }) {
  const items = isAuthenticated ? memberItems : desktopPublicItems
  const { active, setActive } = useActiveSection(items)

  return <nav className={className ?? 'main-nav'} aria-label={isAuthenticated ? 'Member navigation' : 'Main navigation'}>
    {items.map(({ label, href }) => <a
      className={active === href ? 'nav-active' : undefined}
      href={href}
      key={label}
      aria-current={active === href ? 'page' : undefined}
      onClick={() => { setActive(href); onNavigate?.() }}
    >{label}</a>)}
  </nav>
}
