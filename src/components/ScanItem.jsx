import React from 'react';
import { ListItem } from '@astryxdesign/core/List';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Trash2, TriangleAlert } from 'lucide-react';
import { perPackageText, quantityText, pluralize } from '../lib/units.js';
import CampusBadge from './CampusBadge.jsx';

const LOOKUP = {
  looking: ['neutral', 'Looking up…'],
  pending: ['warning', 'FDA lookup waiting for connection'],
  local: ['success', 'From offline drug list'],
  fda: ['success', 'From FDA NDC Directory'],
  product: ['warning', 'Product found; this package size isn’t listed'],
  notfound: ['neutral', 'Not found in FDA NDC Directory'],
  error: ['error', 'FDA lookup failed'],
};

/** One scan in the history: editable name, quantity and source, plus details. */
export default function ScanItem({ scan, onNameChange, onQtyChange, onPulledFromChange, onDelete, onRetry }) {
  const info = scan.info || {};
  const time = new Date(scan.timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const ids = [`NDC ${scan.ndc}`, scan.lot && `Lot ${scan.lot}`, scan.expiry && `Exp ${scan.expiry}`, scan.serial && `SN ${scan.serial}`].filter(Boolean).join(' · ');
  const details = [info.strength, info.form, perPackageText(scan.units)].filter(Boolean).join(' · ');
  const unitWord = (scan.qty === 1 ? scan.units?.unit : scan.units?.unit && pluralize(scan.units.unit)) || (scan.qty === 1 ? 'unit' : 'units');
  const [dot, lookupText] = LOOKUP[scan.lookup] || [];

  return (
    <ListItem
      align="start"
      label={
        <TextInput
          label="Drug name"
          isLabelHidden
          size="sm"
          value={scan.drugName}
          onChange={onNameChange}
          placeholder="Enter drug name"
          width="100%"
        />
      }
      description={
        <VStack gap={0.5}>
          <Text type="supporting" color="secondary">{ids}</Text>
          {details && <Text type="supporting" color="secondary">{details}</Text>}
          <HStack gap={1.5} vAlign="center">
            {dot && <StatusDot variant={dot} label={lookupText} />}
            <Text type="supporting" color="secondary">
              {scan.lookup === 'error' && scan.lookupError ? scan.lookupError : lookupText}
              {` · ${time}`}
            </Text>
            <CampusBadge name={scan.pharmacy} />
            {scan.lookup === 'error' && <Button label="Retry" variant="ghost" size="sm" onClick={onRetry} />}
          </HStack>
          {scan.warnings?.length > 0 && (
            <HStack gap={1} vAlign="center">
              <Icon icon={TriangleAlert} size="sm" color="warning" />
              <Text type="supporting" color="secondary">{scan.warnings.join(' · ')}</Text>
            </HStack>
          )}
        </VStack>
      }
      endContent={
        <HStack gap={1} vAlign="center">
          <TextInput
            label={`Quantity for this scan, in ${scan.units ? pluralize(scan.units.unit) : 'units'}`}
            isLabelHidden
            size="sm"
            inputMode="numeric"
            value={String(scan.qty)}
            onChange={onQtyChange}
            width={56}
          />
          <Text type="supporting" color="secondary" maxLines={1}>{unitWord}</Text>
          <Selector
            label="Pulled from for this scan"
            isLabelHidden
            size="sm"
            options={['SMS', 'WMS']}
            value={scan.pulledFrom}
            onChange={(v) => v && onPulledFromChange(v)}
            width={84}
          />
          <Button
            label={`Delete scan ${scan.drugName || scan.ndc} (${quantityText(scan.qty, scan.units)})`}
            variant="ghost"
            size="sm"
            isIconOnly
            icon={<Icon icon={Trash2} />}
            onClick={onDelete}
          />
        </HStack>
      }
    />
  );
}
