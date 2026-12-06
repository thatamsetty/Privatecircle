const encoder = new TextEncoder()
const decoder = new TextDecoder()
const base64 = bytes => btoa(Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join(''))
const bytes = encoded => Uint8Array.from(atob(encoded), char => char.charCodeAt(0))

export async function deriveKey(secret, a, b) {
  if (!globalThis.crypto?.subtle) throw new Error('Secret Keys require HTTPS or localhost.')
  const label = `private-chat-v1:${Math.min(a, b)}:${Math.max(a, b)}`
  const salt = (await crypto.subtle.digest('SHA-256', encoder.encode(label))).slice(0, 16)
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function encrypt(key, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key,
    encoder.encode(JSON.stringify({ ...payload, v: 1 })))
  return { ciphertext: base64(ciphertext), iv: base64(iv) }
}

export async function decrypt(key, message) {
  if (!key) return { ok: false, reason: 'MISSING_KEY' }
  try {
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(message.iv) }, key, bytes(message.ciphertext))
    const payload = JSON.parse(decoder.decode(data))
    if (payload?.v !== 1) return { ok: false, reason: 'INVALID_PAYLOAD' }
    if (payload.type === 'text' && typeof payload.text === 'string') return { ok: true, payload }
    const url = new URL(payload.media?.url)
    if (['photo', 'document', 'voice'].includes(payload.type) && url.protocol === 'https:' && url.hostname === 'res.cloudinary.com') {
      return { ok: true, payload }
    }
    return { ok: false, reason: 'INVALID_PAYLOAD' }
  } catch (error) {
    return { ok: false, reason: error.name === 'OperationError' ? 'WRONG_KEY' : 'INVALID_PAYLOAD' }
  }
}
