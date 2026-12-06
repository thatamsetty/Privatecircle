# Private Circle architecture

Private Circle is a React single-page app and a modular FastAPI monolith. One FastAPI deployment owns authentication, conversations, invitations, media, and the SQLite database. The browser connects to that deployment over HTTP and one authenticated WebSocket.

```mermaid
flowchart LR
    Browser["React in the browser"] -->|"/api"| Backend["FastAPI modular monolith"]
    Browser <-->|"/ws"| Backend
    Backend --> Database[("SQLite")]
    Backend -->|"Invitations"| Brevo["Brevo"]
    Backend -->|"Attachments"| Cloudinary["Cloudinary"]
```

## Backend

| Module under `backend/app` | Responsibility |
| --- | --- |
| `main.py` | Composes the routers, registers middleware, initializes database tables, and creates the WebSocket hub during startup. The entry point is `app.main:app`. |
| `config.py`, `database.py`, `clock.py` | Shared configuration, SQLAlchemy sessions and metadata, and UTC timestamps. |
| `accounts/` | Sign-up, sign-in, password hashing, session tokens, and user profiles. |
| `conversations/` | Contacts, encrypted message history, per-user clear state, WebSocket delivery, acknowledgements, presence, and typing. The HTTP and WebSocket paths share the same conversation store. |
| `invitations/` | Issues email-bound tokens, validates expiration, and claims invitations during sign-up. The Brevo adapter owns the outbound request. |
| `media/` | Validates authenticated uploads and forwards them to Cloudinary. |

Each domain owns its models and queries. Modules share a SQLAlchemy session where an operation needs a single transaction. In particular, claiming an invitation and creating the recipient's account commit together. Message IDs and per-sender client IDs let a reconnect recover missed messages and safely retry unacknowledged sends.

This refactor uses the existing `users`, `messages`, `chat_clear_states`, and `invitations` tables. The app still opens `backend/chat.db` by default. Startup creates missing tables. Future changes to existing columns should use a migration that can run against a copy of that database.

## Frontend

| Module under `frontend/src` | Responsibility |
| --- | --- |
| `main.jsx`, `App.jsx` | Mount the app, provide the session, and switch between sign-in and the signed-in workspace. |
| `features/accounts/` | Account forms, the session provider, and the email invitation entry point. |
| `features/chat/Workspace.jsx`, `components/` | Responsive inbox, contacts, chat feed, Secret Key controls, composer, and media views. |
| `features/chat/useWorkspace.js`, `useWebSocket.js` | Conversation state, history and event reconciliation, presence, typing, reconnects, and message submission. |
| `features/chat/useConversationKeys.js`, `crypto.js` | Per-conversation key derivation and decryption. Shared passphrases and derived keys live in tab memory. |
| `features/chat/voice/` | Dictation and voice recording with browser APIs. |
| `features/invitations/` | Signed-in email invitation dialog. |
| `shared/`, `styles/` | HTTP transport, reusable UI, and shared colors and controls. Feature-specific layouts live alongside their components. |

The backend receives ciphertext for message content and attachment metadata. Cloudinary receives original attachment bytes. Message routing records contain the participant IDs and timestamps.

## Runtime and next steps

Serve the frontend over HTTPS for remote users and route `/api` and `/ws` to the same FastAPI deployment. Local development uses Vite's proxy. Persist the SQLite file wherever FastAPI runs. A single worker keeps presence and live delivery consistent while the WebSocket hub is in process memory.

Production work follows the same module boundaries. Add schema migrations before the next table change. If more than one backend worker becomes necessary, move presence and event fan-out to shared infrastructure before increasing the worker count. Keep the existing REST and WebSocket entry points so those changes can happen behind their current modules.
