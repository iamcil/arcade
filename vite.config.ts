import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function assembleSingleFileHtml(
  rawHtml: string,
  css: string,
  js: string,
  projectRoot: string
): string {
  const logoPath = path.resolve(projectRoot, 'logo.svg');
  const logoSvg = fs.existsSync(logoPath)
    ? fs.readFileSync(logoPath, 'utf8').trim()
    : '';
  const iconDataUri = logoSvg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSvg)}`
    : '';

  let html = rawHtml;

  // Remove external Google Fonts links so offline startup never blocks on network
  html = html.replace(
    /<link\b[^>]*href=["']https:\/\/fonts\.(?:googleapis|gstatic)\.com[^"']*["'][^>]*>\s*/gi,
    ''
  );

  // Replace favicon with inline SVG data URI and mark document as standalone
  const headExtras = [
    '<meta name="arcade-standalone" content="true" />',
    iconDataUri
      ? `<link rel="icon" type="image/svg+xml" href="${iconDataUri}" />`
      : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  if (/<link\b[^>]*rel=["']icon["'][^>]*>/i.test(html)) {
    html = html.replace(
      /<link\b[^>]*rel=["']icon["'][^>]*>/i,
      () => headExtras
    );
  } else {
    html = html.replace('</head>', () => `    ${headExtras}\n  </head>`);
  }

  // Remove external stylesheet and modulepreload links
  html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>\s*/gi, '');
  html = html.replace(/<link\b[^>]*rel=["']modulepreload["'][^>]*>\s*/gi, '');

  // Remove external module script tag
  html = html.replace(
    /<script\b[^>]*type=["']module["'][^>]*src=["'][^"']+["'][^>]*><\/script>\s*/gi,
    ''
  );

  // Inline compiled CSS in <head>
  const safeCss = css.replace(/<\/style/gi, '<\\/style');
  html = html.replace(
    '</head>',
    () => `    <style>\n${safeCss}\n    </style>\n  </head>`
  );

  // Inline bundled JS as a classic IIFE script at the end of <body> for file:// offline support
  const safeJs = js.replace(/<\/script/gi, '<\\/script');
  html = html.replace(
    '</body>',
    () =>
      `    <script>\n(function () {\n'use strict';\n${safeJs}\n})();\n    </script>\n  </body>`
  );

  return html;
}

function createEmitSingleFilePlugin(
  projectRoot: string,
  onGenerated?: (html: string) => void
): Plugin {
  return {
    name: 'arcade-emit-single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = bundle['index.html'];
      if (!htmlAsset || htmlAsset.type !== 'asset') return;

      const rawHtml =
        typeof htmlAsset.source === 'string'
          ? htmlAsset.source
          : Buffer.from(htmlAsset.source).toString('utf8');

      const cssParts: string[] = [];
      let entryJs = '';

      for (const item of Object.values(bundle)) {
        if (item.type === 'asset' && item.fileName.endsWith('.css')) {
          cssParts.push(
            typeof item.source === 'string'
              ? item.source
              : Buffer.from(item.source).toString('utf8')
          );
        } else if (item.type === 'chunk' && item.isEntry) {
          entryJs = item.code;
        }
      }

      if (!entryJs) return;

      const singleHtml = assembleSingleFileHtml(
        rawHtml,
        cssParts.join('\n'),
        entryJs,
        projectRoot
      );

      onGenerated?.(singleHtml);

      this.emitFile({
        type: 'asset',
        fileName: 'arcade.html',
        source: singleHtml,
      });
    },
  };
}

function createDevSingleFileMiddlewarePlugin(projectRoot: string): Plugin {
  let cachedHtml: string | null = null;
  let pendingBuild: Promise<string> | null = null;

  return {
    name: 'arcade-dev-single-file',
    apply: 'serve',
    configureServer(server) {
      const invalidateIfRelevant = (filePath: string) => {
        const normalized = filePath.replace(/\\/g, '/');
        if (
          normalized.includes('/src/') ||
          normalized.endsWith('/index.html') ||
          normalized.endsWith('/logo.svg')
        ) {
          cachedHtml = null;
        }
      };

      server.watcher.on('change', invalidateIfRelevant);
      server.watcher.on('add', invalidateIfRelevant);
      server.watcher.on('unlink', invalidateIfRelevant);

      server.middlewares.use(async (req, res, next) => {
        const reqPath = (req.url ?? '').split('?')[0];
        if (reqPath !== '/arcade.html') {
          next();
          return;
        }

        try {
          if (!cachedHtml) {
            if (!pendingBuild) {
              pendingBuild = (async () => {
                let captured = '';

                await build({
                  configFile: false,
                  root: projectRoot,
                  base: './',
                  logLevel: 'silent',
                  plugins: [
                    react(),
                    tailwindcss(),
                    createEmitSingleFilePlugin(projectRoot, (html) => {
                      captured = html;
                    }),
                  ],
                  build: {
                    write: false,
                    emptyOutDir: false,
                  },
                });

                if (!captured) {
                  throw new Error('Failed to build single-file arcade.html');
                }
                cachedHtml = captured;
                return captured;
              })().finally(() => {
                pendingBuild = null;
              });
            }
            await pendingBuild;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="arcade.html"');
          res.setHeader('Cache-Control', 'no-store');
          res.end(cachedHtml);
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    createEmitSingleFilePlugin(rootDir),
    createDevSingleFileMiddlewarePlugin(rootDir),
  ],
  server: {
    port: 3000,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
