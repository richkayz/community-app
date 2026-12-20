import { useState } from 'react'
import { ArrowLeft, ArrowRight, BadgeCheck, Mail, Phone, ShieldCheck, UserRound } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import { authApi, type MemberSession } from '../../features/auth/auth.api'

type MemberContext = { basePath: string; member: MemberSession | null }
type ContactChannel = 'email' | 'phone'

function statusLabel(status: MemberSession['status']): string {
  if (status === 'ACTIVE') return 'Active'
  if (status === 'PENDING') return 'Pending'
  if (status === 'SUSPENDED') return 'Suspended'
  return 'Closed'
}

export function AccountProfilePage() {
  const { basePath, member } = useOutletContext<MemberContext>()
  const [requesting, setRequesting] = useState<ContactChannel | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function requestVerification(channel: ContactChannel) {
    setNotice('')
    setError('')
    setRequesting(channel)
    try {
      const result = await authApi.requestContactVerification(channel)
      if (result.status === 'sent') {
        setNotice(`A ${channel} verification message was sent.`)
      } else if (result.status === 'not_configured') {
        setNotice(`${channel === 'email' ? 'Email' : 'SMS'} delivery is not configured. No message was sent.`)
      } else {
        setError('The verification message could not be sent. Please try again later.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to request verification.')
    } finally {
      setRequesting(null)
    }
  }

  if (!member) return <p className="auth-notice auth-notice-error" role="alert">Your account profile is unavailable. Refresh your session and try again.</p>

  const initials = member.displayName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()
  return <div className="profile-page">
    <div className="member-page-heading"><div><Link to={`${basePath}/home`} className="back-to-dashboard"><ArrowLeft /> Dashboard</Link><p className="member-eyebrow">Your account</p><h1>Member profile</h1><p>Contact details and account verification returned by CommunityLink.</p></div></div>
    {error && <p className="profile-preview-notice auth-notice-error" role="alert">{error}</p>}
    {notice && <p className="profile-preview-notice" role="status">{notice}</p>}
    <div className="profile-layout">
      <section className="profile-card profile-identity">
        <div className="profile-cover"><span>CommunityLink account</span></div>
        <div className="profile-identity-content"><div className="profile-large-avatar account-profile-avatar" aria-hidden="true">{initials}</div><div className="profile-identity-copy"><h2>{member.displayName}</h2><p><UserRound /> Account status: {statusLabel(member.status)}</p><p><ShieldCheck /> Member identity is not independently verified by this status.</p></div></div>
        <div className="profile-details"><section><h3>Account contacts</h3><div className="account-contact-row"><Mail /><span><strong>Email address</strong><small>{member.email ?? 'No email address on this account'}</small></span><span className={`verification-badge ${member.emailVerified ? 'badge-phone' : 'badge-neutral'}`}>{member.emailVerified ? 'Verified' : 'Not verified'}</span></div><div className="account-contact-row"><Phone /><span><strong>Phone number</strong><small>{member.phone ?? 'No phone number on this account'}</small></span><span className={`verification-badge ${member.phoneVerified ? 'badge-phone' : 'badge-neutral'}`}>{member.phoneVerified ? 'Verified' : 'Not verified'}</span></div></section></div>
      </section>
      <aside className="profile-side-column">
        <section className="profile-card verification-card"><div className="profile-side-heading"><div><ShieldCheck /><h2>Verification status</h2></div></div><p className="verification-intro">Contact verification confirms control of that contact method. It does not verify a person or guarantee an opportunity.</p><ul className="verification-list"><li><span className="verification-icon verification-none"><UserRound /></span><span><strong>Account</strong><small>{statusLabel(member.status)}</small></span><span className="verification-badge badge-neutral">Account state</span></li><li><span className="verification-icon verification-phone"><Mail /></span><span><strong>Email</strong><small>{member.email ? (member.emailVerified ? 'Verified contact' : 'Verification needed') : 'Not provided'}</small></span>{member.email && !member.emailVerified && <button className="verification-request-button" type="button" onClick={() => void requestVerification('email')} disabled={requesting !== null}>{requesting === 'email' ? 'Requesting…' : 'Verify email'}</button>}</li><li><span className="verification-icon verification-id"><Phone /></span><span><strong>Phone</strong><small>{member.phone ? (member.phoneVerified ? 'Verified contact' : 'Verification needed') : 'Not provided'}</small></span>{member.phone && !member.phoneVerified && <button className="verification-request-button" type="button" onClick={() => void requestVerification('phone')} disabled={requesting !== null}>{requesting === 'phone' ? 'Requesting…' : 'Verify phone'}</button>}</li><li><span className="verification-icon verification-id"><BadgeCheck /></span><span><strong>Identity document</strong><small>No identity review on this account</small></span><span className="verification-badge badge-neutral">Not reviewed</span></li></ul></section>
        <section className="profile-card profile-completeness"><div className="profile-side-heading"><h2>Account security</h2></div><p>Use a unique password and sign out on shared devices.</p><Link to={`${basePath}/settings`}>Change password <ArrowRight /></Link></section>
      </aside>
    </div>
  </div>
}
