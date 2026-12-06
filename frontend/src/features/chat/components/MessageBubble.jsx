import { Download, FileText, LockKeyhole, ShieldAlert } from 'lucide-react'
import VoicePlayer from './VoicePlayer'

export function fileSize(size) {
  return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.ceil(size / 1024))} KB`
}

export default function MessageBubble({ message, decoded, own, onPhoto }) {
  const time = new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (!decoded?.ok) {
    const wrong = decoded?.reason === 'WRONG_KEY'
    const invalid = decoded?.reason === 'INVALID_PAYLOAD'
    return <div className={`message-row ${own ? 'own' : ''}`}><div className="message-bubble locked-bubble">
      {wrong || invalid ? <ShieldAlert size={18} /> : <LockKeyhole size={17} />}
      <div><strong>{wrong ? 'Wrong Secret Key' : invalid ? 'Unreadable message' : 'Encrypted message'}</strong>
        <span>{wrong || invalid ? 'Cannot decrypt this message' : 'Enter your Secret Key above to read'}</span></div>
      <time>{time}</time>
    </div></div>
  }

  const { type, text, media } = decoded.payload
  const filename = typeof media?.original_filename === 'string' ? media.original_filename : 'Attachment'
  const download = type === 'document' ? media.url.replace('/upload/', '/upload/fl_attachment/') : ''
  return <div className={`message-row ${own ? 'own' : ''}`}><div className={`message-bubble ${type === 'photo' ? 'photo-bubble' : ''}`}>
    {type === 'text' && <p>{text}</p>}
    {type === 'photo' && <button className="photo-button" onClick={() => onPhoto(media)} aria-label={`Preview ${filename}`}>
      <img src={media.url} alt={filename} loading="lazy" />
    </button>}
    {type === 'document' && <a href={download} target="_blank" rel="noreferrer" download={filename} className="document" aria-label={`Download ${filename}`}>
      <FileText size={23} /><span><strong>{filename}</strong><small>{filename.split('.').pop().toUpperCase()} · {fileSize(media.bytes)}</small></span><Download size={18} />
    </a>}
    {type === 'voice' && <VoicePlayer url={media.url} />}
    <time>{time}</time>
  </div></div>
}
