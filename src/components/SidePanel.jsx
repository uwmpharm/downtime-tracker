import React, { useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { List, ListItem } from '@astryxdesign/core/List';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Switch } from '@astryxdesign/core/Switch';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { FileInput } from '@astryxdesign/core/FileInput';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { Divider } from '@astryxdesign/core/Divider';
import { TriangleAlert } from 'lucide-react';
import { totalUnitsText } from '../lib/exportCsv.js';

export function formatDate(iso) {
  if (!iso) return '';
  // A bare date ("2026-12-11") is a calendar day; new Date() would read it as
  // UTC midnight, which shows as the day before in US time zones.
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const date = day ? new Date(+day[1], +day[2] - 1, +day[3]) : new Date(iso);
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

const ndcLabel = (t) => (t.ndc && t.ndc !== 'N/A' ? `NDC ${t.ndc}` : t.barcode.replace(/\u001d/g, ' '));

function Summary({ totals, level }) {
  return (
    <VStack gap={2}>
      <Heading level={4} accessibilityLevel={level}>Summary by medication</Heading>
      {totals.length === 0 ? (
        <EmptyState isCompact headingLevel={level + 1} title="No scans yet" description="Totals by NDC appear here as you scan." />
      ) : (
        <List density="compact" hasDividers edge="flush">
          {totals.map((t) => (
            <ListItem
              key={t.key}
              label={t.drugName || ndcLabel(t)}
              description={[t.drugName && ndcLabel(t), totalUnitsText(t), t.mixedUnits && 'Mixed pack sizes'].filter(Boolean).join(' · ') || undefined}
              endContent={<Text type="body" weight="semibold" hasTabularNumbers>×{t.qty}</Text>}
            />
          ))}
        </List>
      )}
    </VStack>
  );
}

function Totals({ scans, totals }) {
  return (
    <MetadataList>
      <MetadataListItem label="Total scans">{scans.length}</MetadataListItem>
      <MetadataListItem label="Unique items">{totals.length}</MetadataListItem>
      <MetadataListItem label="Total packages">{totals.reduce((sum, t) => sum + t.qty, 0)}</MetadataListItem>
    </MetadataList>
  );
}

function Instructions({ level }) {
  return (
    <Collapsible defaultIsOpen={false} trigger={<Heading level={4} accessibilityLevel={level}>During PIMS downtime</Heading>}>
      <VStack gap={1}>
        <Text type="body">1. Scan medication barcodes with a PIMS-configured scanner.</Text>
        <Text type="body">2. Drug names come from the offline drug list, or from the FDA when connected.</Text>
        <Text type="body">3. Export and email the CSV to Don Bomgaars with your campus (HMC, ML or NW).</Text>
      </VStack>
    </Collapsible>
  );
}

function LookupSettings({ level, settings, setSettings, connected, offlineDb, savedCount }) {
  const { meta, status, error, refresh, storage } = offlineDb;
  return (
    <Collapsible defaultIsOpen={false} trigger={<Heading level={4} accessibilityLevel={level}>Lookups and offline data</Heading>}>
      <VStack gap={3}>
        <Switch
          label="Look up drugs online (FDA)"
          description="When off, the app stays in local mode."
          value={settings.connected}
          onChange={(on) => setSettings((s) => ({ ...s, connected: on }))}
        />
        <MetadataList>
          <MetadataListItem label="Offline drug list">
            {meta ? `${meta.packages.toLocaleString()} package${meta.packages === 1 ? '' : 's'}, FDA data from ${formatDate(meta.exportDate || meta.generated)}` : 'Not downloaded yet'}
          </MetadataListItem>
          <MetadataListItem label="Saved FDA lookups">{savedCount}</MetadataListItem>
          <MetadataListItem label="Storage">
            {storage.persisted ? 'Kept permanently' : 'May be cleared if the disk runs low'}
            {storage.usageMB != null && ` (${storage.usageMB} MB)`}
          </MetadataListItem>
        </MetadataList>
        {!storage.persisted && meta && (
          <HStack gap={1.5} vAlign="start">
            <Icon icon={TriangleAlert} size="sm" color="warning" />
            <Text type="supporting">Install the app (the install icon in the address bar) so this browser keeps the drug list and scans.</Text>
          </HStack>
        )}
        {status && <Text type="supporting" color="accent">{status}</Text>}
        {error && <Text type="supporting" color="secondary">Drug list: {error}</Text>}
        <Button label="Check for a newer drug list" size="sm" onClick={refresh} isDisabled={!connected || Boolean(status)} disabledMessage={connected ? 'Already checking' : 'Needs connected mode'} />
        <TextInput
          type="password"
          label="Your own openFDA API key"
          description="Optional. Leave blank to use the shared lookup service."
          isOptional
          autoComplete="off"
          value={settings.apiKey}
          onChange={(v) => setSettings((s) => ({ ...s, apiKey: v.trim() }))}
          width="100%"
        />
        <Text type="supporting" color="secondary">Only NDC numbers are sent to the FDA. Scans stay on this device.</Text>
      </VStack>
    </Collapsible>
  );
}

function Backup({ level, hasScans, onSave, onRestore }) {
  const [file, setFile] = useState(null);
  const pick = (f) => {
    const chosen = Array.isArray(f) ? f[0] : f;
    setFile(null);
    if (chosen) onRestore(chosen);
  };
  return (
    <Collapsible defaultIsOpen={false} trigger={<Heading level={4} accessibilityLevel={level}>Backup</Heading>}>
      <VStack gap={3}>
        <Text type="supporting" color="secondary">Move this session to another computer: save a backup here, then restore it there.</Text>
        <Button label="Save Backup" size="sm" onClick={onSave} isDisabled={!hasScans} disabledMessage="No scans to back up" />
        <FileInput label="Restore Backup" accept=".json,application/json" value={file} onChange={pick} placeholder="Choose a backup file" width="100%" />
      </VStack>
    </Collapsible>
  );
}

/** Everything beside the scan list: totals, instructions and settings. */
export default function SidePanel({ level = 2, scans, totals, settings, setSettings, connected, offlineDb, savedCount, onSaveBackup, onRestoreBackup }) {
  return (
    <VStack gap={4}>
      <Summary totals={totals} level={level} />
      <Totals scans={scans} totals={totals} />
      <Divider />
      <Instructions level={level} />
      <LookupSettings level={level} settings={settings} setSettings={setSettings} connected={connected} offlineDb={offlineDb} savedCount={savedCount} />
      <Backup level={level} hasScans={scans.length > 0} onSave={onSaveBackup} onRestore={onRestoreBackup} />
    </VStack>
  );
}
