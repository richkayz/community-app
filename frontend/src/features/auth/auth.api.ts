import { apiRequest } from '../../lib/api/client'

export interface MemberSession {
  id: string
  displayName: string
  email: string | null
  phone: string | null
  status: 'PENDING' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED'
  emailVerified: boolean
  phoneVerified: boolean
  createdAt: string
}

export interface RegistrationInput {
  displayName: string
  email?: string
  phone?: string
  password: string
}

export interface RegistrationResult {
  member: MemberSession
  verification: {
    channel: 'email' | 'phone'
    delivery: 'sent' | 'not_configured' | 'failed'
  }
}

interface MemberEnvelope {
  member: MemberSession
}

export const authApi = {
  register(input: RegistrationInput) {
    return apiRequest<RegistrationResult>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    }, false)
  },

  login(identifier: string, password: string) {
    return apiRequest<MemberEnvelope>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }, false)
  },

  currentMember() {
    return apiRequest<MemberEnvelope>('/api/auth/me')
  },

  logout() {
    return apiRequest<void>('/api/auth/logout', { method: 'POST' }, false)
  },

  forgotPassword(identifier: string) {
    return apiRequest<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }, false)
  },

  resetPassword(token: string, password: string) {
    return apiRequest<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, password }),
    }, false)
  },

  verifyContact(channel: 'email' | 'phone', token: string) {
    return apiRequest<{ message: string }>(`/api/auth/verify/${channel}`, {
      method: 'POST',
      body: JSON.stringify({ token }),
    }, false)
  },

  requestContactVerification(channel: 'email' | 'phone') {
    return apiRequest<{ status: 'sent' | 'not_configured' | 'failed' }>(
      `/api/auth/verification/${channel}/request`,
      { method: 'POST' },
    )
  },

  changePassword(currentPassword: string, password: string) {
    return apiRequest<{ message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, password }),
    })
  },
}
