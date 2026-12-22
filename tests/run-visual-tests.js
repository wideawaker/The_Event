const { chromium } = require('playwright');

const DESKTOP_SIZES = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1722x850', width: 1722, height: 850 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1366x768', width: 1366, height: 768 },
];

const MOBILE_SIZES = [
  { name: '430x932', width: 430, height: 932 },
  { name: '390x844', width: 390, height: 844 },
  { name: '375x812', width: 375, height: 812 },
  { name: '360x800', width: 360, height: 800 },
];

const PAGES = [
  { name: 'homepage', path: '/' },
  { name: 'the-event', path: '/the-event/' },
  { name: 'escape-velocity-v1', path: '/escape-velocity/' },
  { name: 'escape-velocity-v2', path: '/escape-velocity-v2/' },
  { name: 'author', path: '/author.html' },
  { name: 'journal', path: '/blog/' },
  { name: 'phase-transition', path: '/blog/the-phase-transition/' },
  { name: 'ev1-bioelectricity', path: '/blog/escape-velocity-bioelectricity-morphogenesis/' },
  { name: 'ev2-planetary', path: '/blog/escape-velocity-volume-2/' },
  { name: 'synthesis', path: '/blog/synthesis-ouroboros-to-planetary-mind/' },
  { name: 'decoding-political-order', path: '/blog/decoding-political-order-cybernetics-authority/' },
];

const BASE_URL = 'http://localhost:8000';

async function runTests() {
  const browser = await chromium.launch();
  const results = {
    screenshots: [],
    jsErrors: [],
    overflowIssues: [],
    failedPages: [],
  };

  for (const size of [...DESKTOP_SIZES, ...MOBILE_SIZES]) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
    });

    context.on('pageerror', err => {
      results.jsErrors.push({
        page: results.currentPage,
        text: err.message,
      });
    });

    for (const page of PAGES) {
      const pageObj = await context.newPage();
      results.currentPage = `${page.name}@${size.name}`;
      pageObj.on('console', msg => {
        if (msg.type() === 'error') {
          results.jsErrors.push({
            page: results.currentPage,
            text: msg.text(),
          });
        }
      });

      try {
        await pageObj.goto(`${BASE_URL}${page.path}`, { waitUntil: 'networkidle', timeout: 30000 });
        await pageObj.waitForTimeout(2000);

        const overflow = await pageObj.evaluate(() => {
          const body = document.body;
          const html = document.documentElement;
          const viewportWidth = window.innerWidth;
          return {
            bodyOverflow: body.scrollWidth > viewportWidth,
            htmlOverflow: html.scrollWidth > viewportWidth,
            bodyScrollWidth: body.scrollWidth,
            htmlScrollWidth: html.scrollWidth,
            viewportWidth,
          };
        });

        if (overflow.bodyOverflow || overflow.htmlOverflow) {
          results.overflowIssues.push({
            page: results.currentPage,
            ...overflow,
          });
        }

        const screenshotPath = `tests/screenshots/${page.name}_${size.name}.png`;
        await pageObj.screenshot({ path: screenshotPath, fullPage: true });
        results.screenshots.push({
          page: page.name,
          size: size.name,
          path: screenshotPath,
        });

        const hasCanvas = await pageObj.locator('canvas').count() > 0;
        if (!hasCanvas && page.path === '/') {
          results.failedPages.push({
            page: page.name,
            size: size.name,
            issue: 'No canvas element found on homepage',
          });
        }
      } catch (err) {
        results.failedPages.push({
          page: page.name,
          size: size.name,
          issue: err.message,
        });
      } finally {
        await pageObj.close();
      }
    }

    await context.close();
  }

  await browser.close();

  console.log('\n=== RESPONSIVE TEST SUMMARY ===');
  console.log(`Screenshots captured: ${results.screenshots.length}`);
  console.log(`JS errors: ${results.jsErrors.length}`);
  console.log(`Overflow issues: ${results.overflowIssues.length}`);
  console.log(`Failed pages: ${results.failedPages.length}`);

  if (results.jsErrors.length > 0) {
    console.log('\n--- JS ERRORS ---');
    results.jsErrors.forEach(e => console.log(`  [${e.page}] ${e.text}`));
  }

  if (results.overflowIssues.length > 0) {
    console.log('\n--- OVERFLOW ISSUES ---');
    results.overflowIssues.forEach(e => console.log(`  [${e.page}] bodyOverflow=${e.bodyOverflow} htmlOverflow=${e.htmlOverflow} viewport=${e.viewportWidth} bodyScroll=${e.bodyScrollWidth}`));
  }

  if (results.failedPages.length > 0) {
    console.log('\n--- FAILED PAGES ---');
    results.failedPages.forEach(e => console.log(`  [${e.page}@${e.size}] ${e.issue}`));
  }

  if (results.jsErrors.length === 0 && results.overflowIssues.length === 0 && results.failedPages.length === 0) {
    console.log('\nALL TESTS PASSED');
  }

  return results;
}

runTests().catch(err => {
  console.error('Test runner failed:', err);
  process.exit(1);
});