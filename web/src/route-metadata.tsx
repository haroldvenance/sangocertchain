import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export const SEO_ORIGIN = 'https://sangocertchain.sangotech.net';
const brand = 'SangoCertChain';

export const PUBLIC_SEO_PAGES: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'Certificats numériques vérifiables | SangoCertChain',
    description: 'Émettez, partagez et vérifiez des certificats numériques avec une preuve d’intégrité ancrée sur la blockchain.',
  },
  '/explorer': {
    title: 'Explorateur public des ancrages | SangoCertChain',
    description: 'Consultez les preuves publiques des certificats ancrés sur la blockchain par SangoCertChain.',
  },
  '/confidentialite': {
    title: 'Politique de confidentialité | SangoCertChain',
    description: 'Consultez la politique de confidentialité et les informations relatives aux données personnelles de SangoCertChain.',
  },
  '/conditions': {
    title: 'Conditions d’utilisation | SangoCertChain',
    description: 'Consultez les conditions d’utilisation de la plateforme SangoCertChain.',
  },
  '/mentions-legales': {
    title: 'Mentions légales | SangoCertChain',
    description: 'Informations légales relatives au service SangoCertChain.',
  },
};

const privateRoute = (path: string) =>
  path === '/verify' || path.startsWith('/verify/') ||
  path === '/mes-certificats' || path.startsWith('/mes-certificats/') ||
  path === '/espace' || path.startsWith('/espace/') ||
  path === '/app' || path.startsWith('/app/') ||
  ['/connexion', '/inscription', '/mot-de-passe-oublie'].includes(path) ||
  path === '/reset' || path.startsWith('/reset/') ||
  path === '/invitation' || path.startsWith('/invitation/');

function setMeta(selector: string, content: string) {
  const element = document.head.querySelector<HTMLMetaElement>(selector);
  if (element) element.content = content;
}

export function RouteMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const page = PUBLIC_SEO_PAGES[pathname];
    const isPrivate = !page || privateRoute(pathname);
    const title = page?.title ?? (pathname.startsWith('/verify/') ? 'Vérification de certificat' : brand);
    const description = page?.description ?? 'Consultez les services de certification numérique SangoCertChain.';

    document.title = title;
    setMeta('meta[name="description"]', description);
    setMeta('meta[name="robots"]', isPrivate ? 'noindex, nofollow' : 'index, follow');
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', description);
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (isPrivate) {
      canonical?.remove();
      document.head.querySelector('meta[property="og:url"]')?.setAttribute('content', SEO_ORIGIN);
    } else {
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.append(canonical);
      }
      canonical.href = `${SEO_ORIGIN}${pathname}`;
      document.head.querySelector('meta[property="og:url"]')?.setAttribute('content', canonical.href);
    }
  }, [pathname]);

  return null;
}
