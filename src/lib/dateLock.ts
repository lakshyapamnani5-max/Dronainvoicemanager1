export function getLockedInvoiceDate(tenantUid?: string): string | null {
  try {
    const val = localStorage.getItem(`drona_locked_invoice_date_${tenantUid || 'default'}`);
    return val && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : null;
  } catch {
    return null;
  }
}

export function setLockedInvoiceDate(tenantUid: string | undefined, date: string | null): void {
  try {
    const key = `drona_locked_invoice_date_${tenantUid || 'default'}`;
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      localStorage.setItem(key, date);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function getShowDueDateInEditor(tenantUid?: string): boolean {
  try {
    const val = localStorage.getItem(`drona_show_due_date_${tenantUid || 'default'}`);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setShowDueDateInEditor(tenantUid: string | undefined, show: boolean): void {
  try {
    localStorage.setItem(`drona_show_due_date_${tenantUid || 'default'}`, String(show));
  } catch {
    // ignore storage errors
  }
}
