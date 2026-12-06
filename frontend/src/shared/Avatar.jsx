export default function Avatar({ user, small = false, online = false }) {
  return <span className={`avatar ${small ? 'avatar-small' : ''}`} style={{ '--avatar': user.avatar_color }}>
    {user.display_name.trim().split(/\s+/).slice(0, 2).map(name => Array.from(name)[0]).join('').toLocaleUpperCase()}
    {online && <i className="online-dot" />}
  </span>
}
