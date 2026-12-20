import { Link } from 'react-router-dom'
import { LoginForm } from '../../components/auth/LoginForm'
import { AuthLayout } from '../../layouts/AuthLayout'

export function LoginPage() {
  return <AuthLayout>
    <LoginForm />
    <p className="auth-switch">New to CommunityLink? <Link to="/join">Explore membership</Link></p>
  </AuthLayout>
}
