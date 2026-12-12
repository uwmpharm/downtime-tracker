// Look up NDCs in the FDA NDC Directory through the openFDA API.
// https://open.fda.gov/apis/drug/ndc/
//
// By default, lookups go through our Cloudflare Worker relay (worker/), which
// holds the openFDA API key as a secret so it never reaches the browser.
// If someone enters their own key in Settings, lookups go straight to openFDA.

import { normalizeHyphenatedNdc, normalizeProductNdc } from './ndc.js';
import { parsePackageUnits } from './units.js';

const FDA_ENDPOINT = 'https://api.fda.gov/drug/ndc.json';
export const RELAY_URL = import.meta.env?.VITE_FDA_RELAY_URL || 'https://fda-ndc-proxy.stantan.workers.dev';
const TIMEOUT_MS = 8000;


/** Possible FDA-style hyphenated 10-digit NDCs for an 11-digit NDC. */
export function ndc11ToNdc10Options(ndc11) {
  const lab = ndc11.slice(0, 5), prod = ndc11.slice(5, 9), pkg = ndc11.slice(9);
  const out = [];
  if (lab[0] === '0') out.push(`${lab.slice(1)}-${prod}-${pkg}`);
  if (prod[0] === '0') out.push(`${lab}-${prod.slice(1)}-${pkg}`);
  if (pkg[0] === '0') out.push(`${lab}-${prod}-${pkg.slice(1)}`);
  return out;
}

/** All hyphenated 10-digit forms worth searching for a parsed barcode. */
export function searchTermsFor(candidates) {
  const terms = new Set();
  for (const c of candidates) {
    if (c.ndc10 && c.ndc10.includes('-')) terms.add(c.ndc10);
    else ndc11ToNdc10Options(c.ndc11).forEach((t) => terms.add(t));
  }
  return [...terms];
}

function buildUrl(field, terms, apiKey) {
  const search = terms.map((t) => `${field}:"${t}"`).join('+').replace(/"/g, '%22');
  if (apiKey) {
    // Direct to openFDA, which wants a literal + for OR.
    return `${FDA_ENDPOINT}?api_key=${encodeURIComponent(apiKey)}&search=${search}&limit=10`;
  }
  // The relay parses its query normally, so + must be sent as %2B.
  return `${RELAY_URL}/ndc?search=${search.replace(/\+/g, '%2B')}&limit=10`;
}

async function query(url, { background }) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    priority: background ? 'low' : 'auto',
  });
  if (res.status === 404) return []; // openFDA answers "no matches" with 404
  if (res.status === 429) throw new Error('FDA lookup limit reached; try again in a minute');
  if (res.status === 403) throw new Error('FDA rejected the API key in Settings');
  if (res.status === 502) throw new Error('FDA lookup service needs attention (relay key problem)');
  if (!res.ok) throw new Error(`FDA lookup failed (HTTP ${res.status})`);
  const data = await res.json();
  return data.results || [];
}

function describeProduct(p) {
  const ingredients = (p.active_ingredients || [])
    .map((a) => `${a.name} ${a.strength}`.trim())
    .join(', ');
  return {
    name: p.brand_name || p.generic_name || '',
    generic: p.generic_name || '',
    strength: ingredients,
    form: p.dosage_form || '',
    labeler: p.labeler_name || '',
  };
}

/**
 * Look up a parsed barcode. Returns null when the FDA directory has no match,
 * or { ndc10, ndc11, name, generic, strength, form, labeler, packageDescription, units, level }
 * where level is 'package' or 'product'. Throws on network errors and timeouts.
 */
export async function lookupFda(candidates, { apiKey = '', background = false } = {}) {
  const terms = searchTermsFor(candidates);
  if (!terms.length) return null;
  const wanted = new Set(candidates.map((c) => c.ndc11));

  const products = await query(buildUrl('packaging.package_ndc', terms, apiKey), { background });
  for (const p of products) {
    for (const pkg of p.packaging || []) {
      const n = normalizeHyphenatedNdc(pkg.package_ndc || '');
      if (n && wanted.has(n.ndc11)) {
        return {
          ...describeProduct(p), ndc10: n.ndc10, ndc11: n.ndc11,
          packageDescription: pkg.description || '', units: parsePackageUnits(pkg.description), level: 'package',
        };
      }
    }
  }

  // Package not listed (for example, a discontinued package size): try the product.
  const productTerms = [...new Set(terms.map((t) => t.split('-').slice(0, 2).join('-')))];
  const byProduct = await query(buildUrl('product_ndc', productTerms, apiKey), { background });
  const wanted9 = new Set([...wanted].map((n) => n.slice(0, 9)));
  const p = byProduct.find((x) => wanted9.has(normalizeProductNdc(x.product_ndc || '')));
  if (!p) return null;
  const n9 = normalizeProductNdc(p.product_ndc);
  const match = candidates.find((c) => c.ndc11.startsWith(n9));
  return { ...describeProduct(p), ndc10: match?.ndc10 || '', ndc11: match?.ndc11 || '', packageDescription: '', units: null, level: 'product' };
}

/**
 * Can lookups actually get through right now? navigator.onLine only says a
 * network exists, not that the internet (or our relay) is reachable, e.g. on
 * a hospital network that blocks outside sites or a Wi-Fi sign-in page.
 */
export async function checkReachable({ apiKey = '' } = {}) {
  const url = apiKey
    ? `${FDA_ENDPOINT}?api_key=${encodeURIComponent(apiKey)}&search=finished:true&limit=1`
    : `${RELAY_URL}/health`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), priority: 'low', cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}
