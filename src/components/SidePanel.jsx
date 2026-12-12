import React, { useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { List, ListItem } from '@astryxdesign/core/List';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Switch } from '@astryxdesign/core/Switch';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { FileInput } from '@astryxdesign/core/FileInput';
import { Icon } from '@astryxdesign/core/Icon';
import { Divider } from '@astryxdesign/core/Divider';
import { TriangleAlert } from 'lucide-react';

export function formatDate(iso) {
  if (!iso) return '';
  // A bare date ("2026-12-11") is a calendar day; new Date() would read it as
  // UTC midnight, which shows as the day before in US time zones.
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const date = day ? new Date(+day[1], +day[2] - 1, +day[3]) : new Date(iso);
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function Totals({ scans, totals, level }) {
  return (
    <MetadataList title={<Heading level={4} accessibilityLevel={level}>Totals</Heading>}>
      <MetadataListItem label="Total scans">{scans.length}</MetadataListItem>
      <MetadataListItem label="Unique items">{totals.length}</MetadataListItem>
      <MetadataListItem label="Total units">{totals.reduce((sum, t) => sum + t.qty, 0)}</MetadataListItem>
    </MetadataList>
  );
}

// Short, scannable steps for a busy downtime. Opens on its own until the
// first scan, then stays out of the way.
const STEPS = [
  ['Check the pharmacy.', 'Make sure it shows your campus.'],
  ['Set the quantity in single units', '(1 tablet, 1 vial) and pick SMS or WMS.'],
  ['Scan each item.', 'It saves right away, even offline. Names fill in on their own.'],
  ['Fix mistakes:', 'Undo last, or change or delete the scan in the list.'],
  ['When done, select Export', 'and email the file to the operations manager with your campus name.'],
  ['After the email is sent,', 'clear the data (⋯ menu, Clear all).'],
];

function Instructions({ level, hasScans }) {
  return (
    <Collapsible defaultIsOpen={!hasScans} trigger={<Heading level={4} accessibilityLevel={level}>During PIMS downtime</Heading>}>
      <VStack gap={2}>
        <List listStyle="decimal" density="compact">
          {STEPS.map(([lead, rest]) => (
            <ListItem
              key={lead}
              label={
                <Text type="body">
                  <Text type="inherit" weight="semibold">{lead}</Text> {rest}
                </Text>
              }
            />
          ))}
        </List>
        <Text type="body">
          <Text type="inherit" weight="semibold">Switching computers?</Text> Open Backup below and select Save backup. On the other computer, open Backup and choose the file under Restore backup.
        </Text>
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
        <Button label="Save backup" size="sm" onClick={onSave} isDisabled={!hasScans} disabledMessage="No scans to back up" />
        <FileInput label="Restore backup" accept=".json,application/json" value={file} onChange={pick} placeholder="Choose a backup file" width="100%" />
      </VStack>
    </Collapsible>
  );
}

/** Everything beside the scans: totals, instructions and settings. */
export default function SidePanel({ level = 2, scans, totals, settings, setSettings, connected, offlineDb, savedCount, onSaveBackup, onRestoreBackup }) {
  return (
    <VStack gap={4}>
      <Totals scans={scans} totals={totals} level={level} />
      <Divider />
      <Instructions level={level} hasScans={scans.length > 0} />
      <LookupSettings level={level} settings={settings} setSettings={setSettings} connected={connected} offlineDb={offlineDb} savedCount={savedCount} />
      <Backup level={level} hasScans={scans.length > 0} onSave={onSaveBackup} onRestore={onRestoreBackup} />
    </VStack>
  );
}
