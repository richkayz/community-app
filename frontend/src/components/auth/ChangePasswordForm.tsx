import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { KeyRound } from 'lucide-react'
import { authApi } from '../../features/auth/auth.api'

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  password: z.string().min(12, 'Use at least 12 characters.').max(128, 'Use no more than 128 characters.'),
  confirmPassword: z.string(),
}).refine((value) => value.password === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    const result = passwordChangeSchema.safeParse({ currentPassword, password, confirmPassword })
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Check the password fields.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const response = await authApi.changePassword(result.data.currentPassword, result.data.password)
      setNotice(response.message)
      setCurrentPassword('')
      setPassword('')
      setConfirmPassword('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to change your password. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return <form className="login-form change-password-form" onSubmit={submit} noValidate>
    <label className="auth-field"><span>Current password</span><div className={`auth-input-wrap${error ? ' has-error' : ''}`}><KeyRound aria-hidden="true" /><input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></div></label>
    <label className="auth-field"><span>New password</span><div className={`auth-input-wrap${error ? ' has-error' : ''}`}><KeyRound aria-hidden="true" /><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div><small className="auth-field-hint">At least 12 characters.</small></label>
    <label className="auth-field"><span>Confirm new password</span><div className={`auth-input-wrap${error ? ' has-error' : ''}`}><KeyRound aria-hidden="true" /><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div></label>
    {error && <p className="auth-notice auth-notice-error" role="alert">{error}</p>}
    {notice && <p className="auth-notice" role="status">{notice}</p>}
    <button className="button button-primary login-submit" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? 'Updating password…' : 'Change password'}</button>
    <p className="login-footnote">Changing your password signs out other active sessions.</p>
  </form>
}
