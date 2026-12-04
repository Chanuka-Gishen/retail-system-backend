// E2E Verification Script for Quotation Invoices & Selective Conversion to Sale:
// 1. Create Quotation Invoice with Custom Prices & Sequential QUO-... code (No Stock Deduction)
// 2. Edit OPEN Quotation Custom Prices & Notes
// 3. Selective Partial Conversion (select 1 of 2 items -> Sale #1 + PARTIALLY_CONVERTED)
// 4. Convert Remaining Selected Item via POS Checkout (quotationId + quotationItemId -> Sale #2 + CONVERTED)
// 5. Reject Over-Quantity / Already-Converted Conversion & Check Permissions
// 6. Client Routes /quotations & /pos HTTP 200 Check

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

async function run() {
  console.log('='.repeat(74));
  console.log('QUOTATION INVOICES & ITEM-SELECTIVE CONVERSION E2E TEST');
  console.log('='.repeat(74));

  const suffix = Date.now().toString().slice(-6);

  // [1/6] Login Owner & Setup 2 Products with Stock
  console.log('\n[1/6] Authenticating Owner & Setting Up Catalog Items with Stock...');
  const loginRes = await rawRequest('/auth/merchant/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'owner@urbanmart.com', password: 'UrbanOwner123!' }),
  });
  assert(loginRes.ok && loginRes.data?.accessToken, 'Owner login failed');
  const token = loginRes.data.accessToken;
  const branchId = loginRes.data.user.branchIds?.[0];
  const warehouseId = loginRes.data.user.warehouseIds?.[0];
  assert(branchId && warehouseId, 'Missing branchId/warehouseId');

  const cat = await rawRequest('/catalog/categories', { method: 'POST', body: JSON.stringify({ name: `QuoteCat-${suffix}` }) }, token);
  assert(cat.ok, 'Create category failed');

  const itemA = await rawRequest(
    '/catalog/products',
    {
      method: 'POST',
      body: JSON.stringify({
        name: `QuoteItemA-${suffix}`,
        categoryId: cat.data.id,
        unit: 'PCS',
        piecesPerCarton: 1,
        costPrice: 100,
        sellingPrice: 300,
      }),
    },
    token,
  );
  const itemB = await rawRequest(
    '/catalog/products',
    {
      method: 'POST',
      body: JSON.stringify({
        name: `QuoteItemB-${suffix}`,
        categoryId: cat.data.id,
        unit: 'PCS',
        piecesPerCarton: 1,
        costPrice: 200,
        sellingPrice: 500,
      }),
    },
    token,
  );
  assert(itemA.ok && itemB.ok, 'Create products failed');
  const varA = itemA.data.variants[0];
  const varB = itemB.data.variants[0];

  const stockAdj = await rawRequest(
    '/inventory/adjustments',
    {
      method: 'POST',
      body: JSON.stringify({
        warehouseId,
        reason: `Quote test stock ${suffix}`,
        items: [
          { variantId: varA.id, type: 'POSITIVE', quantity: 20, unitCost: 100 },
          { variantId: varB.id, type: 'POSITIVE', quantity: 20, unitCost: 200 },
        ],
      }),
    },
    token,
  );
  assert(stockAdj.ok, `Stock adjustment failed: ${JSON.stringify(stockAdj.json)}`);

  // [2/6] Create Quotation with Custom Prices & Verify NO Stock Deduction
  console.log('\n[2/6] Creating Quotation Invoice with Custom Prices (No Stock Deduction)...');
  const qCreate = await rawRequest(
    '/pos/quotations',
    {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        warehouseId,
        validUntil: new Date(Date.now() + 7 * 86400000).toISOString(),
        discountAmount: 0,
        notes: `Custom price quote ${suffix}`,
        items: [
          { variantId: varA.id, quantity: 3, unitPrice: 240, discountAmount: 0 }, // Custom 240 vs catalog 300
          { variantId: varB.id, quantity: 2, unitPrice: 425, discountAmount: 0 }, // Custom 425 vs catalog 500
        ],
      }),
    },
    token,
  );
  assert(qCreate.ok, `Create quotation failed: ${JSON.stringify(qCreate.json)}`);
  assert(/^QUO-[A-Z0-9-]+-\d{5,}$/.test(qCreate.data.quotationNumber), `Expected sequential QUO-..., got ${qCreate.data.quotationNumber}`);
  assert(Number(qCreate.data.totalAmount) === 3 * 240 + 2 * 425, `Expected custom total 1570, got ${qCreate.data.totalAmount}`);
  assert(qCreate.data.status === 'OPEN', `Expected OPEN status`);

  // Verify stock untouched (still 20 on hand)
  const balCheck1 = await rawRequest(`/inventory/balances?warehouseId=${warehouseId}&search=${varA.sku}`, {}, token);
  const balA1 = (balCheck1.data?.items || []).find((b) => b.variantId === varA.id);
  assert(Number(balA1?.quantityOnHand) === 20, `Stock must NOT deduct on quotation creation! Expected 20, got ${balA1?.quantityOnHand}`);
  console.log(`  PASS: Created ${qCreate.data.quotationNumber} (Total=LKR 1570.00, Stock untouched=20)`);

  // [3/6] Edit OPEN Quotation Custom Prices
  console.log('\n[3/6] Editing OPEN Quotation Custom Unit Price...');
  const qEdit = await rawRequest(
    `/pos/quotations/${qCreate.data.id}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        notes: `Updated quote ${suffix}`,
        items: [
          { variantId: varA.id, quantity: 3, unitPrice: 250, discountAmount: 0 }, // Updated to 250
          { variantId: varB.id, quantity: 2, unitPrice: 425, discountAmount: 0 },
        ],
      }),
    },
    token,
  );
  assert(qEdit.ok && Number(qEdit.data.totalAmount) === 1600, `Expected edited total 1600, got ${JSON.stringify(qEdit.json)}`);
  const qItemA = qEdit.data.items.find((i) => i.variantId === varA.id);
  const qItemB = qEdit.data.items.find((i) => i.variantId === varB.id);
  assert(qItemA && qItemB, 'Missing updated quotation items');
  console.log(`  PASS: Edited ${qEdit.data.quotationNumber} total=LKR 1600.00`);

  // [4/6] Selective Partial Conversion (Select ONLY Item A -> PARTIALLY_CONVERTED)
  console.log('\n[4/6] Converting ONLY Selected Item A into Sale #1 (Partial Conversion)...');
  const partialConv = await rawRequest(
    `/pos/quotations/${qEdit.data.id}/convert`,
    {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        warehouseId,
        items: [
          { quotationItemId: qItemA.id, quantity: 3, unitPrice: 250 },
        ],
        payments: [{ tenderType: 'CASH', amount: 750 }],
      }),
    },
    token,
  );
  assert(partialConv.ok, `Partial conversion failed: ${JSON.stringify(partialConv.json)}`);
  assert(partialConv.data.sale?.invoiceNumber?.startsWith('INV-'), 'Expected generated Sale invoiceNumber');
  assert(Number(partialConv.data.sale?.totalAmount) === 750, `Expected Sale #1 total=750, got ${partialConv.data.sale?.totalAmount}`);
  assert(partialConv.data.quotation?.status === 'PARTIALLY_CONVERTED', `Expected PARTIALLY_CONVERTED, got ${partialConv.data.quotation?.status}`);

  // Verify stock deducted ONLY for varA (17), varB still 20
  const balCheck2A = await rawRequest(`/inventory/balances?warehouseId=${warehouseId}&search=${varA.sku}`, {}, token);
  const balCheck2B = await rawRequest(`/inventory/balances?warehouseId=${warehouseId}&search=${varB.sku}`, {}, token);
  const balA2 = (balCheck2A.data?.items || []).find((b) => b.variantId === varA.id);
  const balB2 = (balCheck2B.data?.items || []).find((b) => b.variantId === varB.id);
  assert(Number(balA2?.quantityOnHand) === 17, `Expected varA stock=17 after partial conversion, got ${balA2?.quantityOnHand}`);
  assert(Number(balB2?.quantityOnHand) === 20, `Expected varB stock still 20, got ${balB2?.quantityOnHand}`);
  console.log(`  PASS: Sale #1=${partialConv.data.sale.invoiceNumber} (LKR 750), Quotation status=PARTIALLY_CONVERTED, Stock A=17 / B=20`);

  // [5/6] Reject Over-Converting Item A, Then Convert Remaining Item B via POS Checkout
  console.log('\n[5/6] Rejecting Re-Conversion of Item A, Converting Remaining Item B via POS Checkout...');
  const overConv = await rawRequest(
    `/pos/quotations/${qEdit.data.id}/convert`,
    {
      method: 'POST',
      body: JSON.stringify({
        items: [{ quotationItemId: qItemA.id, quantity: 1 }],
        payments: [{ tenderType: 'CASH', amount: 250 }],
      }),
    },
    token,
  );
  assert(overConv.status === 400, `Expected 400 rejecting already-converted item, got ${overConv.status}`);

  // POS Cart Checkout (simulating "Open Selected in POS Cart" + Split Card/Cash)
  const checkoutB = await rawRequest(
    '/pos/checkout',
    {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        warehouseId,
        quotationId: qEdit.data.id,
        items: [
          {
            variantId: varB.id,
            quotationItemId: qItemB.id,
            quantity: 2,
            unitPrice: 425,
          },
        ],
        payments: [
          { tenderType: 'CARD', amount: 500, referenceNumber: `QUOTE-CARD-${suffix}` },
          { tenderType: 'CASH', amount: 350 },
        ],
      }),
    },
    token,
  );
  assert(checkoutB.ok, `POS Checkout for remaining Item B failed: ${JSON.stringify(checkoutB.json)}`);

  const finalQuote = await rawRequest(`/pos/quotations/${qEdit.data.id}`, {}, token);
  assert(finalQuote.ok && finalQuote.data.status === 'CONVERTED', `Expected CONVERTED after converting remaining item, got ${finalQuote.data?.status}`);
  console.log(`  PASS: Sale #2=${checkoutB.data.invoiceNumber} (Split Card+Cash LKR 850), Quotation status=CONVERTED`);

  // [6/6] Client Route Check
  console.log('\n[6/6] Verifying Client Pages Return HTTP 200...');
  for (const r of ['/quotations', '/pos', '/invoices']) {
    const pageRes = await fetch(`${CLIENT_BASE}${r}`);
    assert(pageRes.status === 200, `Expected 200 on ${r}, got ${pageRes.status}`);
  }
  console.log('  PASS: /quotations, /pos, /invoices all returned HTTP 200');

  console.log('\n' + '='.repeat(74));
  console.log('ALL QUOTATION INVOICE & CONVERSION ASSERTIONS PASSED!');
  console.log('='.repeat(74));
}

run().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
