import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../shared/api'
import { encrypt } from './crypto'
import { useConversationKeys } from './useConversationKeys'
import { useWebSocket } from './useWebSocket'

const EMPTY = []
const NO_RESULTS = {}

function sortPeers(items) {
  return [...items].sort((a, b) => (b.last_message?.id || 0) - (a.last_message?.id || 0) ||
    a.display_name.localeCompare(b.display_name))
}

export function useWorkspace({ userId, token, signOut }) {
  const [peers, setPeers] = useState([])
  const [loadingPeers, setLoadingPeers] = useState(true)
  const [selected, select] = useState(null)
  const [histories, setHistories] = useState({})
  const [typing, setTyping] = useState({})
  const [version, refresh] = useState(0)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [notice, setNotice] = useState('')
  const cutoffs = useRef({})
  const sequence = useRef(0)
  const peerChanges = useRef({})
  const peerRequest = useRef(null)
  const typingTimer = useRef(null)
  const typingPeer = useRef(null)
  const peer = peers.find(item => item.id === selected)
  const messages = histories[selected] || EMPTY

  const loadPeers = useCallback(async () => {
    peerRequest.current?.abort()
    const controller = new AbortController()
    peerRequest.current = controller
    const start = sequence.current
    try {
      const result = await api('/users', { token, signal: controller.signal })
      if (controller.signal.aborted) return
      setPeers(previous => sortPeers(result.map(item => {
        const old = previous.find(value => value.id === item.id)
        const changes = peerChanges.current[item.id]
        if (old && changes?.presence > start) item = { ...item, is_online: old.is_online, last_seen: old.last_seen }
        const last = old && changes?.message > start ? old.last_message : item.last_message
        return { ...item, last_message: last?.id <= (cutoffs.current[item.id] || 0) ? null : last }
      })))
    } catch (error) {
      if (!controller.signal.aborted) setNotice(error.message)
    } finally {
      if (!controller.signal.aborted) setLoadingPeers(false)
    }
  }, [token])

  useEffect(() => {
    loadPeers()
    function refreshContacts() { if (!document.hidden) loadPeers() }
    document.addEventListener('visibilitychange', refreshContacts)
    const timer = setInterval(refreshContacts, 30000)
    return () => {
      peerRequest.current?.abort()
      document.removeEventListener('visibilitychange', refreshContacts)
      clearInterval(timer)
    }
  }, [loadPeers])

  function clearThrough(peerId, id) {
    cutoffs.current[peerId] = Math.max(cutoffs.current[peerId] || 0, id)
    setHistories(old => ({ ...old, [peerId]: (old[peerId] || EMPTY).filter(message => message.id > id) }))
    setPeers(old => sortPeers(old.map(item => item.id === peerId && item.last_message?.id <= id ? { ...item, last_message: null } : item)))
  }

  const { online, send } = useWebSocket(token, event => {
    if (event.type === 'ready') {
      loadPeers()
      refresh(value => value + 1)
    } else if (event.type === 'presence') {
      const { user_id: id, is_online, last_seen } = event
      peerChanges.current[id] = { ...peerChanges.current[id], presence: ++sequence.current }
      setPeers(old => old.map(item => item.id === id ? { ...item, is_online, last_seen } : item))
      if (!peers.some(item => item.id === id)) loadPeers()
    } else if (event.type === 'typing') {
      setTyping(old => ({ ...old, [event.user_id]: event.is_typing }))
    } else if (event.type === 'session-expired') {
      signOut()
    } else if (event.type === 'offline') {
      setTyping({})
    } else if (event.type === 'cleared') {
      clearThrough(event.peer_id, event.through_message_id)
    } else if (event.type === 'error') {
      setNotice(event.detail)
    } else if ((event.type === 'message' || event.type === 'ack') && !event.hidden) {
      const message = event.message
      const peerId = message.sender_id === userId ? message.receiver_id : message.sender_id
      if (message.id <= (cutoffs.current[peerId] || 0)) return
      const receivedAt = ++sequence.current
      peerChanges.current[peerId] = { ...peerChanges.current[peerId], message: receivedAt }
      setHistories(old => {
        const existing = old[peerId] || EMPTY
        if (existing.some(item => item.id === message.id)) return old
        return { ...old, [peerId]: [...existing, { ...message, receivedAt }].sort((a, b) => a.id - b.id) }
      })
      setPeers(old => sortPeers(old.map(item => item.id === peerId && (!item.last_message || item.last_message.id < message.id)
        ? { ...item, last_message: message } : item)))
      if (!peers.some(item => item.id === peerId)) loadPeers()
    }
  })

  useEffect(() => {
    if (!selected) return
    const controller = new AbortController()
    const start = sequence.current
    setHistoryError('')
    setHistoryLoading(true)
    api(`/messages/${selected}`, { token, signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return
      setHistories(old => {
        const merged = new Map(result.map(message => [message.id, message]))
        for (const item of old[selected] || EMPTY) if (item.receivedAt > start) merged.set(item.id, item)
        const cutoff = cutoffs.current[selected] || 0
        return { ...old, [selected]: [...merged.values()].filter(item => item.id > cutoff).sort((a, b) => a.id - b.id) }
      })
    }).catch(error => { if (!controller.signal.aborted) setHistoryError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setHistoryLoading(false) })
    return () => controller.abort()
  }, [selected, version, token])

  const keys = useConversationKeys({ userId, selected, messages, peers, onError: setNotice })

  const stopTyping = useCallback(() => {
    clearTimeout(typingTimer.current)
    if (typingPeer.current) send({ type: 'typing', to_user_id: typingPeer.current, is_typing: false })
    typingPeer.current = null
  }, [send])
  useEffect(() => stopTyping, [selected, stopTyping])

  function sendTyping(isTyping) {
    if (!isTyping || !online) return stopTyping()
    clearTimeout(typingTimer.current)
    if (typingPeer.current !== selected) {
      stopTyping()
      send({ type: 'typing', to_user_id: selected, is_typing: true })
      typingPeer.current = selected
    }
    typingTimer.current = setTimeout(stopTyping, 1600)
  }

  async function submit(attachment, text) {
    const { key, secret } = keys
    if (!key) throw new Error('Enter your Secret Key before sending.')
    const payloads = []
    if (attachment) {
      const form = new FormData()
      form.append('file', attachment.file)
      const media = await api('/media/upload', { token, body: form })
      payloads.push({ type: attachment.type, media })
    }
    if (text) payloads.push({ type: 'text', text: text.slice(0, 4000) })
    const sealed = await Promise.all(payloads.map(payload => encrypt(key, payload)))
    if (!keys.isCurrentSecret(secret)) throw new Error('The Secret Key changed. Review the message and try again.')
    for (const envelope of sealed) send({ type: 'message', to_user_id: selected, client_id: crypto.randomUUID(), ...envelope })
  }

  async function clearChat() {
    const result = await api(`/conversations/${selected}/clear`, { token, method: 'POST' })
    clearThrough(selected, result.through_message_id)
  }

  return {
    peer, peers, loadingPeers, selected, select, messages,
    previews: keys.previews, decoded: messages.length ? keys.decoded : NO_RESULTS,
    secret: keys.secret, setSecret: keys.setSecret, keyState: keys.keyState,
    online, isTyping: typing[selected], submit, sendTyping, clearChat, historyLoading, historyError,
    retryHistory: () => refresh(value => value + 1), notice, dismissNotice: () => setNotice(''),
  }
}
