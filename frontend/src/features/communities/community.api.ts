import { apiRequest } from '../../lib/api/client'

export interface CommunityCategory { id: string; name: string }
export interface CommunityRecord {
  id: string; name: string; slug: string; description: string; location: string | null; coverImageKey: string | null
  visibility: 'PUBLIC' | 'PRIVATE' | 'INVITE_ONLY'; directoryVisibility: 'PUBLIC' | 'MEMBERS_ONLY' | 'ADMINS_ONLY'
  requiresApproval: boolean; category: CommunityCategory; membership?: { status: string; role: string } | null
  application?: { id: string; status: string } | null; invited?: boolean; canManage?: boolean; directoryOptIn?: boolean
}
export interface CommunityMembership { id: string; community: CommunityRecord; role: { name: string }; status: string; joinedAt: string }
export interface MembershipApplication { id: string; status: string; createdAt: string; community: CommunityRecord }
export interface CommunityInvitation { id: string; community: CommunityRecord; expiresAt: string; inviter?: { profile?: { displayName?: string | null } | null } }
export interface MyCommunities { memberships: CommunityMembership[]; applications: MembershipApplication[]; invitations: CommunityInvitation[] }
export interface CommunityInput {
  name: string; description: string; categoryId: string; location?: string | null; coverImageKey?: string | null
  visibility: CommunityRecord['visibility']; directoryVisibility: CommunityRecord['directoryVisibility']; requiresApproval: boolean
}
export interface ManagedMember { user: { id: string; profile: { displayName: string | null } | null }; role: { name: string } | null; status: string }
export interface CommunityAnnouncement { id: string; title: string; body: string; createdAt: string; author?: { profile?: { displayName?: string | null } | null } }

export const communityApi = {
  categories: () => apiRequest<CommunityCategory[]>('/api/communities/categories'),
  discover: (filters: { search?: string; categoryId?: string; location?: string }) => {
    const query = new URLSearchParams()
    Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value) })
    return apiRequest<CommunityRecord[]>(`/api/communities${query.size ? `?${query}` : ''}`)
  },
  mine: () => apiRequest<MyCommunities>('/api/communities/mine'),
  get: (id: string) => apiRequest<CommunityRecord>(`/api/communities/${id}`),
  create: (input: CommunityInput) => apiRequest<CommunityRecord>('/api/communities', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: Partial<CommunityInput>) => apiRequest<CommunityRecord>(`/api/communities/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  archive: (id: string) => apiRequest(`/api/communities/${id}/archive`, { method: 'POST' }),
  apply: (id: string, message: string) => apiRequest(`/api/communities/${id}/applications`, { method: 'POST', body: JSON.stringify({ message }) }),
  withdraw: (id: string) => apiRequest(`/api/communities/applications/${id}`, { method: 'DELETE' }),
  respond: (id: string, decision: 'ACCEPTED' | 'DECLINED') => apiRequest(`/api/communities/invitations/${id}/respond`, { method: 'POST', body: JSON.stringify({ decision }) }),
  leave: (id: string) => apiRequest(`/api/communities/${id}/leave`, { method: 'POST' }),
  applications: (id: string) => apiRequest<Array<{ id: string; applicant: { profile: { displayName: string | null } | null }; createdAt: string }>>(`/api/communities/${id}/applications`),
  review: (id: string, applicationId: string, decision: 'APPROVED' | 'REJECTED') => apiRequest(`/api/communities/${id}/applications/${applicationId}`, { method: 'PATCH', body: JSON.stringify({ decision }) }),
  invite: (id: string, email: string) => apiRequest(`/api/communities/${id}/invitations`, { method: 'POST', body: JSON.stringify({ email }) }),
  transferOwnership: (id: string, userId: string) => apiRequest(`/api/communities/${id}/ownership/transfer`, { method: 'POST', body: JSON.stringify({ userId }) }),
  members: (id: string) => apiRequest<ManagedMember[]>(`/api/communities/${id}/members`),
  manageMember: (id: string, userId: string, action: string, role?: string) => apiRequest(`/api/communities/${id}/members/${userId}`, { method: 'PATCH', body: JSON.stringify({ action, ...(role ? { role } : {}) }) }),
  directory: (id: string) => apiRequest<Array<{ user: { id: string; profile: { displayName: string | null; bio: string | null; location: string | null; avatarKey: string | null } | null }; role: { name: string } | null }>>(`/api/communities/${id}/directory`),
  setDirectoryVisible: (visible: boolean) => apiRequest('/api/communities/me/directory-preference', { method: 'PATCH', body: JSON.stringify({ visible }) }),
  announcements: (id: string) => apiRequest<CommunityAnnouncement[]>(`/api/communities/${id}/announcements`),
  createAnnouncement: (id: string, title: string, body: string) => apiRequest(`/api/communities/${id}/announcements`, { method: 'POST', body: JSON.stringify({ title, body }) }),
  updateAnnouncement: (id: string, announcementId: string, archive: boolean) => apiRequest(`/api/communities/${id}/announcements/${announcementId}`, { method: 'PATCH', body: JSON.stringify({ archive }) }),
}
