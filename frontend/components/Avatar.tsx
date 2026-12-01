import type { User } from '../types';

export default function Avatar({ user, profile = false, className = '' }: { user: User; profile?: boolean; className?: string }) {
  const color = user.color.match(/\bbg-(blue|emerald|purple|amber|rose)-/)?.[1];
  const tone = color === 'emerald' ? 'green' : color ?? 'slate';
  return (
    <span className={['ui-avatar', profile ? 'ui-avatar--profile' : '', className].filter(Boolean).join(' ')} data-tone={tone} title={user.name}>
      {user.initials}
    </span>
  );
}
