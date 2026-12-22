const { chromium } = require('playwright');

const SIZES = [
  { name: 'desktop-1722x850', width: 1722, height: 850 },
  { name: 'desktop-1366x768', width: 1366, height: 768 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'mobile-390x844', width: 390, height: 844 },
];

const PAGES = [
  { name: 'homepage', path: '/' },
  { name: 'blog', path: '/blog/' },
  { name: 'the-event', path: '/the-event/' },
  { name: 'escape-velocity-v1', path: '/escape-velocity/' },
  { name: 'escape-velocity-v2', path: '/escape-velocity-v2/' },
  { name: 'author', path: '/author.html' },
  { name: 'phase-transition', path: '/blog/the-phase-transition/' },
];

const BASE_URL = 'http://localhost:8000';

async function runAudit() {
  const browser = await chromium.launch();
  const results = [];

  for (const size of SIZES) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
    });

    for (const page of PAGES) {
      const pageObj = await context.newPage();
      try {
        await pageObj.goto(`${BASE_URL}${page.path}`, { waitUntil: 'networkidle', timeout: 30000 });
        await pageObj.waitForTimeout(1500);

        const screenshotPath = `tests/layout-${page.name}_${size.name}.png`;
        await pageObj.screenshot({ path: screenshotPath, fullPage: false });

        // Measure visible content above fold
        const aboveFold = await pageObj.evaluate(() => {
          const header = document.querySelector('.site-header');
          const headerHeight = header ? header.getBoundingClientRect().height : 0;
          const firstHeading = document.querySelector('h1');
          const firstHeadingTop = firstHeading ? firstHeading.getBoundingClientRect().top : -1;
          const firstContentBelowHeader = document.querySelector('.hero, .pub-environment, .section-lg, main > article');
          const firstContentTop = firstContentBelowHeader ? firstContentBelowHeader.getBoundingClientRect().top : -1;
          const viewportHeight = window.innerHeight;
          const bodyScroll = document.body.scrollHeight;

          return {
            headerHeight,
            firstHeadingTop,
            firstContentTop,
            viewportHeight,
            bodyScrollHeight: bodyScroll,
            whitespaceAboveHeading: firstHeadingTop > 0 ? firstHeadingTop - headerHeight : 0,
          };
        });

        results.push({
          page: page.name,
          size: size.name,
          ...aboveFold,
        });
      } catch (err) {
        results.push({ page: page.name, size: size.name, error: err.message });
      } finally {
        await pageObj.close();
      }
    }

    await context.close();
  }

  await browser.close();

  console.log('\n=== LAYOUT AUDIT RESULTS ===\n');
  results.forEach(r => {
    if (r.error) {
      console.log(`${r.page}@${r.size}: ERROR - ${r.error}`);
    } else {
      console.log(`${r.page}@${r.size}: header=${r.headerHeight}px, headingTop=${r.firstHeadingTop}px, contentTop=${r.firstContentTop}px, viewport=${r.viewportHeight}px, whitespaceAboveHeading=${r.whitespaceAboveHeading}px`);
    }
  });

  return results;
}

runAudit().catch(err => {
  console.error('Audit failed:', err);
  process.exit(1);
});