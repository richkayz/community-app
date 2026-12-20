import { ArrowLeft, KeyRound } from 'lucide-react'
import { Link, useOutletContext } from 'react-router-dom'
import { ChangePasswordForm } from '../../components/auth/ChangePasswordForm'

type MemberContext = { basePath: string }

export function ChangePasswordPage() {
  const { basePath } = useOutletContext<MemberContext>()
  return <section className="account-settings-page">
    <div className="member-page-heading"><div><Link to={`${basePath}/home`} className="back-to-dashboard"><ArrowLeft /> Dashboard</Link><p className="member-eyebrow">Account security</p><h1>Change password</h1><p>Update your password. Other active sessions will be revoked.</p></div></div>
    <section className="profile-card account-settings-card"><div className="profile-side-heading"><div><KeyRound /><h2>Secure your account</h2></div></div><ChangePasswordForm /></section>
  </section>
}
