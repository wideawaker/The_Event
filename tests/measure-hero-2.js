const { chromium } = require('playwright');

async function measure() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1722, height: 850 },
    deviceScaleFactor: 1,
  });

  const page = await context.newPage();
  await page.goto('http://localhost:8000/', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(3000);

  const styles = await page.evaluate(() => {
    const getComputed = (el) => {
      if (!el) return null;
      const s = window.getComputedStyle(el);
      return {
        fontSize: s.fontSize,
        lineHeight: s.lineHeight,
        width: s.width,
        height: s.height,
        display: s.display,
        position: s.position,
        transform: s.transform,
        writingMode: s.writingMode,
        textTransform: s.textTransform,
        letterSpacing: s.letterSpacing,
        flexDirection: s.flexDirection,
        alignItems: s.alignItems,
        justifyContent: s.justifyContent,
        minHeight: s.minHeight,
        maxHeight: s.maxHeight,
        overflow: s.overflow,
      };
    };

    const hero = document.querySelector('.hero');
    const heroContent = document.querySelector('.hero-content');
    const h1 = document.querySelector('.hero h1');
    const lead = document.querySelector('.hero .lead');
    const canvas = document.querySelector('#hero-canvas');
    const eyebrow = document.querySelector('.hero .eyebrow');

    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      hero: getComputed(hero),
      heroContent: getComputed(heroContent),
      h1: getComputed(h1),
      lead: getComputed(lead),
      canvas: getComputed(canvas),
      eyebrow: getComputed(eyebrow),
    };
  });

  console.log(JSON.stringify(styles, null, 2));

  await browser.close();
}

measure().catch(err => {
  console.error('Measurement failed:', err);
  process.exit(1);
});