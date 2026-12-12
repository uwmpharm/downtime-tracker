import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { lookupFda, ndc11ToNdc10Options, searchTermsFor } from '../src/lib/fda.js';
import { parseBarcode } from '../src/lib/ndc.js';

const TRULICITY = {
  product_ndc: '0002-1433', brand_name: 'Trulicity', generic_name: 'Dulaglutide',
  labeler_name: 'Eli Lilly and Company', dosage_form: 'INJECTION, SOLUTION',
  active_ingredients: [{ name: 'DULAGLUTIDE', strength: '.75 mg/.5mL' }],
  packaging: [{ package_ndc: '0002-1433-80', description: '4 SYRINGE in 1 CARTON' }],
};

let calls;
function mockFetch(handler) {
  calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), opts });
    const { status = 200, body = {} } = handler(String(url)) || {};
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
}
beforeEach(() => { calls = []; });

test('11-digit NDC maps back to possible FDA forms', () => {
  assert.deepEqual(ndc11ToNdc10Options('00002143380'), ['0002-1433-80']);
  assert.deepEqual(ndc11ToNdc10Options('12345067890'), ['12345-678-90']);
  assert.deepEqual(ndc11ToNdc10Options('12345678901'), ['12345-6789-1']);
  assert.deepEqual(ndc11ToNdc10Options('12345678912'), []);
});

test('ambiguous UPC searches all three layouts in one request', async () => {
  mockFetch(() => ({ body: { results: [TRULICITY] } }));
  const p = parseBarcode('300021433802');
  assert.equal(searchTermsFor(p.candidates).length, 3);
  const hit = await lookupFda(p.candidates);
  assert.equal(calls.length, 1);
  // Default goes through the relay, with + sent as %2B and no key in the URL.
  assert.match(calls[0].url, /^https:\/\/fda-ndc-proxy\.stantan\.workers\.dev\/ndc\?search=packaging\.package_ndc:%220002-1433-80%22%2Bpackaging\.package_ndc:/);
  assert.doesNotMatch(calls[0].url, /api_key/);
  assert.equal(hit.level, 'package');
  assert.equal(hit.name, 'Trulicity');
  assert.equal(hit.ndc10, '0002-1433-80');
  assert.equal(hit.ndc11, '00002143380');
  assert.equal(hit.strength, 'DULAGLUTIDE .75 mg/.5mL');
  assert.equal(hit.packageDescription, '4 SYRINGE in 1 CARTON');
  assert.ok(calls[0].opts.signal, 'request has a timeout signal');
});

test('own API key goes straight to openFDA with a literal +', async () => {
  mockFetch(() => ({ body: { results: [TRULICITY] } }));
  await lookupFda(parseBarcode('300021433802').candidates, { apiKey: 'abc123' });
  assert.match(calls[0].url, /^https:\/\/api\.fda\.gov\/drug\/ndc\.json\?api_key=abc123&search=packaging\.package_ndc:%22[0-9-]+%22\+/);
});

test('relay key problem gives a clear error', async () => {
  mockFetch(() => ({ status: 502 }));
  await assert.rejects(lookupFda(parseBarcode('300021433802').candidates), /relay/);
});

test('package missing falls back to the product', async () => {
  mockFetch((url) => (url.includes('package_ndc') ? { status: 404, body: { error: {} } } : { body: { results: [TRULICITY] } }));
  const hit = await lookupFda(parseBarcode('0002-1433-99').candidates);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /product_ndc:%220002-1433%22/);
  assert.equal(hit.level, 'product');
  assert.equal(hit.name, 'Trulicity');
});

test('no match anywhere returns null', async () => {
  mockFetch(() => ({ status: 404, body: { error: {} } }));
  assert.equal(await lookupFda(parseBarcode('0002-1433-99').candidates), null);
});

test('rate limit gives a helpful error', async () => {
  mockFetch(() => ({ status: 429 }));
  await assert.rejects(lookupFda(parseBarcode('300021433802').candidates), /limit reached/);
});

test('background lookups use low fetch priority', async () => {
  mockFetch(() => ({ body: { results: [TRULICITY] } }));
  await lookupFda(parseBarcode('300021433802').candidates, { background: true });
  assert.equal(calls[0].opts.priority, 'low');
});

test('reachability: relay health by default, openFDA with own key', async () => {
  const { checkReachable } = await import('../src/lib/fda.js');
  mockFetch(() => ({ body: { ok: true } }));
  assert.equal(await checkReachable(), true);
  assert.match(calls[0].url, /workers\.dev\/health$/);
  assert.equal(calls[0].opts.priority, 'low');
  await checkReachable({ apiKey: 'k' });
  assert.match(calls[1].url, /api\.fda\.gov\/drug\/ndc\.json\?api_key=k&/);
  mockFetch(() => ({ status: 500 }));
  assert.equal(await checkReachable(), false);
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  assert.equal(await checkReachable(), false);
});
