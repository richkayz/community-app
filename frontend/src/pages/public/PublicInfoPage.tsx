import { ArrowLeft, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ContactVerificationForm, ForgotPasswordForm, PasswordResetForm } from '../../components/auth/RecoveryForms'
import { RegistrationForm } from '../../components/auth/RegistrationForm'
import { AuthLayout } from '../../layouts/AuthLayout'

export function MembershipInfoPage() {
  return <AuthLayout eyebrow="Find your place" title="Join CommunityLink." description="Create your account to continue. Joining a community is a separate application and approval process." showPhoto={false}>
    <RegistrationForm />
    <Link className="auth-switch info-back" to="/">Return to the homepage <ArrowRight size={15} /></Link>
  </AuthLayout>
}

export function ForgotPasswordPage() {
  return <AuthLayout eyebrow="Account help" title="Reset your password." description="Enter the email address or phone number on your account. We’ll show the same response either way." showPhoto={false}>
    <ForgotPasswordForm />
    <a className="auth-switch info-back" href="mailto:?subject=CommunityLink%20account%20question">Contact CommunityLink</a>
  </AuthLayout>
}

export function PasswordResetPage() {
  return <AuthLayout eyebrow="Account security" title="Choose a new password." description="Use the single-use reset token from your CommunityLink message." showPhoto={false}>
    <PasswordResetForm />
    <Link className="auth-switch info-back" to="/login"><ArrowLeft size={15} /> Back to login</Link>
  </AuthLayout>
}

export function ContactVerificationPage() {
  return <AuthLayout eyebrow="Account security" title="Verify your contact." description="Confirm the email address or phone number associated with your CommunityLink account." showPhoto={false}>
    <ContactVerificationForm />
    <Link className="auth-switch info-back" to="/login"><ArrowLeft size={15} /> Back to login</Link>
  </AuthLayout>
}

export function NotFoundPage() {
  return <AuthLayout eyebrow="Page not found" title="We couldn’t find that page." description="The link may have changed, or this page may not be available yet." showPhoto={false}>
    <Link className="button button-primary info-primary-action" to="/">Return home <ArrowRight size={18} /></Link>
  </AuthLayout>
}
