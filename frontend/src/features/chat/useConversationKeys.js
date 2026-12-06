import { useEffect, useMemo, useRef, useState } from 'react'
import { decrypt, deriveKey } from './crypto'

function useDecoded(entries, cryptoKeys) {
  const [results, setResults] = useState({})
  useEffect(() => {
    let current = true
    Promise.all(entries.map(async ({ id, message, peerId }) => {
      const key = cryptoKeys[peerId]?.key
      return [id, { key, messageId: message.id, decoded: await decrypt(key, message) }]
    })).then(values => { if (current) setResults(Object.fromEntries(values)) })
    return () => { current = false }
  }, [entries, cryptoKeys])
  return Object.fromEntries(entries.flatMap(({ id, message, peerId }) => {
    const result = results[id]
    return result?.messageId === message.id && result.key === cryptoKeys[peerId]?.key ? [[id, result.decoded]] : []
  }))
}


export function useConversationKeys({ userId, selected, messages, peers, onError }) {
  const [secrets, setSecrets] = useState({})
  const [derived, setDerived] = useState({})
  const secretsNow = useRef(secrets)

  function setSecret(value) {
    const id = selected
    const updated = { ...secretsNow.current, [id]: value }
    secretsNow.current = updated
    setSecrets(updated)
    setDerived(old => ({ ...old, [id]: { state: value ? 'pending' : 'missing' } }))
    if (!value) return
    const generation = updated
    deriveKey(value, userId, id).then(key => {
      if (secretsNow.current[id] === generation[id]) setDerived(old => ({ ...old, [id]: { state: 'ready', key } }))
    }).catch(error => {
      if (secretsNow.current[id] !== value) return
      setDerived(old => ({ ...old, [id]: { state: 'error' } }))
      onError(error.message)
    })
  }

  const roomEntries = useMemo(() => messages.map(message => ({ id: message.id, peerId: selected, message })), [messages, selected])
  const sidebarEntries = useMemo(() => peers.filter(item => item.last_message)
    .map(item => ({ id: item.id, peerId: item.id, message: item.last_message })), [peers])
  const decoded = useDecoded(roomEntries, derived)
  const previews = useDecoded(sidebarEntries, derived)

  return {
    secret: secrets[selected] || '',
    key: derived[selected]?.key,
    keyState: derived[selected]?.state,
    isCurrentSecret: value => secretsNow.current[selected] === value,
    setSecret, decoded, previews,
  }
}
