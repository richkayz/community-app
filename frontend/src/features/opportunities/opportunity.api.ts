import { apiRequest } from '../../lib/api/client'

export interface OpportunityCategory { id: string; key: string; label: string; type: string }
export interface OpportunityRecord {
  id: string; title: string; description: string; type: string; organisationName: string; location: string | null
  category: OpportunityCategory; workArrangement: 'REMOTE' | 'HYBRID' | 'ON_SITE'; qualifications: string | null
  skills: string | null; experienceLevel: 'ANY' | 'ENTRY' | 'MID' | 'SENIOR' | 'EXECUTIVE'; compensation: string | null
  applicationInstructions: string | null; applicationMethod: 'INTERNAL' | 'EXTERNAL'; applicationUrl: string | null
  contactEmail?: string | null; contactVisibility: 'PRIVATE' | 'APPLICANTS_ONLY' | 'PUBLIC'; closesAt: string | null
  status: 'DRAFT' | 'OPEN' | 'PAUSED' | 'CLOSED' | 'ARCHIVED'; approvalStatus: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED'
  organisationVerification: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED'; moderationNote?: string | null
  isSaved?: boolean; application?: { id: string; status: string } | null
}
export interface OpportunityInput {
  title: string; categoryId: string; description: string; organisationName: string; location: string | null
  workArrangement: 'REMOTE' | 'HYBRID' | 'ON_SITE'; qualifications: string | null; skills: string | null
  experienceLevel: 'ANY' | 'ENTRY' | 'MID' | 'SENIOR' | 'EXECUTIVE'; compensation: string | null
  applicationInstructions: string | null; applicationMethod: 'INTERNAL' | 'EXTERNAL'; applicationUrl: string | null
  closesAt: string | null; contactEmail: string | null; contactVisibility: 'PRIVATE' | 'APPLICANTS_ONLY' | 'PUBLIC'; communityId: string | null
}
export interface OpportunityApplicationRecord {
  id: string; status: string; message: string | null; decisionNote: string | null; submittedAt: string
  opportunity: OpportunityRecord; applicant?: { id: string; profile: { displayName: string | null } | null }
}
export interface PageResult<T> { items: T[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } }

export const opportunityApi = {
  categories: () => apiRequest<OpportunityCategory[]>('/api/opportunities/categories'),
  discover: (query: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams()
    Object.entries(query).forEach(([key, value]) => { if (value !== undefined && value !== '') params.set(key, String(value)) })
    return apiRequest<PageResult<OpportunityRecord>>(`/api/opportunities${params.size ? `?${params}` : ''}`)
  },
  get: (id: string) => apiRequest<OpportunityRecord>(`/api/opportunities/${id}`),
  save: (id: string, saved: boolean) => apiRequest(`/api/opportunities/${id}/save`, { method: saved ? 'POST' : 'DELETE' }),
  saved: (page = 1) => apiRequest<PageResult<OpportunityRecord>>(`/api/opportunities/saved?page=${page}`),
  create: (input: OpportunityInput) => apiRequest<OpportunityRecord>('/api/opportunities', { method: 'POST', body: JSON.stringify(input) }),
  update: (id: string, input: Partial<OpportunityInput>) => apiRequest<OpportunityRecord>(`/api/opportunities/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  publish: (id: string) => apiRequest(`/api/opportunities/${id}/publish`, { method: 'POST' }),
  close: (id: string) => apiRequest(`/api/opportunities/${id}/close`, { method: 'POST' }),
  archive: (id: string) => apiRequest(`/api/opportunities/${id}/archive`, { method: 'POST' }),
  apply: (id: string, message: string) => apiRequest(`/api/opportunities/${id}/applications`, { method: 'POST', body: JSON.stringify({ message }) }),
  withdraw: (id: string) => apiRequest(`/api/opportunities/applications/${id}`, { method: 'DELETE' }),
  myApplications: () => apiRequest<OpportunityApplicationRecord[]>('/api/opportunities/applications/mine'),
  mine: () => apiRequest<Array<OpportunityRecord & { _count: { applications: number } }>>('/api/opportunities/mine'),
  applications: (id: string) => apiRequest<OpportunityApplicationRecord[]>(`/api/opportunities/${id}/applications`),
  reviewApplication: (id: string, applicationId: string, status: string, note?: string) => apiRequest(`/api/opportunities/${id}/applications/${applicationId}`, { method: 'PATCH', body: JSON.stringify({ status, ...(note ? { note } : {}) }) }),
  report: (id: string, category: string, details: string) => apiRequest(`/api/opportunities/${id}/report`, { method: 'POST', body: JSON.stringify({ category, details }) }),
  pendingModeration: () => apiRequest<OpportunityRecord[]>('/api/opportunities/moderation/pending'),
  moderate: (id: string, decision: 'APPROVED' | 'REJECTED', note: string) => apiRequest(`/api/opportunities/${id}/moderation`, { method: 'PATCH', body: JSON.stringify({ decision, note }) }),
  verifyOrganisation: (id: string, status: 'VERIFIED' | 'REJECTED' | 'PENDING') => apiRequest(`/api/opportunities/${id}/organisation-verification`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  reports: () => apiRequest<Array<{ id: string; targetId: string; category: string; details: string; createdAt: string }>>('/api/opportunities/moderation/reports'),
  reviewReport: (id: string, decision: 'APPROVED' | 'DECLINED' | 'NEEDS_INFORMATION') => apiRequest(`/api/opportunities/moderation/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ decision }) }),
  documentUploadStatus: () => apiRequest<{ available: boolean; reason: string }>('/api/opportunities/document-upload/status'),
}
