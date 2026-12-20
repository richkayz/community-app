import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { Eye, EyeOff, LockKeyhole, Mail, Smartphone, UserRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../features/auth/useAuth'

const registrationSchema = z.object({
  displayName: z.string().trim().min(2, 'Enter at least two characters.').max(120),
  email: z.string().trim().toLowerCase().refine((value) => value === '' || z.email().safeParse(value).success, 'Enter a valid email address.'),
  phone: z.string().trim().transform((value) => value.replace(/[\s()-]/g, '')).refine((value) => value === '' || /^\+[1-9]\d{7,14}$/.test(value), 'Use an international number such as +256….'),
  password: z.string().min(12, 'Use at least 12 characters.').max(128, 'Use no more than 128 characters.'),
  confirmPassword: z.string(),
}).refine((value) => Boolean(value.email || value.phone), {
  path: ['email'],
  message: 'Add an email address or a phone number.',
}).refine((value) => value.password === value.confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

type RegistrationValues = z.infer<typeof registrationSchema>

export function RegistrationForm() {
  const [values, setValues] = useState<RegistrationValues>({ displayName: '', email: '', phone: '', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState<Partial<Record<keyof RegistrationValues, string>>>({})
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [notice, setNotice] = useState('')
  const [isError, setIsError] = useState(false)
  const { register } = useAuth()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNotice('')
    const result = registrationSchema.safeParse(values)
    if (!result.success) {
      setErrors(Object.fromEntries(result.error.issues.map((issue) => [issue.path[0], issue.message])))
      return
    }

    setErrors({})
    setSubmitting(true)
    setIsError(false)
    try {
      const { verification } = await register({
        displayName: result.data.displayName,
        ...(result.data.email ? { email: result.data.email } : {}),
        ...(result.data.phone ? { phone: result.data.phone } : {}),
        password: result.data.password,
      })
      setNotice(verification.delivery === 'sent'
        ? `Your account was created. A ${verification.channel} verification message was sent.`
        : verification.delivery === 'not_configured'
          ? `Your account was created, but ${verification.channel} delivery is not configured. No verification message was sent.`
          : `Your account was created, but verification delivery could not be confirmed. You can request another message after checking your contact details.`)
      setValues({ displayName: '', email: '', phone: '', password: '', confirmPassword: '' })
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Unable to create your account right now. Please try again.')
      setIsError(true)
    } finally {
      setSubmitting(false)
    }
  }

  return <form className="login-form" onSubmit={submit} noValidate>
    <label className="auth-field"><span>Full name</span><div className={`auth-input-wrap${errors.displayName ? ' has-error' : ''}`}><UserRound aria-hidden="true" /><input name="displayName" autoComplete="name" value={values.displayName} onChange={(event) => setValues({ ...values, displayName: event.target.value })} aria-invalid={Boolean(errors.displayName)} /></div>{errors.displayName && <small className="field-error">{errors.displayName}</small>}</label>
    <label className="auth-field"><span>Email address <small>(optional if you add a phone)</small></span><div className={`auth-input-wrap${errors.email ? ' has-error' : ''}`}><Mail aria-hidden="true" /><input type="email" name="email" autoComplete="email" value={values.email} onChange={(event) => setValues({ ...values, email: event.target.value })} aria-invalid={Boolean(errors.email)} /></div>{errors.email && <small className="field-error">{errors.email}</small>}</label>
    <label className="auth-field"><span>Phone number <small>(optional if you add an email)</small></span><div className={`auth-input-wrap${errors.phone ? ' has-error' : ''}`}><Smartphone aria-hidden="true" /><input type="tel" name="phone" autoComplete="tel" placeholder="+256 7…" value={values.phone} onChange={(event) => setValues({ ...values, phone: event.target.value })} aria-invalid={Boolean(errors.phone)} /></div>{errors.phone && <small className="field-error">{errors.phone}</small>}</label>
    <label className="auth-field"><span>Password</span><div className={`auth-input-wrap${errors.password ? ' has-error' : ''}`}><LockKeyhole aria-hidden="true" /><input name="new-password" autoComplete="new-password" type={showPassword ? 'text' : 'password'} value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })} aria-invalid={Boolean(errors.password)} /><button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff /> : <Eye />}</button></div>{errors.password && <small className="field-error">{errors.password}</small>}<small className="auth-field-hint">At least 12 characters.</small></label>
    <label className="auth-field"><span>Confirm password</span><div className={`auth-input-wrap${errors.confirmPassword ? ' has-error' : ''}`}><LockKeyhole aria-hidden="true" /><input name="confirm-password" autoComplete="new-password" type="password" value={values.confirmPassword} onChange={(event) => setValues({ ...values, confirmPassword: event.target.value })} aria-invalid={Boolean(errors.confirmPassword)} /></div>{errors.confirmPassword && <small className="field-error">{errors.confirmPassword}</small>}</label>
    {notice && <p className={`auth-notice${isError ? ' auth-notice-error' : ''}`} role={isError ? 'alert' : 'status'}>{notice}</p>}
    <button className="button button-primary login-submit" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? 'Creating account…' : 'Create account'}</button>
    <p className="login-footnote">Creating an account does not join a community. Membership applications are separate.</p>
    <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
  </form>
}
