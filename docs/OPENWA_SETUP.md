# OpenWA WhatsApp Integration Setup & Troubleshooting

## 1. Overview
DronaInvoice supports an optional **OpenWA** integration so the Admin can configure a self-hosted OpenWA server, grant WhatsApp API access to specific businesses, and allow those businesses to send invoice PDFs directly to opted-in customers.

- **Existing `wa.me` & Share WhatsApp buttons** remain 100% intact.
- **API Key (`X-API-Key`)** is stored strictly on the server (`data/openwa-config.json`) and is never exposed to browser code.

## 2. Admin Setup
1. Log in as **Super Admin** (`/admin`).
2. In **OpenWA WhatsApp API Settings**:
   - **OpenWA Server URL**: Enter the reachable URL of your OpenWA server (e.g., `http://192.168.1.50:3001` on LAN, or `https://openwa.yourdomain.com`). Do **not** use `localhost` if OpenWA runs on a separate computer.
   - **Session ID**: Your connected WhatsApp session ID in OpenWA (e.g., `default`).
   - **API Key (`X-API-Key`)**: Your OpenWA API key.
   - **Auto-send**: Optional toggle (off by default) to automatically send invoice PDFs after creation when customer consent is recorded.
3. Click **Test Connection** to verify reachability and session status, then **Save OpenWA Settings**.
4. Go to **Admin → Businesses**, open a business, and click **WhatsApp API: Disabled → Enabled** to grant that business access.

## 3. Customer & Invoice Usage
1. Open **Customers → Edit Customer** and enable **Allow OpenWA sending** (off by default).
2. For automatic sending, also check **Customer WhatsApp consent recorded**.
3. Open any invoice for that customer and click **Send via OpenWA**.
4. Duplicate sends for the same invoice are prevented automatically.

## 4. Network Requirements (Separate Computers)
- Both machines must be on the same LAN/VPN or the OpenWA server must be reachable over HTTPS.
- Allow inbound TCP traffic on the OpenWA port (e.g., `3001`) in the OpenWA machine's firewall.

## 5. Troubleshooting
- **Connection timed out / Unable to reach OpenWA server**: Verify the OpenWA machine's IP, ensure OpenWA is listening on `0.0.0.0`, and check firewall rules.
- **Authentication failed (401/403)**: Re-enter the exact `X-API-Key` in Admin OpenWA Settings.
- **Session not found (404)**: Confirm the Session ID matches an active session in OpenWA (`/api/docs`).
