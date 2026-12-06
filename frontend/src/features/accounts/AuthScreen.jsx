import { useEffect, useState } from 'react'
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { useAuth } from './AuthContext'
import { api } from '../../shared/api'
import Brand from '../../shared/Brand'
import artwork from './assets/circle-glass.webp'

const readInvitationLink = () => new URLSearchParams(location.hash.slice(1)).get('invite') || ''

export default function AuthScreen() {
  const { authenticate } = useAuth()
  const [emailToken, setEmailToken] = useState(readInvitationLink)
  const [mode, setMode] = useState(() => emailToken ? 'signup' : 'login')
  const [invitedEmail, setInvitedEmail] = useState('')
  const [inviteError, setInviteError] = useState('')
  const [invite, setInvite] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const signup = mode === 'signup'

  useEffect(() => {
    function followInvitation() {
      const token = readInvitationLink()
      if (token === emailToken) return
      setEmailToken(token)
      setInvitedEmail('')
      setInviteError('')
      setError('')
      if (token) setMode('signup')
    }
    window.addEventListener('hashchange', followInvitation)
    return () => window.removeEventListener('hashchange', followInvitation)
  }, [emailToken])

  useEffect(() => {
    const abort = new AbortController()
    if (emailToken) {
      api('/auth/invitation', { signal: abort.signal, body: { token: emailToken } })
        .then(data => { if (!abort.signal.aborted) setInvitedEmail(data.email) })
        .catch(error => { if (error.name !== 'AbortError') setInviteError(error.message) })
    } else {
      api('/auth/config', { signal: abort.signal }).then(data => setInvite(data.invite_required))
        .catch(error => { if (error.name !== 'AbortError') setInvite('unavailable') })
    }
    return () => abort.abort()
  }, [attempt, emailToken])

  function removeInvitationLink() {
    window.history.replaceState(null, '', location.pathname + location.search)
    setEmailToken('')
    setInvitedEmail('')
    setInviteError('')
  }

  function select(next) {
    setError('')
    setMode(next)
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget))
      if (signup && emailToken) body.invitation_token = emailToken
      await authenticate(mode, body)
      if (emailToken) removeInvitationLink()
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <main className="auth-layout">
    <section className="auth-content" aria-label="Private Circle account">
      <header className="auth-header"><Brand /></header>
      <div className="auth-form">
        <h1>{signup ? emailToken ? 'Accept your invitation' : 'Join your circle' : 'Welcome back'}</h1>
        <p>{signup ? 'Create an account to start chatting.' : 'Sign in to find your conversations.'}</p>
        <div className="auth-tabs" aria-label="Account action">
          <button type="button" aria-pressed={!signup} onClick={() => select('login')} disabled={busy}>Sign in</button>
          <button type="button" aria-pressed={signup} onClick={() => select('signup')} disabled={busy}>Sign up</button>
        </div>
        <form onSubmit={submit}>
          {signup && <label>Display name<input name="display_name" autoComplete="name" placeholder="Alex Morgan" required maxLength={80} /></label>}
          <label>Email address{signup && emailToken
            ? <input key="invited" name="email" type="email" readOnly value={invitedEmail} placeholder="Checking your invitation…" />
            : <input key="editable" name="email" type="email" autoComplete="username" placeholder="you@example.com" required maxLength={255} />}</label>
          <label>Password<span className="password-field">
            <input name="password" type={visible ? 'text' : 'password'} autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 8 : 1} maxLength={72} placeholder={signup ? 'At least 8 characters' : 'Enter your password'} required />
            <button type="button" className="icon-button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
          </span></label>
          {signup && !emailToken && invite === true && <label>Circle Code<input name="invite_code" placeholder="Enter your invite code" maxLength={256} required /></label>}
          {signup && !emailToken && invite === 'unavailable' && <div className="error-text" role="alert">Could not load sign-up settings. <button type="button" onClick={() => { setInvite(null); setAttempt(attempt + 1) }}>Retry</button></div>}
          {signup && emailToken && inviteError && <div className="error-text" role="alert">
            {inviteError} <button type="button" onClick={() => { setInviteError(''); setAttempt(attempt + 1) }}>Retry</button>
            {' · '}<button type="button" onClick={removeInvitationLink}>Use regular sign-up</button>
          </div>}
          {error && <p role="alert" className="error-text">{error}</p>}
          <button className="primary-button auth-submit" disabled={busy || (signup && (emailToken ? !invitedEmail : typeof invite !== 'boolean'))}>
            {busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <ArrowRight size={18} />
          </button>
        </form>
      </div>
      <footer className="auth-footer"><ShieldCheck size={16} /> Text messages are encrypted with your Secret Key</footer>
    </section>
    <aside className="auth-visual" aria-label="About Private Circle">
      <img src={artwork} alt="" />
      <div className="auth-visual-copy">
        <p>Keep your circle close.</p>
        <span>Private conversations with the people you invite.</span>
      </div>
    </aside>
  </main>
}
