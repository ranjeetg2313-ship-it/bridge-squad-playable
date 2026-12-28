import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const screenshotDir = path.join(rootDir, 'tests', 'e2e-screenshots');

const STRICT_PLAYABLES_CSP = [
  "default-src 'none'",
  "script-src 'report-sample' 'self' 'unsafe-eval' 'unsafe-inline' blob: https://www.youtube.com/game_api/v1",
  "object-src 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",
  "base-uri 'self'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
].join('; ');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const MOCK_YTGAME_SDK_JS = `
(function() {
  var calls = [];
  var pauseCbs = [];
  var resumeCbs = [];
  var audioCbs = [];
  var audioEnabled = true;
  var savedRaw = '';
  var sentScores = [];

  try {
    Object.defineProperty(window, 'localStorage', { value: null, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: null, configurable: true });
  } catch (e) {}

  window.__YT_HOST_SIM__ = {
    calls: calls,
    sentScores: sentScores,
    getSavedRaw: function() { return savedRaw; },
    triggerPause: function() { pauseCbs.forEach(function(cb) { cb(); }); },
    triggerResume: function() { resumeCbs.forEach(function(cb) { cb(); }); },
    triggerAudio: function(next) {
      audioEnabled = !!next;
      audioCbs.forEach(function(cb) { cb(audioEnabled); });
    }
  };

  window.ytgame = {
    SDK_VERSION: '1.20261214.0100-sim',
    IN_PLAYABLES_ENV: true,
    game: {
      firstFrameReady: function() { calls.push('firstFrameReady'); },
      gameReady: function() { calls.push('gameReady'); },
      loadData: function() { calls.push('loadData'); return Promise.resolve(savedRaw); },
      saveData: function(data) { calls.push('saveData'); savedRaw = String(data); return Promise.resolve(); }
    },
    system: {
      isAudioEnabled: function() { return audioEnabled; },
      onAudioEnabledChange: function(cb) {
        audioCbs.push(cb);
        return function() { audioCbs = audioCbs.filter(function(fn) { return fn !== cb; }); };
      },
      onPause: function(cb) {
        pauseCbs.push(cb);
        return function() { pauseCbs = pauseCbs.filter(function(fn) { return fn !== cb; }); };
      },
      onResume: function(cb) {
        resumeCbs.push(cb);
        return function() { resumeCbs = resumeCbs.filter(function(fn) { return fn !== cb; }); };
      },
      getLanguage: function() { calls.push('getLanguage'); return Promise.resolve('en-US'); }
    },
    engagement: {
      sendScore: function(payload) {
        calls.push('sendScore');
        sentScores.push(payload && payload.value);
        return Promise.resolve();
      }
    },
    health: {
      logError: function() { calls.push('logError'); },
      logWarning: function() { calls.push('logWarning'); }
    }
  };
})();
`;

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const safePath = urlPath === '/' ? '/index.html' : urlPath;
      const filePath = path.join(distDir, safePath);
      if (!filePath.startsWith(distDir) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Security-Policy': STRICT_PLAYABLES_CSP,
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`E2E Assertion Failed: ${msg}`);
  }
}

async function setupContext(browser, viewport, mobileOpts, mockPlayables) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: mobileOpts.dpr ?? 1,
    hasTouch: Boolean(mobileOpts.hasTouch),
    isMobile: Boolean(mobileOpts.isMobile),
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const blockedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:') || url.startsWith('blob:') || url.startsWith('data:')) {
      return route.continue();
    }
    if (url.startsWith('https://www.youtube.com/game_api/v1')) {
      if (mockPlayables) {
        return route.fulfill({
          status: 200,
          contentType: 'application/javascript; charset=utf-8',
          body: MOCK_YTGAME_SDK_JS,
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/javascript; charset=utf-8',
        body: 'window.ytgame = { IN_PLAYABLES_ENV: false };',
      });
    }
    blockedRequests.push(url);
    return route.abort();
  });

  return { context, page, consoleErrors, pageErrors, blockedRequests };
}

async function checkViewportLayout(page, label) {
  const layout = await page.evaluate(() => {
    const doc = document.documentElement;
    const canvas = document.querySelector('#viewport-root canvas');
    const primaryBtn = document.querySelector('.hud-btn--primary');
    const pauseBtn = document.querySelector('.hud-icon-btn');
    const cRect = canvas ? canvas.getBoundingClientRect() : null;
    const pRect = primaryBtn ? primaryBtn.getBoundingClientRect() : null;
    const pauseRect = pauseBtn ? pauseBtn.getBoundingClientRect() : null;
    return {
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      scrollW: doc.scrollWidth,
      scrollH: doc.scrollHeight,
      canvasW: cRect ? Math.round(cRect.width) : 0,
      canvasH: cRect ? Math.round(cRect.height) : 0,
      primaryBtn: pRect ? { left: pRect.left, right: pRect.right, top: pRect.top, bottom: pRect.bottom, h: pRect.height } : null,
      pauseBtn: pauseRect ? { left: pauseRect.left, right: pauseRect.right, top: pauseRect.top, bottom: pauseRect.bottom, w: pauseRect.width, h: pauseRect.height } : null,
    };
  });

  assert(layout.scrollW <= layout.innerW, `${label}: horizontal overflow ${layout.scrollW} > ${layout.innerW}`);
  assert(layout.scrollH <= layout.innerH, `${label}: vertical overflow ${layout.scrollH} > ${layout.innerH}`);
  assert(layout.canvasW === layout.innerW && layout.canvasH === layout.innerH, `${label}: canvas size mismatch`);
  if (layout.primaryBtn && layout.primaryBtn.h > 0) {
    assert(layout.primaryBtn.h >= 44, `${label}: primary button height < 44px`);
    assert(layout.primaryBtn.right <= layout.innerW && layout.primaryBtn.bottom <= layout.innerH, `${label}: primary button clipped`);
  }
  if (layout.pauseBtn) {
    assert(layout.pauseBtn.w >= 44 && layout.pauseBtn.h >= 44, `${label}: pause button smaller than 44x44`);
    assert(layout.pauseBtn.right <= layout.innerW, `${label}: pause button clipped horizontally`);
  }
}

async function launchBrowser() {
  const args = ['--use-gl=angle', '--use-angle=swiftshader'];
  try {
    return await chromium.launch({ headless: true, args });
  } catch {
    for (const channel of ['chrome', 'msedge']) {
      try {
        return await chromium.launch({ headless: true, channel, args });
      } catch {
        // try next browser channel
      }
    }
    throw new Error('No Chromium/Chrome/Edge browser executable found for Playwright.');
  }
}

async function run() {
  if (!fs.existsSync(distDir)) {
    throw new Error('dist/ missing. Run npm run build first.');
  }
  fs.mkdirSync(screenshotDir, { recursive: true });

  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}/`;
  const browser = await launchBrowser();

  try {
    // 1. Multi-viewport responsive + Playables compliance sweep
    const profiles = [
      { name: 'portrait-se', width: 320, height: 568, hasTouch: true, isMobile: true, dpr: 2, capture: false },
      { name: 'portrait-mobile', width: 390, height: 844, hasTouch: true, isMobile: true, dpr: 2, capture: true },
      { name: 'landscape-mobile', width: 844, height: 390, hasTouch: true, isMobile: true, dpr: 2, capture: true },
      { name: 'tablet-portrait', width: 768, height: 1024, hasTouch: true, isMobile: false, dpr: 2, capture: false },
      { name: 'desktop-hd', width: 1280, height: 720, hasTouch: false, isMobile: false, dpr: 1, capture: true },
      { name: 'ultrawide', width: 2560, height: 1080, hasTouch: false, isMobile: false, dpr: 1, capture: false },
    ];

    for (const p of profiles) {
      const { context, page, consoleErrors, pageErrors, blockedRequests } = await setupContext(
        browser,
        p,
        p,
        true
      );
      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__?.().gameReadySent === true);

      await checkViewportLayout(page, `${p.name}-title`);

      const initDiag = await page.evaluate(() => ({
        debug: window.__BRIDGE_SQUAD_DEBUG__(),
        calls: window.__YT_HOST_SIM__.calls,
      }));
      assert(initDiag.debug.inPlayablesEnv === true, `${p.name}: expected inPlayablesEnv=true`);
      assert(initDiag.debug.webglAvailable === true, `${p.name}: expected webglAvailable=true`);
      const ffIdx = initDiag.calls.indexOf('firstFrameReady');
      const grIdx = initDiag.calls.indexOf('gameReady');
      const ldIdx = initDiag.calls.indexOf('loadData');
      assert(ffIdx >= 0 && grIdx > ffIdx, `${p.name}: firstFrameReady must precede gameReady`);
      assert(ldIdx >= 0 && ldIdx < grIdx, `${p.name}: loadData must resolve before gameReady`);

      if (p.capture && p.name === 'portrait-mobile') {
        await page.screenshot({ path: path.join(screenshotDir, `${p.name}-title.png`) });
      }

      // Deploy squad & play down the Blue track first to break Gate 2 and collect +1/+2 tiles
      await page.click('.hud-btn--primary');
      await page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__().phase === 'playing');
      await page.waitForFunction(
        () => {
          const d = window.__BRIDGE_SQUAD_DEBUG__();
          return d.squadZ < -32 && d.squadCount >= 4;
        },
        null,
        { polling: 100, timeout: 18000 }
      );

      // Steer left into the Combat Lane to engage red enemies and pedestals
      await page.mouse.move(p.width * 0.6, p.height * 0.65);
      await page.mouse.down();
      await page.mouse.move(p.width * 0.34, p.height * 0.65, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(1600);

      await checkViewportLayout(page, `${p.name}-playing`);

      const playDiag = await page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__());
      assert(playDiag.squadZ < -35, `${p.name}: squad did not advance (${playDiag.squadZ})`);
      assert(playDiag.squadCount >= 3, `${p.name}: squad did not grow from +1/+2 tiles (${playDiag.squadCount})`);
      assert(playDiag.score > 0, `${p.name}: score did not increase (${playDiag.score})`);

      if (p.capture) {
        await page.screenshot({ path: path.join(screenshotDir, `${p.name}-playing.png`) });
      }

      assert(consoleErrors.length === 0, `${p.name}: console errors: ${consoleErrors.join('; ')}`);
      assert(pageErrors.length === 0, `${p.name}: page errors: ${pageErrors.join('; ')}`);
      assert(blockedRequests.length === 0, `${p.name}: unexpected external requests: ${blockedRequests.join('; ')}`);

      await context.close();
    }

    // 2. Deep lifecycle, orientation change state preservation, and Escape handling test
    const { context, page, consoleErrors, pageErrors } = await setupContext(
      browser,
      { width: 390, height: 844 },
      { hasTouch: true, isMobile: true, dpr: 2 },
      true
    );
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__?.().gameReadySent === true);
    await page.click('.hud-btn--primary');
    await page.waitForTimeout(2800);

    // Rotate phone mid-game (390x844 -> 844x390) and ensure state is preserved!
    const beforeRotate = await page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__());
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(250);
    await checkViewportLayout(page, 'mid-game-rotate');
    const afterRotate = await page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__());
    assert(afterRotate.phase === 'playing', 'Rotation reset playing phase');
    assert(afterRotate.stage === beforeRotate.stage, 'Rotation reset stage');
    assert(afterRotate.score >= beforeRotate.score, 'Rotation lost score');
    assert(afterRotate.viewportWidth === 844 && afterRotate.viewportHeight === 390, 'Renderer did not resize');

    // Host onPause & onResume + audio mute
    await page.evaluate(() => window.__YT_HOST_SIM__.triggerPause());
    await page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__().phase === 'paused');
    const pausedZ = (await page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__())).squadZ;
    await page.waitForTimeout(450);
    const stillPausedZ = (await page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__())).squadZ;
    assert(pausedZ === stillPausedZ, 'Simulation kept advancing while paused by YouTube host');

    await page.evaluate(() => {
      window.__YT_HOST_SIM__.triggerAudio(false);
      window.__YT_HOST_SIM__.triggerResume();
    });
    await page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__().phase === 'playing');

    // Keyboard steering & Escape toggle
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(350);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__().phase === 'paused');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__().phase === 'playing');

    const hostCalls = await page.evaluate(() => window.__YT_HOST_SIM__.calls);
    assert(hostCalls.includes('saveData'), 'Expected saveData to run on pause');
    assert(consoleErrors.length === 0, `Lifecycle console errors: ${consoleErrors.join('; ')}`);
    assert(pageErrors.length === 0, `Lifecycle page errors: ${pageErrors.join('; ')}`);
    await context.close();

    // 3. Standalone non-Playables fallback + meta-upgrade purchase check
    const standalone = await setupContext(
      browser,
      { width: 1280, height: 720 },
      { hasTouch: false, isMobile: false, dpr: 1 },
      false
    );
    await standalone.page.addInitScript(() => {
      window.localStorage.setItem(
        'bridge_squad_playable_save_v1',
        JSON.stringify({
          version: 2,
          bestScore: 400,
          highestStage: 1,
          totalKills: 15,
          hapticsEnabled: true,
          coins: 100,
          squadUpgradeLevel: 1,
          damageUpgradeLevel: 1,
          incomeUpgradeLevel: 1,
        })
      );
    });
    await standalone.page.goto(baseUrl, { waitUntil: 'networkidle' });
    await standalone.page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__?.().gameReadySent === true);
    const chipCount = await standalone.page.locator('.hud-toggle-chip').count();
    assert(chipCount === 2, `Expected haptics + sound toggles in standalone mode, got ${chipCount}`);
    const squadUpgradeBtn = standalone.page.locator('.hud-upgrade-btn[data-upgrade="squad"]');
    assert((await squadUpgradeBtn.isDisabled()) === false, 'Expected +SQUAD upgrade button enabled with 100 coins');
    await squadUpgradeBtn.click();
    const afterUpgrade = await standalone.page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__());
    assert(afterUpgrade.squadCount === 2, `Expected start squad to upgrade to 2, got ${afterUpgrade.squadCount}`);
    assert(afterUpgrade.coins === 40, `Expected remaining coins to be 40, got ${afterUpgrade.coins}`);

    // Verify manual stage selector bar was cleanly removed from the title card
    const stageSelectorCount = await standalone.page.locator('.hud-stage-selector, button[data-stage-nav]').count();
    assert(stageSelectorCount === 0, `Expected stage selector UI to be removed, found ${stageSelectorCount}`);
    await standalone.page.screenshot({ path: path.join(screenshotDir, 'stage1-title.png') });

    // Play Stage 1 to Victory using closed-loop ArrowLeft/ArrowRight steering, then verify Stage 2 transition effect!
    await standalone.page.click('.hud-btn--primary');
    await standalone.page.waitForFunction(() => window.__BRIDGE_SQUAD_DEBUG__().phase === 'playing');

    let victoryReached = false;
    let capturedCurvyOcean = false;
    let lastDiag = null;
    for (let step = 0; step < 340; step++) {
      const d = await standalone.page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__());
      lastDiag = d;
      if (!capturedCurvyOcean && d.squadZ < -88 && d.squadZ > -135) {
        capturedCurvyOcean = true;
        await standalone.page.screenshot({ path: path.join(screenshotDir, 'curvy-ocean-playing.png') });
      }
      if (d.phase === 'victory') {
        victoryReached = true;
        break;
      }
      assert(d.phase === 'playing', `Unexpected phase ${d.phase} at z=${d.squadZ}`);
      const desiredX =
        d.squadZ > -56
          ? 1.65
          : d.squadZ > -115
            ? -1.85
            : d.squadZ > -172
              ? 3.0
              : d.squadZ > -225
                ? -1.85
                : d.squadZ > -268
                  ? 1.65
                  : 0.2;
      const dx = desiredX - d.squadX;
      if (Math.abs(dx) > 0.35) {
        const key = dx < 0 ? 'ArrowLeft' : 'ArrowRight';
        await standalone.page.keyboard.down(key);
        await standalone.page.waitForTimeout(140);
        await standalone.page.keyboard.up(key);
      } else {
        await standalone.page.waitForTimeout(140);
      }
    }
    assert(
      victoryReached,
      `Expected to clear Stage 1 and reach Victory modal (last: z=${lastDiag?.squadZ}, fps=${lastDiag?.fps}, drawCalls=${lastDiag?.drawCalls})`
    );

    // Click NEXT STAGE -> trigger Stage 2 Sandstorm Transition Effect!
    await standalone.page.click('.hud-btn--primary');
    await standalone.page.waitForFunction(() => {
      const d = window.__BRIDGE_SQUAD_DEBUG__();
      return d.stage === 2 && d.environment === 'desert_canyon' && d.transitionActive === true;
    }, null, { polling: 40, timeout: 5000 });

    const txDiag = await standalone.page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__());
    assert(txDiag.transitionEffect === 'sandstorm', `Expected sandstorm transition effect, got ${txDiag.transitionEffect}`);
    await standalone.page.waitForTimeout(280);
    await standalone.page.screenshot({ path: path.join(screenshotDir, 'stage2-transition.png') });

    // Confirm transition settles cleanly into live Stage 2 Desert Canyon gameplay
    await standalone.page.waitForFunction(() => {
      const d = window.__BRIDGE_SQUAD_DEBUG__();
      return d.phase === 'playing' && d.stage === 2 && d.transitionActive === false && d.squadZ < -8;
    }, null, { polling: 100, timeout: 10000 });
    const perfDiag = await standalone.page.evaluate(() => window.__BRIDGE_SQUAD_DEBUG__());
    assert(perfDiag.webglAvailable === true, 'Expected WebGL active');
    assert(perfDiag.curveProfile === 'canyon_sweep', `Expected Stage 2 canyon_sweep curveProfile, got ${perfDiag.curveProfile}`);
    assert(perfDiag.drawCalls > 0 && perfDiag.drawCalls < 180, `Expected instanced drawCalls < 180, got ${perfDiag.drawCalls}`);
    console.log(`Runtime GPU Telemetry: drawCalls=${perfDiag.drawCalls}, fps=${perfDiag.fps}`);
    await standalone.page.screenshot({ path: path.join(screenshotDir, 'desert-canyon-playing.png') });

    assert(standalone.consoleErrors.length === 0, 'Standalone console errors');
    assert(standalone.pageErrors.length === 0, 'Standalone page errors');
    await standalone.context.close();

    console.log('Playwright E2E Verification: PASS (6 viewports + lifecycle + rotation + standalone)');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
