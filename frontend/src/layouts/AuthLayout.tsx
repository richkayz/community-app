import type { ReactNode } from 'react'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Brand } from '../components/branding/Brand'
import '../styles/auth.css'

export function AuthLayout({ children, eyebrow = 'Welcome back', title = 'Good to see you again.', description = 'Log in to continue your CommunityLink journey.', showPhoto = true }: { children: ReactNode; eyebrow?: string; title?: string; description?: string; showPhoto?: boolean }) {
  return <main className={`auth-page${showPhoto ? '' : ' auth-page-simple'}`}>
    <section className="auth-card">
      <div className="auth-panel">
        <Link className="auth-back-link" to="/"><ArrowLeft size={16} /> Back to CommunityLink</Link>
        <Brand />
        <div className="auth-heading"><p className="section-eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>
        {children}
        <p className="auth-security"><ShieldCheck size={15} /> Your password is protected and session cookies are HTTP-only.</p>
      </div>
      {showPhoto && <aside className="auth-visual" aria-label="CommunityLink connects people and communities"><img src="https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1250&q=85" alt="Friends sharing a moment together outdoors" /><div className="auth-visual-overlay"><span className="auth-visual-mark"><ShieldCheck /></span><p>Connect with your community.<br /><strong>Grow together.</strong></p><small>Connect • Support • Grow Together</small></div></aside>}
    </section>
  </main>
}
