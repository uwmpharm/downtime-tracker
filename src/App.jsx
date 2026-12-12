import React, { useEffect, useMemo, useState } from 'react';
import { Layout, LayoutHeader, LayoutContent, LayoutPanel } from '@astryxdesign/core/Layout';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Section } from '@astryxdesign/core/Section';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { MoreMenu } from '@astryxdesign/core/MoreMenu';
import { Banner } from '@astryxdesign/core/Banner';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { List } from '@astryxdesign/core/List';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { TabList, Tab } from '@astryxdesign/core/TabList';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Icon } from '@astryxdesign/core/Icon';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { useImperativeAlertDialog } from '@astryxdesign/core/AlertDialog';
import { useAnnounce, useMediaQuery } from '@astryxdesign/core/hooks';
import { CircleCheck, TriangleAlert, Undo2, Download, Info } from 'lucide-react';
import { parseBarcode, displayNdc } from './lib/ndc.js';
import { loadJson, saveJson } from './lib/storage.js';
import { buildCsv, totalsByNdc, downloadFile, matchesSearch } from './lib/exportCsv.js';
import { buildBackup } from './lib/backup.js';
import { useScans } from './hooks/useScans.js';
import { useConnectivity } from './hooks/useConnectivity.js';
import { useDrugLookup, applyEntry } from './hooks/useDrugLookup.js';
import { useOfflineDb } from './hooks/useOfflineDb.js';
import ScanForm from './components/ScanForm.jsx';
import ScanItem from './components/ScanItem.jsx';
import SidePanel, { formatDate } from './components/SidePanel.jsx';
import MedicationTable from './components/MedicationTable.jsx';
import UpdateBanner from './components/UpdateBanner.jsx';
import CampusBadge from './components/CampusBadge.jsx';
import { campusColor, campusName } from './lib/campuses.js';
import { quantityText } from './lib/units.js';

const today = () => new Date().toISOString().split('T')[0];

function usePersistentState(key, initial) {
  const [value, setValue] = useState(() => loadJson(key, initial));
  useEffect(() => { saveJson(key, value); }, [key, value]);
  return [value, setValue];
}

function connectionStatus({ connected, enabled, online }) {
  if (connected) return ['success', 'Connected: unknown NDCs are looked up from the FDA'];
  if (!enabled) return ['neutral', 'Local mode: online lookups are off'];
  if (!online) return ['warning', 'Local mode: offline. Lookups run when the connection returns'];
  return ['warning', 'Local mode: the FDA lookup service can’t be reached. Checking every minute'];
}

const recordedText = (s) => `Recorded: ${s.drugName || `NDC ${s.ndc}`} · ${quantityText(s.qty, s.units)} · From ${s.pulledFrom} · ${campusName(s.pharmacy)}`;
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

const FEEDBACK_ICON = {
  ok: [CircleCheck, 'success'],
  undo: [Undo2, 'secondary'],
  info: [Info, 'info'],
  error: [TriangleAlert, 'error'],
};

export default function App() {
  const [settings, setSettings] = usePersistentState('dt.settings', { connected: true, apiKey: '' });
  const [pharmacy, setPharmacy] = usePersistentState('dt.pharmacy', 'Harborview');
  const [pulledFrom, setPulledFrom] = usePersistentState('dt.pulledFrom', 'SMS');
  const [feedback, setFeedback] = useState(null);
  const [showNextSteps, setShowNextSteps] = useState(false);
  const [view, setView] = useState('scans'); // 'scans' | 'medications'
  const [search, setSearch] = useState('');
  const confirm = useImperativeAlertDialog();
  const announce = useAnnounce();
  const isNarrow = useMediaQuery('(max-width: 1024px)');

  const { scans, addScan, updateScan, removeScan, clearAll, restore, markExported, unexported, newSinceExport } = useScans();
  const hasPending = scans.some((s) => s.lookup === 'pending');
  const connectivity = useConnectivity({ enabled: settings.connected, apiKey: settings.apiKey, hasPending });
  const lookup = useDrugLookup({ scans, updateScan, connected: connectivity.connected, apiKey: settings.apiKey, setReachable: connectivity.setReachable });
  const offlineDb = useOfflineDb({ connected: connectivity.connected });
  const totals = useMemo(() => totalsByNdc(scans), [scans]);
  const shownScans = useMemo(() => scans.filter((s) => matchesSearch(s, search)), [scans, search]);
  const shownTotals = useMemo(() => totals.filter((t) => matchesSearch(t, search)), [totals, search]);
  const isFiltered = search.trim() !== '';

  // From the medication table: show that drug's scans.
  const showScansFor = (t) => {
    setSearch(t.ndc && t.ndc !== 'N/A' ? t.ndc : t.drugName || t.barcode);
    setView('scans');
  };

  // Warn before closing the tab with scans that haven't been exported.
  useEffect(() => {
    if (!unexported) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unexported]);

  const tell = (next) => {
    setFeedback(next);
    announce(next.text);
  };

  const handleScan = ({ barcode, qty }) => {
    const parsed = parseBarcode(barcode);
    const { resolved, entry } = lookup.resolveSaved(barcode, parsed);
    let scan = {
      id: crypto.randomUUID(),
      barcode,
      ndc: displayNdc(parsed, resolved),
      ndc11: resolved.ndc11,
      candidates: parsed.candidates,
      gtin: parsed.gtin,
      lot: parsed.lot,
      expiry: parsed.expiry,
      serial: parsed.serial,
      warnings: parsed.warnings,
      drugName: '',
      nameEdited: false,
      info: null,
      units: null,
      lookup: parsed.candidates.length ? 'looking' : 'none',
      lookupError: '',
      qty,
      pulledFrom,
      pharmacy,
      timestamp: new Date().toISOString(),
    };
    if (entry) scan = { ...scan, ...applyEntry(scan, entry, resolved.ndc11, 'local') };

    addScan(scan);
    setSearch(''); // a search would hide the new scan
    if (scan.lookup === 'looking') lookup.enqueue([scan]);
    tell({ kind: 'ok', scanId: scan.id, text: recordedText(scan), warnings: scan.warnings });
  };

  const undoLast = () => {
    const last = scans[0];
    if (!last) return;
    removeScan(last.id);
    tell({ kind: 'undo', text: `Undone: ${last.drugName || last.barcode} (${quantityText(last.qty, last.units)})` });
  };

  const exportCsv = () => {
    downloadFile(`pharmacy_downtime_${pharmacy}_${today()}.csv`, buildCsv(scans), 'text/csv');
    markExported();
    setShowNextSteps(true);
  };

  const saveBackup = () => {
    downloadFile(`downtime_backup_${pharmacy}_${today()}.json`, buildBackup({ scans, pharmacy }), 'application/json');
    tell({ kind: 'info', text: `Backup saved with ${scans.length} scans. Use Restore backup on another computer to continue there.` });
  };

  const restoreBackup = async (file) => {
    try {
      const { added } = restore(await file.text());
      tell({ kind: 'info', text: `Restored ${added} scan${added === 1 ? '' : 's'} from the backup.` });
    } catch (err) {
      tell({ kind: 'error', text: err.message });
    }
  };

  const confirmDelete = (scan) => confirm.show({
    title: 'Delete scan?',
    description: `${scan.drugName || `NDC ${scan.ndc}`}, ${quantityText(scan.qty, scan.units)}. This can’t be undone.`,
    actionLabel: 'Delete',
    onAction: () => { removeScan(scan.id); confirm.hide(); },
  });

  const confirmClearAll = () => confirm.show({
    title: 'Clear all data?',
    description: `This deletes all ${scans.length} scans from this computer and can’t be undone.${unexported ? ' Some scans haven’t been exported.' : ''}`,
    actionLabel: 'Clear all',
    onAction: () => { clearAll(); setFeedback(null); confirm.hide(); },
  });

  const [dot, statusText] = connectionStatus({ connected: connectivity.connected, enabled: settings.connected, online: connectivity.online });
  const { meta } = offlineDb;
  const [feedbackIcon, feedbackColor] = feedback ? FEEDBACK_ICON[feedback.kind] : [];
  // A "Recorded" line follows its scan, so the name appears once the lookup finds it.
  const feedbackScan = feedback?.scanId && scans.find((x) => x.id === feedback.scanId);
  const feedbackText = feedbackScan ? recordedText(feedbackScan) : feedback?.text;

  const panel = (level) => (
    <SidePanel
      level={level}
      scans={scans}
      totals={totals}
      settings={settings}
      setSettings={setSettings}
      connected={connectivity.connected}
      offlineDb={offlineDb}
      savedCount={lookup.savedCount}
      onSaveBackup={saveBackup}
      onRestoreBackup={restoreBackup}
    />
  );

  const header = (
    <LayoutHeader hasDivider padding={4}>
      <HStack gap={4} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <VStack gap={1}>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Heading level={1} color="accent">Pharmacy Downtime Dispense Tracker</Heading>
              <CampusBadge name={pharmacy} />
            </HStack>
            <HStack gap={1.5} vAlign="center">
              <StatusDot variant={dot} label={statusText} />
              <Text type="supporting" color="secondary">
                {statusText}
                {meta && ` · Offline list: ${plural(meta.packages, 'package')} (FDA ${formatDate(meta.exportDate || meta.generated)})`}
                {offlineDb.status && ` · ${offlineDb.status}`}
              </Text>
            </HStack>
          </VStack>
        </StackItem>
        <HStack gap={2} vAlign="center">
          <Button label="Undo last" variant="ghost" icon={<Icon icon={Undo2} />} onClick={undoLast} isDisabled={!scans.length} disabledMessage="No scans yet" />
          <Button label="Export" variant="primary" icon={<Icon icon={Download} />} onClick={exportCsv} isDisabled={!scans.length} disabledMessage="No scans to export" />
          <MoreMenu
            label="More actions"
            alignment="end"
            items={[{ label: 'Clear all', variant: 'destructive', onClick: confirmClearAll, isDisabled: !scans.length }]}
          />
        </HStack>
      </HStack>
    </LayoutHeader>
  );

  const content = (
    <LayoutContent role="main">
      <VStack gap={4}>
        <UpdateBanner />
        {unexported && (
          <Banner
            status="warning"
            title={`${newSinceExport > 0 ? `${newSinceExport} scan${newSinceExport === 1 ? '' : 's'} not exported yet.` : 'Changes since the last export haven’t been exported.'} Export before closing the tab or clearing the data.`}
            endContent={<Button label="Export now" size="sm" onClick={exportCsv} />}
          />
        )}

        {/* Tinted in the campus color, so the scan area is where the eye lands. */}
        <Card variant={campusColor(pharmacy)}>
          <VStack gap={3}>
            <Heading level={2}>Record a scan</Heading>
            <ScanForm pharmacy={pharmacy} setPharmacy={setPharmacy} pulledFrom={pulledFrom} setPulledFrom={setPulledFrom} onScan={handleScan} />
            {feedback && (
              <VStack gap={0.5}>
                <HStack gap={1.5} vAlign="center">
                  <Icon icon={feedbackIcon} size="sm" color={feedbackColor} />
                  <Text type="body" weight="medium">{feedbackText}</Text>
                </HStack>
                {feedback.warnings?.length > 0 && (
                  <HStack gap={1.5} vAlign="center">
                    <Icon icon={TriangleAlert} size="sm" color="warning" />
                    <Text type="supporting">{feedback.warnings.join(' · ')}</Text>
                  </HStack>
                )}
              </VStack>
            )}
          </VStack>
        </Card>

        <Section>
          <VStack gap={3}>
            <HStack gap={3} vAlign="end" wrap="wrap">
              <StackItem size="fill">
                <Heading level={2}>Scanned items</Heading>
              </StackItem>
              <TextInput
                type="search"
                label="Search scans"
                isLabelHidden
                placeholder="Search by drug name or NDC"
                startIcon="search"
                hasClear
                value={search}
                onChange={setSearch}
                width={300}
              />
            </HStack>
            <TabList value={view} onChange={setView} hasDivider role="tablist">
              <Tab value="scans" label="Scans" endContent={<Badge label={isFiltered ? `${shownScans.length} of ${scans.length}` : String(scans.length)} />} />
              <Tab value="medications" label="By medication" endContent={<Badge label={isFiltered ? `${shownTotals.length} of ${totals.length}` : String(totals.length)} />} />
            </TabList>

            {view === 'medications' ? (
              <MedicationTable totals={shownTotals} onShowScans={showScansFor} isFiltered={isFiltered} />
            ) : shownScans.length === 0 ? (
              <EmptyState
                title={isFiltered ? 'No scans match the search' : 'No scans recorded yet'}
                description={isFiltered ? 'Try a drug name or NDC.' : 'Scan a barcode above to start.'}
                headingLevel={3}
                actions={isFiltered ? <Button label="Clear search" size="sm" onClick={() => setSearch('')} /> : undefined}
              />
            ) : (
              <List hasDividers density="compact" edge="flush">
                {shownScans.map((scan) => (
                  <ScanItem
                    key={scan.id}
                    scan={scan}
                    onNameChange={(v) => updateScan(scan.id, { drugName: v, nameEdited: true }, { user: true })}
                    onQtyChange={(v) => { const q = parseInt(v, 10); if (q > 0) updateScan(scan.id, { qty: q }, { user: true }); }}
                    onPulledFromChange={(v) => updateScan(scan.id, { pulledFrom: v }, { user: true })}
                    onDelete={() => confirmDelete(scan)}
                    onRetry={() => lookup.retry(scan)}
                  />
                ))}
              </List>
            )}
          </VStack>
        </Section>

        {/* Narrow screens: the panel follows the main column instead of squeezing beside it. */}
        {isNarrow && <Section>{panel(2)}</Section>}
      </VStack>
      {confirm.element}
      <Dialog isOpen={showNextSteps} onOpenChange={setShowNextSteps} width={440}>
        <VStack gap={4}>
          <DialogHeader title="Next steps" onOpenChange={setShowNextSteps} />
          <VStack gap={2}>
            <Text type="body">Email the downloaded CSV file to the operations manager.</Text>
            <Text type="body">Include your campus in the email: Harborview Medical Center, UW Medical Center – Montlake or UW Medical Center – Northwest.</Text>
            <Text type="body">After the email is sent, clear the data from this computer (⋯ menu, Clear all).</Text>
          </VStack>
          <HStack hAlign="end">
            <Button label="Got it" variant="primary" onClick={() => setShowNextSteps(false)} />
          </HStack>
        </VStack>
      </Dialog>
    </LayoutContent>
  );

  return (
    <Layout
      height="fill"
      contentWidth={1280}
      defaultHasDividers
      header={header}
      content={content}
      end={isNarrow ? undefined : (
        <LayoutPanel width={340} padding={4} hasDivider label="Summary and settings" role="complementary">
          {panel(2)}
        </LayoutPanel>
      )}
    />
  );
}
