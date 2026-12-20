import { createContext } from 'react'
import type { MemberSession, RegistrationInput, RegistrationResult } from './auth.api'

export type AuthStatus = 'checking' | 'authenticated' | 'anonymous' | 'error'

export interface AuthContextValue {
  status: AuthStatus
  member: MemberSession | null
  error: string | null
  login: (identifier: string, password: string) => Promise<MemberSession>
  register: (input: RegistrationInput) => Promise<RegistrationResult>
  logout: () => Promise<void>
  checkSession: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
