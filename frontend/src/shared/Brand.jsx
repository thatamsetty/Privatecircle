import { CircleDot } from 'lucide-react'

export default function Brand() {
  return <span className="brand"><span className="brand-icon" aria-hidden="true"><CircleDot size={22} strokeWidth={2.15} /></span>
    <span>Private <span className="brand-circle">Circle</span></span>
  </span>
}
