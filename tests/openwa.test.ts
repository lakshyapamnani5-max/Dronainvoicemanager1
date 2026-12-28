import assert from 'node:assert/strict';
import {
  formatWhatsAppPhone,
  maskApiKey,
  getPublicOpenWaSettings,
  saveOpenWaSettings,
  setUserOpenWaAccess,
  getUserOpenWaAccess,
} from '../server/openwa.ts';

console.log('=== RUNNING OPENWA INTEGRATION TESTS ===');

// 1. Phone formatting with country code
assert.equal(formatWhatsAppPhone('9876543210'), '919876543210', '10-digit Indian number gets 91 prefix');
assert.equal(formatWhatsAppPhone('+91 98765-43210'), '919876543210', 'Strips +, spaces, and dashes');
assert.equal(formatWhatsAppPhone(''), '', 'Empty phone returns empty string');

// 2. API Key masking (never expose raw key)
assert.equal(maskApiKey(''), '');
assert.equal(maskApiKey('abc123'), '••••••');
assert.equal(maskApiKey('owa_secret_key_999'), 'owa••••••999');

// 3. Settings & User Access
const saved = saveOpenWaSettings({
  serverUrl: 'http://192.168.1.50:3001/',
  sessionId: 'drona-main',
  autoSendOnCreate: false,
});
assert.equal(saved.serverUrl, 'http://192.168.1.50:3001', 'Trailing slash stripped');
assert.equal(saved.sessionId, 'drona-main');
assert.equal(saved.autoSendOnCreate, false);

setUserOpenWaAccess('test_uid_1', true);
assert.equal(getUserOpenWaAccess('test_uid_1'), true);
setUserOpenWaAccess('test_uid_1', false);
assert.equal(getUserOpenWaAccess('test_uid_1'), false);

const pub = getPublicOpenWaSettings();
assert.equal('apiKey' in pub, false, 'Public settings must never expose raw apiKey');

console.log('ALL OPENWA TESTS PASSED!');
