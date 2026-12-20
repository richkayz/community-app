import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ApiError } from '../../lib/api/client'
import { authApi, type MemberSession, type RegistrationInput } from './auth.api'
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth.context'

async function readCurrentMember(): Promise<MemberSession> {
  const result = await authApi.currentMember()
  return result.member
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('checking')
  const [member, setMember] = useState<MemberSession | null>(null)
  const [error, setError] = useState<string | null>(null)

  const checkSession = useCallback(async () => {
    setStatus('checking')
    setError(null)
    try {
      const currentMember = await readCurrentMember()
      setMember(currentMember)
      setStatus('authenticated')
    } catch (cause) {
      setMember(null)
      if (cause instanceof ApiError && cause.status === 401) {
        setStatus('anonymous')
      } else {
        setStatus('error')
        setError(cause instanceof Error ? cause.message : 'Unable to check your CommunityLink session.')
      }
    }
  }, [])

  useEffect(() => {
    let mounted = true
    void readCurrentMember()
      .then((currentMember) => {
        if (!mounted) return
        setMember(currentMember)
        setStatus('authenticated')
      })
      .catch((cause: unknown) => {
        if (!mounted) return
        setMember(null)
        if (cause instanceof ApiError && cause.status === 401) {
          setStatus('anonymous')
        } else {
          setStatus('error')
          setError(cause instanceof Error ? cause.message : 'Unable to check your CommunityLink session.')
        }
      })
    return () => {
      mounted = false
    }
  }, [])

  const login = useCallback(async (identifier: string, password: string) => {
    const result = await authApi.login(identifier, password)
    setMember(result.member)
    setStatus('authenticated')
    setError(null)
    return result.member
  }, [])

  const register = useCallback((input: RegistrationInput) => authApi.register(input), [])

  const logout = useCallback(async () => {
    await authApi.logout()
    setMember(null)
    setStatus('anonymous')
    setError(null)
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    status,
    member,
    error,
    login,
    register,
    logout,
    checkSession,
  }), [status, member, error, login, register, logout, checkSession])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
