import { useEffect, useState } from 'react';

/**
 * Logo SangoCertChain.
 * - Charge `/SangoCertChain.png` (déposé dans `web/public/`).
 * - Fallback SVG inline si le PNG est absent ou échoue à charger.
 * - Aucun flash : SVG rendu immédiatement, PNG remplace dès qu'il est prêt.
 * - `aria-hidden` sur le SVG (décoratif) ; `alt` sur l'<img>.
 */
export interface LogoProps {
  size?: number;
  className?: string;
  alt?: string;
}

const PNG_SRC = '/SangoCertChain.png';

export function Logo({ size = 30, className, alt = 'SangoCertChain' }: LogoProps) {
  const [usePng, setUsePng] = useState(false);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) setUsePng(true);
    };
    img.src = PNG_SRC;
    return () => {
      active = false;
    };
  }, []);

  if (usePng) {
    return (
      <img
        src={PNG_SRC}
        alt={alt}
        width={size}
        height={size}
        className={className}
        style={{ display: 'block', objectFit: 'contain' }}
        decoding="async"
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="7" fill="#173B67" />
      <path
        d="M9 16.5l4.5 4.5L23 11"
        stroke="#16A6A1"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}