import React from "react";

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export function BrandMark({ size = 28, className }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M22 10H106L118 22V106L106 118H22L10 106V22L22 10Z"
        fill="#15181E"
        stroke="#2E3440"
        strokeWidth="4"
      />
      <rect
        x="22"
        y="22"
        width="84"
        height="84"
        rx="10"
        fill="#090A0C"
        stroke="#272B35"
        strokeWidth="2"
      />
      <path d="M26 30H94L102 44H26V30Z" fill="#1D2129" />
      <path d="M36 30L46 44H58L48 30H36Z" fill="#DCE0E8" />
      <path d="M64 30L74 44H86L76 30H64Z" fill="#DCE0E8" />
      <path d="M30 56V50H36" stroke="#DCE0E8" strokeWidth="3" strokeLinecap="square" />
      <path d="M98 56V50H92" stroke="#DCE0E8" strokeWidth="3" strokeLinecap="square" />
      <path d="M30 92V98H36" stroke="#DCE0E8" strokeWidth="3" strokeLinecap="square" />
      <path d="M98 92V98H92" stroke="#DCE0E8" strokeWidth="3" strokeLinecap="square" />
      <rect x="34" y="61" width="24" height="10" rx="2" fill="#2E3440" />
      <rect x="66" y="61" width="28" height="10" rx="2" fill="#26A9E0" />
      <rect x="34" y="77" width="38" height="10" rx="2" fill="#26B87A" />
      <rect x="78" y="77" width="16" height="10" rx="2" fill="#5E8BE0" />
      <polygon points="56,48 68,48 62,56" fill="#E5A428" />
      <rect x="60.5" y="54" width="3" height="44" rx="1" fill="#E5A428" />
    </svg>
  );
}
