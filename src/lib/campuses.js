// Campuses, keyed by the value saved with each scan and exported in the CSV.
// Names follow UW Medicine house style (campus names take a spaced en dash).
// Colors are Astryx color names that the theme maps to UW Medicine brand
// families: blue for Harborview, magenta (the brand's secondary purple) for
// Montlake, teal for Northwest.
export const CAMPUSES = {
  Harborview: { name: 'Harborview Medical Center', color: 'blue' },
  Montlake: { name: 'UW Medical Center \u2013 Montlake', color: 'purple' },
  Northwest: { name: 'UW Medical Center \u2013 Northwest', color: 'teal' },
};

export const campusColor = (key) => CAMPUSES[key]?.color || 'gray';
export const campusName = (key) => CAMPUSES[key]?.name || key;
