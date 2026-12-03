// E2E Verification Script for:
// 1. Category & Product Item Auto-Generated Codes
// 2. POS Catalog Delta Sync (categoryId, batches, stockBalances)
// 3. Strict Out-of-Stock Checkout Rejection
// 4. Customer Mobile Phone Mandatory 10-Digit Validation & Mobile Lookup
// 5. Supplier Payment Submission + Partial Payment Allocation Flow

const API_BASE = 'http://localhost:4000/api/v1';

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

async function run() {
  console.log('='.repeat(72));
  console.log('POS CATEGORIES/STOCK, CUSTOMER PHONE 10D, AUTO-CODES & SUPPLIER PAYMENTS');
  console.log('='.repeat(72));

  const suffix = Date.now().toString().slice(-6);

  // 1. Login Merchant Owner
  console.log('\n[1/6] Authenticating Merchant Owner...');
  const loginRes = await rawRequest('/auth/merchant/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'owner@urbanmart.com', password: 'UrbanOwner123!' }),
  });
  assert(loginRes.ok && loginRes.data?.accessToken, `Owner login failed: ${JSON.stringify(loginRes.json)}`);
  const token = loginRes.data.accessToken;
  const branchId = loginRes.data.user.branchIds?.[0];
  const warehouseId = loginRes.data.user.warehouseIds?.[0];
  assert(branchId && warehouseId, 'Missing branchId or warehouseId');

  // 2. Category & Item Auto-Code generation
  console.log('\n[2/6] Testing Category & Item Auto-Generated Codes (when code omitted/blank)...');
  const catRes = await rawRequest(
    '/catalog/categories',
    { method: 'POST', body: JSON.stringify({ code: '', name: `AutoCode Category ${suffix}` }) },
    token,
  );
  assert(catRes.ok && /^CAT-\d+$/.test(catRes.data.code), `Expected auto-generated CAT-XXXX code, got ${JSON.stringify(catRes.json)}`);

  const prodRes = await rawRequest(
    '/catalog/products',
    {
      method: 'POST',
      body: JSON.stringify({
        code: '',
        name: `Zero Stock Auto Item ${suffix}`,
        categoryId: catRes.data.id,
        unit: 'PCS',
        piecesPerCarton: 1,
        costPrice: 50,
        sellingPrice: 100,
      }),
    },
    token,
  );
  assert(prodRes.ok && /^ITM-\d+$/.test(prodRes.data.code), `Expected auto-generated ITM-XXXX code, got ${JSON.stringify(prodRes.json)}`);
  const zeroVariant = prodRes.data.variants?.[0];
  assert(zeroVariant && zeroVariant.sku === prodRes.data.code, 'Variant SKU should match auto-generated ITM code');
  console.log(`  PASS: Auto-generated Category=${catRes.data.code}, Item=${prodRes.data.code}`);

  // 3. POS Delta Sync includes categoryId, batches, and stockBalances
  console.log('\n[3/6] Verifying /pos/sync/catalog-delta returns categoryId, batches & stockBalances...');
  const deltaRes = await rawRequest('/pos/sync/catalog-delta', {}, token);
  assert(deltaRes.ok && deltaRes.data?.delta?.products, `Catalog delta failed: ${JSON.stringify(deltaRes.json)}`);
  assert(
    Array.isArray(deltaRes.data.delta.categories) && deltaRes.data.delta.categories.some((c) => c.id === catRes.data.id),
    'Delta categories missing newly created category',
  );
  const deltaProd = deltaRes.data.delta.products.find((p) => p.id === prodRes.data.id);
  assert(deltaProd && deltaProd.categoryId === catRes.data.id, 'Delta product missing categoryId for category filtering');
  const deltaVar = deltaProd.variants?.find((v) => v.id === zeroVariant.id);
  assert(Array.isArray(deltaVar?.stockBalances) && Array.isArray(deltaVar?.batches), 'Delta variant missing stockBalances/batches');
  const bal = deltaVar.stockBalances.find((s) => s.warehouseId === warehouseId);
  assert(bal && Number(bal.quantityOnHand) === 0, `Expected 0 stock on hand for new item, got ${JSON.stringify(bal)}`);
  console.log('  PASS: Catalog delta returns categoryId, batches, and stockBalances cleanly');

  // 4. Strict Out-of-Stock Checkout Block
  console.log('\n[4/6] Testing strict out-of-stock rejection on POS checkout...');
  const oosCheckout = await rawRequest(
    '/pos/checkout',
    {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        warehouseId,
        clientOperationId: `oos-check-${suffix}`,
        cartDiscountAmount: 0,
        items: [{ variantId: zeroVariant.id, quantity: 1, unitPrice: 100, discountAmount: 0 }],
        payments: [{ tenderType: 'CASH', amount: 100 }],
      }),
    },
    token,
  );
  assert(
    oosCheckout.status === 400 && String(oosCheckout.json?.responseMessage || oosCheckout.json?.message || '').toLowerCase().includes('insufficient stock'),
    `Expected 400 Insufficient stock for 0-stock item, got ${oosCheckout.status}: ${JSON.stringify(oosCheckout.json)}`,
  );
  console.log('  PASS: Checkout strictly rejected 0-stock item');

  // 5. Customer Mandatory 10-Digit Mobile Validation & Mobile Search
  console.log('\n[5/6] Testing Customer 10-digit mandatory phone validation & mobile search...');
  const missingPhoneCust = await rawRequest(
    '/customers',
    { method: 'POST', body: JSON.stringify({ name: `NoPhone ${suffix}` }) },
    token,
  );
  assert(missingPhoneCust.status === 400, `Expected 400 when customer phone omitted, got ${missingPhoneCust.status}`);

  const invalidPhoneCust = await rawRequest(
    '/customers',
    { method: 'POST', body: JSON.stringify({ name: `BadPhone ${suffix}`, phone: '+94771234567' }) },
    token,
  );
  assert(invalidPhoneCust.status === 400, `Expected 400 for 12-char +94 phone, got ${invalidPhoneCust.status}`);

  const mobile1 = `077${suffix.padStart(7, '1').slice(0, 7)}`;
  const validCust = await rawRequest(
    '/customers',
    { method: 'POST', body: JSON.stringify({ name: `POS Customer ${suffix}`, phone: mobile1, email: '' }) },
    token,
  );
  assert(validCust.ok && validCust.data.phone === mobile1, `Expected customer created with ${mobile1}, got ${JSON.stringify(validCust.json)}`);

  const badEditPhone = await rawRequest(
    `/customers/${validCust.data.id}`,
    { method: 'PUT', body: JSON.stringify({ phone: '12345' }) },
    token,
  );
  assert(badEditPhone.status === 400, `Expected 400 when editing customer phone to 5 digits, got ${badEditPhone.status}`);

  const mobile2 = `071${suffix.padStart(7, '2').slice(0, 7)}`;
  const goodEditPhone = await rawRequest(
    `/customers/${validCust.data.id}`,
    { method: 'PUT', body: JSON.stringify({ phone: mobile2 }) },
    token,
  );
  assert(goodEditPhone.ok && goodEditPhone.data.phone === mobile2, `Expected customer phone updated to ${mobile2}`);

  const searchByMobile = await rawRequest(`/customers?search=${mobile2}&limit=8`, {}, token);
  const matchedList = Array.isArray(searchByMobile.data)
    ? searchByMobile.data
    : searchByMobile.data?.items || [];
  assert(matchedList.some((c) => c.id === validCust.data.id), `Mobile lookup for ${mobile2} failed to find customer: ${JSON.stringify(searchByMobile.json)}`);
  console.log(`  PASS: Mandatory 10-digit customer phone enforced & mobile lookup (${mobile2}) succeeded`);

  // 6. Supplier Payment + Partial Payment Allocation Flow
  console.log('\n[6/6] Testing Supplier Payment submission & Partial Payment allocations...');
  const supListRes = await rawRequest('/purchasing/suppliers?limit=10', {}, token);
  const supList = Array.isArray(supListRes.data) ? supListRes.data : supListRes.data?.items || [];
  const sup = supList[0];
  assert(sup?.id, 'Need at least one supplier to test supplier payments');

  // Create Supplier Invoice for LKR 1,000 -> Verify -> Pay 400 (PARTIALLY_PAID) -> Pay 600 (FULLY_PAID)
  const invCreate = await rawRequest(
    '/purchasing/invoices',
    {
      method: 'POST',
      body: JSON.stringify({
        supplierId: sup.id,
        invoiceNumber: `SINV-${suffix}`,
        invoiceDate: new Date().toISOString().slice(0, 10),
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        items: [{ variantId: zeroVariant.id, billedQuantity: 10, unitCost: 100 }],
      }),
    },
    token,
  );
  assert(invCreate.ok, `Create supplier invoice failed: ${JSON.stringify(invCreate.json)}`);
  const invId = invCreate.data.id;

  const invVerify = await rawRequest(
    `/purchasing/invoices/${invId}/verify`,
    { method: 'POST', body: JSON.stringify({ notes: 'Verified for payment test' }) },
    token,
  );
  assert(invVerify.ok && invVerify.data.status === 'VERIFIED', `Verify invoice failed: ${JSON.stringify(invVerify.json)}`);

  // Partial payment 400 out of 1000 (no chequeDetails sent)
  const partialPay = await rawRequest(
    '/purchasing/payments',
    {
      method: 'POST',
      body: JSON.stringify({
        supplierId: sup.id,
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMethod: 'BANK_TRANSFER',
        amount: 400,
        referenceNumber: `TXN-P1-${suffix}`,
        allocations: [{ invoiceId: invId, allocatedAmount: 400 }],
      }),
    },
    token,
  );
  assert(partialPay.ok && Number(partialPay.data.amount) === 400, `Partial supplier payment failed: ${JSON.stringify(partialPay.json)}`);

  const invAfterPartial = await rawRequest(`/purchasing/invoices/${invId}`, {}, token);
  assert(
    invAfterPartial.data.status === 'PARTIALLY_PAID' && Number(invAfterPartial.data.balanceAmount) === 600,
    `Expected invoice PARTIALLY_PAID with balance 600, got ${JSON.stringify(invAfterPartial.data)}`,
  );

  // Settle remaining 600
  const finalPay = await rawRequest(
    '/purchasing/payments',
    {
      method: 'POST',
      body: JSON.stringify({
        supplierId: sup.id,
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMethod: 'CASH',
        amount: 600,
        allocations: [{ invoiceId: invId, allocatedAmount: 600 }],
      }),
    },
    token,
  );
  assert(finalPay.ok, `Final supplier payment failed: ${JSON.stringify(finalPay.json)}`);

  const invAfterFull = await rawRequest(`/purchasing/invoices/${invId}`, {}, token);
  assert(
    invAfterFull.data.status === 'FULLY_PAID' && Number(invAfterFull.data.balanceAmount) === 0,
    `Expected invoice FULLY_PAID with balance 0, got ${JSON.stringify(invAfterFull.data)}`,
  );
  console.log('  PASS: Partial payment (400/1000 -> PARTIALLY_PAID) and full settlement (600/1000 -> FULLY_PAID) succeeded');

  console.log('\n' + '='.repeat(72));
  console.log('ALL E2E ASSERTIONS PASSED!');
  console.log('='.repeat(72));
}

run().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
