import React from 'react';
import { Badge } from '@astryxdesign/core/Badge';
import { campusColor, campusName } from '../lib/campuses.js';

/** The pharmacy as a colored tag: blue Harborview, magenta Montlake, teal Northwest. */
export default function CampusBadge({ name }) {
  return <Badge variant={campusColor(name)} label={campusName(name)} />;
}
