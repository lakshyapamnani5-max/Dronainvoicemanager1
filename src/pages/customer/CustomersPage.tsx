import * as React from 'react';
import { Archive, ArchiveRestore, CreditCard, Download, Edit2, Eye, Lock, Plus, Search, Share2, ShieldCheck, Unlock, Users } from 'lucide-react';
import { getLockedInvoiceDate, setLockedInvoiceDate } from '../../lib/dateLock';
import { buildCustomerLedgerPdf, generateCustomerLedgerPdf } from '../../lib/pdfGenerator';
import { useAuth } from '../../contexts/AuthContext';
import { cachedRead, customersApi, paymentsApi } from '../../lib/api';
import { formatINR } from '../../shared/gstCalculator';
import { INDIAN_STATES, getStateFromGstin } from '../../shared/indianStates';
import type { Customer, CustomInvoiceLayout, Invoice, Payment, PaymentMethod, Quotation } from '../../shared/types';
import { listCustomLayouts } from '../../lib/customLayoutService';
import { formatDate } from '../../lib/utils';
import { EmptyState } from '../../components/AppShell';
import { InvoiceStatusLabel, QuotationStatusLabel } from '../../components/StatusText';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog } from '../../components/ui/dialog';
import { Input, Label, Select, Textarea } from '../../components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { useToast } from '../../components/ui/toast';
import { GstCustomerLookupView } from './GstCustomerPage';

export function CustomersPage({ navigate }: { navigate: (path: string) => void }) {
  const { session } = useAuth();
  const tenantUid = session?.effectiveUser.uid;
  const isGstBusiness = session?.businessProfile?.defaultIsGst !== false;
  const { notify } = useToast();
  const initialCustomers = React.useMemo(() => {
    if (!tenantUid || !cachedRead.hasTenantCollectionData(tenantUid, 'customers')) return null;
    const e = cachedRead.getTenantEntry(tenantUid);
    return cachedRead.enrichCustomersWithStats(e.customers, e.invoices, e.quotations, {
      includeArchived: true,
    });
  }, [tenantUid]);

  const [allCustomers, setAllCustomers] = React.useState<Customer[]>(
    () => initialCustomers || []
  );
  const [activeTab, setActiveTab] = React.useState<'list' | 'gst'>('list');
  const [search, setSearch] = React.useState('');
  const [showArchived, setShowArchived] = React.useState(false);
  const [loading, setLoading] = React.useState(() => !initialCustomers);

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Customer | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [form, setForm] = React.useState({
    name: '',
    companyName: '',
    email: '',
    phone: '',
    gstin: '',
    billingAddress: '',
    shippingAddress: '',
    state: 'Maharashtra',
    notes: '',
    openingBalance: 0,
    allowOpenWa: false,
    openWaConsent: false,
  });

  const load = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await customersApi.list({ includeArchived: true });
      setAllCustomers(res.customers);
    } catch (err) {
      if (!silent) notify('error', err instanceof Error ? err.message : 'Failed to load customers');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [notify]);

  React.useEffect(() => {
    if (initialCustomers) {
      setAllCustomers(initialCustomers);
      setLoading(false);
    }
    // Load locally first; only query Firebase if local cache is missing
    if (!initialCustomers) {
      void load(false);
    }
  }, [initialCustomers, load]);

  React.useEffect(() => {
    if (!tenantUid) return;
    return cachedRead.subscribeTenantCache(tenantUid, (changed) => {
      if (changed.has('customers') || changed.has('invoices') || changed.has('quotations')) {
        const e = cachedRead.getTenantEntry(tenantUid);
        setAllCustomers(
          cachedRead.enrichCustomersWithStats(e.customers, e.invoices, e.quotations, {
            includeArchived: true,
          })
        );
      }
    });
  }, [tenantUid]);

  const customers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCustomers.filter((c) => {
      if (!showArchived && c.archived) return false;
      if (q) {
        const hay = `${c.name} ${c.companyName} ${c.email} ${c.phone} ${c.gstin}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCustomers, search, showArchived]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      companyName: '',
      email: '',
      phone: '',
      gstin: '',
      billingAddress: '',
      shippingAddress: '',
      state: 'Maharashtra',
      notes: '',
      openingBalance: 0,
      allowOpenWa: false,
      openWaConsent: false,
    });
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      companyName: c.companyName,
      email: c.email,
      phone: c.phone,
      gstin: c.gstin,
      billingAddress: c.billingAddress,
      shippingAddress: c.shippingAddress,
      state: c.state || 'Maharashtra',
      notes: c.notes,
      openingBalance: Number(c.openingBalance) || 0,
      allowOpenWa: Boolean(c.allowOpenWa),
      openWaConsent: Boolean(c.openWaConsent),
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await customersApi.update(editing.id, form);
        notify('success', 'Customer updated');
      } else {
        await customersApi.create(form);
        notify('success', 'Customer created');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save customer');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (c: Customer) => {
    try {
      const res = await customersApi.remove(c.id);
      notify(
        'success',
        res.archived
          ? 'Customer archived (historical invoices & payments preserved)'
          : 'Customer deleted'
      );
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Operation failed');
    }
  };

  const handleUnarchive = async (c: Customer) => {
    try {
      await customersApi.update(c.id, { archived: false });
      notify('success', `${c.companyName || c.name} unarchived`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to unarchive customer');
    }
  };

  return (
    <div className="space-y-6">
      {/* Customers / GST Customer Tab Bar */}
      <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${activeTab === 'list'
              ? 'bg-[#F57C00] text-white'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
        >
          <Users className="h-3.5 w-3.5" />
          All Customers ({allCustomers.filter((c) => !c.archived).length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('gst')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${activeTab === 'gst'
              ? 'bg-[#F57C00] text-white'
              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          GST Customer
        </button>
      </div>

      {activeTab === 'gst' ? (
        <GstCustomerLookupView
          navigate={navigate}
          onCustomerSaved={() => {
            void load(true);
          }}
        />
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 flex-1 sm:min-w-[240px] sm:max-w-md">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-3 sm:top-2.5 h-4 w-4 text-zinc-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, company, GSTIN, email..."
                  className="pl-9"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap cursor-pointer">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => setShowArchived(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#F57C00]"
                />
                Show archived
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Button
                type="button"
                variant="outline"
                onClick={() => setActiveTab('gst')}
                className="flex-1 sm:flex-none"
              >
                <ShieldCheck className="h-4 w-4 text-[#F57C00]" />
                Add via GSTIN
              </Button>
              <Button onClick={openCreate} className="flex-1 sm:flex-none">
                <Plus className="h-4 w-4" />
                Add Customer
              </Button>
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {loading ? (
                <div className="p-8 text-center text-xs text-zinc-500">Loading customers...</div>
              ) : customers.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Users}
                    title="No customers found"
                    description="Add your clients and B2B accounts to generate GST invoices and track ledgers."
                    actionLabel="Add Customer"
                    onAction={openCreate}
                  />
                </div>
              ) : (
                <>
                  {/* Mobile Customer Cards */}
                  <div className="md:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
                    {customers.map((c) => (
                      <div key={c.id} className={`p-4 space-y-2.5 ${c.archived ? 'opacity-60' : ''}`}>
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/customers/${c.id}`)}
                            className="text-left min-w-0 cursor-pointer"
                          >
                            <div className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
                              {c.companyName || c.name}
                              {c.archived ? ' (Archived)' : ''}
                            </div>
                            {c.companyName ? (
                              <div className="text-xs text-zinc-500 truncate">{c.name}</div>
                            ) : null}
                            <div className="text-[11px] font-mono text-zinc-500 mt-1">
                              {c.gstin || 'Unregistered'} · {c.state}
                            </div>
                          </button>
                          <div className="text-right shrink-0">
                            <div className="font-mono text-sm font-bold tabular-nums text-[#F57C00]">
                              {formatINR(c.outstandingBalance || 0)}
                            </div>
                            <div className="text-[11px] text-zinc-500 font-mono">
                              Sales {formatINR(c.totalSales || 0)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1"
                            onClick={() => navigate(`/customers/${c.id}`)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Ledger
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(c)}
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          {!c.archived ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleArchive(c)}
                              aria-label="Archive customer"
                              title="Archive / Delete"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleUnarchive(c)}
                              aria-label="Unarchive customer"
                              title="Unarchive Customer"
                              className="text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-900/60 dark:hover:bg-emerald-950/30"
                            >
                              <ArchiveRestore className="h-3.5 w-3.5" />
                              Unarchive
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Customer / Company</TableHead>
                          <TableHead>Contact</TableHead>
                          <TableHead>GSTIN & State</TableHead>
                          <TableHead className="text-right">Total Sales</TableHead>
                          <TableHead className="text-right">Outstanding</TableHead>
                          <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {customers.map((c) => (
                          <TableRow key={c.id} className={c.archived ? 'opacity-60' : ''}>
                            <TableCell>
                              <button
                                type="button"
                                onClick={() => navigate(`/customers/${c.id}`)}
                                className="text-left hover:text-[#F57C00] cursor-pointer"
                              >
                                <div className="font-medium text-zinc-900 dark:text-zinc-100">
                                  {c.companyName || c.name}
                                  {c.archived ? ' (Archived)' : ''}
                                </div>
                                {c.companyName ? (
                                  <div className="text-xs text-zinc-500">{c.name}</div>
                                ) : null}
                              </button>
                            </TableCell>
                            <TableCell className="text-xs text-zinc-600 dark:text-zinc-400">
                              <div>{c.email || '—'}</div>
                              <div className="font-mono">{c.phone || '—'}</div>
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="font-mono">{c.gstin || 'Unregistered'}</div>
                              <div className="text-zinc-500">{c.state}</div>
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {formatINR(c.totalSales || 0)}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums font-semibold text-[#F57C00]">
                              {formatINR(c.outstandingBalance || 0)}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => navigate(`/customers/${c.id}`)}
                                  title="View Ledger"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => openEdit(c)}
                                  title="Edit Customer"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </Button>
                                {!c.archived ? (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleArchive(c)}
                                    title="Archive / Delete"
                                  >
                                    <Archive className="h-3.5 w-3.5" />
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleUnarchive(c)}
                                    title="Unarchive Customer"
                                    className="h-8 text-xs px-2.5 text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-900/60 dark:hover:bg-emerald-950/30"
                                  >
                                    <ArchiveRestore className="h-3.5 w-3.5" />
                                    Unarchive
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        description="Customer GSTIN and state automatically drive CGST/SGST vs IGST rules."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Contact Name *</Label>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Primary contact person"
              />
            </div>
            <div className="space-y-1">
              <Label>Company / Business Name</Label>
              <Input
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                placeholder="Company Pvt Ltd"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Phone</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>{isGstBusiness ? 'GSTIN' : 'GSTIN (Optional — Non-GST Workspace)'}</Label>
              <Input
                value={form.gstin}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  const derived = getStateFromGstin(val);
                  setForm({
                    ...form,
                    gstin: val,
                    state: derived || form.state,
                  });
                }}
                placeholder="15-digit GSTIN"
                className="font-mono uppercase"
              />
            </div>
            <div className="space-y-1">
              <Label>State</Label>
              <Select
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.name}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label>Billing Address</Label>
            <Textarea
              rows={2}
              value={form.billingAddress}
              onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label>Shipping Address</Label>
            <Textarea
              rows={2}
              value={form.shippingAddress}
              onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })}
              placeholder="Leave blank to match billing address"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Opening Balance (INR)</Label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={form.openingBalance}
                onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) || 0 })}
                placeholder="0.00"
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>

          <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 space-y-2 bg-zinc-50/50 dark:bg-zinc-900/50">
            <label className="flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowOpenWa}
                onChange={(e) => setForm({ ...form, allowOpenWa: e.target.checked })}
                className="h-4 w-4 accent-[#F57C00]"
              />
              Allow OpenWA sending (send invoice PDFs via WhatsApp API)
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
              <input
                type="checkbox"
                checked={form.openWaConsent}
                onChange={(e) => setForm({ ...form, openWaConsent: e.target.checked })}
                className="h-4 w-4 accent-[#F57C00]"
              />
              Customer WhatsApp consent recorded (required for automatic sending)
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Customer'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

export function CustomerDetailsPage({
  customerId,
  navigate,
}: {
  customerId: string;
  navigate: (path: string) => void;
}) {
  const { session } = useAuth();
  const tenantUid = session?.effectiveUser.uid;
  const { notify } = useToast();
  const initialDetail = React.useMemo(() => {
    if (
      !tenantUid ||
      !cachedRead.hasTenantCollectionData(tenantUid, 'customers') ||
      !cachedRead.hasTenantCollectionData(tenantUid, 'invoices') ||
      !cachedRead.hasTenantCollectionData(tenantUid, 'quotations') ||
      !cachedRead.hasTenantCollectionData(tenantUid, 'payments')
    ) {
      return null;
    }
    const e = cachedRead.getTenantEntry(tenantUid);
    const enriched = cachedRead.enrichCustomersWithStats(e.customers, e.invoices, e.quotations, {
      includeArchived: true,
    });
    const cust = enriched.find((c) => c.id === customerId);
    if (!cust) return null;
    return {
      customer: cust,
      invoices: e.invoices.filter((i) => i.customerId === customerId),
      quotations: e.quotations.filter((q) => q.customerId === customerId),
      payments: e.payments.filter((p) => p.customerId === customerId),
    };
  }, [tenantUid, customerId]);

  const [data, setData] = React.useState<{
    customer: Customer;
    invoices: Invoice[];
    quotations: Quotation[];
    payments: Payment[];
  } | null>(initialDetail);
  const [loading, setLoading] = React.useState(() => !initialDetail);

  const loadDetails = React.useCallback(
    (silent = false) => {
      if (!silent) setLoading(true);
      customersApi
        .get(customerId)
        .then((res) => setData(res))
        .catch((err) => {
          if (!silent) notify('error', err instanceof Error ? err.message : 'Failed to load customer');
        })
        .finally(() => {
          if (!silent) setLoading(false);
        });
    },
    [customerId, notify]
  );

  React.useEffect(() => {
    if (initialDetail) {
      setData(initialDetail);
      setLoading(false);
    }
    // Load locally first; only query Firebase if customer is not in local cache
    if (!initialDetail) {
      loadDetails(false);
    }
  }, [initialDetail, loadDetails]);

  React.useEffect(() => {
    if (!tenantUid) return;
    return cachedRead.subscribeTenantCache(tenantUid, (changed) => {
      if (
        changed.has('customers') ||
        changed.has('invoices') ||
        changed.has('quotations') ||
        changed.has('payments')
      ) {
        loadDetails(true);
      }
    });
  }, [tenantUid, customerId, loadDetails]);

  if (loading) {
    return <div className="p-8 text-sm text-zinc-500">Loading customer ledger...</div>;
  }

  if (!data) {
    return (
      <EmptyState
        title="Customer not found"
        description="The requested customer does not exist in this workspace."
        actionLabel="Back to Customers"
        onAction={() => navigate('/customers')}
      />
    );
  }

  const { customer, invoices, quotations, payments } = data;
  const businessName = session?.businessProfile?.businessName || 'DronaInvoice';

  const todayStr = new Date().toISOString().slice(0, 10);
  const monthStartStr = `${todayStr.slice(0, 8)}01`;
  const [ledgerFrom, setLedgerFrom] = React.useState<string>(monthStartStr);
  const [ledgerTo, setLedgerTo] = React.useState<string>(todayStr);
  const [lockedDate, setLockedDate] = React.useState<string>(
    () => getLockedInvoiceDate(tenantUid) || todayStr
  );
  const [isDateLocked, setIsDateLocked] = React.useState<boolean>(() =>
    Boolean(getLockedInvoiceDate(tenantUid))
  );
  const [defaultLayout, setDefaultLayout] = React.useState<CustomInvoiceLayout | null>(null);

  React.useEffect(() => {
    if (!tenantUid) return;
    listCustomLayouts(tenantUid)
      .then((layouts) => setDefaultLayout(layouts.find((l) => l.isDefault) || null))
      .catch(() => {});
  }, [tenantUid]);
  const toggleStorageKey = `drona_lumpsum_against_invoice_${tenantUid || 'default'}`;
  const [lumpsumAgainstInvoice, setLumpsumAgainstInvoice] = React.useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(toggleStorageKey);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const handleToggleLumpsumMode = (checked: boolean) => {
    setLumpsumAgainstInvoice(checked);
    try {
      localStorage.setItem(toggleStorageKey, String(checked));
    } catch {}
  };

  const groupedPayments = React.useMemo(() => {
    const map = new Map<string, { date: string; mode: string; amount: number }>();
    for (const p of payments) {
      const d = (p.paymentDate || '').slice(0, 10);
      const mode = p.paymentMethod || 'Cash';
      const key = `${d}|${mode}`;
      const prev = map.get(key);
      if (prev) {
        prev.amount += Number(p.amount) || 0;
      } else {
        map.set(key, { date: d, mode, amount: Number(p.amount) || 0 });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [payments]);

  const accountLedgerRows = React.useMemo(() => {
    const openBal = Number(customer.openingBalance) || 0;
    type Ev = { date: string; kind: 'sale' | 'receipt'; desc: string; debit: number; credit: number };
    const evs: Ev[] = [];

    for (const inv of invoices) {
      if (inv.status === 'cancelled' || inv.status === 'draft') continue;
      evs.push({
        date: (inv.invoiceDate || '').slice(0, 10),
        kind: 'sale',
        desc: 'Sale',
        debit: Number(inv.grandTotal) || 0,
        credit: 0,
      });
    }

    for (const gp of groupedPayments) {
      evs.push({
        date: gp.date,
        kind: 'receipt',
        desc: `Receipt (${gp.mode})`,
        debit: 0,
        credit: gp.amount,
      });
    }

    evs.sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      if (cmp !== 0) return cmp;
      return a.kind === 'sale' ? -1 : 1;
    });

    let running = openBal;
    const rows: Array<{
      date: string;
      desc: string;
      debit: number;
      credit: number;
      balance: number;
      isOpening?: boolean;
    }> = [];

    if (openBal !== 0) {
      rows.push({
        date: '',
        desc: 'Opening Balance',
        debit: openBal > 0 ? openBal : 0,
        credit: openBal < 0 ? Math.abs(openBal) : 0,
        balance: running,
        isOpening: true,
      });
    }

    for (const ev of evs) {
      running = running + ev.debit - ev.credit;
      rows.push({
        date: ev.date,
        desc: ev.desc,
        debit: ev.debit,
        credit: ev.credit,
        balance: running,
      });
    }

    return rows;
  }, [invoices, groupedPayments, customer.openingBalance]);

  const unpaidInvoices = React.useMemo(
    () =>
      invoices
        .filter((i) => i.status !== 'cancelled' && i.status !== 'draft' && (Number(i.balanceDue) || 0) > 0)
        .sort((a, b) => (a.invoiceDate || '').localeCompare(b.invoiceDate || '')),
    [invoices]
  );
  const totalOutstanding = React.useMemo(
    () => unpaidInvoices.reduce((s, i) => s + (Number(i.balanceDue) || 0), 0),
    [unpaidInvoices]
  );

  const [payModalOpen, setPayModalOpen] = React.useState(false);
  const [payingLumpsum, setPayingLumpsum] = React.useState(false);
  const [lumpsumForm, setLumpsumForm] = React.useState<{
    amount: number;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceId: string;
    notes: string;
  }>({
    amount: 0,
    paymentDate: todayStr,
    paymentMethod: 'UPI',
    referenceId: '',
    notes: '',
  });

  const handleOpenLumpsumPay = () => {
    setLumpsumForm({
      amount: Math.round(totalOutstanding * 100) / 100,
      paymentDate: todayStr,
      paymentMethod: 'UPI',
      referenceId: '',
      notes: 'Lumpsum payment',
    });
    setPayModalOpen(true);
  };

  const handleLumpsumSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let remaining = Math.round((Number(lumpsumForm.amount) || 0) * 100) / 100;
    if (remaining <= 0) {
      notify('error', 'Enter a valid payment amount');
      return;
    }
    setPayingLumpsum(true);
    try {
      let settledCount = 0;
      for (const inv of unpaidInvoices) {
        if (remaining <= 0) break;
        const due = Math.round((Number(inv.balanceDue) || 0) * 100) / 100;
        if (due <= 0) continue;
        const payNow = Math.min(remaining, due);
        await paymentsApi.record({
          invoiceId: inv.id,
          paymentDate: lumpsumForm.paymentDate,
          amount: payNow,
          paymentMethod: lumpsumForm.paymentMethod,
          referenceId: lumpsumForm.referenceId.trim(),
          notes: lumpsumForm.notes.trim() || 'Lumpsum payment',
        });
        remaining = Math.round((remaining - payNow) * 100) / 100;
        settledCount++;
      }
      setPayModalOpen(false);
      notify('success', `Lumpsum payment recorded across ${settledCount} invoice(s)`);
      loadDetails(true);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to record lumpsum payment');
    } finally {
      setPayingLumpsum(false);
    }
  };

  const handleDownloadLedger = () => {
    const fileName = generateCustomerLedgerPdf({
      businessName,
      customerName: customer.companyName || customer.name,
      fromDate: ledgerFrom,
      toDate: ledgerTo,
      invoices,
      payments,
      defaultLayout,
      openingBalance: Number(customer.openingBalance) || 0,
    });
    notify('success', `Ledger PDF downloaded (${fileName})`);
  };

  const handleShareLedgerWhatsApp = async () => {
    const custLabel = customer.companyName || customer.name;
    const { pdf, fileName, closingBalance } = buildCustomerLedgerPdf({
      businessName,
      customerName: custLabel,
      fromDate: ledgerFrom,
      toDate: ledgerTo,
      invoices,
      payments,
      defaultLayout,
      openingBalance: Number(customer.openingBalance) || 0,
    });

    const balLabel =
      closingBalance >= 0
        ? `₹${Math.abs(closingBalance).toFixed(2)} Dr`
        : `₹${Math.abs(closingBalance).toFixed(2)} Cr`;
    const summary = `*Customer Ledger - ${custLabel}*\nFrom: ${businessName}\nPeriod: ${ledgerFrom} to ${ledgerTo}\nClosing Balance: ${balLabel}`;

    const blob = pdf.output('blob');
    const pdfFile = new File([blob], fileName, { type: 'application/pdf' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [pdfFile] })
    ) {
      try {
        await navigator.share({
          files: [pdfFile],
          title: `Ledger - ${custLabel}`,
          text: summary,
        });
        notify('success', 'Ledger PDF shared');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    // Desktop fallback: download PDF & open WhatsApp chat without pre-filled text
    pdf.save(fileName);
    const rawPhone = (customer.phone || '').replace(/[^0-9]/g, '');
    const waUrl = rawPhone
      ? `https://wa.me/${rawPhone.length === 10 ? '91' + rawPhone : rawPhone}`
      : 'https://wa.me/';
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    notify('success', 'Ledger PDF downloaded! Attach it in the opened WhatsApp chat.');
  };

  const handleUnarchiveDetail = async () => {
    try {
      await customersApi.update(customer.id, { archived: false });
      notify('success', `${customer.companyName || customer.name} unarchived`);
      loadDetails(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to unarchive customer');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
            {customer.companyName || customer.name}
            {customer.archived ? ' (Archived)' : ''}
          </h2>
          <div className="text-xs text-zinc-500 mt-0.5">
            {customer.name} · {customer.email || 'No email'} · {customer.phone || 'No phone'} ·{' '}
            <span className="font-mono">{customer.gstin || 'Unregistered'}</span> ({customer.state})
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 py-1">
            <span className="text-[11px] text-zinc-500">From</span>
            <input
              type="date"
              value={ledgerFrom}
              onChange={(e) => setLedgerFrom(e.target.value)}
              className="bg-transparent text-xs text-zinc-800 dark:text-zinc-200 outline-none"
            />
            <span className="text-[11px] text-zinc-500">To</span>
            <input
              type="date"
              value={ledgerTo}
              onChange={(e) => setLedgerTo(e.target.value)}
              className="bg-transparent text-xs text-zinc-800 dark:text-zinc-200 outline-none"
            />
          </div>
          <Button variant="outline" size="sm" onClick={handleDownloadLedger}>
            <Download className="h-4 w-4" />
            Download Ledger
          </Button>
          {totalOutstanding > 0 && (
            <Button
              size="sm"
              onClick={handleOpenLumpsumPay}
              className="bg-[#F57C00] hover:bg-[#E65100] text-white"
            >
              <CreditCard className="h-4 w-4" />
              Pay ({formatINR(totalOutstanding)})
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleShareLedgerWhatsApp}
            className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20"
          >
            <Share2 className="h-4 w-4" />
            Send on WhatsApp
          </Button>
          {customer.archived ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleUnarchiveDetail}
              className="text-emerald-700 border-emerald-200 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-900/60 dark:hover:bg-emerald-950/30"
            >
              <ArchiveRestore className="h-4 w-4" />
              Unarchive Customer
            </Button>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => navigate('/customers')}>
            All Customers
          </Button>
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2 py-1">
            <input
              type="date"
              value={lockedDate}
              onChange={(e) => {
                const next = e.target.value;
                setLockedDate(next);
                if (isDateLocked) setLockedInvoiceDate(tenantUid, next);
              }}
              className="bg-transparent text-xs text-zinc-800 dark:text-zinc-200 outline-none"
              title="Date for new invoices"
            />
            <button
              type="button"
              onClick={() => {
                const next = !isDateLocked;
                setIsDateLocked(next);
                setLockedInvoiceDate(tenantUid, next ? lockedDate : null);
                notify('success', next ? `Invoice date locked to ${lockedDate}` : 'Invoice date unlocked');
              }}
              className={`p-1 rounded ${
                isDateLocked
                  ? 'bg-amber-600 text-white'
                  : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
              title={isDateLocked ? 'Date Locked (click to unlock)' : 'Lock date for New Invoice'}
            >
              {isDateLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
            </button>
          </div>
          <Button size="sm" onClick={() => navigate('/invoices/new')}>
            <Plus className="h-4 w-4" />
            New Invoice
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5">
          <div className="text-xs text-zinc-500">Customer-Wise Sales</div>
          <div className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums truncate">
            {formatINR(customer.totalSales || 0)}
          </div>
        </Card>
        <Card className="p-4 sm:p-5">
          <div className="text-xs text-zinc-500">Total Collected</div>
          <div className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-600 truncate">
            {formatINR(customer.totalPaid || 0)}
          </div>
        </Card>
        <Card className="p-4 sm:p-5">
          <div className="text-xs text-zinc-500">Outstanding Balance</div>
          <div className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#F57C00] truncate">
            {formatINR((customer.outstandingBalance || 0) + (Number(customer.openingBalance) || 0))}
          </div>
        </Card>
      </div>

      {/* Invoices / Account Ledger */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle>
              {lumpsumAgainstInvoice
                ? `Invoice History (${invoices.length})`
                : `Account Ledger (${accountLedgerRows.length})`}
            </CardTitle>
            <CardDescription>
              {lumpsumAgainstInvoice
                ? 'All issued and draft invoices for this customer'
                : 'Chronological account statement showing billed, paid, and remaining balance'}
            </CardDescription>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={lumpsumAgainstInvoice}
              onChange={(e) => handleToggleLumpsumMode(e.target.checked)}
              className="h-4 w-4 accent-[#F57C00]"
            />
            Lumpsum Against Invoice
          </label>
        </CardHeader>
        <CardContent className="p-0">
          {!lumpsumAgainstInvoice ? (
            accountLedgerRows.length === 0 ? (
              <div className="p-6 text-xs text-zinc-500">No transactions yet.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Debit (Billed)</TableHead>
                    <TableHead className="text-right">Paid Amount</TableHead>
                    <TableHead className="text-right">Amount Remaining</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accountLedgerRows.map((row, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-mono text-xs">
                        {row.isOpening ? '-' : formatDate(row.date)}
                      </TableCell>
                      <TableCell className="text-xs font-medium">{row.desc}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-xs">
                        {row.debit > 0 ? formatINR(row.debit) : '-'}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-xs text-emerald-600 font-semibold">
                        {row.credit > 0 ? formatINR(row.credit) : '-'}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-xs font-bold">
                        {formatINR(Math.abs(row.balance))} {row.balance >= 0 ? 'Dr' : 'Cr'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          ) : invoices.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">No invoices yet.</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Due Date</TableHead>
                  {lumpsumAgainstInvoice && <TableHead>Status</TableHead>}
                  <TableHead className="text-right">Total</TableHead>
                  {lumpsumAgainstInvoice && <TableHead className="text-right">Balance</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((inv) => (
                  <TableRow
                    key={inv.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/invoices/${inv.id}`)}
                  >
                    <TableCell className="font-mono font-medium">{inv.invoiceNumber}</TableCell>
                    <TableCell className="font-mono text-xs">{formatDate(inv.invoiceDate)}</TableCell>
                    <TableCell className="font-mono text-xs">{formatDate(inv.dueDate)}</TableCell>
                    {lumpsumAgainstInvoice && (
                      <TableCell>
                        <InvoiceStatusLabel status={inv.status} />
                      </TableCell>
                    )}
                    <TableCell className="text-right font-mono tabular-nums">
                      {formatINR(inv.grandTotal)}
                    </TableCell>
                    {lumpsumAgainstInvoice && (
                      <TableCell className="text-right font-mono tabular-nums font-semibold">
                        {formatINR(inv.balanceDue)}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Quotations & Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Quotation History ({quotations.length})</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {quotations.length === 0 ? (
              <div className="p-6 text-xs text-zinc-500">No quotations yet.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Quotation #</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {quotations.map((q) => (
                    <TableRow
                      key={q.id}
                      className="cursor-pointer"
                      onClick={() => navigate(`/quotations/${q.id}`)}
                    >
                      <TableCell className="font-mono font-medium">{q.quotationNumber}</TableCell>
                      <TableCell className="font-mono text-xs">{formatDate(q.quotationDate)}</TableCell>
                      <TableCell>
                        <QuotationStatusLabel status={q.status} />
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {formatINR(q.grandTotal)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              Payment Ledger ({lumpsumAgainstInvoice ? payments.length : groupedPayments.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {payments.length === 0 ? (
              <div className="p-6 text-xs text-zinc-500">No payments recorded yet.</div>
            ) : lumpsumAgainstInvoice ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt #</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.receiptNumber}</TableCell>
                      <TableCell className="font-mono text-xs">{formatDate(p.paymentDate)}</TableCell>
                      <TableCell className="text-xs">{p.paymentMethod}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-emerald-600 font-semibold">
                        {formatINR(p.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead className="text-right">Paid Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groupedPayments.map((gp, i) => (
                    <TableRow key={`${gp.date}-${gp.mode}-${i}`}>
                      <TableCell className="font-mono text-xs">{formatDate(gp.date)}</TableCell>
                      <TableCell className="text-xs">{gp.mode}</TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-emerald-600 font-semibold">
                        {formatINR(gp.amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title="Record Lumpsum Payment"
        description={`Auto-pays ${unpaidInvoices.length} unpaid invoice(s) oldest-first (Total Outstanding: ${formatINR(totalOutstanding)})`}
      >
        <form onSubmit={handleLumpsumSubmit} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Amount Received (INR) *</Label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={lumpsumForm.amount}
                onChange={(e) => setLumpsumForm({ ...lumpsumForm, amount: Number(e.target.value) })}
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label>Payment Date *</Label>
              <Input
                type="date"
                required
                value={lumpsumForm.paymentDate}
                onChange={(e) => setLumpsumForm({ ...lumpsumForm, paymentDate: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Payment Method</Label>
              <Select
                value={lumpsumForm.paymentMethod}
                onChange={(e) =>
                  setLumpsumForm({ ...lumpsumForm, paymentMethod: e.target.value as PaymentMethod })
                }
              >
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
                <option value="Card">Card</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Reference / Transaction ID</Label>
              <Input
                value={lumpsumForm.referenceId}
                onChange={(e) => setLumpsumForm({ ...lumpsumForm, referenceId: e.target.value })}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Notes</Label>
            <Input
              value={lumpsumForm.notes}
              onChange={(e) => setLumpsumForm({ ...lumpsumForm, notes: e.target.value })}
              placeholder="Lumpsum payment"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={payingLumpsum}>
              {payingLumpsum ? 'Recording...' : 'Record Lumpsum Payment'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
