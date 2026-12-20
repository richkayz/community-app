import { z } from 'zod'

const baseUrlSchema = z.url()
const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000'
const parsedBaseUrl = baseUrlSchema.safeParse(configuredBaseUrl)

if (!parsedBaseUrl.success) {
  throw new Error('VITE_API_BASE_URL must be a valid backend URL.')
}

export const API_BASE_URL = parsedBaseUrl.data.replace(/\/+$/, '')

export interface ApiErrorPayload {
  code: string
  message: string
}

export class ApiError extends Error {
  public readonly status: number
  public readonly code: string

  constructor(message: string, status: number, code: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

interface ApiSuccess<T> {
  data: T
}

interface ApiFailure {
  error: ApiErrorPayload
}

let refreshInFlight: Promise<boolean> | null = null

function canRefresh(path: string): boolean {
  return [
    '/api/auth/me',
    '/api/auth/change-password',
    '/api/auth/verification/email/request',
    '/api/auth/verification/phone/request',
  ].includes(path)
}

async function refreshSessionCookie(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${API_BASE_URL}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null
      })
  }
  return refreshInFlight
}

async function readResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const failure = body as ApiFailure | null
    throw new ApiError(
      failure?.error?.message ?? 'The request could not be completed.',
      response.status,
      failure?.error?.code ?? 'REQUEST_FAILED',
    )
  }

  if (!body || typeof body !== 'object' || !('data' in body)) {
    throw new ApiError('The server returned an unexpected response.', response.status, 'INVALID_RESPONSE')
  }
  return (body as ApiSuccess<T>).data
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  allowRefresh = true,
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')

  const request = async () => {
    try {
      return await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        headers,
        credentials: 'include',
      })
    } catch {
      throw new ApiError('Unable to connect to CommunityLink. Check your connection and try again.', 0, 'NETWORK_ERROR')
    }
  }

  let response = await request()
  if (response.status === 401 && allowRefresh && canRefresh(path)) {
    if (await refreshSessionCookie()) response = await request()
  }
  return readResponse<T>(response)
}
