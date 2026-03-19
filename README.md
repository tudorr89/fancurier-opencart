# FANbox Locker Picker for FAN Courier — OpenCart 3

Adds FANbox locker delivery to FAN Courier on OpenCart 3 + Journal3:
interactive locker picker modal (list + map), session-based locker storage,
and admin AWB generation for locker orders via `api.fancourier.ro`.

This package is **self-contained** — it includes both the full FAN Courier
base extension and the FANbox locker add-on. Install it on a vanilla
OpenCart 3 + Journal3 store with no prior FAN Courier extension needed.

---

## Requirements

- OpenCart 3.0.3.x
- PHP 7.3+
- MySQL 5.7+ (or MariaDB 10.2+ for `ADD COLUMN IF NOT EXISTS`)
- Journal3 theme
- FAN Courier selfAWB account on `api.fancourier.ro`
- FAN Courier credentials added to `admin/config.php`:
  ```php
  define('FAN_CLIENT', '...');
  define('FAN_USER',   '...');
  define('FAN_PASSWORD', '...');
  ```

---

## Installation

### 1. Database

Run `install.sql` on your OpenCart database. It is safe to run on an existing
installation — all statements use `IF NOT EXISTS`.

```
mysql -u USER -p DATABASE < install.sql
```

Replace `ocdl_` in the SQL with your actual table prefix if it differs.

> If your MySQL version does not support `ADD COLUMN IF NOT EXISTS`, remove
> the `IF NOT EXISTS` clauses and run only if the columns/tables are absent.

### 2. Upload Files

Extract the **contents of the `upload/` directory** into your OpenCart root
(the directory containing `index.php`). Files will be created or overwritten:

| File | Purpose |
|------|---------|
| `admin/controller/extension/shipping/fancourier.php` | FAN Courier shipping extension: admin settings, install/uninstall hooks (creates DB tables, registers `generateOrder` event) |
| `admin/language/en-gb/extension/shipping/fancourier.php` | Admin language strings |
| `admin/view/template/extension/shipping/fancourier.twig` | Admin settings page |
| `admin/controller/sale/fancurier.php` | Admin AWB generation (standard + FANbox locker orders) |
| `catalog/controller/extension/module/fancourier.php` | `pudo` (locker list), `saveLocker` (session), `generateOrder` (saves locker to DB) |
| `catalog/controller/journal3/checkout.php` | Passes locker name from session to Vue checkout |
| `catalog/language/en-gb/extension/shipping/fancourier.php` | Storefront language strings |
| `catalog/model/extension/shipping/fancourier.php` | Shipping rate calculator; keeps FANbox visible while typing partial city |
| `catalog/view/javascript/fancourier-locker.js` | Locker picker modal: list + Leaflet/OSM map, geolocation, county/city filters |
| `catalog/view/theme/journal3/template/journal3/checkout/shipping_method.twig` | Locker picker button + selected locker label in Journal3 checkout |
| `system/library/vendor/fancourier/` | `shusaura85/fancourier-api` library (updated: `pickupLocationId` field, string Pudo ID, PrintAwb response) |

### 3. Install the Extension in OpenCart Admin

1. Log in to the admin panel.
2. Go to **Extensions → Extensions → Shipping**.
3. Find **FAN Courier - Romania** and click **Install** (green + button).
   - This creates the DB tables and populates services from the FAN Courier API.
   - If you already ran `install.sql`, the `CREATE TABLE IF NOT EXISTS`
     statements are safe to run again.
4. Click **Edit** and configure:
   - Client ID, Username, Password (from your selfAWB account)
   - Enable the **FANbox** service in the services list
   - Set pricing options as needed
5. Click **Save**.

### 4. Add API Credentials to admin/config.php

The FANbox AWB generation uses `api.fancourier.ro` directly (not the old
ecommerce portal). Add these three constants to `admin/config.php`:

```php
define('FAN_CLIENT',   'your_client_id');
define('FAN_USER',     'your_username');
define('FAN_PASSWORD', 'your_password');
```

### 5. Refresh Modifications

1. Go to **Extensions → Modifications**.
2. Click the **Refresh** button (blue, top-right).

---

## Using the Locker Picker

1. Add a product to the cart and proceed to checkout.
2. Select **FAN Courier** as shipping method, then choose the **FANbox** option.
3. A **"Selectează locker"** button appears.
4. Click it to open the modal:
   - **List tab**: filter by county / city / search text.
   - **Map tab**: Leaflet/OSM map; click the locate button to zoom to your position (Romania only).
5. Select a locker — the label updates immediately and the checkout address
   is auto-filled with the locker's city and county.
6. Complete the order. Locker data is saved to `ocdl_fancourier_order_info`.

---

## Generating AWBs (Admin)

1. Open the order in admin.
2. Navigate to `admin/index.php?route=sale/fancurier/fan&order_id=ORDER_ID`.
3. For FANbox orders the AWB is generated with service **FANbox** or
   **FANbox Cont Colector** (based on payment method) and the correct
   `pickupLocationId` read from the database.
4. On success the AWB PDF is returned directly to the browser.

> **FANbox AWB requirements:** Your selfAWB account must have FANbox locker
> delivery activated. If you receive `awbGeneration.fanBoxIsInvalid`, contact
> FAN Courier (presales@fancourier.ro) to enable FANbox via `api.fancourier.ro`.

---

## Locker Cache

Lockers are cached 24 h server-side (`fancourier.pudo.fanbox`) and in the
browser's `sessionStorage`. To force a refresh:

- **Server**: Admin → Extensions → Modifications → Refresh, or delete
  `storage/cache/cache.fancourier.pudo.fanbox.*`
- **Browser**: clear `sessionStorage` key `fanbox_lockers_v3`

---

## Changelog

### 2026-03-19
- Package now includes full FAN Courier base extension (universal install)
- Added FANbox locker picker modal with list and map views
- Locker selection stored in PHP session (replaced cookies)
- `generateOrder` saves locker data to DB unconditionally
- Admin AWB generation: correct `pickupLocationId` format, email required,
  no street/streetNo for locker branch
- Updated fancourier-api library (`shusaura85/fancourier-api`):
  `pickupLocation` → `pickupLocationId`, Pudo ID as string, new `PrintAwb`
  response class, `GetAwbConfirmations`
- FANbox shipping option no longer disappears when typing partial city
