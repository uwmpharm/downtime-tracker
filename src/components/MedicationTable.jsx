import React from 'react';
import { Table, useTableSortable, useTableSortableState } from '@astryxdesign/core/Table';
import { VStack } from '@astryxdesign/core/VStack';
import { Text } from '@astryxdesign/core/Text';
import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { totalQuantityText, packSizeText } from '../lib/exportCsv.js';

const ndcText = (t) => (t.ndc && t.ndc !== 'N/A' ? t.ndc : t.barcode.replace(/\u001d/g, ' '));
const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * One row per NDC, sortable by any column; newest first by default.
 * The drug name opens that drug's scans (onShowScans).
 */
export default function MedicationTable({ totals, onShowScans, isFiltered }) {
  // Plain values only: the table can render any field, and units is an object.
  const rows = totals.map(({ units, ...t }) => ({ ...t, name: t.drugName || '', quantity: totalQuantityText({ ...t, units }), packSize: packSizeText({ ...t, units }) }));
  const { sortedData, sortConfig } = useTableSortableState({
    data: rows,
    defaultSort: [{ sortKey: 'lastScanned', direction: 'descending' }],
    comparators: {
      // Unnamed drugs sort after named ones.
      name: (a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name),
    },
  });
  const sortPlugin = useTableSortable(sortConfig);

  const columns = [
    {
      key: 'name',
      header: 'Drug',
      sortable: true,
      renderCell: (t) => (
        <VStack gap={0} hAlign="start">
          <Button
            label={t.name || 'Unnamed drug'}
            variant="ghost"
            size="sm"
            tooltip="Show this drug's scans"
            onClick={() => onShowScans(t)}
          />
        </VStack>
      ),
    },
    { key: 'ndc', header: 'NDC', sortable: true, renderCell: (t) => <Text type="supporting" hasTabularNumbers>{ndcText(t)}</Text> },
    { key: 'qty', header: 'Quantity', sortable: true, align: 'end', renderCell: (t) => <Text type="body" weight="semibold" hasTabularNumbers>{t.quantity}</Text> },
    { key: 'packSize', header: 'Pack size', renderCell: (t) => <Text type="supporting" color="secondary">{t.packSize || '—'}</Text> },
    { key: 'lastScanned', header: 'Last scanned', sortable: true, align: 'end', renderCell: (t) => <Text type="supporting" hasTabularNumbers>{time(t.lastScanned)}</Text> },
  ];

  return (
    <Table
      data={sortedData}
      columns={columns}
      idKey="key"
      density="compact"
      hasHover
      plugins={{ sort: sortPlugin }}
      emptyState={
        <EmptyState
          isCompact
          title={isFiltered ? 'No drugs match the search' : 'No scans recorded yet'}
          description={isFiltered ? 'Try a drug name or NDC.' : 'Scan a barcode above to start.'}
        />
      }
    />
  );
}
