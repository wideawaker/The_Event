const { chromium } = require('playwright');

async function testAncestorChain() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1722, height: 850 } });
  
  await page.goto('http://localhost:8000/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  const report = await page.evaluate(() => {
    const hero = document.querySelector('.hero');
    const canvas = document.querySelector('#hero-canvas');
    const heroContent = document.querySelector('.hero-content');

    const getDetails = (el) => {
      if (!el) return null;
      const cs = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        tagName: el.tagName,
        className: el.className,
        id: el.id,
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
        computedStyle: {
          display: cs.display,
          position: cs.position,
          flexDirection: cs.flexDirection,
          flexShrink: cs.flexShrink,
          flexGrow: cs.flexGrow,
          width: cs.width,
          height: cs.height,
          top: cs.top,
          left: cs.left,
        }
      };
    };

    return {
      hero: getDetails(hero),
      canvas: getDetails(canvas),
      heroContent: getDetails(heroContent),
      heroChildren: Array.from(hero.children).map(c => ({
        tagName: c.tagName,
        id: c.id,
        className: c.className,
        position: window.getComputedStyle(c).position,
        width: window.getComputedStyle(c).width,
        height: window.getComputedStyle(c).height,
        rect: c.getBoundingClientRect()
      }))
    };
  });

  console.log('--- ANCESTOR / FLEXITEM REPORT ---');
  console.log(JSON.stringify(report, null, 2));

  await browser.close();
}

testAncestorChain().catch(console.error);