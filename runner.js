'use strict';

const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomProfile, publicProfile } = require('./profiles');

const MAX_LOGS = 400;
const LAUNCH_ARGS = ['--autoplay-policy=no-user-gesture-required'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function shortError(err) {
  const msg = err && err.message ? err.message : String(err);
  return msg.split('\n')[0].slice(0, 200);
}

function contextOptions(profile) {
  return {
    userAgent: profile.userAgent,
    locale: profile.locale,
    timezoneId: profile.timezoneId,
    viewport: profile.viewport,
    deviceScaleFactor: profile.deviceScaleFactor,
    isMobile: profile.isMobile,
    hasTouch: profile.hasTouch,
    extraHTTPHeaders: { 'Accept-Language': profile.acceptLanguage }
  };
}

async function findAndPlay(page) {
  for (const frame of page.frames()) {
    try {
      const res = await frame.evaluate(() => {
        const vids = Array.from(document.querySelectorAll('video'));
        if (!vids.length) return null;
        vids.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
        const v = vids[0];
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        return { duration: Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null };
      });
      if (res) return { frame, duration: res.duration };
    } catch {
      // Frame bisa saja sudah dilepas. Coba frame lain.
    }
  }
  return null;
}

async function pollVideo(frame) {
  try {
    return await frame.evaluate(() => {
      const vids = Array.from(document.querySelectorAll('video'));
      if (!vids.length) return null;
      vids.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
      const v = vids[0];
      if (v.paused && !v.ended) {
        v.muted = true;
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
      return { t: Number(v.currentTime) || 0, paused: v.paused };
    });
  } catch {
    return null;
  }
}

class TestRunner {
  constructor() {
    this.state = this._idleState();
    this._logSeq = 0;
    this._stop = false;
    this._usedUAs = new Set();
    this._contexts = new Set();
  }

  _idleState() {
    return {
      status: 'idle',
      stopping: false,
      runId: null,
      config: null,
      startedAt: null,
      finishedAt: null,
      error: null,
      tabs: [],
      logs: [],
      totals: { cycles: 0, watchedSeconds: 0, errors: 0 }
    };
  }

  snapshot() {
    return structuredClone(this.state);
  }

  _log(level, message) {
    this.state.logs.push({ n: ++this._logSeq, time: new Date().toISOString(), level, message });
    if (this.state.logs.length > MAX_LOGS) {
      this.state.logs.splice(0, this.state.logs.length - MAX_LOGS);
    }
  }

  start(config) {
    if (this.state.status === 'running') {
      const err = new Error('Masih ada pengujian yang berjalan. Hentikan dulu sebelum memulai lagi.');
      err.status = 409;
      throw err;
    }

    this._stop = false;
    this._usedUAs = new Set();
    this.state = {
      status: 'running',
      stopping: false,
      runId: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      config,
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
      tabs: Array.from({ length: config.tabs }, (_, i) => ({
        id: i + 1,
        status: 'menyiapkan',
        profile: null,
        cycles: 0,
        targetSeconds: null,
        watchedSeconds: 0,
        videoFound: null,
        message: 'Menyiapkan tab…'
      })),
      logs: [],
      totals: { cycles: 0, watchedSeconds: 0, errors: 0 }
    };

    this._log('info', `Pengujian dimulai: ${config.tabs} tab, durasi ${config.minSeconds}–${config.maxSeconds} detik, target ${config.url}`);
    this._run();
    return this.snapshot();
  }

  stop() {
    if (this.state.status !== 'running') return;
    this._stop = true;
    this.state.stopping = true;
    this._log('warn', 'Permintaan berhenti diterima. Menutup tab…');
    // Tutup konteks yang masih terbuka supaya halaman yang sedang dimuat langsung berhenti.
    for (const context of this._contexts) {
      context.close().catch(() => {});
    }
  }

  async _run() {
    const { config } = this.state;
    const useExt = Boolean(config.extensionPath);
    let browser = null;

    try {
      if (!useExt) {
        browser = await chromium.launch({ headless: !process.env.HEADED, args: LAUNCH_ARGS });
      } else {
        this._log('info', 'Ekstensi dimuat dari folder yang diberikan. Tiap siklus memakai profil sementara yang bersih.');
      }
      await Promise.allSettled(this.state.tabs.map((tab) => this._tabLoop(tab, browser, useExt)));
    } catch (err) {
      this.state.error = shortError(err);
      this.state.totals.errors += 1;
      this._log('error', `Pengujian gagal: ${this.state.error}`);
    } finally {
      if (browser) {
        try {
          await browser.close();
        } catch {
          // Browser mungkin sudah tertutup.
        }
      }
      this._contexts.clear();
      this.state.status = this._stop ? 'dihentikan' : 'selesai';
      this.state.stopping = false;
      this.state.finishedAt = new Date().toISOString();
      this._log(
        this.state.error ? 'error' : 'success',
        `Pengujian berakhir (${this.state.status}). Total siklus: ${this.state.totals.cycles}, total tonton: ${this.state.totals.watchedSeconds} detik.`
      );
    }
  }

  async _tabLoop(tab, browser, useExt) {
    const { config } = this.state;

    while (!this._stop) {
      if (config.cycles > 0 && tab.cycles >= config.cycles) break;

      const cycleNo = tab.cycles + 1;
      const profile = randomProfile(this._usedUAs);
      const targetSeconds = randInt(config.minSeconds, config.maxSeconds);

      tab.profile = publicProfile(profile);
      tab.status = 'berjalan';
      tab.targetSeconds = targetSeconds;
      tab.watchedSeconds = 0;
      tab.videoFound = null;
      tab.message = `Siklus ${cycleNo}: membuka halaman…`;

      let context = null;
      let tmpDir = null;
      let failed = false;

      try {
        if (useExt) {
          tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'testlab-'));
          context = await chromium.launchPersistentContext(tmpDir, {
            headless: !process.env.HEADED,
            channel: 'chromium',
            args: [
              ...LAUNCH_ARGS,
              `--disable-extensions-except=${config.extensionPath}`,
              `--load-extension=${config.extensionPath}`
            ],
            ...contextOptions(profile)
          });
        } else {
          context = await browser.newContext(contextOptions(profile));
        }
        this._contexts.add(context);

        const page = context.pages()[0] || (await context.newPage());
        await page.goto(config.url, { waitUntil: 'load', timeout: 45000 });
        await page.waitForTimeout(500);

        tab.message = `Siklus ${cycleNo}: memutar video…`;
        const result = await this._watch(page, targetSeconds, (watched) => {
          tab.watchedSeconds = Math.round(watched);
        });

        tab.watchedSeconds = result.watchedSeconds;
        tab.videoFound = result.videoFound;

        if (result.timedOut) {
          tab.status = 'peringatan';
          tab.message = `Siklus ${cycleNo}: waktu habis. Tercatat ${result.watchedSeconds} detik.`;
          this._log('warn', `Tab ${tab.id} siklus ${cycleNo}: waktu habis setelah ${result.watchedSeconds} detik.`);
        } else {
          const mode = result.videoFound ? 'video diputar' : 'tanpa elemen video';
          tab.message = `Siklus ${cycleNo} selesai: ${mode}, target ${targetSeconds} detik, tercatat ${result.watchedSeconds} detik.`;
          this._log(
            'success',
            `Tab ${tab.id} siklus ${cycleNo}: ${mode}; ${result.watchedSeconds}/${targetSeconds} detik; timezone ${profile.timezoneId}; locale ${profile.locale}.`
          );
        }

        this.state.totals.cycles += 1;
        this.state.totals.watchedSeconds += result.watchedSeconds;
      } catch (err) {
        if (this._stop) {
          tab.status = 'dihentikan';
          tab.message = `Siklus ${cycleNo}: dihentikan.`;
        } else {
          failed = true;
          tab.status = 'galat';
          tab.message = `Siklus ${cycleNo} gagal: ${shortError(err)}`;
          this.state.totals.errors += 1;
          this._log('error', `Tab ${tab.id} siklus ${cycleNo}: ${shortError(err)}`);
        }
      } finally {
        tab.cycles = cycleNo;
        if (context) {
          this._contexts.delete(context);
          try {
            await context.close();
          } catch {
            // Abaikan.
          }
        }
        if (tmpDir) {
          try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
          } catch {
            // Abaikan.
          }
        }
      }

      if (!this._stop) await sleep(failed ? 1200 : 300);
    }

    tab.status = this._stop ? 'dihentikan' : 'selesai';
    tab.message = this._stop ? 'Dihentikan' : `Selesai: ${tab.cycles} siklus`;
  }

  async _watch(page, targetSeconds, onProgress) {
    const started = Date.now();
    const stopped = () => this._stop;

    let video = await findAndPlay(page);

    if (!video) {
      // Halaman tidak punya elemen video: tunggu selama durasi target.
      let elapsed = 0;
      while (elapsed < targetSeconds && !stopped()) {
        await sleep(250);
        elapsed = (Date.now() - started) / 1000;
        onProgress(Math.min(elapsed, targetSeconds));
      }
      const watched = Math.min(elapsed, targetSeconds);
      return { videoFound: false, watchedSeconds: Math.round(watched), timedOut: false };
    }

    let last = null;
    let watched = 0;
    const deadline = started + (targetSeconds + 120) * 1000;

    while (watched < targetSeconds && !stopped()) {
      if (Date.now() > deadline) {
        return { videoFound: true, watchedSeconds: Math.round(watched), timedOut: true };
      }

      await sleep(400);
      const info = await pollVideo(video.frame);

      if (!info) {
        // Video hilang atau frame berpindah. Cari lagi.
        const again = await findAndPlay(page);
        if (again) {
          video = again;
          last = null;
        } else {
          video = await findAndPlay(page);
        }
        continue;
      }

      // Hanya hitung kenaikan waktu putar. Saat video mengulang, currentTime turun.
      if (last !== null && info.t > last) watched += info.t - last;
      last = info.t;
      onProgress(Math.min(watched, targetSeconds));
    }

    return { videoFound: true, watchedSeconds: Math.round(Math.min(watched, targetSeconds)), timedOut: false };
  }
}

module.exports = { TestRunner };
