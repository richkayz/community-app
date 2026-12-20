import { useState, type FormEvent } from 'react'
import { z } from 'zod'
import { Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../features/auth/useAuth'

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your email address or phone number.').refine((value) => {
    const email = z.email().safeParse(value).success
    const digits = value.replace(/\D/g, '')
    const phone = /^\+?[\d\s()-]+$/.test(value) && digits.length >= 7 && digits.length <= 15
    return email || phone
  }, 'Enter a valid email address or phone number.'),
  password: z.string().min(1, 'Enter your password.'),
})

type LoginValues = z.infer<typeof loginSchema>

export function LoginForm() {
  const [values, setValues] = useState<LoginValues>({ identifier: '', password: '' })
  const [errors, setErrors] = useState<Partial<Record<keyof LoginValues, string>>>({})
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    const result = loginSchema.safeParse(values)
    if (!result.success) {
      setErrors({
        identifier: result.error.issues.find((issue) => issue.path[0] === 'identifier')?.message,
        password: result.error.issues.find((issue) => issue.path[0] === 'password')?.message,
      })
      return
    }

    setErrors({})
    setSubmitting(true)
    try {
      await login(result.data.identifier, result.data.password)
      const state = location.state as { from?: string } | null
      const destination = state?.from?.startsWith('/member/') ? state.from : '/member/home'
      navigate(destination, { replace: true })
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to sign in right now. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return <form className="login-form" onSubmit={submit} noValidate>
    <label className="auth-field"><span>Email address or phone number</span><div className={`auth-input-wrap${errors.identifier ? ' has-error' : ''}`}><Mail aria-hidden="true" /><input autoComplete="username" inputMode="email" name="identifier" placeholder="you@example.com or +256…" value={values.identifier} aria-invalid={Boolean(errors.identifier)} aria-describedby={errors.identifier ? 'identifier-error' : undefined} onChange={(event) => setValues({ ...values, identifier: event.target.value })} />
    </div>{errors.identifier && <small className="field-error" id="identifier-error">{errors.identifier}</small>}</label>
    <label className="auth-field"><span>Password</span><div className={`auth-input-wrap${errors.password ? ' has-error' : ''}`}><LockKeyhole aria-hidden="true" /><input autoComplete="current-password" name="password" placeholder="Enter your password" type={showPassword ? 'text' : 'password'} value={values.password} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'password-error' : undefined} onChange={(event) => setValues({ ...values, password: event.target.value })} /><button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff /> : <Eye />}</button></div>{errors.password && <small className="field-error" id="password-error">{errors.password}</small>}</label>
    <div className="login-options"><span className="secure-session-note"><ShieldCheck aria-hidden="true" /> Secure session</span><Link to="/forgot-password">Forgot password?</Link></div>
    {message && <p className="auth-notice auth-notice-error" role="alert">{message}</p>}
    <button className="button button-primary login-submit" type="submit" disabled={submitting} aria-busy={submitting}>{submitting ? 'Signing in…' : 'Log In'}</button>
    <p className="login-footnote">Your password is sent securely and never stored in this browser.</p>
  </form>
}
