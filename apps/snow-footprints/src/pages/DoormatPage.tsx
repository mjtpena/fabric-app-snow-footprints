import { useCallback, useMemo, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';

import { useAsync } from '@x10/shared/lib';
import { useApp } from '@x10/shared/runtime';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  DataState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Section,
  Select,
  Stat,
  StatStrip,
  Table,
  TableWrap,
  Td,
  TextArea,
  Th,
  Toast,
  Tr,
} from '@x10/shared/ui';

import { parseCounterCsv, toDayKey } from '../domain/modelEngine';
import { importCounterCsv, loadSnapshot, recordHourlyCount } from '../domain/store';
import type { Schema } from '../model';

export function DoormatPage() {
  const { store, me } = useApp<Schema>();
  const load = useCallback(() => loadSnapshot(store), [store]);
  const state = useAsync(load, [load]);

  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Manual entry form
  const [shopId, setShopId] = useState('');
  const [hourStr, setHourStr] = useState('');
  const [visitors, setVisitors] = useState('110');
  const [transactions, setTransactions] = useState('32');
  const [flagged, setFlagged] = useState(false);
  const [manualErr, setManualErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const shops = state.data?.shops ?? [];
  const defaultDay = useMemo(() => {
    const counts = state.data?.counts ?? [];
    return counts.length > 0 ? toDayKey(counts[counts.length - 1].hour) : toDayKey(new Date().toISOString());
  }, [state.data]);

  const effectiveShopId = shopId || shops[0]?.id || '';
  const effectiveHour = hourStr || `${defaultDay}T12:00:00Z`;

  const parsedRows = useMemo(() => parseCounterCsv(csvText, shops), [csvText, shops]);
  const validCount = parsedRows.filter((r) => !r.error).length;
  const errorCount = parsedRows.filter((r) => r.error).length;

  const loadSampleCsv = () => {
    setCsvText(
      [
        'shop,hour,visitors,transactions,flagged',
        `Alder & Loom,${defaultDay}T13:00:00Z,124,35,false`,
        `Bramble Books,${defaultDay}T13:00:00Z,96,31,false`,
        `Unknown Corner,${defaultDay}T13:00:00Z,80,20,false`,
        `Cinder Roastery,${defaultDay}T13:00:00Z,40,55,false`,
      ].join('\n'),
    );
  };

  const handleImport = async () => {
    if (!me) return;
    setCsvError(null);
    setImporting(true);
    try {
      const res = await importCounterCsv(store, me, csvText);
      await state.reload();
      setToast(`Imported ${res.imported} hourly counter rows.`);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me || !effectiveShopId) return;
    setManualErr(null);
    setSaving(true);
    try {
      await recordHourlyCount(store, me, {
        shopId: effectiveShopId,
        hour: effectiveHour,
        visitors: Number(visitors),
        transactions: Number(transactions),
        flagged,
      });
      await state.reload();
      setToast('Hourly count recorded.');
    } catch (err) {
      setManualErr(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Doormat"
        subtitle="Import door-counter CSV batches with row validation or log an hourly count."
        actions={
          <Button variant="secondary" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={loadSampleCsv}>
            Load sample CSV
          </Button>
        }
      />

      <DataState state={state} isEmpty={(d) => d.shops.length === 0}>
        {() => (
          <>
        <StatStrip>
          <Stat label="Shops" value={shops.length} />
          <Stat label="Hourly counts stored" value={state.data?.counts.length ?? 0} />
          <Stat label="Staged valid rows" value={validCount} tone={validCount > 0 ? 'ok' : 'neutral'} />
          <Stat label="Staged row errors" value={errorCount} tone={errorCount > 0 ? 'bad' : 'neutral'} />
        </StatStrip>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Counter CSV import">
            <Card className="space-y-4">
              <Field
                label="CSV rows (shop,hour,visitors,transactions,flagged)"
                htmlFor="doormat-csv"
                hint="Invalid rows are flagged below and skipped on import."
              >
                <TextArea
                  id="doormat-csv"
                  rows={7}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder={`shop,hour,visitors,transactions,flagged\nAlder & Loom,${defaultDay}T12:00:00Z,120,34,false`}
                  className="font-mono text-xs"
                />
              </Field>
              <InlineError error={csvError} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted">
                  {parsedRows.length} rows parsed · {validCount} ready
                </span>
                <Button
                  variant="primary"
                  icon={<Upload className="h-4 w-4" />}
                  busy={importing}
                  disabled={validCount === 0}
                  onClick={handleImport}
                >
                  Import valid rows
                </Button>
              </div>
            </Card>
          </Section>

          <Section title="Manual hourly count">
            <Card>
              <form onSubmit={handleManualSave} className="space-y-4">
                <Field label="Shop" htmlFor="manual-shop" required>
                  <Select id="manual-shop" value={effectiveShopId} onChange={(e) => setShopId(e.target.value)}>
                    {shops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.region})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Hour (UTC ISO)" htmlFor="manual-hour" required>
                  <Input
                    id="manual-hour"
                    value={effectiveHour}
                    onChange={(e) => setHourStr(e.target.value)}
                    className="font-mono"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Visitors" htmlFor="manual-visitors" required>
                    <Input
                      id="manual-visitors"
                      type="number"
                      min={0}
                      value={visitors}
                      onChange={(e) => setVisitors(e.target.value)}
                    />
                  </Field>
                  <Field label="Transactions" htmlFor="manual-tx" required>
                    <Input
                      id="manual-tx"
                      type="number"
                      min={0}
                      value={transactions}
                      onChange={(e) => setTransactions(e.target.value)}
                    />
                  </Field>
                </div>
                <Checkbox
                  label="Flag as event or counter outage (excluded from IRLS fit)"
                  checked={flagged}
                  onChange={setFlagged}
                />
                <InlineError error={manualErr} />
                <div className="flex justify-end">
                  <Button type="submit" variant="primary" busy={saving}>
                    Record count
                  </Button>
                </div>
              </form>
            </Card>
          </Section>
        </div>

        {parsedRows.length > 0 && (
          <Section title="CSV validation preview">
            <TableWrap label="Parsed counter CSV rows">
              <Table density="compact">
                <thead>
                  <tr>
                    <Th numeric>Line</Th>
                    <Th>Shop</Th>
                    <Th>Hour</Th>
                    <Th numeric>Visitors</Th>
                    <Th numeric>Tx</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.map((r) => (
                    <Tr key={r.lineNumber}>
                      <Td numeric muted>{r.lineNumber}</Td>
                      <Td>{r.shopName}</Td>
                      <Td className="font-mono text-xs">{r.hourIso}</Td>
                      <Td numeric>{r.visitors}</Td>
                      <Td numeric>{r.transactions}</Td>
                      <Td>
                        {r.error ? (
                          <Badge tone="bad">{r.error}</Badge>
                        ) : (
                          <Badge tone="ok">{r.flagged ? 'Ready (flagged)' : 'Ready'}</Badge>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </Section>
        )}
          </>
        )}
      </DataState>

      {toast && <Toast message={toast} tone="ok" onDone={() => setToast(null)} />}
    </div>
  );
}
