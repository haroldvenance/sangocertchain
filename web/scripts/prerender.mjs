import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';

const rootDir = process.cwd();
const distDir = resolve(rootDir, 'dist');
const vite = await createServer({
  configFile: resolve(rootDir, 'vite.config.ts'),
  mode: 'production',
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true },
});

try {
  const [{ default: App }, { I18nProvider }, { MemoryRouter }, { ErrorBoundary, OfflineBanner }, { Toaster }, { RouteFocus }, seo] = await Promise.all([
    vite.ssrLoadModule('/src/App.tsx'),
    vite.ssrLoadModule('/src/i18n.tsx'),
    import('react-router-dom'),
    vite.ssrLoadModule('/src/error-boundary.tsx'),
    vite.ssrLoadModule('/src/ui/overlay.tsx'),
    vite.ssrLoadModule('/src/a11y.tsx'),
    vite.ssrLoadModule('/src/route-metadata.tsx'),
  ]);
  const template = await readFile(resolve(distDir, 'index.html'), 'utf8');
  const escapeHtml = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

  for (const [route, page] of Object.entries(seo.PUBLIC_SEO_PAGES)) {
    const appHtml = renderToString(createElement(seoRenderTree, {
      App, I18nProvider, MemoryRouter, ErrorBoundary, OfflineBanner, Toaster, RouteFocus, route,
    }));
    const canonical = `${seo.SEO_ORIGIN}${route}`;
    const html = template
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(page.title)}</title>`)
      .replace(/<meta name="description"[\s\S]*?\/>/, `<meta name="description" content="${escapeHtml(page.description)}" />`)
      .replace(/<meta name="robots"[^>]*\/>/, '<meta name="robots" content="index, follow" />')
      .replace(/<link rel="canonical"[^>]*\/>/, `<link rel="canonical" href="${canonical}" />`)
      .replace(/<meta property="og:title"[^>]*\/>/, `<meta property="og:title" content="${escapeHtml(page.title)}" />`)
      .replace(/<meta property="og:description"[^>]*\/>/, `<meta property="og:description" content="${escapeHtml(page.description)}" />`)
      .replace(/<meta property="og:url"[^>]*\/>/, `<meta property="og:url" content="${canonical}" />`)
      .replace(/<meta name="twitter:title"[^>]*\/>/, `<meta name="twitter:title" content="${escapeHtml(page.title)}" />`)
      .replace(/<meta name="twitter:description"[^>]*\/>/, `<meta name="twitter:description" content="${escapeHtml(page.description)}" />`)
      .replace('<div id="root"></div>', `<div id="root" data-prerendered="true">${appHtml}</div>`);

    const outputPath = route === '/' ? resolve(distDir, 'index.html') : resolve(distDir, `${route.slice(1)}.html`);
    await mkdir(resolve(outputPath, '..'), { recursive: true });
    await writeFile(outputPath, html);
  }
} finally {
  await vite.close();
}

function seoRenderTree({ App, I18nProvider, MemoryRouter, ErrorBoundary, OfflineBanner, Toaster, RouteFocus, route }) {
  return createElement(ErrorBoundary, null,
    createElement(I18nProvider, null,
      createElement(OfflineBanner),
      createElement(MemoryRouter, { initialEntries: [route] },
        createElement(RouteFocus),
        createElement(App),
        createElement(Toaster),
      ),
    ),
  );
}
