import React from 'react';

interface TurebNexLogoProps {
  size?: number;
  className?: string;
}

export const TurebNexLogo: React.FC<TurebNexLogoProps> = ({ size = 28, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* 12-tooth precision outer gear contour */}
      <path
        d="M32 4L36.2 7.1L41.4 5.8L44.2 10.2L49.5 11.4L50.1 16.7L54.6 19.9L52.8 25L56 29.8L52.8 34.6L54.6 39.7L50.1 42.9L49.5 48.2L44.2 49.4L41.4 53.8L36.2 52.5L32 55.6L27.8 52.5L22.6 53.8L19.8 49.4L14.5 48.2L13.9 42.9L9.4 39.7L11.2 34.6L8 29.8L11.2 25L9.4 19.9L13.9 16.7L14.5 11.4L19.8 10.2L22.6 5.8L27.8 7.1L32 4Z"
        fill="var(--tn-panel)"
        stroke="var(--tn-primary)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Hexagonal precision casing */}
      <polygon
        points="32,12 47,20.8 47,38.8 32,47.6 17,38.8 17,20.8"
        fill="var(--tn-bg)"
        stroke="var(--tn-secondary)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* 6-blade geometric turbine rotor */}
      <g transform="translate(32,29.8)">
        <path d="M0 -2.2 C2.4 -7.5, 8.2 -10.8, 11.6 -8.4 C8.2 -3.6, 4.2 -1.6, 1.8 0 Z" fill="var(--tn-highlight)" />
        <path d="M0 -2.2 C2.4 -7.5, 8.2 -10.8, 11.6 -8.4 C8.2 -3.6, 4.2 -1.6, 1.8 0 Z" fill="var(--tn-secondary)" transform="rotate(60)" />
        <path d="M0 -2.2 C2.4 -7.5, 8.2 -10.8, 11.6 -8.4 C8.2 -3.6, 4.2 -1.6, 1.8 0 Z" fill="var(--tn-highlight)" transform="rotate(120)" />
        <path d="M0 -2.2 C2.4 -7.5, 8.2 -10.8, 11.6 -8.4 C8.2 -3.6, 4.2 -1.6, 1.8 0 Z" fill="var(--tn-secondary)" transform="rotate(180)" />
        <path d="M0 -2.2 C2.4 -7.5, 8.2 -10.8, 11.6 -8.4 C8.2 -3.6, 4.2 -1.6, 1.8 0 Z" fill="var(--tn-highlight)" transform="rotate(240)" />
        <path d="M0 -2.2 C2.4 -7.5, 8.2 -10.8, 11.6 -8.4 C8.2 -3.6, 4.2 -1.6, 1.8 0 Z" fill="var(--tn-secondary)" transform="rotate(300)" />
        <circle r="4.1" fill="var(--tn-bg)" stroke="var(--tn-text)" strokeWidth="1.6" />
        <circle r="1.4" fill="var(--tn-highlight)" />
      </g>
    </svg>
  );
};
