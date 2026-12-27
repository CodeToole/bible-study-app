interface OpenBookLogoProps {
  size?: number;
  className?: string;
}

/** Crisp gold open-book emblem used on the welcome screen and in the header brand. */
export function OpenBookLogo({ size = 120, className }: OpenBookLogoProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size * 0.72}
      viewBox="0 0 120 86"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="ob-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f8e3a1" />
          <stop offset="0.55" stopColor="#e2b95b" />
          <stop offset="1" stopColor="#c89a36" />
        </linearGradient>
      </defs>
      {/* Pages */}
      <path
        d="M60 22 C50 14, 34 11, 12 14 L12 66 C34 63, 50 66, 60 74 C70 66, 86 63, 108 66 L108 14 C86 11, 70 14, 60 22 Z"
        fill="url(#ob-gold)"
        fillOpacity="0.12"
        stroke="url(#ob-gold)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Spine */}
      <path d="M60 22 V74" stroke="url(#ob-gold)" strokeWidth="3" strokeLinecap="round" />
      {/* Text lines, left page */}
      <path d="M22 26 C34 24, 44 26, 51 30" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      <path d="M22 36 C34 34, 44 36, 51 40" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      <path d="M22 46 C34 44, 44 46, 51 50" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      <path d="M22 56 C34 54, 44 56, 51 60" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      {/* Text lines, right page */}
      <path d="M98 26 C86 24, 76 26, 69 30" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      <path d="M98 36 C86 34, 76 36, 69 40" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      <path d="M98 46 C86 44, 76 46, 69 50" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      <path d="M98 56 C86 54, 76 56, 69 60" stroke="url(#ob-gold)" strokeWidth="2" strokeLinecap="round" opacity="0.85" />
      {/* Small cross above the spine */}
      <path d="M60 3 V13 M56 6.5 H64" stroke="url(#ob-gold)" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
