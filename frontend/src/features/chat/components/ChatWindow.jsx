import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, KeyRound, LockKeyhole, MailPlus, MessageCircle, ShieldAlert, ShieldCheck, Trash2, X } from 'lucide-react'
import Avatar from '../../../shared/Avatar'
import Composer from './Composer'
import MediaLightbox from './MediaLightbox'
import MessageBubble from './MessageBubble'
import SecretKeyBar from './SecretKeyBar'

function dateLabel(value) {
  const date = new Date(value)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) return 'Today'
  today.setDate(today.getDate() - 1)
  if (date.toDateString() === today.toDateString()) return 'Yesterday'
  return date.toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })
}

export function EmptyChat({ loading, hasContacts, onInvite }) {
  return <section className="empty-chat" aria-label="No conversation selected">
    <div className="empty-graphic" aria-hidden="true"><MessageCircle size={34} strokeWidth={1.65} /></div>
    <h2>{loading ? 'Loading your conversations…' : hasContacts ? 'Select a conversation' : 'Start your first conversation'}</h2>
    {!loading && <p>{hasContacts ? 'Choose someone from your circle to open your chat.' : 'Send an invitation so someone can join you here.'}</p>}
    {!loading && !hasContacts && <button type="button" className="primary-button empty-invite" onClick={onInvite}><MailPlus size={17} /> Invite someone</button>}
  </section>
}

export default function ChatWindow({ peer, ownId, messages, decoded, secret, setSecret, keyState, online, isTyping,
  send, sendTyping, clearChat, goBack, historyLoading, historyError, retryHistory }) {
  const [photo, setPhoto] = useState(null)
  const [clearError, setClearError] = useState('')
  const [clearing, setClearing] = useState(false)
  const modal = useRef(null)
  const feed = useRef(null)
  const bottom = useRef(true)
  const mismatch = Object.values(decoded).some(item => item.reason === 'WRONG_KEY')
  const checking = secret && (keyState === 'pending' || (keyState === 'ready' && messages.some(message => !decoded[message.id])))
  const secured = keyState === 'ready' && !mismatch && !checking
  const status = mismatch ? 'Key Mismatch' : secured ? 'Encrypted' : checking ? 'Checking key…' : 'Key Required'
  const lastSeen = new Date(peer.last_seen)
  const presence = isTyping && online ? 'Typing…' : peer.is_online && online ? 'Online' : `Last seen ${lastSeen.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`

  useEffect(() => {
    if (bottom.current && feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [messages, decoded, isTyping])

  async function confirmClear() {
    setClearing(true)
    setClearError('')
    try {
      await clearChat()
      modal.current?.close()
      bottom.current = true
    } catch (error) {
      setClearError(error.message)
    } finally {
      setClearing(false)
    }
  }

  return <section className="chat-window" aria-label={`Conversation with ${peer.display_name}`}>
    <header className="chat-header">
      <button className="icon-button back-button" onClick={goBack} aria-label="Back to conversations"><ArrowLeft size={21} /></button>
      <Avatar user={peer} online={peer.is_online && online} />
      <div className="chat-identity"><h2>{peer.display_name}</h2><span className={peer.is_online && online ? 'presence-online' : ''}>{presence}</span></div>
      <span className={`status-pill ${secured ? 'secured' : ''}`}>{secured ? <ShieldCheck size={15} /> : mismatch ? <ShieldAlert size={15} /> : <KeyRound size={15} />} {status}</span>
      <button className="icon-button clear-button" title="Clear chat just for me" aria-label="Clear chat just for me"
        onClick={() => { setClearError(''); modal.current.showModal() }}><Trash2 size={18} /></button>
    </header>
    <SecretKeyBar peer={peer} secret={secret} setSecret={value => { setPhoto(null); setSecret(value) }} mismatch={mismatch} keyState={keyState} />
    <div className="message-feed" ref={feed} role="log" aria-label="Messages" tabIndex={0}
      onScroll={event => { const el = event.currentTarget; bottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90 }}>
      {historyError && <div className="history-status error-text" role="alert">{historyError} <button onClick={retryHistory}>Retry</button></div>}
      {!messages.length && !historyError && <div className="feed-empty">
        <span><LockKeyhole size={24} /></span><h3>{historyLoading ? 'Loading messages…' : 'No messages yet'}</h3>
        {!historyLoading && <p>Send a message to start your conversation with {peer.display_name}.</p>}
      </div>}
      <div className="message-column">{messages.map((message, index) => {
        const date = dateLabel(message.created_at)
        return <div key={message.id}>
          {(!index || date !== dateLabel(messages[index - 1].created_at)) && <div className="date-divider"><span>{date}</span></div>}
          <MessageBubble message={message} own={message.sender_id === ownId} decoded={decoded[message.id]}
            onPhoto={media => setPhoto({ media, messageId: message.id })} />
        </div>
      })}
      {isTyping && online && <div className="typing-bubble" aria-label={`${peer.display_name} is typing`}><i /><i /><i /></div>}</div>
    </div>
    <Composer canSend={secured} online={online} submit={send} typing={sendTyping} />
    {photo && decoded[photo.messageId]?.ok && <MediaLightbox media={photo.media} close={() => setPhoto(null)} />}
    <dialog ref={modal} className="clear-dialog" aria-labelledby="clear-title" onCancel={event => { if (clearing) event.preventDefault() }}>
      <div className="dialog-top"><span><Trash2 size={21} /></span><button className="icon-button" aria-label="Close" disabled={clearing} onClick={() => modal.current.close()}><X size={20} /></button></div>
      <h2 id="clear-title">Clear chat just for me?</h2>
      <p>This hides the messages you’ve already exchanged from your chat. {peer.display_name} keeps their conversation history.</p>
      {clearError && <p className="error-text" role="alert">{clearError}</p>}
      <div className="dialog-actions">
        <button className="secondary-button" disabled={clearing} onClick={() => modal.current.close()}>Cancel</button>
        <button className="danger-button" disabled={clearing} onClick={confirmClear}>{clearing ? 'Clearing…' : 'Clear chat'}</button>
      </div>
    </dialog>
  </section>
}
