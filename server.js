'use strict';

const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { TestRunner } = require('./runner');

const app = express();
const runner = new TestRunner();
const PORT = Number(process.env.PORT) || 3004;

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

function isLocalHostname(rawHost) {
  let h = String(rawHost || '').toLowerCase().replace(/\.$/, '');
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  if (!h) return false;

  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.home.arpa')) {
    return true;
  }
  if (h === '::1' || h === '::' || h === '0.0.0.0') return true;

  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const parts = v4.slice(1).map(Number);
    if (parts.some((p) => p > 255)) return false;
    const [a, b] = parts;
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }

  if (h.includes(':')) {
    // IPv6 lokal: ::1, fc00::/7 (ULA), fe80::/10 (link-local).
    if (h === '::1') return true;
    if (/^f[cd][0-9a-f]{2}:/.test(h)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(h)) return true;
    return false;
  }

  // Nama host tunggal tanpa titik, misalnya "aplikasiku", hanya ada di jaringan lokal.
  if (!h.includes('.')) return true;

  return false;
}

function validateUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw badRequest('URL tidak valid. Contoh: http://localhost:3000');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw badRequest('Hanya alamat http:// atau https:// yang didukung.');
  }
  if (!isLocalHostname(parsed.hostname)) {
    throw badRequest('Hanya alamat lokal yang diizinkan: localhost, 127.0.0.1, *.local, atau IP jaringan pribadi (contoh 192.168.1.10). Situs publik tidak didukung.');
  }
  return parsed.toString();
}

function toInt(value, label, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw badRequest(`${label} harus bilangan bulat ${min}–${max}.`);
  }
  return n;
}

function validateConfig(body) {
  body = body || {};
  const url = validateUrl(String(body.url || '').trim());
  const tabs = toInt(body.tabs ?? 3, 'Jumlah tab', 1, 20);
  const minSeconds = toInt(body.minSeconds ?? 5, 'Durasi minimum', 1, 3600);
  const maxSeconds = toInt(body.maxSeconds ?? 15, 'Durasi maksimum', 1, 7200);
  if (maxSeconds < minSeconds) {
    throw badRequest('Durasi maksimum harus sama atau lebih besar dari durasi minimum.');
  }
  const cycles = toInt(body.cycles ?? 0, 'Siklus per tab', 0, 1000);

  let extensionPath = null;
  if (body.extensionPath && String(body.extensionPath).trim()) {
    extensionPath = path.resolve(String(body.extensionPath).trim());
    if (!fs.existsSync(path.join(extensionPath, 'manifest.json'))) {
      throw badRequest('Folder ekstensi tidak valid. Pastikan folder itu berisi manifest.json (ekstensi yang sudah diekstrak).');
    }
  }

  return { url, tabs, minSeconds, maxSeconds, cycles, extensionPath };
}

app.use(express.json({ limit: '100kb' }));

app.get('/api/state', (req, res) => {
  res.json(runner.snapshot());
});

app.post('/api/start', (req, res) => {
  try {
    const config = validateConfig(req.body);
    res.json(runner.start(config));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Permintaan tidak valid.' });
  }
});

app.post('/api/stop', (req, res) => {
  runner.stop();
  res.json(runner.snapshot());
});

app.use(express.static(path.join(__dirname, 'public')));

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Data JSON tidak valid.' });
    return;
  }
  next(err);
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`TestLab aktif di http://localhost:${PORT}`);
  console.log('Hanya alamat lokal yang dapat diuji. Tekan Ctrl+C untuk berhenti.');
});
