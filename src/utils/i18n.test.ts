import assert from 'node:assert/strict';
import test from 'node:test';
import { getLanguageOption, isRtlLanguage, LANGUAGES, t, VALID_LANGUAGE_CODES } from './i18n.ts';

test('i18n exposes 14 international languages with zero Urdu', () => {
  assert.equal(LANGUAGES.length, 14);
  assert.equal(VALID_LANGUAGE_CODES.includes('ur' as never), false);
  for (const lang of LANGUAGES) {
    assert.notEqual(lang.code.toLowerCase(), 'ur');
    assert.equal(lang.name.toLowerCase().includes('urdu'), false);
    assert.equal(lang.nativeName.includes('اردو'), false);
  }
});

test('i18n RTL check enables RTL strictly for Arabic', () => {
  assert.equal(isRtlLanguage('ar'), true);
  assert.equal(isRtlLanguage('en'), false);
  assert.equal(isRtlLanguage('es'), false);
  assert.equal(isRtlLanguage('zh'), false);
  assert.equal(getLanguageOption('ar').dir, 'rtl');
});

test('i18n translations return localized strings and fall back cleanly to English', () => {
  assert.ok(t('en', 'globalBannerTitle').length > 20);
  assert.ok(t('en', 'promoTitle').includes('10%'));
  assert.notEqual(t('es', 'heroHeading'), t('en', 'heroHeading'));
  assert.notEqual(t('fr', 'getFreeQuote'), t('en', 'getFreeQuote'));
  assert.notEqual(t('es', 'signUpBtn'), t('en', 'signUpBtn'));
  assert.equal(t('es', 'privacyTitle'), t('en', 'privacyTitle'));
});

