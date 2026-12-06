import { useState } from 'react'
import { X } from 'lucide-react'
import Brand from '../../shared/Brand'
import InviteDialog from '../invitations/InviteDialog'
import ChatWindow, { EmptyChat } from './components/ChatWindow'
import Sidebar from './components/Sidebar'
import { useWorkspace } from './useWorkspace'

export default function Workspace({ user, token, signOut }) {
  const chat = useWorkspace({ userId: user.id, token, signOut })
  const [inviting, setInviting] = useState(false)
  const openInvite = () => setInviting(true)

  return <main className={`workspace ${chat.peer ? 'has-peer' : ''}`}>
    <header className="workspace-header">
      <Brand />
      <div className="workspace-connection" role="status">
        <span className={`connection ${chat.online ? 'connected' : ''}`} />
        {chat.online ? 'Connected' : 'Reconnecting'}
      </div>
    </header>
    <div className="workspace-content">
      <Sidebar user={user} peers={chat.peers} selected={chat.selected} onSelect={chat.select} previews={chat.previews}
        online={chat.online} signOut={signOut} loading={chat.loadingPeers} onInvite={openInvite} />
      {chat.peer ? <ChatWindow key={chat.peer.id} peer={chat.peer} ownId={user.id} messages={chat.messages}
        decoded={chat.decoded} secret={chat.secret} setSecret={chat.setSecret} keyState={chat.keyState}
        online={chat.online} isTyping={chat.isTyping} send={chat.submit} sendTyping={chat.sendTyping}
        goBack={() => chat.select(null)} clearChat={chat.clearChat} historyLoading={chat.historyLoading}
        historyError={chat.historyError} retryHistory={chat.retryHistory} />
        : <EmptyChat loading={chat.loadingPeers} hasContacts={chat.peers.length > 0} onInvite={openInvite} />}
    </div>
    {inviting && <InviteDialog token={token} onClose={() => setInviting(false)} />}
    {chat.notice && <div className="toast" role="alert">{chat.notice}
      <button type="button" className="icon-button" aria-label="Dismiss notification" onClick={chat.dismissNotice}><X size={18} /></button>
    </div>}
  </main>
}
