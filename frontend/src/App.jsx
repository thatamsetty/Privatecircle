import { LockKeyhole } from 'lucide-react'
import AuthScreen from './features/accounts/AuthScreen'
import { useAuth } from './features/accounts/AuthContext'
import Workspace from './features/chat/Workspace'
import Brand from './shared/Brand'

export default function App() {
  const { user, token, error, retry, signOut } = useAuth()
  if (user && token) return <Workspace key={token} user={user} token={token} signOut={signOut} />
  if (!token) return <AuthScreen />
  return <main className="session-loading"><Brand /><div className="empty-graphic"><LockKeyhole size={32} /></div>
    <p role={error ? 'alert' : 'status'}>{error || 'Opening your circle…'}</p>
    {error && <div><button className="secondary-button" onClick={retry}>Retry</button><button className="secondary-button" onClick={signOut}>Sign out</button></div>}
  </main>
}
