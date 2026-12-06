import { createContext, useContext, useEffect, useState } from 'react'
import { api } from '../../shared/api'

const Auth = createContext(null)
const storageKey = 'private-circle-token'

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(storageKey))
  const [user, setUser] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  function signOut() {
    localStorage.removeItem(storageKey)
    setToken(null)
    setUser(null)
    setError('')
  }

  useEffect(() => {
    if (!token || user) return
    const controller = new AbortController()
    api('/auth/me', { token, signal: controller.signal }).then(setUser).catch(error => {
      if (error.name === 'AbortError') return
      if (error.status === 401) signOut()
      else setError(error.message)
    })
    return () => controller.abort()
  }, [token, user, attempt])

  useEffect(() => {
    if (!token) return
    try {
      const encoded = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
      const remaining = JSON.parse(atob(encoded)).exp * 1000 - Date.now()
      const timeout = setTimeout(signOut, Math.max(0, remaining))
      return () => clearTimeout(timeout)
    } catch {
      signOut()
    }
  }, [token])

  async function authenticate(mode, body) {
    const result = await api(`/auth/${mode}`, { body })
    localStorage.setItem(storageKey, result.access_token)
    setUser(result.user)
    setToken(result.access_token)
  }

  return <Auth.Provider value={{
    user, token, error, signOut, authenticate,
    retry: () => { setError(''); setAttempt(value => value + 1) },
  }}>{children}</Auth.Provider>
}

export const useAuth = () => useContext(Auth)
