import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { PUBLIC_PAGE_METADATA } from '../src/constants/public-pages';
import { RECRUITMENT_ROLES } from '../src/constants/recruitment';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

type LocalizedText = { en?: string; vn?: string; vi?: string } | string;

type MenuProduct = {
  name: LocalizedText;
  description?: LocalizedText | null;
  price?: number;
  image?: string | null;
  isActive?: boolean;
  productImage?: { secureUrl?: string | null; url?: string | null } | null;
};

type MenuCategory = {
  name: LocalizedText;
  products?: MenuProduct[];
};

type SeoMenuItem = { name: string; price?: number; description?: string; image?: string };
type SeoMenuSection = { name: string; items: SeoMenuItem[] };

const localizedText = (value: LocalizedText | undefined | null): string =>
  typeof value === 'string' ? value : value?.vn ?? value?.vi ?? value?.en ?? '';

const formatPriceVnd = (price: number): string =>
  `${new Intl.NumberFormat('vi-VN').format(price)} ₫`;

const MENU_API_BASE_URL = (process.env.VITE_API_BASE_URL ?? 'https://api.mix-food.io.vn').replace(/\/$/, '');
const MENU_FETCH_TIMEOUT_MS = 8000;

// Fetch the live menu once at build time so /menu ships real dish names and
// prices in its static HTML. Any failure falls back to the generic content —
// a menu fetch must never break the build.
async function fetchMenuCategories(): Promise<MenuCategory[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MENU_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(`${MENU_API_BASE_URL}/categories`, { signal: controller.signal });
    if (!response.ok) {
      console.warn(`[mixfood-seo-pages] Menu fetch failed: HTTP ${response.status} — /menu keeps generic content.`);
      return [];
    }
    const data: unknown = await response.json();
    return Array.isArray(data) ? (data as MenuCategory[]) : [];
  } catch (error) {
    console.warn(`[mixfood-seo-pages] Menu fetch failed (${error instanceof Error ? error.message : 'unknown error'}) — /menu keeps generic content.`);
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

function menuSections(categories: MenuCategory[]): SeoMenuSection[] {
  return categories
    .map((category) => ({
      name: localizedText(category.name),
      items: (category.products ?? [])
        .filter((item) => item.isActive !== false && localizedText(item.name))
        .map((item) => {
          const description = localizedText(item.description);
          const image = item.image ?? item.productImage?.secureUrl ?? item.productImage?.url ?? undefined;
          return {
            name: localizedText(item.name),
            ...(typeof item.price === 'number' ? { price: item.price } : {}),
            ...(description ? { description } : {}),
            ...(image && image.startsWith('http') ? { image } : {}),
          };
        }),
    }))
    .filter((section) => section.name && section.items.length > 0);
}

function menuListHtml(sections: SeoMenuSection[]): string {
  return sections.map((section) => {
    const rows = section.items.map((item) => `<li>${escapeHtml(item.name)}${item.price !== undefined ? ` — ${escapeHtml(formatPriceVnd(item.price))}` : ''}</li>`).join('');
    return `<section><h2>${escapeHtml(section.name)}</h2><ul>${rows}</ul></section>`;
  }).join('');
}

function menuJsonLd(site: string, sections: SeoMenuSection[]): string {
  const menu = {
    '@context': 'https://schema.org',
    '@type': 'Menu',
    '@id': `${site}/menu#menu`,
    name: 'Thực đơn Mix Food',
    url: `${site}/menu`,
    inLanguage: 'vi-VN',
    hasMenuSection: sections.map((section) => ({
      '@type': 'MenuSection',
      name: section.name,
      hasMenuItem: section.items.map((item) => ({
        '@type': 'MenuItem',
        name: item.name,
        ...(item.description ? { description: item.description } : {}),
        ...(item.price !== undefined ? { offers: { '@type': 'Offer', price: item.price, priceCurrency: 'VND' } } : {}),
        ...(item.image ? { image: item.image } : {}),
      })),
    })),
  };
  return JSON.stringify(menu).replace(/</g, '\\u003c');
}

// Serve real route metadata and evergreen content before JavaScript loads.
// Live vacancies and JobPosting markup remain API-driven to avoid stale jobs.
export function seoPages(siteUrl: string): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'mixfood-seo-pages',
    apply: 'build',
    configResolved(resolved) { config = resolved; },
    async closeBundle() {
      const outDir = path.resolve(config.root, config.build.outDir);
      const template = await readFile(path.join(outDir, 'index.html'), 'utf8');
      const site = new URL(siteUrl).origin;
      const sections = menuSections(await fetchMenuCategories());
      const menuHtml = sections.length > 0 ? menuListHtml(sections) : '';
      const menuLd = sections.length > 0 ? menuJsonLd(site, sections) : '';
      for (const [route, page] of Object.entries(PUBLIC_PAGE_METADATA)) {
        const canonical = `${site}${route}`;
        let html = template.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(page.title)}</title>`);
        const values: Record<string, string> = {
          description: page.description,
          'og:title': page.title, 'og:description': page.description, 'og:url': canonical,
          'twitter:title': page.title, 'twitter:description': page.description, 'twitter:url': canonical,
          'og:image': `${site}/social-share.jpg`, 'og:image:secure_url': `${site}/social-share.jpg`,
          'twitter:image': `${site}/social-share.jpg`,
        };
        html = html.replace(/<meta\s+(?:name|property)="([^"]+)"\s+content="[^"]*"\s*\/?>(\s*)/g,
          (tag, key: string, whitespace: string) => values[key] === undefined ? tag : tag.replace(/content="[^"]*"/, `content="${escapeHtml(values[key])}"`) + whitespace);
        html = html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>(\s*)/, `<link rel="canonical" href="${escapeHtml(canonical)}" />$1`);
        const role = Object.values(RECRUITMENT_ROLES).find((entry) => route === `/careers/${entry.slug}`);
        const links = route.startsWith('/careers')
          ? Object.values(RECRUITMENT_ROLES).map((entry) => `<li><a href="/careers/${entry.slug}">${escapeHtml(entry.vn)}</a>: ${escapeHtml(entry.description)}</li>`).join('')
          : '<li><a href="/menu">Thực đơn</a></li><li><a href="/booking">Đặt bàn</a></li><li><a href="/careers">Tuyển dụng tại Đà Nẵng</a></li>';
        let content = `<main><nav><a href="/">Mix Food</a> · <a href="/careers">Tuyển dụng</a></nav><h1>${escapeHtml(page.breadcrumbName ?? page.title)}</h1><p>${escapeHtml(page.description)}</p>${role ? `<p>${escapeHtml(role.description)}</p>` : ''}<ul>${links}</ul>${route.startsWith('/careers') ? '<p>Số lượng và tình trạng tuyển dụng được cập nhật khi tải trang. Gửi hồ sơ qua email, ghi rõ vị trí và ca làm mong muốn.</p><a href="mailto:mixfood1708@gmail.com">mixfood1708@gmail.com</a>' : ''}</main>`;
        if (route === '/menu' && menuHtml) content = content.replace('</main>', `${menuHtml}</main>`);
        html = html.replace('<div id="root"></div>', `<div id="root">${content}</div>`);
        if (route === '/menu' && menuLd) html = html.replace('</head>', `<script type="application/ld+json">${menuLd}</script>\n  </head>`);
        // Keep structured-data URLs aligned with the configured canonical origin.
        html = html.replaceAll('https://mix-food.io.vn', site);
        const destination = route === '/' ? outDir : path.join(outDir, route.slice(1));
        await mkdir(destination, { recursive: true });
        await writeFile(path.join(destination, 'index.html'), html);
      }
      const lastmod = new Date().toISOString().slice(0, 10);
      const locations = Object.keys(PUBLIC_PAGE_METADATA).map((route) => `<url><loc>${escapeHtml(`${site}${route}`)}</loc><lastmod>${lastmod}</lastmod></url>`).join('\n');
      await writeFile(path.join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locations}\n</urlset>\n`);
      const robots = await readFile(path.join(outDir, 'robots.txt'), 'utf8');
      await writeFile(path.join(outDir, 'robots.txt'), robots.replace(/^Sitemap:.*$/m, `Sitemap: ${site}/sitemap.xml`));
    },
  };
}
