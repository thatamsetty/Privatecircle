import { useCallback, useEffect, useRef, useState } from 'react'
import { api, socketUrl } from '../../shared/api'

export function useWebSocket(token, onEvent) {
  const callback = useRef(onEvent)
  callback.current = onEvent
  const connection = useRef(null)
  const queue = useRef(new Map())
  const [online, setOnline] = useState(false)
  useEffect(() => {
    const sessionCheck = new AbortController()
    const { signal } = sessionCheck
    let checking = false
    let delay = 400
    let timer
    function stop() {
      sessionCheck.abort()
      clearTimeout(timer)
      connection.current?.close()
      connection.current = null
    }
    async function checkSession() {
      if (checking) return
      checking = true
      try {
        await api('/auth/me', { token, signal })
      } catch (error) {
        if (!signal.aborted && error.status === 401) {
          stop()
          setOnline(false)
          callback.current({ type: 'session-expired' })
        }
      } finally {
        checking = false
      }
    }
    function open() {
      const socket = new WebSocket(socketUrl(token))
      connection.current = socket
      socket.onmessage = ({ data }) => {
        if (signal.aborted) return
        const event = JSON.parse(data)
        if (event.type === 'ready') {
          delay = 400
          setOnline(true)
          for (const message of queue.current.values()) socket.send(JSON.stringify(message))
        }
        if (event.type === 'ack') queue.current.delete(event.message.client_id)
        if (event.type === 'error') queue.current.delete(event.client_id)
        callback.current(event)
      }
      socket.onclose = () => {
        if (signal.aborted) return
        connection.current = null
        setOnline(false)
        callback.current({ type: 'offline' })
        timer = setTimeout(open, delay)
        delay = Math.min(delay * 2, 8000)
        checkSession()
      }
    }
    open()
    return stop
  }, [token])
  const send = useCallback(event => {
    if (event.type === 'message') queue.current.set(event.client_id, event)
    if (connection.current?.readyState === WebSocket.OPEN) connection.current.send(JSON.stringify(event))
  }, [])
  return { online, send }
}
