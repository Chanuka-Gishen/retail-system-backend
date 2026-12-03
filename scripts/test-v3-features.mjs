// E2E Verification Script for V3 Updates:
// 1. Sequential Prefix + Order Codes (CAT-, ITM-, CUST-, SUP-, SI-, INV-, RET-, EXC-, ADJ-)
// 2. Strict Customer & Supplier Credit Limit Enforcement
// 3. Role/Custom-Role Permissions Enforcement & Live /auth/me Reflection
// 4. Auto-Generated Sequential Invoice Numbers (Supplier & POS Sales)
// 5. Split POS Checkout Payments (Card + Cash + Loyalty Points + Customer Credit)
// 6. Merchant Settings (Loyalty Point Value & Return Ticket Expiry) + Return Expiry Check
// 7. Frontend Client Routes HTTP 200 Smoke Check

const API_BASE = 'http://localhost:4000/api/v1';
const CLIENT_BASE = 'http://localhost:3001';

async function rawRequest(endpoint, options = {}, token = null) {
  const url = `${API_BASE}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  const data =
    json && typeof json === 'object' && 'response' in json && 'responseCode' in json
      ? json.response
      : json;
  return { status: res.status, ok: res.ok, json, data };
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

function extractOrderNum(code, prefix) {
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  const m = (code || '').match(re);
  assert(m, `Expected sequential code matching ${prefix}-NNNN, got "${code}"`);
  return parseInt(m[1], 10);
}

async function run() {
  console.log('='.repeat(74));
  console.log('V3 FEATURES E2E VERIFICATION SUITE');
  console.log('='.repeat(74));

  const suffix = Date.now().toString().slice(-6);
  let originalSettings = null;
  let ownerToken = null;

  try {
    // ------------------------------------------------------------------
    // [1/7] Login Merchant Owner & Verify Default Settings
    // ------------------------------------------------------------------
    console.log('\n[1/7] Authenticating Merchant Owner & Checking Store Settings...');
    const ownerLogin = await rawRequest('/auth/merchant/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'owner@urbanmart.com', password: 'UrbanOwner123!' }),
    });
    assert(ownerLogin.ok && ownerLogin.data?.accessToken, `Owner login failed: ${JSON.stringify(ownerLogin.json)}`);
    ownerToken = ownerLogin.data.accessToken;
    assert(ownerLogin.data.user?.isOwner === true, 'Owner login should expose isOwner=true');

    const branchId = ownerLogin.data.user.branchIds?.[0];
    const warehouseId = ownerLogin.data.user.warehouseIds?.[0];
    assert(branchId && warehouseId, 'Owner must have branchId and warehouseId');

    const getSettings = await rawRequest('/merchant/settings', {}, ownerToken);
    assert(getSettings.ok, `GET /merchant/settings failed: ${JSON.stringify(getSettings.json)}`);
    originalSettings = {
      loyaltyPointValue: Number(getSettings.data.loyaltyPointValue ?? 1),
      loyaltyEarnAmount: Number(getSettings.data.loyaltyEarnAmount ?? 100),
      exchangeVoucherExpiryHours: Number(getSettings.data.exchangeVoucherExpiryHours ?? 24),
    };
    console.log(
      `  PASS: Owner authenticated (isOwner=true). Current settings: 1pt=LKR ${originalSettings.loyaltyPointValue}, earn/${originalSettings.loyaltyEarnAmount}, expiry=${originalSettings.exchangeVoucherExpiryHours}h`,
    );

    // ------------------------------------------------------------------
    // [2/7] Sequential Prefix + Order Codes (No Random Numbers)
    // ------------------------------------------------------------------
    console.log('\n[2/7] Verifying Prefix + Sequential Order Code Generation...');
    const cat1 = await rawRequest('/catalog/categories', { method: 'POST', body: JSON.stringify({ code: '', name: `SeqCatA-${suffix}` }) }, ownerToken);
    const cat2 = await rawRequest('/catalog/categories', { method: 'POST', body: JSON.stringify({ code: '', name: `SeqCatB-${suffix}` }) }, ownerToken);
    assert(cat1.ok && cat2.ok, 'Failed creating sequential categories');
    const c1Num = extractOrderNum(cat1.data.code, 'CAT');
    const c2Num = extractOrderNum(cat2.data.code, 'CAT');
    assert(c2Num === c1Num + 1, `Expected CAT order increment (${c1Num} -> ${c1Num + 1}), got ${cat2.data.code}`);

    const prod1 = await rawRequest(
      '/catalog/products',
      {
        method: 'POST',
        body: JSON.stringify({
          code: '',
          name: `SeqItemA-${suffix}`,
          categoryId: cat1.data.id,
          unit: 'PCS',
          piecesPerCarton: 1,
          costPrice: 100,
          sellingPrice: 250,
        }),
      },
      ownerToken,
    );
    const prod2 = await rawRequest(
      '/catalog/products',
      {
        method: 'POST',
        body: JSON.stringify({
          code: '',
          name: `SeqItemB-${suffix}`,
          categoryId: cat1.data.id,
          unit: 'PCS',
          piecesPerCarton: 1,
          costPrice: 100,
          sellingPrice: 250,
        }),
      },
      ownerToken,
    );
    assert(prod1.ok && prod2.ok, 'Failed creating sequential products');
    const p1Num = extractOrderNum(prod1.data.code, 'ITM');
    const p2Num = extractOrderNum(prod2.data.code, 'ITM');
    assert(p2Num === p1Num + 1, `Expected ITM order increment (${p1Num} -> ${p1Num + 1}), got ${prod2.data.code}`);
    const testVariant = prod1.data.variants[0];

    const phoneA = `071${suffix.padStart(7, '1').slice(0, 7)}`;
    const phoneB = `072${suffix.padStart(7, '2').slice(0, 7)}`;
    const cust1 = await rawRequest(
      '/customers',
      { method: 'POST', body: JSON.stringify({ name: `SeqCustA-${suffix}`, phone: phoneA, creditLimit: 1000 }) },
      ownerToken,
    );
    const cust2 = await rawRequest(
      '/customers',
      { method: 'POST', body: JSON.stringify({ name: `SeqCustB-${suffix}`, phone: phoneB, creditLimit: 0 }) },
      ownerToken,
    );
    assert(cust1.ok && cust2.ok, `Failed creating sequential customers: ${JSON.stringify(cust1.json)} / ${JSON.stringify(cust2.json)}`);
    const cu1Num = extractOrderNum(cust1.data.code, 'CUST');
    const cu2Num = extractOrderNum(cust2.data.code, 'CUST');
    assert(cu2Num === cu1Num + 1, `Expected CUST order increment (${cu1Num} -> ${cu1Num + 1}), got ${cust2.data.code}`);

    const sup1 = await rawRequest(
      '/purchasing/suppliers',
      { method: 'POST', body: JSON.stringify({ name: `SeqSupA-${suffix}`, phone: '0771122334', creditLimit: 2000 }) },
      ownerToken,
    );
    const sup2 = await rawRequest(
      '/purchasing/suppliers',
      { method: 'POST', body: JSON.stringify({ name: `SeqSupB-${suffix}`, phone: '0772233445', creditLimit: 0 }) },
      ownerToken,
    );
    assert(sup1.ok && sup2.ok, `Failed creating sequential suppliers: ${JSON.stringify(sup1.json)}`);
    const s1Num = extractOrderNum(sup1.data.code, 'SUP');
    const s2Num = extractOrderNum(sup2.data.code, 'SUP');
    assert(s2Num === s1Num + 1, `Expected SUP order increment (${s1Num} -> ${s1Num + 1}), got ${sup2.data.code}`);

    // Stock adjustment ADJ-NNNNN + inventory for checkout
    const adjRes = await rawRequest(
      '/inventory/adjustments',
      {
        method: 'POST',
        body: JSON.stringify({
          warehouseId,
          reason: `V3 E2E initial stock ${suffix}`,
          items: [{ variantId: testVariant.id, type: 'POSITIVE', quantity: 50, unitCost: 100 }],
        }),
      },
      ownerToken,
    );
    assert(adjRes.ok && /^ADJ-\d{5,}$/.test(adjRes.data.adjustmentNumber), `Expected sequential ADJ-NNNNN, got ${JSON.stringify(adjRes.json)}`);
    console.log(
      `  PASS: CAT (${cat1.data.code}->${cat2.data.code}), ITM (${prod1.data.code}->${prod2.data.code}), CUST (${cust1.data.code}->${cust2.data.code}), SUP (${sup1.data.code}->${sup2.data.code}), ADJ (${adjRes.data.adjustmentNumber})`,
    );

    // ------------------------------------------------------------------
    // [3/7] Supplier Auto Invoice Number & Strict Supplier Credit Limit
    // ------------------------------------------------------------------
    console.log('\n[3/7] Testing Supplier Auto Invoice Number & Strict Credit Limit...');
    // sup1 has creditLimit = 2000; try creating invoice of 2500 -> MUST REJECT (400)
    const siOverLimit = await rawRequest(
      '/purchasing/invoices',
      {
        method: 'POST',
        body: JSON.stringify({
          supplierId: sup1.data.id,
          invoiceDate: new Date().toISOString().slice(0, 10),
          dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
          items: [{ variantId: testVariant.id, billedQuantity: 25, unitCost: 100 }],
        }),
      },
      ownerToken,
    );
    assert(siOverLimit.status === 400, `Expected 400 when supplier invoice exceeds credit limit, got ${siOverLimit.status}`);

    // Create invoice within limit (1500 <= 2000) WITH OMITTED invoiceNumber -> Auto SI-NNNNN
    const siOk = await rawRequest(
      '/purchasing/invoices',
      {
        method: 'POST',
        body: JSON.stringify({
          supplierId: sup1.data.id,
          invoiceDate: new Date().toISOString().slice(0, 10),
          dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
          items: [{ variantId: testVariant.id, billedQuantity: 15, unitCost: 100 }],
        }),
      },
      ownerToken,
    );
    assert(siOk.ok && /^SI-\d{5,}$/.test(siOk.data.invoiceNumber), `Expected auto SI-NNNNN, got ${JSON.stringify(siOk.json)}`);

    // Unallocated advance exceeding sup1 creditLimit (3000 > 2000) -> MUST REJECT (400)
    const unallocOver = await rawRequest(
      '/purchasing/payments',
      {
        method: 'POST',
        body: JSON.stringify({
          supplierId: sup1.data.id,
          paymentMethod: 'BANK_TRANSFER',
          amount: 3000,
        }),
      },
      ownerToken,
    );
    assert(unallocOver.status === 400, `Expected 400 when unallocated advance exceeds supplier credit limit, got ${unallocOver.status}`);
    console.log(`  PASS: Auto Supplier Invoice=${siOk.data.invoiceNumber}; over-limit invoice & over-limit unallocated payment blocked`);

    // ------------------------------------------------------------------
    // [4/7] Custom Role Permissions Enforcement & Live /auth/me Reflection
    // ------------------------------------------------------------------
    console.log('\n[4/7] Testing Custom Role Permissions & Live /auth/me Enforcement...');
    const customRole = await rawRequest(
      '/merchant/roles',
      {
        method: 'POST',
        body: JSON.stringify({
          name: `LimitedRole-${suffix}`,
          description: 'Only catalog view',
          permissions: ['catalog.product.view'],
        }),
      },
      ownerToken,
    );
    assert(customRole.ok, `Create custom role failed: ${JSON.stringify(customRole.json)}`);

    const limitedEmail = `limited-${suffix}@urbanmart.com`;
    const limitedPass = 'LimitedPass123!';
    const limitedUser = await rawRequest(
      '/merchant/users',
      {
        method: 'POST',
        body: JSON.stringify({
          email: limitedEmail,
          password: limitedPass,
          firstName: 'Limited',
          lastName: 'Tester',
          role: 'CUSTOM',
          customRoleId: customRole.data.id,
          branchIds: [branchId],
          warehouseIds: [warehouseId],
        }),
      },
      ownerToken,
    );
    assert(limitedUser.ok, `Create limited user failed: ${JSON.stringify(limitedUser.json)}`);

    const limitedLogin = await rawRequest('/auth/merchant/login', {
      method: 'POST',
      body: JSON.stringify({ email: limitedEmail, password: limitedPass }),
    });
    assert(limitedLogin.ok && limitedLogin.data?.accessToken, 'Limited user login failed');
    const limitedToken = limitedLogin.data.accessToken;

    // Must fail 403 on customers, suppliers, accounting, settings PUT
    const denyCustomers = await rawRequest('/customers', {}, limitedToken);
    assert(denyCustomers.status === 403, `Expected 403 on GET /customers for LimitedRole, got ${denyCustomers.status}`);
    const denySuppliers = await rawRequest('/purchasing/suppliers', {}, limitedToken);
    assert(denySuppliers.status === 403, `Expected 403 on GET /purchasing/suppliers for LimitedRole, got ${denySuppliers.status}`);
    const denyAccounting = await rawRequest('/accounting/accounts', {}, limitedToken);
    assert(denyAccounting.status === 403, `Expected 403 on GET /accounting/accounts for LimitedRole, got ${denyAccounting.status}`);
    const denySettingsPut = await rawRequest('/merchant/settings', { method: 'PUT', body: JSON.stringify({ loyaltyPointValue: 9 }) }, limitedToken);
    assert(denySettingsPut.status === 403, `Expected 403 on PUT /merchant/settings for non-owner, got ${denySettingsPut.status}`);

    // Now owner grants 'customer.view' to customRole -> live /auth/me & GET /customers immediately work without re-login!
    const grantCust = await rawRequest(
      `/merchant/roles/${customRole.data.id}`,
      { method: 'PUT', body: JSON.stringify({ permissions: ['catalog.product.view', 'customer.view'] }) },
      ownerToken,
    );
    assert(grantCust.ok, `Update custom role failed: ${JSON.stringify(grantCust.json)}`);
    const liveMe = await rawRequest('/auth/me', {}, limitedToken);
    assert(liveMe.ok && liveMe.data.permissions?.includes('customer.view'), `Live /auth/me should reflect new permission: ${JSON.stringify(liveMe.json)}`);
    const allowCustomers = await rawRequest('/customers?limit=2', {}, limitedToken);
    assert(allowCustomers.ok, `Expected 200 on GET /customers after live permission grant, got ${allowCustomers.status}`);
    console.log('  PASS: Protected APIs returned 403 when unpermitted, and live role updates reflected immediately on /auth/me');

    // ------------------------------------------------------------------
    // [5/7] Merchant Settings Update -> Loyalty Points & Return Expiry
    // ------------------------------------------------------------------
    console.log('\n[5/7] Testing Dynamic Settings (1pt=LKR 5, earn/50, 48h Return Ticket)...');
    const updateSettings = await rawRequest(
      '/merchant/settings',
      {
        method: 'PUT',
        body: JSON.stringify({
          loyaltyPointValue: 5,
          loyaltyEarnAmount: 50,
          exchangeVoucherExpiryHours: 48,
        }),
      },
      ownerToken,
    );
    assert(
      updateSettings.ok &&
        Number(updateSettings.data.loyaltyPointValue) === 5 &&
        Number(updateSettings.data.exchangeVoucherExpiryHours) === 48,
      `Failed updating settings: ${JSON.stringify(updateSettings.json)}`,
    );

    // ------------------------------------------------------------------
    // [6/7] Strict Customer Credit + Auto INV- Code + Split Card+Cash + Return Expiry
    // ------------------------------------------------------------------
    console.log('\n[6/7] Testing Customer Credit Limit, Auto INV-, Split Card+Cash & Return Ticket...');
    // cust1 has creditLimit = 1000. Try CREDIT checkout for 5 qty * 250 = 1250 -> MUST REJECT (400)
    const creditOverRes = await rawRequest(
      '/pos/checkout',
      {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          warehouseId,
          customerId: cust1.data.id,
          items: [{ variantId: testVariant.id, quantity: 5 }],
          payments: [{ tenderType: 'CREDIT', amount: 1250 }],
        }),
      },
      ownerToken,
    );
    assert(creditOverRes.status === 400, `Expected 400 for over-credit-limit POS sale, got ${creditOverRes.status}`);

    // Split payment: 4 qty * 250 = LKR 1000 total -> CARD 600 + CASH 400 (invoiceNumber omitted -> INV-...)
    const splitSale = await rawRequest(
      '/pos/checkout',
      {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          warehouseId,
          customerId: cust1.data.id,
          items: [{ variantId: testVariant.id, quantity: 4 }],
          payments: [
            { tenderType: 'CARD', amount: 600, referenceNumber: `VISA-${suffix}` },
            { tenderType: 'CASH', amount: 400 },
          ],
        }),
      },
      ownerToken,
    );
    assert(splitSale.ok, `Split checkout failed: ${JSON.stringify(splitSale.json)}`);
    assert(/^INV-[A-Z0-9-]+-\d{5,}$/.test(splitSale.data.invoiceNumber), `Expected sequential INV-... code, got ${splitSale.data.invoiceNumber}`);
    assert(splitSale.data.payments?.length === 2, `Expected 2 tender rows on split payment sale`);

    // With loyaltyEarnAmount = 50 on LKR 1000 sale -> cust1 earned 20 points!
    const custAfterEarn = await rawRequest(`/customers/${cust1.data.id}`, {}, ownerToken);
    assert(
      Number(custAfterEarn.data.loyaltyPoints) === 20,
      `Expected cust1 to earn 20 points (1000/50), got ${custAfterEarn.data.loyaltyPoints}`,
    );

    // Redeem 10 points (= 10 * LKR 5 = LKR 50) + CREDIT 200 on LKR 250 item
    const loyaltyAndCreditSale = await rawRequest(
      '/pos/checkout',
      {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          warehouseId,
          customerId: cust1.data.id,
          items: [{ variantId: testVariant.id, quantity: 1 }],
          payments: [
            { tenderType: 'LOYALTY_POINTS', amount: 50 },
            { tenderType: 'CREDIT', amount: 200 },
          ],
        }),
      },
      ownerToken,
    );
    assert(loyaltyAndCreditSale.ok, `Loyalty + Credit checkout failed: ${JSON.stringify(loyaltyAndCreditSale.json)}`);

    // Strict settleBalance: overpaying outstandingBalance (200) -> must reject 400
    const overSettle = await rawRequest(
      `/customers/${cust1.data.id}/settle-balance`,
      { method: 'POST', body: JSON.stringify({ amount: 500 }) },
      ownerToken,
    );
    assert(overSettle.status === 400, `Expected 400 for over-settling customer balance, got ${overSettle.status}`);

    // Item-to-Item return without specifying voucherExpiresInHours -> uses 48h setting!
    const saleItemId = splitSale.data.items?.[0]?.id;
    assert(saleItemId, 'Missing saleItemId for return test');
    const retRes = await rawRequest(
      '/pos/returns',
      {
        method: 'POST',
        body: JSON.stringify({
          saleId: splitSale.data.id,
          branchId,
          warehouseId,
          refundMethod: 'ITEM_TO_ITEM',
          items: [{ saleItemId, quantity: 1, returnAction: 'RETURN_TO_STOCK' }],
        }),
      },
      ownerToken,
    );
    assert(retRes.ok, `Item-to-Item return failed: ${JSON.stringify(retRes.json)}`);
    assert(/^RET-[A-Z0-9-]+-\d{5,}$/.test(retRes.data.returnNumber), `Expected sequential RET-... code, got ${retRes.data.returnNumber}`);
    assert(/^EXC-[A-Z0-9-]+-\d{5,}$/.test(retRes.data.voucherCode), `Expected sequential EXC-... code, got ${retRes.data.voucherCode}`);

    const hoursDiff = (new Date(retRes.data.voucherExpiresAt).getTime() - Date.now()) / (1000 * 60 * 60);
    assert(hoursDiff > 47 && hoursDiff <= 48.2, `Expected ~48h exchange ticket expiry from settings, got ${hoursDiff.toFixed(2)}h`);
    console.log(
      `  PASS: Split INV=${splitSale.data.invoiceNumber}, Points(1pt=5,earn/50)=20pts, Credit & Return=${retRes.data.returnNumber} / ${retRes.data.voucherCode} (${hoursDiff.toFixed(1)}h expiry)`,
    );

    // ------------------------------------------------------------------
    // [7/7] Client Routes Smoke Check
    // ------------------------------------------------------------------
    console.log('\n[7/7] Verifying Client Pages Return HTTP 200...');
    const routes = ['/pos', '/settings', '/dashboard', '/purchasing/invoices', '/purchasing/payments', '/suppliers', '/catalog', '/customers'];
    for (const r of routes) {
      const pageRes = await fetch(`${CLIENT_BASE}${r}`);
      assert(pageRes.status === 200, `Client route ${r} returned HTTP ${pageRes.status}`);
    }
    console.log(`  PASS: All ${routes.length} client routes returned HTTP 200`);
  } finally {
    // Restore original merchant settings cleanly
    if (ownerToken && originalSettings) {
      await rawRequest(
        '/merchant/settings',
        { method: 'PUT', body: JSON.stringify(originalSettings) },
        ownerToken,
      ).catch(() => {});
    }
  }

  console.log('\n' + '='.repeat(74));
  console.log('ALL V3 E2E VERIFICATION ASSERTIONS PASSED!');
  console.log('='.repeat(74));
}

run().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
