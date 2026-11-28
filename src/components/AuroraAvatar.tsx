import React from "react";

interface AuroraAvatarProps {
  size?: number;
  className?: string;
}

export const AuroraAvatar: React.FC<AuroraAvatarProps> = ({
  size = 36,
  className = "",
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle
        cx="24"
        cy="24"
        r="22"
        fill="var(--panel-2)"
        stroke="var(--brass)"
        strokeWidth="1.5"
      />
      <circle
        cx="24"
        cy="24"
        r="16"
        stroke="var(--teal)"
        strokeWidth="0.9"
        strokeDasharray="2 3"
      />
      <path
        d="M24 9 L28 20 L39 24 L28 28 L24 39 L20 28 L9 24 L20 20 Z"
        fill="var(--brass-soft)"
        stroke="var(--brass)"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="24" r="3.5" fill="var(--teal)" />
    </svg>
  );
};
