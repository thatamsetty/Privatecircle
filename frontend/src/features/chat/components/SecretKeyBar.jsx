import { Eye, EyeOff, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useState } from 'react'

export default function SecretKeyBar({ peer, secret, setSecret, mismatch, keyState }) {
  const [show, setShow] = useState(false)
  const locked = !secret || mismatch || keyState === 'error'
  return <div className={`key-bar ${locked ? 'key-warning' : ''}`}>
    <div className="key-info">{locked ? <ShieldAlert size={20} /> : <ShieldCheck size={20} />}
      <div><strong>{mismatch ? 'Secret Key mismatch' : !secret ? 'This conversation is locked' : keyState === 'error' ? 'Secret Key unavailable' : 'Your Secret Key is set'}</strong>
        <span>{locked ? `Enter the matching Secret Key to decrypt messages with ${peer.display_name}.` : 'Your Secret Key stays in this tab.'}</span></div>
    </div>
    <label className="key-input"><KeyRound size={16} />
      <input type={show ? 'text' : 'password'} aria-label="Secret Key" value={secret} maxLength={512}
        onChange={event => setSecret(event.target.value)} autoComplete="off" spellCheck="false" placeholder="Enter Secret Key" />
      <button type="button" className="icon-button" aria-label={show ? 'Hide Secret Key' : 'Show Secret Key'} onClick={() => setShow(!show)}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </label>
  </div>
}
