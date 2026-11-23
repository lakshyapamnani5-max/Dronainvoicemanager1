export interface IndianStateInfo {
  code: string;
  name: string;
}

export const INDIAN_STATES: IndianStateInfo[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export function isValidGstin(gstin: string): boolean {
  const clean = gstin.trim().toUpperCase();
  if (!clean) return true; // optional when non-GST
  return GSTIN_REGEX.test(clean);
}

export function isValidPan(pan: string): boolean {
  const clean = pan.trim().toUpperCase();
  if (!clean) return true;
  return PAN_REGEX.test(clean);
}

export function isValidIfsc(ifsc: string): boolean {
  const clean = ifsc.trim().toUpperCase();
  if (!clean) return true;
  return IFSC_REGEX.test(clean);
}

export function getStateByCode(code: string): string | null {
  const cleanCode = code.trim().padStart(2, '0');
  const found = INDIAN_STATES.find((s) => s.code === cleanCode);
  return found ? found.name : null;
}

export function getStateFromGstin(gstin: string): string | null {
  const clean = gstin.trim().toUpperCase();
  if (clean.length < 2) return null;
  return getStateByCode(clean.slice(0, 2));
}

export function getStateCode(stateName: string): string {
  const norm = stateName.trim().toLowerCase();
  const found = INDIAN_STATES.find((s) => s.name.toLowerCase() === norm);
  return found ? found.code : '';
}

const GSTIN_CHECKSUM_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function getGstinChecksumChar(gstin: string): string | null {
  const clean = gstin.trim().toUpperCase();
  if (clean.length < 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const val = GSTIN_CHECKSUM_CHARS.indexOf(clean[i]);
    if (val < 0) return null;
    const product = val * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHECKSUM_CHARS[(36 - (sum % 36)) % 36];
}

export function isValidGstinChecksum(gstin: string): boolean {
  const clean = gstin.trim().toUpperCase();
  if (!GSTIN_REGEX.test(clean)) return false;
  return getGstinChecksumChar(clean) === clean[14];
}

export interface GstinAddressDataLike {
  address?: string | null;
  pincode?: string | null;
  state_code?: string | null;
  address_details?: {
    building_number?: string | null;
    building_name?: string | null;
    floor?: string | null;
    street?: string | null;
    locality?: string | null;
    landmark?: string | null;
    city?: string | null;
    district?: string | null;
    state?: string | null;
    pincode?: string | null;
  } | null;
}

export function formatGstinLookupAddress(data: GstinAddressDataLike): string {
  const rawAddr = (data.address || '').trim();
  const pin = (data.pincode || data.address_details?.pincode || '').trim();

  if (rawAddr) {
    if (pin && !rawAddr.includes(pin)) {
      return `${rawAddr}, ${pin}`;
    }
    return rawAddr;
  }

  const d = data.address_details;
  if (!d) return '';
  const parts = [
    d.building_number,
    d.building_name,
    d.floor,
    d.street,
    d.locality,
    d.landmark,
    d.city || d.district,
    d.state,
    pin,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  return parts.join(', ');
}

export function resolveIndianStateFromGstin(
  gstin: string,
  data?: GstinAddressDataLike | null,
  fallback = 'Maharashtra'
): string {
  if (data?.state_code) {
    const byCode = getStateByCode(data.state_code);
    if (byCode) return byCode;
  }
  const byGstin = getStateFromGstin(gstin);
  if (byGstin) return byGstin;

  const rawState = (data?.address_details?.state || '').trim().toLowerCase();
  if (rawState) {
    const exact = INDIAN_STATES.find((s) => s.name.toLowerCase() === rawState);
    if (exact) return exact.name;
    const partial = INDIAN_STATES.find(
      (s) => rawState.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(rawState)
    );
    if (partial) return partial.name;
  }
  return fallback;
}
