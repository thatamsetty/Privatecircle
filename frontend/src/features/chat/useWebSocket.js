import { useCallback, useEffect, useRef, useState } from 'react'
import { socketUrl } from '../../shared/api'

export function useWebSocket(token, onEvent) {
  const callback = useRef(onEvent)
  callback.current = onEvent
  const connection = useRef(null)
  const queue = useRef(new Map())
  const [online, setOnline] = useState(false)
  useEffect(() => {
    let stopped = false
    let delay = 400
    let timer
    function open() {
      const socket = new WebSocket(socketUrl(token))
      connection.current = socket
      socket.onmessage = ({ data }) => {
        if (stopped) return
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
        if (stopped) return
        connection.current = null
        setOnline(false)
        callback.current({ type: 'offline' })
        timer = setTimeout(open, delay)
        delay = Math.min(delay * 2, 8000)
      }
    }
    open()
    return () => {
      stopped = true
      clearTimeout(timer)
      connection.current?.close()
      connection.current = null
    }
  }, [token])
  const send = useCallback(event => {
    if (event.type === 'message') queue.current.set(event.client_id, event)
    if (connection.current?.readyState === WebSocket.OPEN) connection.current.send(JSON.stringify(event))
  }, [])
  return { online, send }
}
