import fs from 'node:fs/promises';
import { resolveLocalUploadAsset } from '../utils/file-manager.js';

export const DETERMINISTIC_INIT_SCRIPT = `
(() => {
  if (window.__STUDIO_INSTALLED__) return;
  window.__STUDIO_INSTALLED__ = true;

  const nativeSetTimeout = window.setTimeout.bind(window);
  const nativeClearTimeout = window.clearTimeout.bind(window);
  const nativeSetInterval = window.setInterval.bind(window);
  const nativeClearInterval = window.clearInterval.bind(window);
  const nativeRAF = window.requestAnimationFrame.bind(window);
  const nativeCAF = window.cancelAnimationFrame.bind(window);
  const nativePerfNow = performance.now.bind(performance);
  const nativeDateNow = Date.now.bind(Date);
  const originEpoch = nativeDateNow();

  let virtualTimeMs = 0;
  let nextTimerId = 1;
  let nextRafId = 1;

  // Min-priority queue style array of scheduled timers
  const timers = new Map();
  let rafQueue = new Map();

  // Track start virtual time for dynamically spawned CSS/WAAPI animations
  const animStartTimes = new WeakMap();

  performance.now = function () {
    return virtualTimeMs;
  };

  Date.now = function () {
    return originEpoch + Math.floor(virtualTimeMs);
  };

  window.setTimeout = function (fn, delay = 0, ...args) {
    if (typeof fn !== 'function') return 0;
    const id = nextTimerId++;
    const safeDelay = Math.max(0, Number(delay) || 0);
    timers.set(id, {
      id,
      fn,
      args,
      triggerAt: virtualTimeMs + safeDelay,
      interval: null
    });
    return id;
  };

  window.clearTimeout = function (id) {
    timers.delete(id);
  };

  window.setInterval = function (fn, delay = 0, ...args) {
    if (typeof fn !== 'function') return 0;
    const id = nextTimerId++;
    const safeDelay = Math.max(1, Number(delay) || 1);
    timers.set(id, {
      id,
      fn,
      args,
      triggerAt: virtualTimeMs + safeDelay,
      interval: safeDelay
    });
    return id;
  };

  window.clearInterval = function (id) {
    timers.delete(id);
  };

  window.requestAnimationFrame = function (cb) {
    if (typeof cb !== 'function') return 0;
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };

  window.cancelAnimationFrame = function (id) {
    rafQueue.delete(id);
  };

  function flushTimersUntil(targetMs) {
    let guard = 0;
    while (guard < 5000) {
      guard++;
      let earliest = null;
      for (const task of timers.values()) {
        if (task.triggerAt <= targetMs) {
          if (!earliest || task.triggerAt < earliest.triggerAt) {
            earliest = task;
          }
        }
      }
      if (!earliest) break;

      virtualTimeMs = Math.max(virtualTimeMs, earliest.triggerAt);
      if (earliest.interval !== null) {
        earliest.triggerAt += earliest.interval;
      } else {
        timers.delete(earliest.id);
      }

      try {
        earliest.fn(...earliest.args);
      } catch (err) {
        console.error('[Studio Virtual Timer Error]', err);
      }
    }
    virtualTimeMs = Math.max(virtualTimeMs, targetMs);
  }

  function flushRAFAt(timeMs) {
    virtualTimeMs = timeMs;
    const currentBatch = Array.from(rafQueue.values());
    rafQueue = new Map();
    for (const cb of currentBatch) {
      try {
        cb(timeMs);
      } catch (err) {
        console.error('[Studio Virtual rAF Error]', err);
      }
    }
  }

  function syncAnimations(timeMs) {
    if (typeof document.getAnimations !== 'function') return;
    const anims = document.getAnimations({ subtree: true });
    for (const anim of anims) {
      if (!animStartTimes.has(anim)) {
        // Animations already existing near t=0 start at 0; dynamically created ones start at current virtual time
        animStartTimes.set(anim, timeMs === 0 ? 0 : timeMs);
      }
      const startOffset = animStartTimes.get(anim) || 0;
      try {
        if (anim.playState !== 'paused') {
          anim.pause();
        }
        anim.currentTime = Math.max(0, timeMs - startOffset);
      } catch (_) {}
    }
  }

  function seekDeterministic(targetMs) {
    const hasController =
      window.animationController && typeof window.animationController.seek === 'function';

    if (hasController) {
      virtualTimeMs = targetMs;
      window.animationController.seek(targetMs / 1000);
      syncAnimations(targetMs);
      return;
    }

    // Canvas/timeline animations commonly expose a direct frame renderer instead of
    // relying on requestAnimationFrame. Drive it at each deterministic timestamp.
    if (typeof window.renderFrame === 'function') {
      virtualTimeMs = targetMs;
      window.renderFrame(targetMs / 1000);
      syncAnimations(targetMs);
      return;
    }

    if (targetMs === 0) {
      flushTimersUntil(0);
      flushRAFAt(0);
      flushTimersUntil(0);
      syncAnimations(0);
      return;
    }

    // Step in ~16.6667ms sub-ticks so 24/30 FPS captures advance rAF physics at 60Hz cadence
    const STEP_MS = 1000 / 60;
    let cursor = virtualTimeMs;
    while (cursor < targetMs - 0.001) {
      cursor = Math.min(targetMs, cursor + STEP_MS);
      flushTimersUntil(cursor);
      flushRAFAt(cursor);
    }
    flushTimersUntil(targetMs);
    syncAnimations(targetMs);
  }

  function waitForRealPaint() {
    return new Promise((resolve) => {
      nativeRAF(() => {
        nativeSetTimeout(resolve, 0);
      });
    });
  }

  window.__STUDIO__ = {
    nativeSetTimeout,
    nativeClearTimeout,
    nativeRAF,
    nativePerfNow,
    seekDeterministic,
    waitForRealPaint,
    syncAnimations,
    resetToStart() {
      virtualTimeMs = 0;
      if (window.animationController && typeof window.animationController.reset === 'function') {
        window.animationController.reset();
      }
      syncAnimations(0);
    }
  };
})();
`;

export async function installDeterministicRuntime(page) {
  await page.addInitScript({ content: DETERMINISTIC_INIT_SCRIPT });
}

const VIRTUAL_RENDER_URL = 'https://render.studio.local/index.html';

export async function loadHtmlAndWaitForAssets(page, html, { assetTimeoutMs = 15000 } = {}) {
  const pageErrors = [];
  const onPageError = (err) => {
    pageErrors.push(err?.message || String(err));
  };
  page.on('pageerror', onPageError);

  const renderRouteHandler = async (route) => {
    const requestUrl = route.request().url();
    let parsed;
    try {
      parsed = new URL(requestUrl);
    } catch {
      await route.abort('failed');
      return;
    }

    if (parsed.pathname === '/index.html') {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: html
      });
      return;
    }

    const asset = await resolveLocalUploadAsset(parsed.pathname);
    if (!asset) {
      await route.abort('failed');
      return;
    }

    const body = await fs.readFile(asset.filePath);
    await route.fulfill({
      status: 200,
      contentType: asset.contentType,
      headers: {
        'Access-Control-Allow-Origin': '*'
      },
      body
    });
  };

  // Serve user HTML and local uploaded assets through a virtual origin so addInitScript always executes cleanly before user scripts
  await page.route('https://render.studio.local/**', renderRouteHandler);

  await page.goto(VIRTUAL_RENDER_URL, {
    waitUntil: 'load',
    timeout: 30000
  });

  // Wait for fonts and images using native timers (so virtual clock doesn't block asset loading)
  await page.evaluate(async (timeoutMs) => {
    const delayFn = window.__STUDIO__?.nativeSetTimeout || setTimeout;
    const withTimeout = (promise, ms) =>
      Promise.race([
        promise,
        new Promise((resolve) => delayFn(resolve, ms))
      ]);

    const fontPromise = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();

    const images = Array.from(document.images || []);
    const imagePromises = images.map((img) => {
      if (img.complete) {
        return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
      }
      return new Promise((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    });

    await withTimeout(Promise.all([fontPromise, ...imagePromises]), timeoutMs);
  }, assetTimeoutMs);

  const diagnostics = await page.evaluate(() => {
    const imgs = Array.from(document.images || []);
    const brokenImages = imgs.filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.src);
    const fontsLoaded = document.fonts ? Array.from(document.fonts).filter((f) => f.status === 'loaded').length : 0;

    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      imageCount: imgs.length,
      brokenImageCount: brokenImages.length,
      fontsLoaded,
      hasAnimationController: Boolean(
        window.animationController && typeof window.animationController.seek === 'function'
      ),
      hasRenderFrame: typeof window.renderFrame === 'function'
    };
  });

  return {
    diagnostics,
    pageErrors,
    dispose: () => {
      page.off('pageerror', onPageError);
      page.unroute('https://render.studio.local/**', renderRouteHandler).catch(() => {});
    }
  };
}

export async function detectAnimationDuration(page, fallbackSeconds = 5) {
  return page.evaluate((fallback) => {
    if (
      window.animationController &&
      typeof window.animationController.duration === 'number' &&
      Number.isFinite(window.animationController.duration) &&
      window.animationController.duration > 0
    ) {
      return {
        duration: window.animationController.duration,
        source: 'animationController',
        warning: null
      };
    }

    const declaredCandidates = [
      window.ANIMATION_DURATION,
      document.documentElement?.dataset?.duration,
      document.body?.dataset?.duration,
      document.querySelector('meta[name="animation-duration"]')?.getAttribute('content')
    ];
    for (const raw of declaredCandidates) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 120) {
        return {
          duration: parsed,
          source: 'html-metadata',
          warning: null
        };
      }
    }

    // Timeline-based HTML animations (including Claude-style scenes) often use a
    // JavaScript clock and data attributes rather than finite CSS animations.
    // Prefer explicit scene end markers over decorative infinite CSS cycles.
    const timelineEnds = Array.from(document.querySelectorAll('[data-e], [data-z]'))
      .flatMap((element) => ['data-e', 'data-z'].map((name) => Number(element.getAttribute(name))))
      .filter((value) => Number.isFinite(value) && value >= 0.5 && value <= 120);
    if (timelineEnds.length) {
      return { duration: Math.max(...timelineEnds), source: 'scene-timeline', warning: null };
    }

    // Common standalone motion-graphic convention: const TOTAL = seconds.
    // Only use explicit duration-like identifiers to avoid mistaking arbitrary numbers for duration.
    const inlineScripts = Array.from(document.scripts).map((script) => script.textContent || '').join('\n');
    const totalMatch = inlineScripts.match(/\\b(?:const|let|var)\\s+(?:TOTAL|DURATION|ANIMATION_DURATION)\\s*=\\s*(\\d+(?:\\.\\d+)?)/i);
    if (totalMatch) {
      const duration = Number(totalMatch[1]);
      if (Number.isFinite(duration) && duration >= 0.5 && duration <= 120) {
        return { duration, source: 'script-duration-constant', warning: null };
      }
    }

    if (typeof document.getAnimations === 'function') {
      const anims = document.getAnimations({ subtree: true });
      let maxFiniteEndMs = 0;
      let maxSingleCycleMs = 0;
      let hasInfinite = false;

      for (const anim of anims) {
        const timing = anim.effect?.getComputedTiming?.();
        if (!timing) continue;

        if (Number.isFinite(timing.endTime) && timing.endTime > maxFiniteEndMs) {
          maxFiniteEndMs = timing.endTime;
        }
        if (timing.iterations === Infinity) {
          hasInfinite = true;
          const active = Number(timing.duration) || 0;
          const delay = Number(timing.delay) || 0;
          if (Number.isFinite(active + delay) && active + delay > maxSingleCycleMs) {
            maxSingleCycleMs = active + delay;
          }
        }
      }

      if (maxFiniteEndMs > 0) {
        return {
          duration: Math.max(0.5, Math.min(120, maxFiniteEndMs / 1000)),
          source: 'css-animations',
          warning: null
        };
      }

      if (hasInfinite && maxSingleCycleMs > 0) {
        return {
          duration: Math.max(0.5, Math.min(120, maxSingleCycleMs / 1000)),
          source: 'css-infinite-single-cycle',
          warning: 'Infinite CSS animation detected; captured one full cycle.'
        };
      }
    }

    return {
      duration: fallback,
      source: 'fallback',
      warning: `Could not detect a finite animation duration from the HTML; using ${fallback}s. For best results, expose window.animationController.duration or window.ANIMATION_DURATION.`
    };
  }, fallbackSeconds);
}

export async function resetAnimationToStart(page, captureMode) {
  if (captureMode !== 'deterministic') return;
  await page.evaluate(() => {
    window.__STUDIO__?.resetToStart();
  });
}

export async function seekAnimationToTime(page, timeMs, captureMode) {
  if (captureMode !== 'deterministic') return;
  await page.evaluate(async (t) => {
    window.__STUDIO__.seekDeterministic(t);
    await window.__STUDIO__.waitForRealPaint();
  }, timeMs);
}
