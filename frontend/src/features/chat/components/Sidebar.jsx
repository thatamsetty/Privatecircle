import { useState } from 'react'
import { LockKeyhole, LogOut, MailPlus, MessageCircle, Search, UsersRound } from 'lucide-react'
import Avatar from '../../../shared/Avatar'

function preview({ last_message: message }, decrypted, currentUser) {
  if (!message) return 'Start a conversation'
  if (!decrypted?.ok) return <span className="locked-preview"><LockKeyhole size={12} /> Locked · Enter Secret Key</span>
  const { type, text } = decrypted.payload
  return (message.sender_id === currentUser ? 'You: ' : '') + (type === 'text' ? text : { photo: 'Photo', document: 'Document', voice: 'Voice note' }[type])
}

function timeLabel(value) {
  if (!value) return ''
  const date = new Date(value)
  const now = new Date()
  return date.toDateString() === now.toDateString()
    ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export default function Sidebar({ user, peers, selected, onSelect, previews, online, signOut, loading, onInvite }) {
  const [search, setSearch] = useState('')
  const active = peers.filter(peer => peer.is_online && online)
  const filtered = peers.filter(peer => peer.display_name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
  return <aside className="sidebar" aria-label="Your conversations">
    <div className="sidebar-top">
      <div className="sidebar-title"><h1>Messages</h1>
        <button type="button" className="invite-button" onClick={onInvite}><MailPlus size={15} /> Invite by email</button>
      </div>
      <label className="search-box"><Search size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search your circle" aria-label="Search your circle" /></label>
    </div>
    <div className="sidebar-body">
      {peers.length > 0 && <section className="active-section" aria-label="Active now">
        <h2>Active now</h2>
        <div className="active-list">{active.length ? active.map(peer =>
          <button key={peer.id} onClick={() => onSelect(peer.id)} title={peer.display_name}>
            <span className="active-ring"><Avatar user={peer} online /></span><span>{peer.display_name}</span>
          </button>) : <div className="no-active"><UsersRound size={16} /> No one else is online</div>}</div>
      </section>}
      <section className="conversations" aria-label="Conversations">
        <h2>Conversations</h2>
        {filtered.map(peer => <button key={peer.id} onClick={() => onSelect(peer.id)} className={`contact ${selected === peer.id ? 'selected' : ''}`} aria-current={selected === peer.id ? 'true' : undefined}>
          <Avatar user={peer} online={online && peer.is_online} />
          <span className="contact-content"><span className="contact-title"><span>{peer.display_name}</span><time>{timeLabel(peer.last_message?.created_at)}</time></span>
            <span className="contact-preview">{preview(peer, previews[peer.id], user.id)}</span></span>
        </button>)}
        {!filtered.length && <div className="no-active"><MessageCircle size={16} /> {loading ? 'Loading your circle…' : search ? 'No matches' : 'No conversations yet'}</div>}
      </section>
    </div>
    <footer className="profile"><Avatar user={user} small /><div><strong>{user.display_name}</strong><span>{user.email}</span></div>
      <button type="button" className="icon-button" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={19} /></button>
    </footer>
  </aside>
}
