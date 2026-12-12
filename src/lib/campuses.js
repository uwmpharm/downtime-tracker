// Campus colors, used wherever the pharmacy shows: blue for Harborview,
// purple for Montlake, green for Northwest. Values are Astryx color names
// (Badge and Card variants), so the theme supplies the actual shades.
export const CAMPUSES = {
  Harborview: { color: 'blue', code: 'HMC' },
  Montlake: { color: 'purple', code: 'ML' },
  Northwest: { color: 'green', code: 'NW' },
};

export const campusColor = (name) => CAMPUSES[name]?.color || 'gray';
