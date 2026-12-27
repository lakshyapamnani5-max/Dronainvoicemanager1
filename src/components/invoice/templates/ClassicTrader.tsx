import * as React from 'react';
import type { InvoiceTemplateProps } from '../invoiceThemeTypes';
import { useInvoiceData } from '../templateCommon';
import { CustomItemTableRenderer } from '../CustomItemTableRenderer';
import { formatINR } from '../../../shared/gstCalculator';
import { getCachedSession, getTenantEntry } from '../../../lib/localCache';

export function ClassicTrader({
  docType,
  record,
  a4Ratio = false,
  className = '',
}: InvoiceTemplateProps) {
  const d = useInvoiceData({ docType, record });
  const { biz, cust } = d;
  const isInterstate = d.hasInterState;
  const hasCustomLayout = Boolean(record.layoutSnapshot?.columns?.length);

  // Compute customer's previous outstanding balance from cached invoices
  const previousOutstanding = React.useMemo(() => {
    const custId = record.customerId || cust.id;
    const tenantUid = record.userUid || getCachedSession()?.effectiveUser.uid || '';
    if (!custId || !tenantUid) return 0;
    const entry = getTenantEntry(tenantUid);
    return (entry.invoices || [])
      .filter(
        (inv) =>
          inv.customerId === custId &&
          inv.id !== record.id &&
          inv.status !== 'cancelled' &&
          inv.status !== 'draft'
      )
      .reduce((sum, inv) => sum + (Number(inv.balanceDue) || 0), 0);
  }, [record.customerId, record.userUid, record.id, cust.id]);

  // Group GST slabs (5%, 12%, 18%, 28%)
  const slabs = [5, 12, 18, 28].map((rate) => {
    const matching = d.items.filter((it) => Math.round(it.taxRate) === rate);
    const taxable = matching.reduce((s, it) => s + (it.taxableAmount || 0), 0);
    const cgst = matching.reduce((s, it) => s + (it.cgstAmount || 0), 0);
    const sgst = matching.reduce((s, it) => s + (it.sgstAmount || 0), 0);
    const igst = matching.reduce((s, it) => s + (it.igstAmount || 0), 0);
    return { rate, taxable, cgst, sgst, igst, total: cgst + sgst + igst };
  });

  return (
    <div
      className={`print-sheet bg-white text-black overflow-hidden font-sans ${
        a4Ratio
          ? 'w-[794px] min-h-[1123px] max-w-none flex flex-col justify-between'
          : 'w-full max-w-[820px] mx-auto'
      } p-5 sm:p-6 ${className}`}
    >
      <div className="border border-black text-[11px] leading-tight">
        {/* Top Business Header (No Logo) */}
        <div className="text-center border-b border-black px-3 py-2">
          <div className="text-[10px] font-bold underline uppercase tracking-wider">
            {d.isGst ? 'GST INVOICE' : d.docTitle}
          </div>
          <h1 className="text-lg font-extrabold uppercase tracking-wide mt-0.5">
            {biz.businessName || 'BUSINESS NAME'}
          </h1>
          {biz.address && <p className="text-[10px] mt-0.5">{biz.address}</p>}
          <div className="flex flex-wrap items-center justify-center gap-6 text-[10px] mt-1 font-medium">
            <span>STATE NAME : {biz.state || '-'}</span>
            <span>GSTIN : {biz.gstin || '-'}</span>
          </div>
        </div>

        {/* 3-Column Invoice Metadata & Copy Checkboxes */}
        <div className="grid grid-cols-1 sm:grid-cols-12 border-b border-black">
          <div className="sm:col-span-4 p-2 border-b sm:border-b-0 sm:border-r border-black space-y-1">
            <div className="flex justify-between">
              <span className="font-semibold">{d.isInvoice ? 'Invoice No. :' : 'Quotation No. :'}</span>
              <span className="font-bold">{d.docNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold">{d.isInvoice ? 'Invoice Date :' : 'Date :'}</span>
              <span className="font-bold">{d.docDate}</span>
            </div>
            {d.dueDate && (
              <div className="flex justify-between">
                <span>{d.isInvoice ? 'Due Date :' : 'Valid Until :'}</span>
                <span>{d.dueDate}</span>
              </div>
            )}
          </div>

          <div className="sm:col-span-4 p-2 border-b sm:border-b-0 sm:border-r border-black space-y-1">
            <div className="flex justify-between">
              <span>Place of Supply :</span>
              <span className="font-medium">{record.placeOfSupply || cust.state || '-'}</span>
            </div>
            {biz.phone && (
              <div className="flex justify-between">
                <span>Phone :</span>
                <span>{biz.phone}</span>
              </div>
            )}
          </div>

          <div className="sm:col-span-4 p-2 space-y-1 text-[10px]">
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 border border-black" />
              <span>Original for Recipient</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 border border-black" />
              <span>Duplicate for Supplier / Transporter</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 border border-black" />
              <span>Triplicate for Supplier</span>
            </div>
          </div>
        </div>

        {/* Receiver & Consignee Boxes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-black">
          <div className="p-2 border-b sm:border-b-0 sm:border-r border-black space-y-1">
            <div className="font-bold text-center border-b border-black/30 pb-0.5 mb-1">
              Details of Receiver / Bill to
            </div>
            <p>
              <span className="font-semibold">Name : </span>
              <span className="font-bold">{cust.companyName || cust.name}</span>
            </p>
            {cust.billingAddress && <p className="text-[10px]">{cust.billingAddress}</p>}
            {cust.phone && <p className="text-[10px]">Phone : {cust.phone}</p>}
            <div className="flex justify-between text-[10px] pt-1">
              <span>State : {cust.state || '-'}</span>
              <span>GSTIN : {cust.gstin || '-'}</span>
            </div>
          </div>

          <div className="p-2 space-y-1">
            <div className="font-bold text-center border-b border-black/30 pb-0.5 mb-1">
              Details of Consignee / Shipped to
            </div>
            <p>
              <span className="font-semibold">Name : </span>
              <span className="font-bold">{cust.companyName || cust.name}</span>
            </p>
            {(cust.shippingAddress || cust.billingAddress) && (
              <p className="text-[10px]">{cust.shippingAddress || cust.billingAddress}</p>
            )}
            <div className="flex justify-between text-[10px] pt-1">
              <span>State : {cust.state || '-'}</span>
              <span>GSTIN : {cust.gstin || '-'}</span>
            </div>
          </div>
        </div>

        {/* Items Table */}
        {hasCustomLayout ? (
          <div className="p-1">
            <CustomItemTableRenderer
              layoutSnapshot={record.layoutSnapshot}
              items={d.items}
              accentColor="#111111"
              borderColor="#000000"
              isGst={d.isGst}
              totalDiscount={record.totalDiscount}
              grandTotal={record.grandTotal}
              formatCurrency={formatINR}
            />
          </div>
        ) : (
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="border-b border-black font-bold bg-zinc-50">
                <th className="py-1.5 px-1.5 border-r border-black text-center w-8">Sr.</th>
                <th className="py-1.5 px-2 border-r border-black text-left">Name of Product / Service</th>
                <th className="py-1.5 px-1.5 border-r border-black text-center w-14">HSN</th>
                <th className="py-1.5 px-1.5 border-r border-black text-right w-14">Qty.</th>
                <th className="py-1.5 px-1.5 border-r border-black text-right w-16">Rate</th>
                <th className="py-1.5 px-1.5 border-r border-black text-right w-20">Taxable</th>
                {d.isGst && !isInterstate && (
                  <>
                    <th className="py-1.5 px-1.5 border-r border-black text-right w-16">CGST</th>
                    <th className="py-1.5 px-1.5 border-r border-black text-right w-16">SGST</th>
                  </>
                )}
                {d.isGst && isInterstate && (
                  <th className="py-1.5 px-1.5 border-r border-black text-right w-20">IGST</th>
                )}
                <th className="py-1.5 px-2 text-right w-20">Total</th>
              </tr>
            </thead>
            <tbody>
              {d.items.map((item, idx) => (
                <tr key={item.id || idx} className="border-b border-black/20 align-top">
                  <td className="py-1.5 px-1.5 border-r border-black text-center">{idx + 1}</td>
                  <td className="py-1.5 px-2 border-r border-black">
                    <div className="font-semibold">{item.name}</div>
                    {item.description && (
                      <div className="text-[9px] text-zinc-700 whitespace-pre-line">{item.description}</div>
                    )}
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-black text-center">{item.hsnSac || '-'}</td>
                  <td className="py-1.5 px-1.5 border-r border-black text-right">
                    {item.quantity} {item.unit || ''}
                  </td>
                  <td className="py-1.5 px-1.5 border-r border-black text-right">{item.rate.toFixed(2)}</td>
                  <td className="py-1.5 px-1.5 border-r border-black text-right">
                    {item.taxableAmount.toFixed(2)}
                  </td>
                  {d.isGst && !isInterstate && (
                    <>
                      <td className="py-1.5 px-1.5 border-r border-black text-right">
                        {item.cgstAmount.toFixed(2)}
                      </td>
                      <td className="py-1.5 px-1.5 border-r border-black text-right">
                        {item.sgstAmount.toFixed(2)}
                      </td>
                    </>
                  )}
                  {d.isGst && isInterstate && (
                    <td className="py-1.5 px-1.5 border-r border-black text-right">
                      {item.igstAmount.toFixed(2)}
                    </td>
                  )}
                  <td className="py-1.5 px-2 text-right font-semibold">{item.totalAmount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Bank Details + Amount in Words + Totals */}
        <div className="grid grid-cols-1 sm:grid-cols-12 border-t border-black">
          <div className="sm:col-span-7 p-2 border-b sm:border-b-0 sm:border-r border-black space-y-1.5 text-[10px]">
            <div className="font-bold underline">Bank Details :</div>
            {biz.bankName && <p>Bank : {biz.bankName}</p>}
            {biz.accountNumber && <p>A/C No. : {biz.accountNumber}</p>}
            {biz.ifsc && <p>IFSC No. : {biz.ifsc}</p>}
            {biz.upiId && <p>UPI ID : {biz.upiId}</p>}
            <div className="pt-1 border-t border-black/30">
              <div className="font-bold underline">Total Invoice Amount In Words</div>
              <p className="font-medium mt-0.5">{d.amountInWords}</p>
            </div>
            {previousOutstanding > 0 && (
              <div className="pt-1 border-t border-black/30 flex flex-wrap justify-between gap-2 font-bold text-[10px]">
                <span>Prev. Outstanding : {formatINR(previousOutstanding)}</span>
                <span>
                  Total Outstanding :{' '}
                  {formatINR(
                    previousOutstanding +
                      (d.inv ? Number(d.inv.balanceDue ?? record.grandTotal) : Number(record.grandTotal) || 0)
                  )}
                </span>
              </div>
            )}
          </div>

          <div className="sm:col-span-5 text-[10px] divide-y divide-black/30">
            <div className="flex justify-between px-2 py-1">
              <span className="font-semibold">Total Amount Before Tax</span>
              <span className="font-mono font-semibold">{record.taxableAmount.toFixed(2)}</span>
            </div>
            {d.isGst && !isInterstate && (
              <>
                <div className="flex justify-between px-2 py-1">
                  <span>Add : CGST</span>
                  <span className="font-mono">{record.cgstTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between px-2 py-1">
                  <span>Add : SGST</span>
                  <span className="font-mono">{record.sgstTotal.toFixed(2)}</span>
                </div>
              </>
            )}
            {d.isGst && isInterstate && (
              <div className="flex justify-between px-2 py-1">
                <span>Add : IGST</span>
                <span className="font-mono">{record.igstTotal.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between px-2 py-1.5 font-extrabold text-xs bg-zinc-100">
              <span>BILL AMOUNT :</span>
              <span className="font-mono">{formatINR(record.grandTotal)}</span>
            </div>
          </div>
        </div>

        {/* Bottom GST Slab Summary & Authorised Signatory */}
        <div className="grid grid-cols-1 sm:grid-cols-12 border-t border-black text-[9px]">
          <div className="sm:col-span-7 border-b sm:border-b-0 sm:border-r border-black">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-black font-bold bg-zinc-50">
                  <th className="py-1 px-1.5 border-r border-black text-left">GST</th>
                  <th className="py-1 px-1.5 border-r border-black text-right">Taxable</th>
                  <th className="py-1 px-1.5 border-r border-black text-right">CGST</th>
                  <th className="py-1 px-1.5 border-r border-black text-right">SGST</th>
                  <th className="py-1 px-1.5 border-r border-black text-right">IGST</th>
                  <th className="py-1 px-1.5 text-right">TOTAL GST</th>
                </tr>
              </thead>
              <tbody>
                {slabs.map((s) => (
                  <tr key={s.rate} className="border-b border-black/20">
                    <td className="py-0.5 px-1.5 border-r border-black font-semibold">{s.rate} %</td>
                    <td className="py-0.5 px-1.5 border-r border-black text-right">
                      {s.taxable > 0 ? s.taxable.toFixed(2) : ''}
                    </td>
                    <td className="py-0.5 px-1.5 border-r border-black text-right">
                      {s.cgst > 0 ? s.cgst.toFixed(2) : ''}
                    </td>
                    <td className="py-0.5 px-1.5 border-r border-black text-right">
                      {s.sgst > 0 ? s.sgst.toFixed(2) : ''}
                    </td>
                    <td className="py-0.5 px-1.5 border-r border-black text-right">
                      {s.igst > 0 ? s.igst.toFixed(2) : ''}
                    </td>
                    <td className="py-0.5 px-1.5 text-right">
                      {s.total > 0 ? s.total.toFixed(2) : ''}
                    </td>
                  </tr>
                ))}
                <tr className="font-bold">
                  <td className="py-1 px-1.5 border-r border-black">Total :</td>
                  <td className="py-1 px-1.5 border-r border-black text-right">
                    {record.taxableAmount.toFixed(2)}
                  </td>
                  <td className="py-1 px-1.5 border-r border-black text-right">
                    {record.cgstTotal.toFixed(2)}
                  </td>
                  <td className="py-1 px-1.5 border-r border-black text-right">
                    {record.sgstTotal.toFixed(2)}
                  </td>
                  <td className="py-1 px-1.5 border-r border-black text-right">
                    {record.igstTotal.toFixed(2)}
                  </td>
                  <td className="py-1 px-1.5 text-right">
                    {(record.cgstTotal + record.sgstTotal + record.igstTotal).toFixed(2)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="sm:col-span-5 p-2 flex flex-col justify-between text-right">
            <div>
              <p className="text-[8px] text-zinc-600">
                Certified that the particulars given above are true and correct.
              </p>
              <p className="font-bold text-[10px] mt-1 uppercase">FOR {biz.businessName}</p>
            </div>
            <div className="pt-6">
              <p className="font-semibold text-[10px]">Authorised Signatory</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
