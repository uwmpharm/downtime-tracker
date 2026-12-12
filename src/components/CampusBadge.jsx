import React from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { campusColor } from '../lib/campuses.js';

/** The pharmacy as a colored tag: blue Harborview, purple Montlake, green Northwest. */
export default function CampusBadge({ name }) {
  return <Badge variant={campusColor(name)} label={name} />;
}
