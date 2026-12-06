import { useEffect, useRef, useState } from 'react'
import { AudioLines, Check, FileText, Image, Mic, Plus, Send, X } from 'lucide-react'
import { useVoiceRecorder } from '../voice/useVoiceRecorder'
import { useVoiceType } from '../voice/useVoiceType'
import { languages } from '../voice/voiceTyping'
import { clock } from './VoicePlayer'
import { fileSize } from './MessageBubble'

export default function Composer({ canSend, online, submit, typing }) {
  const fileInput = useRef(null)
  const fileKind = useRef('photo')
  const [text, setText] = useState('')
  const [language, setLanguage] = useState('en-IN')
  const [menu, setMenu] = useState(false)
  const [attachment, setAttachment] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const voice = useVoiceType(setText, setError, language)
  const recorder = useVoiceRecorder(pick, setError)

  useEffect(() => {
    if (!attachment || attachment.type === 'document') {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(attachment.file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [attachment])

  function pick(file, type) {
    setError('')
    if (!file) return
    if (file.size > 15 * 1024 * 1024) return setError('Files must be 15 MB or smaller.')
    setAttachment({ file, type })
  }

  function choose(type) {
    setMenu(false)
    fileKind.current = type
    fileInput.current.accept = type === 'photo' ? '.jpg,.jpeg,.png,.webp,.gif,.avif' : '.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip'
    fileInput.current.click()
  }

  async function send() {
    if (busy || !online || !canSend || recorder.active || recorder.starting || (!text.trim() && !attachment)) return
    voice.stop()
    typing(false)
    setBusy(true)
    setError('')
    try {
      await submit(attachment, text.trim())
      setAttachment(null)
      setText('')
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="composer-shell">
    {error && <div className="error-text composer-error" role="alert">{error}</div>}
    {attachment && <div className="attachment-preview">
      {attachment.type === 'photo' && preview ? <img src={preview} alt="Selected photo" /> : <FileText size={22} />}
      <span><strong>{attachment.file.name}</strong><small>{fileSize(attachment.file.size)}</small></span>
      {attachment.type === 'voice' && preview && <audio src={preview} controls />}
      <button className="icon-button" disabled={busy} onClick={() => setAttachment(null)} aria-label="Remove attachment"><X size={19} /></button>
    </div>}
    {recorder.active ? <div className="recording">
      <button className="icon-button" onClick={() => recorder.stop(false)} aria-label="Discard recording"><X size={20} /></button>
      <span className="record-dot" /><time>{clock(recorder.seconds)}</time>
      <div className="live-wave" aria-hidden="true">{recorder.bars.map((bar, index) => <i key={index} style={{ height: `${4 + bar * 27}px` }} />)}</div>
      <button className="send-button" onClick={() => recorder.stop(true)} aria-label="Finish recording"><Check size={21} /></button>
    </div> : <form className="composer" onSubmit={event => { event.preventDefault(); send() }}>
      <div className="attach-area">
        <button type="button" className="icon-button attach-button" title="Attach a file" aria-label="Attach a file" aria-expanded={menu}
          disabled={busy || recorder.starting || voice.active} onClick={() => setMenu(!menu)}><Plus size={23} /></button>
        {menu && <div className="attach-menu">
          <button type="button" onClick={() => choose('photo')}><Image size={17} /> Photo</button>
          <button type="button" onClick={() => choose('document')}><FileText size={17} /> Document</button>
        </div>}
        <input ref={fileInput} type="file" hidden onChange={event => { pick(event.target.files[0], fileKind.current); event.target.value = '' }} />
      </div>
      <textarea aria-label="Message" placeholder="Write a message…" value={text} rows={text.includes('\n') ? 2 : 1}
        maxLength={4000} readOnly={voice.active || busy}
        onChange={event => { setText(event.target.value); typing(Boolean(event.target.value.trim())) }}
        onBlur={() => typing(false)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            send()
          }
        }} />
      <div className="composer-tools">
        <select aria-label="Voice Type language" title="Voice Type language" value={language} disabled={voice.active || !voice.available}
          onChange={event => setLanguage(event.target.value)}>
          {Object.entries(languages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
        <span title={voice.available ? 'Voice Type' : 'Voice Type needs browser speech recognition on HTTPS or localhost'}>
          <button type="button" className={`icon-button ${voice.active ? 'is-dictating' : ''}`} aria-label={voice.active ? 'Stop Voice Type' : 'Voice Type'}
            disabled={!voice.available || recorder.starting || busy} onClick={() => { setError(''); voice.active ? voice.stop() : voice.start(text) }}><AudioLines size={20} /></button>
        </span>
        <span title={recorder.available ? 'Record voice note' : 'Voice recording requires microphone access on HTTPS or localhost'}>
          <button type="button" className="icon-button" aria-label="Record voice note" disabled={!recorder.available || recorder.starting || voice.active || busy}
            onClick={() => { setError(''); setMenu(false); recorder.start() }}><Mic size={19} /></button>
        </span>
        <button type="submit" aria-label="Send message" title="Send message" className="send-button"
          disabled={!online || !canSend || busy || recorder.starting || (!text.trim() && !attachment)}><Send size={18} /></button>
      </div>
    </form>}
    <div className={`composer-hint ${online && canSend && !busy && !voice.active ? 'keyboard-hint' : ''}`}>{busy ? 'Sending…' : !online ? 'Reconnecting to chat…' : !canSend ? 'Enter a Secret Key to send messages' : voice.active ? 'Listening…' : 'Enter to send · Shift + Enter for a new line'}</div>
  </div>
}
