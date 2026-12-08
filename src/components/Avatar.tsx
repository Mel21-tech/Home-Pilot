import type { Profile } from '../lib/auth';

export function Avatar({ user, size = 36 }: { user: Pick<Profile, 'name' | 'avatar' | 'color'>; size?: number }) {
  const initials = user.name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, boxShadow: `0 0 0 2px var(--ink-0), 0 0 0 3px ${user.color}` }}>
      {user.avatar ? <img src={user.avatar} alt="" /> : <span style={{ fontSize: size * 0.38 }}>{initials}</span>}
    </span>
  );
}
