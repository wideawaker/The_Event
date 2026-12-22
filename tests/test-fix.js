const { chromium } = require('playwright');

async function testFix() {
  const browser = await chromium.launch();
  
  const viewports = [
    { name: '1722x850', width: 1722, height: 850 },
    { name: '1366x768', width: 1366, height: 768 },
    { name: '390x844', width: 390, height: 844 }
  ];

  for (const vp of viewports) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    await page.goto('http://localhost:8000/', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);

    // Inject CSS fix
    await page.addStyleTag({
      content: `
        .hero canvas,
        #hero-canvas {
          position: absolute !important;
          top: 0 !important;
          left: 0 !important;
          width: 100% !important;
          height: 100% !important;
          z-index: 1 !important;
          pointer-events: none !important;
        }
      `
    });

    await page.waitForTimeout(500);

    const measurements = await page.evaluate(() => {
      const hero = document.querySelector('.hero');
      const canvas = document.querySelector('#hero-canvas');
      const heroContent = document.querySelector('.hero-content');
      const h1 = document.querySelector('.hero h1');
      const lead = document.querySelector('.hero .lead');
      const buttons = document.querySelector('.hero-actions');
      const booksSection = document.querySelector('#books');

      const getRect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { top: r.top, left: r.left, width: r.width, height: r.height };
      };

      return {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        hero: getRect(hero),
        canvas: getRect(canvas),
        heroContent: getRect(heroContent),
        h1: getRect(h1),
        lead: getRect(lead),
        buttons: getRect(buttons),
        booksSection: getRect(booksSection)
      };
    });

    console.log(`\n=== VIEWPORT ${vp.name} WITH FIX ===`);
    console.log(JSON.stringify(measurements, null, 2));

    await page.screenshot({ path: `tests/fix-${vp.name}.png`, fullPage: false });
    await page.close();
  }

  await browser.close();
}

testFix().catch(console.error);