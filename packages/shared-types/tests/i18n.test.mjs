// Locale negotiation, plural lookup, formatting and dictionary coverage.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCALES,
  LOCALE_IDS,
  DEFAULT_LOCALE,
  DICTIONARIES,
  normalizeLocale,
  detectLocale,
  isRtl,
  createTranslator,
  missingKeys,
  extraKeys,
} from '../i18n.mjs';

test('locale registry supports English, French and Arabic with RTL metadata', () => {
  assert.deepEqual(LOCALE_IDS, ['en', 'fr', 'ar']);
  assert.equal(LOCALES.length, 3);
  assert.equal(DEFAULT_LOCALE, 'en');
  assert.equal(normalizeLocale('fr-CA'), 'fr');
  assert.equal(normalizeLocale('AR_ma'), 'ar');
  assert.equal(normalizeLocale('de-DE'), 'en');
  assert.equal(isRtl('ar-MA'), true);
  assert.equal(isRtl('fr-FR'), false);
  assert.ok(DICTIONARIES.fr['nav.dashboard']);
});

test('Accept-Language parsing honours quality weights and regional tags', () => {
  assert.equal(detectLocale('de-DE,de;q=0.9,fr-FR;q=0.8'), 'fr');
  assert.equal(detectLocale('ar-MA;q=0.9,fr;q=0.4'), 'ar');
  assert.equal(detectLocale(''), 'en');
  assert.equal(detectLocale('fr;q=0,ar;q=0.5'), 'ar');
});

test('translation interpolates, falls back and reports missing keys', () => {
  const t = createTranslator('fr');
  assert.equal(t('dashboard.welcome', { name: 'Ada' }), 'Bon retour, Ada');
  assert.equal(t('nav.dashboard'), 'Tableau de bord');
  assert.equal(t('app.name'), 'SparkPad');
  assert.equal(t('missing.namespace'), 'missing.namespace');
  assert.ok(t.missing.has('missing.namespace'));
  assert.equal(t.has('nav.dashboard'), true);
  assert.equal(t.has('time.minutesAgo'), true, 'plural-only keys count as present');
  assert.equal(t.has('not.present'), false);
});

test('plural forms and Arabic fallback work with Intl plural categories', () => {
  const en = createTranslator('en');
  assert.equal(en('time.minutesAgo', { count: 1 }), '1 minute ago');
  assert.equal(en('time.minutesAgo', { count: 3 }), '3 minutes ago');
  const ar = createTranslator('ar');
  assert.match(ar('time.minutesAgo', { count: 1 }), /دقيقة/);
  assert.equal(ar.dir, 'rtl');
  assert.equal(ar('time.minutesAgo', { count: 3 }).includes('3'), true);
});

test('Intl formatters and relative time stay locale-aware', () => {
  const fr = createTranslator('fr');
  assert.match(fr.number(1234.5), /1/);
  assert.match(fr.percent(0.5), /50/);
  assert.match(fr.date(new Date('2026-01-02T00:00:00Z')), /2026/);
  assert.match(fr.time(new Date('2026-01-02T12:00:00Z')), /12|00/);
  assert.match(fr.dateTime(new Date('2026-01-02T12:00:00Z')), /2026/);
  assert.match(fr.relative(1_000_000, 1_000_000 - 3 * 60_000), /3/);
  assert.match(fr.relative(1_000_000 + 3 * 60_000, 1_000_000), /3/);
  assert.equal(fr.relative(1_000_000, 1_000_000), fr('time.justNow'));
});

test('French and Arabic dictionaries have full key parity with English', () => {
  assert.deepEqual(missingKeys('fr'), []);
  assert.deepEqual(extraKeys('fr'), []);
  assert.deepEqual(missingKeys('ar'), []);
  assert.deepEqual(extraKeys('ar'), []);
});
