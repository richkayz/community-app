import type { ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import HomePage from '../App'
import { AuthProvider } from '../features/auth/AuthProvider'
import { useAuth } from '../features/auth/useAuth'
import { AuthLayout } from '../layouts/AuthLayout'
import { MemberLayout } from '../layouts/MemberLayout'
import { AccountProfilePage } from '../pages/member/AccountProfilePage'
import { ChangePasswordPage } from '../pages/member/ChangePasswordPage'
import { DashboardPage } from '../pages/member/DashboardPage'
import { MemberUtilityPage } from '../pages/member/MemberUtilityPage'
import { ContactVerificationPage, ForgotPasswordPage, MembershipInfoPage, NotFoundPage, PasswordResetPage } from '../pages/public/PublicInfoPage'
import { LoginPage } from '../pages/public/LoginPage'
import { CommunityCreatePage, CommunityDetailPage, CommunityDirectoryPage, CommunityDiscoveryPage, CommunityManagePage, MyCommunitiesPage } from '../pages/member/communities/CommunityPages'
import { MyOpportunityApplicationsPage, OpportunityApplicationPage, OpportunityDetailPage, OpportunityManagementPage, OpportunityPublishPage, OpportunitiesLandingPage, SavedOpportunitiesPage } from '../pages/opportunities/OpportunityPages'
import { PlatformAdminPage } from '../pages/admin/PlatformAdminPage'

function SessionCheckingPage() {
  return <AuthLayout eyebrow="Secure session" title="Checking your session…" description="We’re restoring your CommunityLink account before showing member pages." showPhoto={false}>
    <p className="auth-notice" role="status">Please wait while we check your secure session.</p>
  </AuthLayout>
}

function ProtectedMemberLayout() {
  const { status, error, checkSession } = useAuth()
  const location = useLocation()
  if (status === 'checking') return <SessionCheckingPage />
  if (status === 'error') {
    return <AuthLayout eyebrow="Session unavailable" title="We couldn’t check your session." description={error ?? 'Please try again.'} showPhoto={false}>
      <button className="button button-primary info-primary-action" type="button" onClick={() => void checkSession()}>Try again</button>
      <Link className="auth-switch info-back" to="/">Return to the homepage</Link>
    </AuthLayout>
  }
  if (status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  }
  return <MemberLayout />
}

function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'checking') return <SessionCheckingPage />
  if (status === 'authenticated') {
    const state = location.state as { from?: string } | null
    const destination = state?.from?.startsWith('/member/') ? state.from : '/member/home'
    return <Navigate to={destination} replace />
  }
  return children
}

function UtilityRoute() {
  const { section } = useParams()
  return <MemberUtilityPage page={section ?? 'communities'} />
}

export function AppRouter() {
  return <BrowserRouter><AuthProvider><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/login" element={<PublicOnlyRoute><LoginPage /></PublicOnlyRoute>} />
    <Route path="/admin/*" element={<PlatformAdminPage />} />
    <Route path="/communities" element={<CommunityDiscoveryPage />} />
    <Route path="/communities/:communityId" element={<CommunityDetailPage />} />
    <Route path="/opportunities" element={<OpportunitiesLandingPage />} />
    <Route path="/opportunities/:opportunityId" element={<OpportunityDetailPage />} />
    <Route path="/join" element={<MembershipInfoPage />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password" element={<PasswordResetPage />} />
    <Route path="/verify/:channel" element={<ContactVerificationPage />} />
    <Route path="/member" element={<ProtectedMemberLayout />}>
      <Route index element={<Navigate to="home" replace />} />
      <Route path="home" element={<DashboardPage />} />
      <Route path="profile" element={<AccountProfilePage />} />
      <Route path="settings" element={<ChangePasswordPage />} />
      <Route path="create" element={<MemberUtilityPage page="create" />} />
      <Route path="communities" element={<CommunityDiscoveryPage />} />
      <Route path="communities/new" element={<CommunityCreatePage />} />
      <Route path="communities/mine" element={<MyCommunitiesPage />} />
      <Route path="communities/:communityId" element={<CommunityDetailPage />} />
      <Route path="communities/:communityId/manage" element={<CommunityManagePage />} />
      <Route path="communities/:communityId/directory" element={<CommunityDirectoryPage />} />
      <Route path="opportunities" element={<OpportunitiesLandingPage />} />
      <Route path="opportunities/new" element={<OpportunityPublishPage />} />
      <Route path="opportunities/saved" element={<SavedOpportunitiesPage />} />
      <Route path="opportunities/manage" element={<OpportunityManagementPage />} />
      <Route path="opportunities/:opportunityId/edit" element={<OpportunityPublishPage />} />
      <Route path="opportunities/:opportunityId/apply" element={<OpportunityApplicationPage />} />
      <Route path="applications" element={<MyOpportunityApplicationsPage />} />
      <Route path=":section" element={<UtilityRoute />} />
    </Route>
    <Route path="*" element={<NotFoundPage />} />
  </Routes></AuthProvider></BrowserRouter>
}
