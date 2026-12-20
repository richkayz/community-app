import { useEffect, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { KeyRound, Mail, Smartphone } from 'lucide-react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { authApi } from '../../features/auth/auth.api'

const identifierSchema = z.string().trim().min(1, 'Enter your email address or phone number.').refine((value) => {
  const email = z.email().safeParse(value).success
  const digits = value.replace(/\D/g, '')
  const phone = /^\+?[\d\s()-]+$/.test(value) && digits.length >= 7 && digits.length <= 15
  return email || phone
}, 'Enter a valid email address or phone number.')

const passwordSchema = z.string().min(12, 'Use at least 12 characters.').max(128, 'Use no more than 128 characters.')

export function ForgotPasswordForm() {
  const [identifier, setIdentifier] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    const result = identifierSchema.safeParse(identifier)
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Enter valid account details.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const response = await authApi.forgotPassword(result.data)
      setNotice(response.message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to submit your request. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return <form className="login-form" onSubmit={submit} noValidate>
    <label className="auth-field"><span>Email address or phone number</span><div className={`auth-input-wrap${error ? ' has-error' : ''}`}><Mail aria-hidden="true" /><input value={identifier} onChange={(event) => setIdentifier(event.target.value)} autoComplete="username" aria-invalid={Boolean(error)} /></div>{error && <small className="field-error">{error}</small>}</label>
    {notice && <p className="auth-notice" role="status">{notice}</p>}
    <button className="button button-primary login-submit" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? 'Submitting…' : 'Request password reset'}</button>
    <p className="login-footnote">The same message is shown whether or not an account matches. Email or SMS delivery may not be configured yet.</p>
    <Link className="auth-switch info-back" to="/login">Back to login</Link>
  </form>
}

export function PasswordResetForm() {
  const location = useLocation()
  const [token] = useState(() => new URLSearchParams(location.search).get('token') ?? '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return
    const cleanUrl = new URL(window.location.href)
    cleanUrl.searchParams.delete('token')
    window.history.replaceState(window.history.state, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`)
  }, [token])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    const result = passwordSchema.safeParse(password)
    if (!token) {
      setError('This link does not contain a password reset token.')
      return
    }
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Enter a valid password.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const response = await authApi.resetPassword(token, password)
      setNotice(response.message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to reset the password. Request a new link.')
    } finally {
      setSubmitting(false)
    }
  }

  return <form className="login-form" onSubmit={submit} noValidate>
    {token ? <>
      <label className="auth-field"><span>New password</span><div className={`auth-input-wrap${error ? ' has-error' : ''}`}><KeyRound aria-hidden="true" /><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} aria-invalid={Boolean(error)} /></div></label>
      <label className="auth-field"><span>Confirm new password</span><div className={`auth-input-wrap${error ? ' has-error' : ''}`}><KeyRound aria-hidden="true" /><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} aria-invalid={Boolean(error)} /></div></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      {notice && <p className="auth-notice" role="status">{notice}</p>}
      <button className="button button-primary login-submit" type="submit" disabled={submitting || Boolean(notice)} aria-busy={submitting}>{submitting ? 'Updating password…' : notice ? 'Password updated' : 'Update password'}</button>
    </> : <>
      <p className="auth-notice auth-notice-error" role="alert">This page needs the reset token from your password reset link.</p>
      <Link className="button button-primary info-primary-action" to="/forgot-password">Request a new link</Link>
    </>}
    {notice && <Link className="auth-switch info-back" to="/login">Continue to login</Link>}
  </form>
}

export function ContactVerificationForm() {
  const { channel } = useParams()
  const location = useLocation()
  const supportedChannel = channel === 'email' || channel === 'phone' ? channel : null
  const [token] = useState(() => new URLSearchParams(location.search).get('token') ?? '')
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return
    const cleanUrl = new URL(window.location.href)
    cleanUrl.searchParams.delete('token')
    window.history.replaceState(window.history.state, '', `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`)
  }, [token])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!supportedChannel) {
      setError('This verification method is not supported.')
      return
    }
    if (!token) {
      setError('This link does not contain a verification token.')
      return
    }
    setSubmitting(true)
    try {
      const result = await authApi.verifyContact(supportedChannel, token)
      setNotice(result.message)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to verify this contact. Request a new link.')
    } finally {
      setSubmitting(false)
    }
  }

  const Icon = supportedChannel === 'phone' ? Smartphone : Mail
  return <form className="login-form" onSubmit={submit} noValidate>
    <div className="info-callout"><Icon /><div><strong>{supportedChannel === 'phone' ? 'Phone verification' : 'Email verification'}</strong><p>Verification completes only after the API accepts the single-use token.</p></div></div>
    {error && <p className="auth-notice auth-notice-error" role="alert">{error}</p>}
    {notice && <p className="auth-notice" role="status">{notice}</p>}
    {token && !notice && <button className="button button-primary login-submit" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? 'Verifying…' : `Verify ${supportedChannel ?? 'contact'}`}</button>}
    {!token && <p className="auth-notice auth-notice-error" role="alert">This page needs the verification token from your message. If delivery is not configured, request verification again after a provider is connected.</p>}
    {notice && <Link className="auth-switch info-back" to="/login">Continue to login</Link>}
  </form>
}
