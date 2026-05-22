import React from 'react';

interface DefaultAvatarProps {
  name: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

const colors = [
  '#16A34A', // Green 600 (Phase C primary)
  '#22C55E', // Green 500 (Phase C accent)
  '#15803D', // Green 700 (Phase C pressed)
  '#10B981', // Emerald (variety)
  '#8B5CF6', // Violet  (variety)
  '#EF4444', // Red     (semantic — keep)
  '#F59E0B', // Amber   (semantic — keep)
  '#EC4899', // Pink    (variety)
];

export default function DefaultAvatar({ name, size = 100, className, style }: DefaultAvatarProps) {
  const initial = name && name.trim().length > 0 ? name.trim().charAt(0).toUpperCase() : 'U';

  // Calculate background color index based on name
  let hash = 0;
  const safeName = name || 'User';
  for (let i = 0; i < safeName.length; i++) {
    hash = safeName.charCodeAt(i) + ((hash << 5) - hash);
  }
  const colorIndex = Math.abs(hash) % colors.length;
  const backgroundColor = colors[colorIndex];

  return (
    <div
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        backgroundColor,
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.4,
        fontWeight: 'bold',
        fontFamily: "var(--sans, 'IBM Plex Sans', sans-serif)",
        flexShrink: 0,
        ...style
      }}
    >
      {initial}
    </div>
  );
}
