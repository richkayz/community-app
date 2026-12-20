import { useState } from 'react'
import { ArrowRight, BriefcaseBusiness, ChartNoAxesCombined, Coins, HeartHandshake, Menu, PackageCheck, Play, ShieldCheck, UsersRound, Wrench, X } from 'lucide-react'
import { CommunityImpact, CommunitySupport, FeaturedCommunities, FinalCallToAction, FrequentlyAskedQuestions, HowItWorks, OpportunitiesSection, ServicesResources, TrustAndSafety } from './components/landing/LandingSections'
import { DesktopNavigation, MobileBottomNavigation } from './components/navigation/ResponsiveNavigation'
import { useAuth } from './features/auth/useAuth'
import './App.css'

const categories = [
  { title: 'Opportunities', description: 'Jobs, training & business', icon: BriefcaseBusiness, tone: 'blue', href: '#opportunities' },
  { title: 'Get Help', description: 'Request or offer support', icon: HeartHandshake, tone: 'pink', href: '#support' },
  { title: 'Services & Skills', description: 'Find trusted professionals', icon: Wrench, tone: 'orange', href: '#services' },
  { title: 'Resources', description: 'Give, lend, borrow or exchange', icon: PackageCheck, tone: 'green', href: '#services' },
  { title: 'Communities', description: 'Join trusted groups', icon: UsersRound, tone: 'purple', href: '#communities' },
  { title: 'Contributions', description: 'Support community initiatives', icon: Coins, tone: 'gold', href: '#support' },
]

function Brand() {
  return <a className="brand" href="#home" aria-label="CommunityLink home">
    <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
    <span className="brand-copy"><strong>Community<span>Link</span></strong><small>Connect • Support • Grow Together</small></span>
  </a>
}

function Header({ isAuthenticated = false }: { isAuthenticated?: boolean }) {
  const [open, setOpen] = useState(false)
  return <header className="site-header">
    <div className="header-inner"><Brand />
      <button className="menu-toggle" type="button" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      <DesktopNavigation isAuthenticated={isAuthenticated} className={open ? 'main-nav is-open' : 'main-nav'} onNavigate={() => setOpen(false)} />
      <div className="header-actions">{isAuthenticated ? <a className="button button-primary button-small" href="/member/profile">Profile</a> : <><a className="button button-outline button-small login-button" href="/login">Log In</a><a className="button button-primary button-small" href="#join">Get Started</a></>}</div>
    </div>
  </header>
}

function Hero() {
  return <section className="hero" id="home">
    <div className="hero-inner">
      <div className="hero-copy"><p className="eyebrow"><span className="eyebrow-dot" /> A stronger Uganda starts together</p>
        <h1>Stronger<br className="desktop-break" /> Communities,<br /><span>Brighter Opportunities</span></h1>
        <p className="hero-description">A trusted community platform to connect people, share opportunities, get support and grow together in Uganda and beyond.</p>
        <div className="hero-actions"><a className="button button-primary button-hero" href="#join"><UsersRound size={21} /> Join CommunityLink <ArrowRight size={20} /></a><a className="button button-outline button-hero" href="#how-it-works"><Play size={20} /> See How It Works</a></div>
        <div className="trust-row">
          <div className="trust-item"><ShieldCheck /><span><strong>Safe &amp; Trusted</strong><small>Thoughtful membership</small></span></div>
          <div className="trust-item"><HeartHandshake /><span><strong>Mutual Support</strong><small>Give and get help</small></span></div>
          <div className="trust-item"><ChartNoAxesCombined /><span><strong>Shared Impact</strong><small>People and possibility</small></span></div>
        </div>
      </div>
      <div className="hero-visual"><div className="hero-photo"><img src="https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1500&q=85" alt="Friends sharing a moment together outdoors" /></div><div className="photo-swoosh" /></div>
    </div>
  </section>
}

function CategorySection() {
  return <section className="category-wrap" id="get-started" aria-label="Explore CommunityLink"><div className="category-grid">
    {categories.map(({ title, description, icon: Icon, tone, href }) => <a className={`category-card tone-${tone}`} href={href} key={title}>
      <span className="category-icon"><Icon strokeWidth={2.4} /></span><strong>{title}</strong><small>{description}</small>
    </a>)}
  </div></section>
}

function Footer() {
  return <footer className="site-footer" id="about"><div className="footer-inner"><div className="footer-brand"><Brand /><p>Building stronger communities, one connection at a time.</p></div>
    <div className="footer-column"><h2>Platform</h2><a href="#communities">Communities</a><a href="#opportunities">Opportunities</a><a href="#services">Services &amp; resources</a></div>
    <div className="footer-column"><h2>Community</h2><a href="#support">Request support</a><a href="#support">Offer support</a><a href="#how-it-works">How it works</a></div>
    <div className="footer-column"><h2>Learn more</h2><a href="#about">About CommunityLink</a><a href="#trust">Trust &amp; safety</a><a href="mailto:?subject=CommunityLink%20enquiry">Contact us</a></div>
    <div className="footer-legal"><div className="footer-policy-links"><details><summary>Privacy policy</summary><p>The CommunityLink privacy policy has not yet been published. It will be available before account services launch.</p></details><details><summary>Terms of service</summary><p>CommunityLink terms of service have not yet been published. They will be available before account services launch.</p></details></div><small>© {new Date().getFullYear()} CommunityLink. Connect • Support • Grow Together.</small></div>
  </div></footer>
}

function App() {
  const { status } = useAuth()
  const isAuthenticated = status === 'authenticated'
  return <><Header isAuthenticated={isAuthenticated} /><main><Hero /><CategorySection /><FeaturedCommunities /><OpportunitiesSection /><CommunitySupport /><HowItWorks /><TrustAndSafety /><ServicesResources /><CommunityImpact /><FrequentlyAskedQuestions /><FinalCallToAction /></main><Footer /><MobileBottomNavigation isAuthenticated={isAuthenticated} /></>
}

export default App
