import { apiRequest } from '../../lib/api/client'

export interface PlatformOverview {
  members: { total: number; active: number; suspended: number }
  communities: { total: number; active: number }
  opportunities: { total: number; open: number }
  pendingReports: number
  pendingVerifications: number
  activity: { id: string; action: string; targetType: string; createdAt: string; actor: { profile: { displayName: string } | null } | null }[]
}

export interface AdminMember {
  id: string
  email: string | null
  status: string
  createdAt: string
  profile: { displayName: string } | null
  platformRoleAssignments: { role: 'SUPER_ADMIN' | 'PLATFORM_ADMIN' }[]
}

const root = '/api/platform-admin'
export const platformAdminApi = {
  overview: () => apiRequest<PlatformOverview>(`${root}/overview`),
  members: (search: string) => apiRequest<AdminMember[]>(`${root}/members?search=${encodeURIComponent(search)}`),
  setMemberStatus: (id: string, status: 'ACTIVE' | 'SUSPENDED' | 'CLOSED') => apiRequest<AdminMember>(`${root}/members/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, reason: `Platform administration: ${status.toLowerCase()}` }) }),
  assignRole: (id: string, role: 'SUPER_ADMIN' | 'PLATFORM_ADMIN') => apiRequest(`${root}/members/${id}/roles`, { method: 'POST', body: JSON.stringify({ role }) }),
  revokeRole: (id: string, role: 'SUPER_ADMIN' | 'PLATFORM_ADMIN') => apiRequest(`${root}/members/${id}/roles/${role}`, { method: 'DELETE' }),
  communities: (search: string) => apiRequest<{ id: string; name: string; status: string; category: { name: string }; memberships: { user: { profile: { displayName: string } | null; email: string | null } }[] }[]>(`${root}/communities?search=${encodeURIComponent(search)}`),
  setCommunityStatus: (id: string, status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') => apiRequest(`${root}/communities/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  opportunities: (search: string) => apiRequest<{ id: string; title: string; organisationName: string; status: string; approvalStatus: string; organisationVerification: string }[]>(`${root}/opportunities?search=${encodeURIComponent(search)}`),
  moderateOpportunity: (id: string, decision: 'APPROVED' | 'REJECTED' | 'PAUSED' | 'CLOSED') => apiRequest(`${root}/opportunities/${id}/moderation`, { method: 'PATCH', body: JSON.stringify({ decision, note: `Platform administration: ${decision.toLowerCase()}` }) }),
  reports: () => apiRequest<{ id: string; targetType: string; category: string; details: string; createdAt: string }[]>(`${root}/reports`),
  reviewReport: (id: string, decision: 'ACTIONED' | 'DISMISSED') => apiRequest(`${root}/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ decision, notes: `Platform administration: ${decision.toLowerCase()}` }) }),
  audit: () => apiRequest<{ id: string; action: string; targetType: string; createdAt: string; actor: { profile: { displayName: string } | null; email: string | null } | null }[]>(`${root}/audit`),
  verifications: () => apiRequest<{ id: string; kind: string; requestedAt: string; user: { profile: { displayName: string } | null; email: string | null } }[]>(`${root}/verifications`),
  reviewVerification: (id: string, decision: 'VERIFIED' | 'REJECTED') => apiRequest(`${root}/verifications/${id}`, { method: 'PATCH', body: JSON.stringify({ decision }) }),
  configuration: () => apiRequest<{ communityCategories: { id: string; name: string; _count: { communities: number } }[]; opportunityCategories: { id: string; label: string; type: string; _count: { opportunities: number } }[]; settings: { key: string; value: unknown }[]; integrations: { smtpConfigured: boolean; database: string } }>(`${root}/configuration`),
  createCommunityCategory: (name: string) => apiRequest(`${root}/configuration/community-categories`, { method: 'POST', body: JSON.stringify({ name }) }),
  createOpportunityCategory: (key: string, label: string, type: string) => apiRequest(`${root}/configuration/opportunity-categories`, { method: 'POST', body: JSON.stringify({ key, label, type }) }),
  updateSetting: (key: string, value: unknown) => apiRequest(`/api/platform-admin/configuration/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value }) }),
}
