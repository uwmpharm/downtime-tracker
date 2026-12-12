// Turn an FDA package description into "how many units are in one package".
//
// Examples (from the FDA NDC Directory):
//   "60 TABLET in 1 BOTTLE (50458-320-06)"                         -> 60 tablet
//   "4 SYRINGE in 1 CARTON (0002-1433-80) / .5 mL in 1 SYRINGE"    -> 4 syringe (0.5 mL)
//   "2 BLISTER PACK in 1 CARTON / 8 CAPSULE, LIQUID FILLED in ..." -> 16 capsule
//   "10 BOX in 1 CARTON / 1 VIAL, MULTI-DOSE in 1 BOX / 5 mL in 1 VIAL" -> 10 vial (5 mL)
//   "200 mL in 1 BOTTLE, PLASTIC"                                  -> 1 bottle (200 mL)
//
// Rules: walk the levels from the outside in, multiplying counts through
// containers. Stop at a solid dose form (tablet, capsule, patch...), at a
// measured amount (mL, g...), or at anything else that isn't a container.

const MEASURE = /^(ml|l|g|mg|kg|mcg|oz|fl oz|lb|dl|cc|units?|meq)$/i;
const SOLID_DOSE = /^(tablet|capsule|caplet|patch|suppository|lozenge|troche|film|pellet|insert|wafer|gum|ring|implant|pastille|strip|kit)$/i;
const CONTAINER = /^(vial|syringe|bottle|carton|box|blister pack|ampule|ampoule|bag|tube|packet|pouch|cartridge|pen|case|container|tray|package|jar|can|canister|inhaler|applicator|dose pack|cup|envelope|card|bucket|drum|cylinder|dispenser|pail|well|blister)$/i;

const LEVEL = /^\s*([\d.]+)\s+(.+?)\s+in\s+[\d.]+\s+(.+?)\s*(\(.*\))?\s*$/i;

/** "TABLET, FILM COATED" -> "tablet"; "VIAL, MULTI-DOSE" -> "vial" */
function baseUnit(text) {
  return text.split(',')[0].trim().toLowerCase();
}

function cleanNumber(n) {
  const v = Number(n);
  return Number.isFinite(v) ? v : NaN;
}

/**
 * Returns { count, unit, measure } or null if the description can't be read.
 * measure is a string like "5 mL" when the innermost level is a measured amount.
 */
export function parsePackageUnits(description) {
  if (!description) return null;
  // Kits list their parts after " * "; count the kit itself.
  const main = description.split(/\s+\*\s+/)[0];
  const levels = main
    .split(/\s+[/>]\s+/)
    .map((part) => part.match(LEVEL))
    .filter(Boolean)
    .map((m) => ({ count: cleanNumber(m[1]), unit: m[2].trim(), container: m[3].trim() }));
  if (!levels.length || levels.some((l) => Number.isNaN(l.count))) return null;

  let count = 1;
  let unit = null;
  let measure = '';

  for (let i = 0; i < levels.length; i++) {
    const { count: n, unit: rawUnit, container } = levels[i];
    const u = baseUnit(rawUnit);

    if (MEASURE.test(u)) {
      measure = `${n} ${rawUnit.trim()}`;
      if (!unit) unit = baseUnit(container); // "200 mL in 1 BOTTLE" -> 1 bottle (200 mL)
      break;
    }
    if (SOLID_DOSE.test(u)) {
      count *= n;
      unit = u;
      break;
    }
    if (CONTAINER.test(u)) {
      count *= n;
      unit = u;
      continue;
    }
    // Something else (e.g. "INJECTION, POWDER..." inside a vial): keep the
    // container we already have, or count this level if it's the only one.
    if (!unit) {
      count *= n;
      unit = u;
    }
    break;
  }

  if (!unit) return null;
  return { count: Math.round(count * 1000) / 1000, unit, measure: measure.replace(/^\./, '0.') };
}

/** "4 syringes (0.5 mL each)", "60 tablets", "1 bottle (200 mL)" */
export function formatUnits(units, multiplier = 1) {
  if (!units) return '';
  const n = Math.round(units.count * multiplier * 1000) / 1000;
  const label = n === 1 ? units.unit : pluralize(units.unit);
  const each = units.measure ? ` (${units.measure}${n === 1 ? '' : ' each'})` : '';
  return `${n} ${label}${each}`;
}

/**
 * A quantity counted in single units: "1 tablet", "3 vials", "2 units" when
 * the pack size isn't known yet.
 */
export function quantityText(qty, units) {
  const unit = units?.unit || 'unit';
  return `${qty} ${qty === 1 ? unit : pluralize(unit)}`;
}

/** "30 tablets per package", "25 vials (2 mL each) per package" */
export function perPackageText(units) {
  return units ? `${formatUnits(units)} per package` : '';
}

export function pluralize(word) {
  if (/(s|x|ch|sh)$/.test(word)) return `${word}es`;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}
