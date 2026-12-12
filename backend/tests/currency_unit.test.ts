import assert from 'assert';
import {
  DEFAULT_CURRENCY_CODE,
  currencyExponent,
  normalizeCurrencyCode,
  parseCurrencyCodeInput,
} from '../src/utils/currency';

assert.strictEqual(DEFAULT_CURRENCY_CODE, 'IDR');
assert.strictEqual(normalizeCurrencyCode('IDR'), 'IDR');
assert.strictEqual(normalizeCurrencyCode(' usd '), 'USD');
assert.strictEqual(normalizeCurrencyCode('JPY'), 'JPY');
assert.strictEqual(normalizeCurrencyCode('XXX'), null);
assert.strictEqual(normalizeCurrencyCode(''), null);
assert.strictEqual(normalizeCurrencyCode(undefined), null);
assert.strictEqual(normalizeCurrencyCode(123), null);

assert.strictEqual(currencyExponent('IDR'), 0);
assert.strictEqual(currencyExponent('JPY'), 0);
assert.strictEqual(currencyExponent('USD'), 2);
assert.strictEqual(currencyExponent('EUR'), 2);
assert.strictEqual(currencyExponent('XXX'), 0);

assert.deepStrictEqual(parseCurrencyCodeInput({}), {});
assert.deepStrictEqual(parseCurrencyCodeInput({ currency_code: '' }), {});
assert.deepStrictEqual(parseCurrencyCodeInput({ currency_code: 'myr' }), { currencyCode: 'MYR' });
assert.ok(parseCurrencyCodeInput({ currency_code: 'BTC' }).error);
assert.ok(parseCurrencyCodeInput({ currency_code: 42 }).error);

console.log('currency_unit: all assertions passed');
