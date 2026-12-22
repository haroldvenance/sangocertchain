import { useEffect, useState } from 'react';

/**
 * Logo SangoCertChain.
 * - Charge `/SangoCertChain.png` (déposé dans `web/public/`).
 * - Fallback SVG inline si le PNG est absent ou échoue à charger.
 * - Aucun flash : SVG rendu immédiatement, PNG remplace dès qu'il est prêt.
 * - `aria-hidden` sur le SVG (décoratif) ; `alt` sur l'<img>.
 */
export interface LogoProps {
  /** Taille (côté carré) en pixels. */
  size?: number;
  /** Classe CSS additionnelle. */
  className?: string;
  /** Texte alternatif (accessibilité). */
  alt?: string;
  /** Filigrane : rendu monochrome violet (utile sur le certificat). */
  variant?: 'color' | 'mono';
}

const PNG_SRC = '/SangoCertChain.png';

export function Logo({
  size = 30,
  className,
  alt = 'SangoCertChain',
  variant = 'color',
}: LogoProps) {
  const [usePng, setUsePng] = useState(false);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) setUsePng(true);
    };
    img.onerror = () => {
      if (active) setUsePng(false);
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
        style={{
          display: 'block',
          objectFit: 'contain',
          height: size,
          width: 'auto',
          maxHeight: size,
          filter: variant === 'mono' ? 'grayscale(1) brightness(0.45) sepia(1) hue-rotate(230deg) saturate(3)' : undefined,
        }}
        decoding="async"
        loading="eager"
        draggable={false}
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
      style={{ display: 'block', flexShrink: 0 }}
    >
      <rect width="32" height="32" rx="7" fill="#4C1D95" />
      <path
        d="M9 16.5l4.5 4.5L23 11"
        stroke="#16A34A"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Logo SangoCertChain en version texte pour le header.
 * Affiche l'image + nom + sous-titre (dégradé marketing).
 */
export function LogoBrand({
  height = 40,
  showTagline = true,
}: {
  height?: number;
  showTagline?: boolean;
}) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <Logo size={height} />
      <span
        style={{
          display: 'flex',
          flexDirection: 'column',
          lineHeight: 1.15,
          minWidth: 0,
        }}
      >
        <strong
          style={{
            fontSize: 17,
            fontWeight: 800,
            letterSpacing: '-0.01em',
            color: 'var(--color-text-heading, #3B1380)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          SangoCertChain
        </strong>
        {showTagline && (
          <small
            style={{
              fontSize: 10,
              color: 'var(--color-text-muted, #6A668C)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            Certification numérique infalsifiable
          </small>
        )}
      </span>
    </span>
  );
}