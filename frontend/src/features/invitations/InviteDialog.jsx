import { useEffect, useRef, useState } from 'react'
import { Mail, Send, X } from 'lucide-react'
import { api } from '../../shared/api'

export default function InviteDialog({ token, onClose }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [recipient, setRecipient] = useState('')

  useEffect(() => {
    dialog.current.showModal()
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const body = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    setBusy(true)
    try {
      const result = await api('/invitations', { token, body })
      setRecipient(result.email)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="clear-dialog invite-dialog" aria-labelledby="invite-title"
      onClose={onClose} onCancel={event => { if (busy) event.preventDefault() }}>
      <div className="dialog-top">
        <span><Mail size={21} /></span>
        <button type="button" className="icon-button" aria-label="Close" disabled={busy}
          onClick={() => dialog.current.close()}><X size={20} /></button>
      </div>
      <h2 id="invite-title">Invite someone to your circle</h2>
      {recipient ? <>
        <p role="status">Invitation sent to <strong>{recipient}</strong>. They’ll appear in Conversations once they sign up.</p>
        <div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => dialog.current.close()}>Done</button></div>
      </> : <form onSubmit={submit}>
        <p>Send a one-time sign-up link that expires in 7 days.</p>
        <label>Recipient’s email<input name="email" type="email" autoFocus required maxLength={255} placeholder="friend@example.com" /></label>
        {error && <p role="alert" className="error-text">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => dialog.current.close()}>Cancel</button>
          <button type="submit" className="primary-button" disabled={busy}><Send size={16} /> {busy ? 'Sending…' : 'Send invitation'}</button>
        </div>
      </form>}
  </dialog>
}
