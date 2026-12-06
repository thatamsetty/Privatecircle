import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export default function MediaLightbox({ media, close }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  return <dialog ref={dialog} className="lightbox" onClose={close} aria-label="Photo preview"
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <button className="icon-button" onClick={close} aria-label="Close photo"><X /></button>
    <img src={media.url} alt={media.original_filename || 'Shared photo'} />
  </dialog>
}
