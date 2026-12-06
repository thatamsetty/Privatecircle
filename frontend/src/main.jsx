import { createRoot } from 'react-dom/client'
import App from './App'
import { AuthProvider } from './features/accounts/AuthContext'
import './styles/index.css'
import './features/accounts/accounts.css'
import './features/chat/chat.css'
import './features/invitations/invitations.css'

createRoot(document.getElementById('root')).render(<AuthProvider><App /></AuthProvider>)
