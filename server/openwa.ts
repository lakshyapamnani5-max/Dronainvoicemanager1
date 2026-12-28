import fs from 'node:fs';
import path from 'node:path';
import type { OpenWaSendLog, OpenWaSettings } from '../src/shared/types.ts';

interface StoredOpenWaConfig {
  serverUrl: string;
  apiKey: string;
  sessionId: string;
  autoSendOnCreate: boolean;
  updatedAt: string;
  userAccess: Record<string, boolean>;
  logs: OpenWaSendLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'openwa-config.json');

function readConfig(): StoredOpenWaConfig {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoredOpenWaConfig>;
      return {
        serverUrl: String(parsed.serverUrl || ''),
        apiKey: String(parsed.apiKey || ''),
        sessionId: String(parsed.sessionId || ''),
        autoSendOnCreate: Boolean(parsed.autoSendOnCreate),
        updatedAt: String(parsed.updatedAt || ''),
        userAccess: parsed.userAccess || {},
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
    }
  } catch {
    // fallback to default
  }
  return {
    serverUrl: '',
    apiKey: '',
    sessionId: '',
    autoSendOnCreate: false,
    updatedAt: '',
    userAccess: {},
    logs: [],
  };
}

function writeConfig(cfg: StoredOpenWaConfig): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
}

export function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 6) return '••••••';
  return `${key.slice(0, 3)}••••••${key.slice(-3)}`;
}

export function getPublicOpenWaSettings(): OpenWaSettings {
  const cfg = readConfig();
  return {
    serverUrl: cfg.serverUrl,
    sessionId: cfg.sessionId,
    hasApiKey: Boolean(cfg.apiKey),
    maskedApiKey: maskApiKey(cfg.apiKey),
    autoSendOnCreate: cfg.autoSendOnCreate,
    updatedAt: cfg.updatedAt,
  };
}

export function saveOpenWaSettings(input: {
  serverUrl?: string;
  apiKey?: string;
  sessionId?: string;
  autoSendOnCreate?: boolean;
}): OpenWaSettings {
  const cfg = readConfig();
  if (input.serverUrl !== undefined) {
    cfg.serverUrl = input.serverUrl.trim().replace(/\/+$/, '');
  }
  if (input.apiKey !== undefined && input.apiKey.trim() !== '') {
    cfg.apiKey = input.apiKey.trim();
  }
  if (input.sessionId !== undefined) {
    cfg.sessionId = input.sessionId.trim();
  }
  if (input.autoSendOnCreate !== undefined) {
    cfg.autoSendOnCreate = Boolean(input.autoSendOnCreate);
  }
  cfg.updatedAt = new Date().toISOString();
  writeConfig(cfg);
  return getPublicOpenWaSettings();
}

export function getUserOpenWaAccess(uid: string): boolean {
  const cfg = readConfig();
  return Boolean(cfg.userAccess[uid]);
}

export function setUserOpenWaAccess(uid: string, allowed: boolean): Record<string, boolean> {
  const cfg = readConfig();
  cfg.userAccess[uid] = Boolean(allowed);
  writeConfig(cfg);
  return cfg.userAccess;
}

export function getAllUserOpenWaAccess(): Record<string, boolean> {
  return readConfig().userAccess;
}

export function formatWhatsAppPhone(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export async function testOpenWaConnection(): Promise<{
  ok: boolean;
  message: string;
  sessionStatus?: string;
}> {
  const cfg = readConfig();
  if (!cfg.serverUrl) {
    return { ok: false, message: 'OpenWA Server URL is not configured.' };
  }
  if (!cfg.apiKey) {
    return { ok: false, message: 'OpenWA API Key is not configured.' };
  }
  if (!cfg.sessionId) {
    return { ok: false, message: 'OpenWA Session ID is not configured.' };
  }

  const url = `${cfg.serverUrl}/api/sessions/${encodeURIComponent(cfg.sessionId)}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'X-API-Key': cfg.apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: 'Authentication failed: Invalid OpenWA X-API-Key.' };
    }
    if (res.status === 404) {
      return { ok: false, message: `Session "${cfg.sessionId}" not found on OpenWA server.` };
    }
    if (!res.ok) {
      return { ok: false, message: `OpenWA server returned HTTP ${res.status}.` };
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    const status = String(data.status || data.state || 'connected');
    return {
      ok: true,
      message: `Connected to OpenWA session "${cfg.sessionId}" (status: ${status}).`,
      sessionStatus: status,
    };
  } catch (err: any) {
    const msg = err?.name === 'AbortError'
      ? `Connection timed out reaching ${cfg.serverUrl}. Check firewall & network.`
      : `Unable to reach OpenWA server at ${cfg.serverUrl}: ${err?.message || 'Network error'}`;
    return { ok: false, message: msg };
  }
}

export async function sendInvoiceDocumentViaOpenWa(params: {
  userUid: string;
  customerId: string;
  invoiceId: string;
  invoiceNumber: string;
  phone: string;
  pdfBase64: string;
  filename: string;
  caption?: string;
  allowDuplicate?: boolean;
}): Promise<{ ok: boolean; alreadySent?: boolean; log: OpenWaSendLog; error?: string }> {
  const cfg = readConfig();
  const formattedPhone = formatWhatsAppPhone(params.phone);
  const idempotencyKey = `${params.invoiceId}:${params.invoiceNumber}`;
  const now = new Date().toISOString();

  if (!params.allowDuplicate) {
    const existing = cfg.logs.find(
      (l) => l.idempotencyKey === idempotencyKey && l.status === 'sent'
    );
    if (existing) {
      return { ok: true, alreadySent: true, log: existing };
    }
  }

  const log: OpenWaSendLog = {
    id: `owa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    idempotencyKey,
    userUid: params.userUid,
    customerId: params.customerId,
    invoiceId: params.invoiceId,
    invoiceNumber: params.invoiceNumber,
    phone: formattedPhone,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };

  if (!cfg.serverUrl || !cfg.apiKey || !cfg.sessionId) {
    log.status = 'failed';
    log.error = 'OpenWA server settings are incomplete. Ask admin to configure OpenWA.';
    cfg.logs.unshift(log);
    writeConfig(cfg);
    return { ok: false, log, error: log.error };
  }

  if (!formattedPhone) {
    log.status = 'failed';
    log.error = 'Customer WhatsApp phone number is missing.';
    cfg.logs.unshift(log);
    writeConfig(cfg);
    return { ok: false, log, error: log.error };
  }

  const endpoint = `${cfg.serverUrl}/api/sessions/${encodeURIComponent(cfg.sessionId)}/messages/send-document`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'X-API-Key': cfg.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        chatId: `${formattedPhone}@c.us`,
        phone: formattedPhone,
        file: params.pdfBase64.startsWith('data:')
          ? params.pdfBase64
          : `data:application/pdf;base64,${params.pdfBase64}`,
        filename: params.filename,
        caption: params.caption || `Invoice ${params.invoiceNumber}`,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      log.status = 'failed';
      log.error = `OpenWA HTTP ${res.status}: ${errText || res.statusText}`;
      log.updatedAt = new Date().toISOString();
      cfg.logs.unshift(log);
      writeConfig(cfg);
      return { ok: false, log, error: log.error };
    }

    log.status = 'sent';
    log.updatedAt = new Date().toISOString();
    cfg.logs.unshift(log);
    writeConfig(cfg);
    return { ok: true, log };
  } catch (err: any) {
    log.status = 'failed';
    log.error =
      err?.name === 'AbortError'
        ? `Timed out connecting to OpenWA server (${cfg.serverUrl})`
        : `Failed to reach OpenWA server: ${err?.message || 'Network error'}`;
    log.updatedAt = new Date().toISOString();
    cfg.logs.unshift(log);
    writeConfig(cfg);
    return { ok: false, log, error: log.error };
  }
}

export function listOpenWaLogs(invoiceId?: string): OpenWaSendLog[] {
  const logs = readConfig().logs;
  return invoiceId ? logs.filter((l) => l.invoiceId === invoiceId) : logs.slice(0, 100);
}
