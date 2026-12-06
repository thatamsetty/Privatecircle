const origin = (import.meta.env.VITE_API_ORIGIN || window.location.origin).replace(/\/$/, '')

export async function api(path, { token, body, signal, method = body ? 'POST' : 'GET' } = {}) {
  const multipart = body instanceof FormData
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body && !multipart) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${origin}/api${path}`, {
    method, headers, signal, body: multipart || !body ? body : JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const details = result.detail
    const error = new Error(Array.isArray(details)
      ? details.map(({ field, message }) => `${field.replaceAll('_', ' ')} · ${message}`).join('. ')
      : details || 'The server could not complete your request.')
    error.status = response.status
    throw error
  }
  return result
}

export function socketUrl(token) {
  const url = new URL('/ws', origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.searchParams.set('token', token)
  return url
}
