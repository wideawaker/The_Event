const { chromium } = require('playwright');

async function measure() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1722, height: 850 },
    deviceScaleFactor: 1,
  });

  const page = await context.newPage();
  await page.goto('http://localhost:8000/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(2000);

  const measurements = await page.evaluate(() => {
    const header = document.querySelector('.site-header');
    const hero = document.querySelector('.hero');
    const canvas = document.querySelector('#hero-canvas');
    const h1 = document.querySelector('.hero h1');
    const lead = document.querySelector('.hero .lead');
    const buttons = document.querySelector('.hero-actions');
    const booksSection = document.querySelector('#books');

    const getRect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height, width: r.width };
    };

    return {
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      header: getRect(header),
      hero: getRect(hero),
      canvas: getRect(canvas),
      h1: getRect(h1),
      lead: getRect(lead),
      buttons: getRect(buttons),
      booksSection: getRect(booksSection),
    };
  });

  console.log(JSON.stringify(measurements, null, 2));

  await page.screenshot({ path: 'tests/hero-desktop-before.png', fullPage: true });
  await browser.close();
}

measure().catch(err => {
  console.error('Measurement failed:', err);
  process.exit(1);
});