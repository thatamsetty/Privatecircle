import { useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'

export const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const bars = Array.from({ length: 26 }, (_, index) => 8 + Math.abs(Math.sin(index * 1.7) * Math.cos(index * 0.31)) * 25)

export default function VoicePlayer({ url }) {
  const audio = useRef(null)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)
  const progress = duration ? time / duration : 0
  return <div className="voice-player">
    <audio ref={audio} src={url} preload="metadata"
      onDurationChange={event => setDuration(Number.isFinite(event.target.duration) ? event.target.duration : 0)}
      onTimeUpdate={event => setTime(event.target.currentTime)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onError={() => setError(true)} />
    <button className="play-button" aria-label={playing ? 'Pause voice note' : 'Play voice note'} disabled={error}
      onClick={() => playing ? audio.current.pause() : audio.current.play().catch(() => setError(true))}>
      {playing ? <Pause size={16} /> : <Play size={16} />}
    </button>
    <div className="voice-track">
      <div className="playback-wave" aria-hidden="true">{bars.map((height, index) =>
        <i key={index} style={{ height }} className={index / bars.length < progress ? 'played' : ''} />)}</div>
      {!!duration && <input type="range" aria-label="Seek voice note" min="0" max={duration} step=".01" value={time}
        onChange={event => { audio.current.currentTime = Number(event.target.value); setTime(audio.current.currentTime) }} />}
      <small>{error ? 'Audio unavailable' : `${clock(time)} / ${clock(duration)}`}</small>
    </div>
  </div>
}
