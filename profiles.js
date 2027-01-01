'use strict';

// Kumpulan locale dan timezone yang masuk akal dipasangkan.
const REGIONS = [
  { locale: 'id-ID', tz: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'] },
  { locale: 'en-US', tz: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'] },
  { locale: 'en-GB', tz: ['Europe/London'] },
  { locale: 'en-AU', tz: ['Australia/Sydney'] },
  { locale: 'en-IN', tz: ['Asia/Kolkata'] },
  { locale: 'en-PH', tz: ['Asia/Manila'] },
  { locale: 'de-DE', tz: ['Europe/Berlin'] },
  { locale: 'fr-FR', tz: ['Europe/Paris'] },
  { locale: 'es-ES', tz: ['Europe/Madrid'] },
  { locale: 'pt-BR', tz: ['America/Sao_Paulo'] },
  { locale: 'ja-JP', tz: ['Asia/Tokyo'] },
  { locale: 'ko-KR', tz: ['Asia/Seoul'] },
  { locale: 'zh-CN', tz: ['Asia/Shanghai'] },
  { locale: 'ms-MY', tz: ['Asia/Kuala_Lumpur'] },
  { locale: 'th-TH', tz: ['Asia/Bangkok'] },
  { locale: 'vi-VN', tz: ['Asia/Ho_Chi_Minh'] },
  { locale: 'tr-TR', tz: ['Europe/Istanbul'] },
  { locale: 'nl-NL', tz: ['Europe/Amsterdam'] },
  { locale: 'it-IT', tz: ['Europe/Rome'] },
  { locale: 'pl-PL', tz: ['Europe/Warsaw'] }
];

const WIN_VIEWPORTS = [[1366, 768], [1440, 900], [1536, 864], [1600, 900], [1920, 1080]];
const MAC_VIEWPORTS = [[1440, 900], [1512, 982], [1728, 1117], [1920, 1080]];
const ANDROID_VIEWPORTS = [[360, 800], [393, 852], [412, 915], [384, 854]];
const IPHONE_VIEWPORTS = [[390, 844], [393, 852], [430, 932], [375, 812]];

const ANDROID_DEVICES = [
  'Pixel 8', 'Pixel 9', 'Pixel 7a', 'SM-S928B', 'SM-S918B', 'SM-A556E',
  'Redmi Note 13', 'Redmi Note 14', 'OnePlus 12', 'CPH2581', 'moto g84 5G', 'Infinix X6833B'
];

const CHROME_MAJORS = [138, 139, 140, 141, 142, 143, 144, 145, 146, 147];
const FIREFOX_MAJORS = [136, 137, 138, 139, 140, 141, 142];
const SAFARI_MAJORS = [18, 19, 20, 21, 22, 23, 24, 25, 26];

// Bobot jenis browser: desktop lebih banyak, mobile tetap ada.
const KINDS = [
  'win-chrome', 'win-chrome', 'win-chrome', 'win-chrome',
  'mac-chrome', 'mac-chrome',
  'win-firefox', 'win-firefox',
  'mac-safari', 'mac-safari',
  'android', 'android', 'android', 'android', 'android', 'android',
  'iphone', 'iphone'
];

function ri(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(list) {
  return list[ri(0, list.length - 1)];
}

function acceptLanguage(locale) {
  const base = locale.split('-')[0];
  return locale === 'en-US' ? 'en-US,en;q=0.9' : `${locale},${base};q=0.9,en;q=0.7`;
}

function buildUA(kind) {
  switch (kind) {
    case 'win-chrome':
      return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${pick(CHROME_MAJORS)}.0.0.0 Safari/537.36`;
    case 'mac-chrome':
      return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${pick(CHROME_MAJORS)}.0.0.0 Safari/537.36`;
    case 'win-firefox': {
      const v = pick(FIREFOX_MAJORS);
      return `Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
    }
    case 'mac-safari': {
      const s = pick(SAFARI_MAJORS);
      return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${s}.${ri(0, 6)} Safari/605.1.15`;
    }
    case 'android': {
      const android = ri(12, 16);
      return `Mozilla/5.0 (Linux; Android ${android}; ${pick(ANDROID_DEVICES)}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${pick(CHROME_MAJORS)}.0.0.0 Mobile Safari/537.36`;
    }
    case 'iphone': {
      const ios = ri(17, 20);
      const s = pick(SAFARI_MAJORS);
      return `Mozilla/5.0 (iPhone; CPU iPhone OS ${ios}_${ri(0, 6)} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${s}.${ri(0, 6)} Mobile/15E148 Safari/604.1`;
    }
    default:
      return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${pick(CHROME_MAJORS)}.0.0.0 Safari/537.36`;
  }
}

/**
 * Buat profil browser acak. User agent diusahakan unik terhadap `usedUAs`
 * supaya tiap tab mendapat identitas yang berbeda.
 */
function randomProfile(usedUAs = new Set()) {
  if (usedUAs.size > 2000) usedUAs.clear();

  const region = pick(REGIONS);
  const timezoneId = pick(region.tz);

  let kind = pick(KINDS);
  let userAgent = buildUA(kind);
  for (let i = 0; i < 80 && usedUAs.has(userAgent); i += 1) {
    kind = pick(KINDS);
    userAgent = buildUA(kind);
  }
  usedUAs.add(userAgent);

  const mobile = kind === 'android' || kind === 'iphone';
  let vp;
  if (kind === 'android') vp = pick(ANDROID_VIEWPORTS);
  else if (kind === 'iphone') vp = pick(IPHONE_VIEWPORTS);
  else if (kind === 'win-chrome' || kind === 'win-firefox') vp = pick(WIN_VIEWPORTS);
  else vp = pick(MAC_VIEWPORTS);

  return {
    kind,
    userAgent,
    locale: region.locale,
    timezoneId,
    acceptLanguage: acceptLanguage(region.locale),
    viewport: { width: vp[0], height: vp[1] },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile
  };
}

function publicProfile(profile) {
  return {
    kind: profile.kind,
    userAgent: profile.userAgent,
    locale: profile.locale,
    timezoneId: profile.timezoneId,
    viewport: profile.viewport
  };
}

module.exports = { randomProfile, publicProfile };
