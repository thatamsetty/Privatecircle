import { useEffect, useRef, useState } from 'react'
import { formatSpeech } from './voiceTyping'

export function useVoiceType(setText, setError, language) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  const state = useRef(null)
  const [active, setActive] = useState(false)

  function stop() {
    const session = state.current
    if (!session) return
    state.current = null
    clearTimeout(session.restart)
    cancelAnimationFrame(session.frame)
    session.recognition.abort()
    setText(session.preview ?? session.base)
    setActive(false)
  }

  function start(text) {
    if (!Recognition || state.current) return
    const recognition = new Recognition()
    recognition.lang = language
    recognition.continuous = true
    recognition.interimResults = true
    const session = { recognition, base: text, index: 0, restart: 0, frame: 0 }
    state.current = session
    function begin() {
      if (state.current !== session) return
      try {
        recognition.start()
      } catch {
        stop()
        setError('Voice Type could not start.')
      }
    }
    recognition.onresult = event => {
      if (state.current !== session) return
      let interim = ''
      for (let index = Math.max(event.resultIndex, session.index); index < event.results.length; index++) {
        const result = event.results[index]
        if (result.isFinal) {
          session.base = formatSpeech(session.base, result[0].transcript, language)
          session.index = index + 1
        } else interim += ` ${result[0].transcript}`
      }
      session.preview = formatSpeech(session.base, interim, language)
      cancelAnimationFrame(session.frame)
      session.frame = requestAnimationFrame(() => {
        setText(session.preview)
      })
    }
    recognition.onerror = ({ error }) => {
      if (state.current !== session || error === 'no-speech') return
      stop()
      setError(error === 'not-allowed' || error === 'service-not-allowed'
        ? 'Allow microphone and speech recognition access to use Voice Type.'
        : 'Voice Type is unavailable. Check your microphone and browser speech service.')
    }
    recognition.onend = () => {
      if (state.current !== session) return
      cancelAnimationFrame(session.frame)
      session.preview = undefined
      setText(session.base)
      session.index = 0
      session.restart = setTimeout(begin, 250)
    }
    setActive(true)
    begin()
  }

  useEffect(() => () => {
    const session = state.current
    state.current = null
    if (!session) return
    clearTimeout(session.restart)
    cancelAnimationFrame(session.frame)
    session.recognition.abort()
  }, [])

  return { available: Boolean(Recognition && window.isSecureContext), active, start, stop }
}
