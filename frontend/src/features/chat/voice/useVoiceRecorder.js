import { useEffect, useRef, useState } from 'react'

const emptyBars = Array(28).fill(0.12)

function release(session) {
  cancelAnimationFrame(session.frame)
  session.stream?.getTracks().forEach(track => track.stop())
  session.context?.close().catch(() => {})
}

export function useVoiceRecorder(onFile, onError) {
  const current = useRef(null)
  const [active, setActive] = useState(false)
  const [starting, setStarting] = useState(false)
  const [bars, setBars] = useState(emptyBars)
  const [seconds, setSeconds] = useState(0)
  const available = Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.AudioContext)

  async function start() {
    if (current.current) return
    const session = { frame: 0, chunks: [], keep: false }
    current.current = session
    setStarting(true)
    try {
      session.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (current.current !== session) return release(session)
      const preferred = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4']
        .find(type => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(session.stream, preferred ? { mimeType: preferred } : undefined)
      session.recorder = recorder
      session.context = new AudioContext()
      const analyser = session.context.createAnalyser()
      analyser.fftSize = 256
      session.context.createMediaStreamSource(session.stream).connect(analyser)
      const frequencies = new Uint8Array(analyser.frequencyBinCount)
      recorder.ondataavailable = ({ data }) => { if (data.size) session.chunks.push(data) }
      recorder.onstop = () => {
        if (current.current !== session) return
        current.current = null
        release(session)
        setActive(false)
        if (!session.keep || !session.chunks.length) return
        const mime = (recorder.mimeType || session.chunks[0].type).split(';')[0]
        const format = { 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/wav': 'wav' }[mime] || 'webm'
        onFile(new File(session.chunks, `voice-note.${format}`, { type: mime }), 'voice')
      }
      recorder.onerror = () => {
        if (current.current !== session) return
        current.current = null
        release(session)
        setActive(false)
        onError('The microphone stopped recording.')
      }
      recorder.start(200)
      const began = performance.now()
      let previous = 0
      function draw(now) {
        if (now - previous > 45) {
          analyser.getByteFrequencyData(frequencies)
          setBars(emptyBars.map((bar, index) => Math.max(bar, frequencies[index * 2] / 255)))
          setSeconds(Math.floor((now - began) / 1000))
          previous = now
        }
        if (now - began >= 180000) {
          session.keep = true
          recorder.stop()
        } else session.frame = requestAnimationFrame(draw)
      }
      setSeconds(0)
      setBars(emptyBars)
      session.frame = requestAnimationFrame(draw)
      setActive(true)
    } catch {
      if (current.current === session) {
        current.current = null
        onError('Could not record. Check your microphone permissions.')
      }
      release(session)
    } finally {
      if (!current.current || current.current === session) setStarting(false)
    }
  }

  function stop(keep) {
    const session = current.current
    if (session?.recorder?.state !== 'recording') return
    session.keep = keep
    session.recorder.stop()
  }

  useEffect(() => () => {
    const session = current.current
    current.current = null
    if (session) release(session)
  }, [])

  return { available, active, starting, start, stop, bars, seconds }
}
