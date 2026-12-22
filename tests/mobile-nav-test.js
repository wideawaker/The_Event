const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const baseUrl = 'http://127.0.0.1:8000';
const outputDir = path.join(__dirname, '..', 'test-results');
const mobileViewports = [
  { width: 390, height: 844 },
  { width: 375, height: 812 },
];
const pagesToCheck = [
  '/blog/',
  '/blog/the-phase-transition/',
  '/escape-velocity/',
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function menuState(page) {
  return page.evaluate(() => ({
    display: getComputedStyle(document.querySelector('.nav-menu')).display,
    open: document.querySelector('.nav-menu').classList.contains('open'),
    expanded: document.querySelector('.nav-toggle').getAttribute('aria-expanded'),
    overflow: document.documentElement.scrollWidth > innerWidth,
    bodyOverflow: getComputedStyle(document.body).overflow,
  }));
}

async function run() {
  fs.mkdirSync(outputDir, { recursive: true });
  const browser = await chromium.launch();

  try {
    for (const viewport of mobileViewports) {
      const context = await browser.newContext({
        viewport,
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));

      await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
      const toggle = page.locator('.nav-toggle');
      const menu = page.locator('.nav-menu');
      assert(await toggle.isVisible(), `Hamburger not visible at ${viewport.width}px`);
      assert((await menuState(page)).display === 'none', `Menu is not initially hidden at ${viewport.width}px`);
      await page.screenshot({ path: path.join(outputDir, `mobile-nav-${viewport.width}-closed.png`) });

      await toggle.tap();
      assert((await menuState(page)).open, `Menu did not open at ${viewport.width}px`);
      assert(await menu.locator('a:visible').count() === 6, 'Not all navigation links are visible');
      assert(await toggle.getAttribute('aria-label') === 'Close navigation', 'Open-state label not updated');
      await page.screenshot({ path: path.join(outputDir, `mobile-nav-${viewport.width}-open.png`) });

      await toggle.tap();
      assert(!(await menuState(page)).open, 'Menu did not close on second tap');
      await page.evaluate(() => window.scrollTo(0, 500));
      assert(await page.evaluate(() => window.scrollY > 0), 'Page did not scroll after menu closed');
      assert((await menuState(page)).bodyOverflow !== 'hidden', 'Body scrolling remains locked');
      assert(!(await menuState(page)).overflow, 'Horizontal overflow on homepage');

      await toggle.tap();
      await page.locator('.nav-menu a').filter({ hasText: 'The Event' }).tap();
      await page.waitForURL('**/the-event/');
      assert(!(await menuState(page)).open, 'Menu did not close after selecting a link');

      for (const route of pagesToCheck) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
        assert(await toggle.isVisible(), `Hamburger not visible on ${route}`);
        assert((await menuState(page)).display === 'none', `Menu is not initially hidden on ${route}`);
        await toggle.tap();
        assert((await menuState(page)).open, `Menu failed to open on ${route}`);
        assert(
          await menu.locator('a:visible').count() === await menu.locator('a').count(),
          `Not all navigation links are visible on ${route}`,
        );
        if (route === '/blog/') {
          await page.touchscreen.tap(8, viewport.height - 8);
          assert(!(await menuState(page)).open, 'Outside tap did not close menu on journal');
        } else if (route === '/blog/the-phase-transition/') {
          await page.keyboard.press('Escape');
          assert(!(await menuState(page)).open, 'Escape did not close menu on article');
          assert(await toggle.evaluate((element) => element === document.activeElement), 'Escape did not return focus to toggle');
        } else {
          await page.locator('.nav-menu a').filter({ hasText: /Journal|Blog/ }).tap();
          await page.waitForURL('**/blog/');
          assert(!(await menuState(page)).open, 'Menu did not close after navigation from book page');
        }
        assert(!(await menuState(page)).overflow, `Horizontal overflow on ${route}`);
      }

      assert(errors.length === 0, `Browser errors at ${viewport.width}px: ${errors.join('; ')}`);
      console.log(`PASS mobile ${viewport.width}x${viewport.height}: toggle, link-close, scroll, outside-tap, Escape`);
      await context.close();
    }

    {
      const viewport = { width: 768, height: 1024 };
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
      assert(await page.locator('.nav-toggle').isVisible(), 'Hamburger not visible at tablet width');
      assert((await menuState(page)).display === 'none', 'Tablet menu is not initially hidden');
      await page.locator('.nav-toggle').click();
      assert((await menuState(page)).open, 'Tablet menu did not open');
      await page.locator('.nav-toggle').click();
      assert(!(await menuState(page)).open, 'Tablet menu did not close');
      assert(!(await menuState(page)).overflow, 'Horizontal overflow at tablet width');
      console.log(`PASS navigation layout ${viewport.width}x${viewport.height}`);
      await page.close();
    }

    {
      const viewport = { width: 1366, height: 768 };
      const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
      await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
      assert(!(await page.locator('.nav-toggle').isVisible()), `Hamburger unexpectedly visible at ${viewport.width}px`);
      assert(await page.locator('.nav-menu a:visible').count() === 6, `Desktop links not visible at ${viewport.width}px`);
      assert(!(await menuState(page)).overflow, `Horizontal overflow at ${viewport.width}px`);
      console.log(`PASS navigation layout ${viewport.width}x${viewport.height}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
