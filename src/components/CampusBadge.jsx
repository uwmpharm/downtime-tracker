import React from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { campusColor, campusName } from '../lib/campuses.js';

/**
 * The pharmacy as a colored tag: blue Harborview, purple Montlake, teal Northwest.
 * isShort shows just the campus (Montlake) where space is tight; the full name
 * is still in the dropdown list and the page header.
 */
export default function CampusBadge({ name, isShort = false }) {
  return <Badge variant={campusColor(name)} label={isShort ? name : campusName(name)} />;
}
