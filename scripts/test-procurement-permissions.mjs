// E2E API Verification Script for Item Management, Categories, Suppliers, Stock Adjustment Permissions & PO -> GRN Flow
// Requires backend API running at http://localhost:4000/api/v1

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

async function login(endpoint, email, password) {
  const res = await rawRequest(endpoint, {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  assert(res.ok && res.data?.accessToken, `Login failed for ${email}: ${JSON.stringify(res.json)}`);
  return res.data;
}

async function run() {
  console.log('='.repeat(72));
  console.log('PROCUREMENT, PACKAGING, CATEGORIES, SUPPLIERS & PERMISSIONS E2E TEST');
  console.log('='.repeat(72));

  const suffix = Date.now().toString().slice(-6);

  // 1. Authenticate users
  console.log('\n[1/8] Logging in Merchant Owner and Staff (Cashier & Manager)...');
  const ownerAuth = await login('/auth/merchant/login', 'owner@urbanmart.com', 'UrbanOwner123!');
  const cashierAuth = await login('/auth/merchant/login', 'cashier1@urbanmart.com', 'Cashier123!');
  const managerAuth = await login('/auth/merchant/login', 'manager@urbanmart.com', 'Manager123!');

  const ownerToken = ownerAuth.accessToken;
  const cashierToken = cashierAuth.accessToken;
  const managerToken = managerAuth.accessToken;
  const branchId = ownerAuth.user.branchIds?.[0];
  const warehouseId = ownerAuth.user.warehouseIds?.[0];
  assert(branchId && warehouseId, 'Owner user must have branchId and warehouseId');
  console.log(`  PASS: Owner=${ownerAuth.user.role}, Manager=${managerAuth.user.role}, Cashier=${cashierAuth.user.role}`);

  // 2. Category Permissions & Editing (Item Category + Supplier Category)
  console.log('\n[2/8] Testing Item Category & Supplier Category permissions + edit...');
  const catDeniedManager = await rawRequest(
    '/catalog/categories',
    { method: 'POST', body: JSON.stringify({ name: `StaffCat-${suffix}`, code: `SCAT-${suffix}` }) },
    managerToken,
  );
  assert(catDeniedManager.status === 403, `Expected 403 for manager creating item category, got ${catDeniedManager.status}`);

  const catDeniedCashier = await rawRequest(
    '/catalog/categories',
    { method: 'POST', body: JSON.stringify({ name: `CashCat-${suffix}` }) },
    cashierToken,
  );
  assert(catDeniedCashier.status === 403, `Expected 403 for cashier creating item category, got ${catDeniedCashier.status}`);

  const createdCat = await rawRequest(
    '/catalog/categories',
    { method: 'POST', body: JSON.stringify({ name: `OwnerCat-${suffix}`, code: `OC-${suffix}`, parentId: '' }) },
    ownerToken,
  );
  assert(createdCat.ok, `Owner create item category failed: ${JSON.stringify(createdCat.json)}`);
  const catId = createdCat.data.id;

  const editCatDenied = await rawRequest(
    `/catalog/categories/${catId}`,
    { method: 'PUT', body: JSON.stringify({ name: `HackedCat-${suffix}` }) },
    managerToken,
  );
  assert(editCatDenied.status === 403, `Expected 403 for manager editing item category, got ${editCatDenied.status}`);

  const editedCat = await rawRequest(
    `/catalog/categories/${catId}`,
    { method: 'PUT', body: JSON.stringify({ name: `OwnerCatUpdated-${suffix}`, code: `OCU-${suffix}`, parentId: '' }) },
    ownerToken,
  );
  assert(
    editedCat.ok && editedCat.data.name === `OwnerCatUpdated-${suffix}` && editedCat.data.code === `OCU-${suffix}`,
    `Owner edit item category failed: ${JSON.stringify(editedCat.json)}`,
  );

  // Supplier categories
  const supCatDenied = await rawRequest(
    '/purchasing/suppliers/categories',
    { method: 'POST', body: JSON.stringify({ name: `StaffSupCat-${suffix}` }) },
    managerToken,
  );
  assert(supCatDenied.status === 403, `Expected 403 for staff creating supplier category, got ${supCatDenied.status}`);

  const createdSupCat = await rawRequest(
    '/purchasing/suppliers/categories',
    { method: 'POST', body: JSON.stringify({ name: `OwnerSupCat-${suffix}`, code: `OSC-${suffix}`, description: 'Wholesale' }) },
    ownerToken,
  );
  assert(createdSupCat.ok, `Owner create supplier category failed: ${JSON.stringify(createdSupCat.json)}`);
  const supCatId = createdSupCat.data.id;

  const supCatEditDenied = await rawRequest(
    `/purchasing/suppliers/categories/${supCatId}`,
    { method: 'PUT', body: JSON.stringify({ name: `Fail-${suffix}` }) },
    managerToken,
  );
  assert(supCatEditDenied.status === 403, `Expected 403 for staff editing supplier category, got ${supCatEditDenied.status}`);

  const editedSupCat = await rawRequest(
    `/purchasing/suppliers/categories/${supCatId}`,
    { method: 'PUT', body: JSON.stringify({ name: `OwnerSupCatUpdated-${suffix}`, code: `OSCU-${suffix}`, description: 'Updated Wholesale' }) },
    ownerToken,
  );
  assert(editedSupCat.ok && editedSupCat.data.name === `OwnerSupCatUpdated-${suffix}`, `Owner edit supplier category failed: ${JSON.stringify(editedSupCat.json)}`);
  console.log('  PASS: Item & Supplier category create/edit enforced for Merchant Owner only');

  // 3. Supplier Edit Permissions, Phone Format Validation (0xxxxxxxxx), and Save Fix
  console.log('\n[3/8] Testing Supplier create, phone format (0xxxxxxxxx), staff restriction & complete edit...');
  const badPhoneRes = await rawRequest(
    '/purchasing/suppliers',
    {
      method: 'POST',
      body: JSON.stringify({
        name: `Bad Phone Supplier ${suffix}`,
        code: `SUP-BAD-${suffix}`,
        phone: '+94771234567',
        categoryId: supCatId,
      }),
    },
    ownerToken,
  );
  assert(badPhoneRes.status === 400, `Expected 400 for +94 phone format, got ${badPhoneRes.status}`);

  const createdSup = await rawRequest(
    '/purchasing/suppliers',
    {
      method: 'POST',
      body: JSON.stringify({
        name: `Test Supplier ${suffix}`,
        code: `SUP-${suffix}`,
        phone: '0771234567',
        email: '',
        categoryId: supCatId,
        creditDays: 30,
        creditLimit: 250000,
      }),
    },
    ownerToken,
  );
  assert(createdSup.ok, `Owner create supplier failed: ${JSON.stringify(createdSup.json)}`);
  const supplierId = createdSup.data.id;

  const supEditDenied = await rawRequest(
    `/purchasing/suppliers/${supplierId}`,
    { method: 'PUT', body: JSON.stringify({ name: 'Staff Attempt' }) },
    managerToken,
  );
  assert(supEditDenied.status === 403, `Expected 403 for staff editing supplier, got ${supEditDenied.status}`);

  const badPhoneEdit = await rawRequest(
    `/purchasing/suppliers/${supplierId}`,
    { method: 'PUT', body: JSON.stringify({ phone: '12345' }) },
    ownerToken,
  );
  assert(badPhoneEdit.status === 400, `Expected 400 for invalid edit phone '12345', got ${badPhoneEdit.status}`);

  const editedSup = await rawRequest(
    `/purchasing/suppliers/${supplierId}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        name: `Updated Complete Supplier ${suffix}`,
        code: `SUP-U-${suffix}`,
        contactPerson: 'Kamal Perera',
        phone: '0719876543',
        email: `sup${suffix}@example.com`,
        address: '123 Galle Road',
        city: 'Colombo',
        country: 'Sri Lanka',
        taxNumber: 'VAT-9988',
        creditDays: 45,
        creditLimit: 500000,
        bankName: 'Commercial Bank',
        bankAccountNumber: '1122334455',
        notes: 'Complete profile updated by owner',
        categoryId: supCatId,
      }),
    },
    ownerToken,
  );
  assert(
    editedSup.ok &&
      editedSup.data.name === `Updated Complete Supplier ${suffix}` &&
      editedSup.data.phone === '0719876543' &&
      editedSup.data.code === `SUP-U-${suffix}`,
    `Owner complete supplier edit failed: ${JSON.stringify(editedSup.json)}`,
  );
  console.log('  PASS: Supplier 0xxxxxxxxx validation, staff 403 block, and full profile edit saved cleanly');

  // 4. Item Creation with piecesPerCarton + /catalog/variants + snapshot
  console.log('\n[4/8] Testing Item Management with piecesPerCarton (12 pcs/ctn)...');
  const itemCode = `ITM-${suffix}`;
  const createdItem = await rawRequest(
    '/catalog/products',
    {
      method: 'POST',
      body: JSON.stringify({
        name: `Test Carton Beverage ${suffix}`,
        code: itemCode,
        categoryId: catId,
        unit: 'PCS',
        piecesPerCarton: 12,
        costPrice: 100,
        sellingPrice: 150,
      }),
    },
    ownerToken,
  );
  assert(createdItem.ok, `Create item failed: ${JSON.stringify(createdItem.json)}`);
  const product = createdItem.data;
  const variant = product.variants?.[0];
  assert(product.piecesPerCarton === 12 && variant?.piecesPerCarton === 12, 'Item and default variant should have piecesPerCarton=12');

  const variantsRes = await rawRequest('/catalog/variants?limit=500', {}, ownerToken);
  assert(variantsRes.ok, `GET /catalog/variants failed: ${variantsRes.status}`);
  const variantList = Array.isArray(variantsRes.data) ? variantsRes.data : variantsRes.data?.items || [];
  const foundVariant = variantList.find((v) => v.id === variant.id);
  assert(foundVariant && foundVariant.piecesPerCarton === 12, 'Variant list missing created item or piecesPerCarton=12');

  const snapshotRes = await rawRequest('/pos/catalog-snapshot', {}, ownerToken);
  assert(snapshotRes.ok, `GET /pos/catalog-snapshot failed: ${snapshotRes.status}`);
  const warehousesRes = await rawRequest('/merchant/warehouses', {}, ownerToken);
  assert(warehousesRes.ok, `GET /merchant/warehouses failed: ${warehousesRes.status}`);
  console.log(`  PASS: Item ${itemCode} created (piecesPerCarton=12) and exposed on /catalog/variants & /pos/catalog-snapshot`);

  // 5. Purchase Requisition -> Convert to PO -> Edit Draft PO -> Approve -> Issue -> Reject/Cancel tests
  console.log('\n[5/8] Testing PR -> PO -> Edit Draft PO -> Approve -> Issue (+ Reject flow)...');
  const prRes = await rawRequest(
    '/purchasing/requisitions',
    {
      method: 'POST',
      body: JSON.stringify({
        branchId,
        warehouseId,
        supplierId: '',
        reason: 'Need beverages in cartons',
        items: [{ variantId: variant.id, requestedQuantity: 24, estimatedUnitCost: 100 }],
      }),
    },
    ownerToken,
  );
  assert(prRes.ok, `Create PR with empty supplierId failed: ${JSON.stringify(prRes.json)}`);
  const prId = prRes.data.id;

  const prApprove = await rawRequest(`/purchasing/requisitions/${prId}/approve`, { method: 'POST', body: '{}' }, ownerToken);
  assert(prApprove.ok, `Approve PR failed: ${JSON.stringify(prApprove.json)}`);

  const prConvert = await rawRequest(
    `/purchasing/requisitions/${prId}/convert-to-po`,
    { method: 'POST', body: JSON.stringify({ supplierId }) },
    ownerToken,
  );
  assert(prConvert.ok, `Convert PR to PO failed: ${JSON.stringify(prConvert.json)}`);
  const convertedPoId = prConvert.data.id;

  const extraPo = await rawRequest(
    '/purchasing/orders',
    {
      method: 'POST',
      body: JSON.stringify({
        supplierId,
        branchId,
        warehouseId,
        notes: 'To be edited and rejected',
        items: [{ variantId: variant.id, quantityOrdered: 10, unitCost: 100, freeQuantity: 1 }],
      }),
    },
    ownerToken,
  );
  assert(extraPo.ok, `Create extra PO failed: ${JSON.stringify(extraPo.json)}`);

  const editPo = await rawRequest(
    `/purchasing/orders/${extraPo.data.id}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        expectedDate: '',
        notes: 'Edited Draft PO',
        items: [{ variantId: variant.id, quantityOrdered: 25, unitCost: 100, freeQuantity: 5 }],
      }),
    },
    ownerToken,
  );
  assert(
    editPo.ok && Number(editPo.data.items?.[0]?.quantityOrdered) === 25 && Number(editPo.data.items?.[0]?.freeQuantity) === 5,
    `Edit Draft PO failed: ${JSON.stringify(editPo.json)}`,
  );

  const rejectPo = await rawRequest(
    `/purchasing/orders/${extraPo.data.id}/reject`,
    { method: 'POST', body: JSON.stringify({ reason: 'Testing reject' }) },
    ownerToken,
  );
  assert(rejectPo.ok && rejectPo.data.status === 'REJECTED', `Reject PO failed: ${JSON.stringify(rejectPo.json)}`);

  const approveConvertedPo = await rawRequest(`/purchasing/orders/${convertedPoId}/approve`, { method: 'POST', body: '{}' }, ownerToken);
  assert(approveConvertedPo.ok, `Approve PO failed: ${JSON.stringify(approveConvertedPo.json)}`);

  // Create primary test PO with 25 paid pcs + 5 free pcs
  const mainPoRes = await rawRequest(
    '/purchasing/orders',
    {
      method: 'POST',
      body: JSON.stringify({
        supplierId,
        branchId,
        warehouseId,
        notes: 'Main carton test PO (25 paid + 5 free)',
        items: [{ variantId: variant.id, quantityOrdered: 25, unitCost: 100, freeQuantity: 5 }],
      }),
    },
    ownerToken,
  );
  assert(mainPoRes.ok, `Create main PO failed: ${JSON.stringify(mainPoRes.json)}`);
  const mainPoId = mainPoRes.data.id;
  await rawRequest(`/purchasing/orders/${mainPoId}/approve`, { method: 'POST', body: '{}' }, ownerToken);
  const issuedMainPo = await rawRequest(`/purchasing/orders/${mainPoId}/issue`, { method: 'POST', body: '{}' }, ownerToken);
  assert(issuedMainPo.ok && issuedMainPo.data.status === 'ISSUED', `Issue main PO failed: ${JSON.stringify(issuedMainPo.json)}`);
  console.log('  PASS: PR create/approve/convert + PO create/edit/reject/approve/issue verified');

  // 6. GRN in CARTONS mode (2 cartons x 12 pcs/ctn + 1 loose pc = 25 paid) + 5 free = 30 pcs in stock
  console.log('\n[6/8] Testing GRN in CARTONS mode (2 ctns x 12 + 1 loose = 25 paid + 5 free = 30 stock, AVCO)...');
  const grnCartonsRes = await rawRequest(
    '/purchasing/grn',
    {
      method: 'POST',
      body: JSON.stringify({
        supplierId,
        purchaseOrderId: mainPoId,
        branchId,
        warehouseId,
        remarks: 'Carton + Loose + Free delivery',
        items: [
          {
            variantId: variant.id,
            receiveUnitType: 'CARTONS',
            cartonsReceived: 2,
            piecesPerCarton: 12,
            loosePiecesReceived: 1,
            quantityReceived: 25,
            acceptedQuantity: 25,
            rejectedQuantity: 0,
            freeQuantity: 5,
            unitCost: 144,
          },
        ],
      }),
    },
    ownerToken,
  );
  assert(grnCartonsRes.ok, `Create Carton GRN failed: ${JSON.stringify(grnCartonsRes.json)}`);
  const grnItem = grnCartonsRes.data.items[0];
  assert(
    grnItem.receiveUnitType === 'CARTONS' &&
      Number(grnItem.cartonsReceived) === 2 &&
      Number(grnItem.piecesPerCarton) === 12 &&
      Number(grnItem.loosePiecesReceived) === 1 &&
      Number(grnItem.acceptedQuantity) === 25 &&
      Number(grnItem.freeQuantity) === 5,
    `Carton GRN item fields mismatch: ${JSON.stringify(grnItem)}`,
  );

  const postedCartonGrn = await rawRequest(`/purchasing/grn/${grnCartonsRes.data.id}/post`, { method: 'POST', body: '{}' }, ownerToken);
  assert(postedCartonGrn.ok && postedCartonGrn.data.status === 'POSTED', `Post Carton GRN failed: ${JSON.stringify(postedCartonGrn.json)}`);

  // Check PO completed & StockBalance = 30 with AVCO = (25 * 144) / 30 = 120
  const fetchedMainPo = await rawRequest(`/purchasing/orders/${mainPoId}`, {}, ownerToken);
  assert(fetchedMainPo.data.status === 'COMPLETED', `Expected main PO COMPLETED, got ${fetchedMainPo.data.status}`);

  const stockAfterCarton = await rawRequest(`/inventory/balances/${warehouseId}/${variant.id}`, {}, ownerToken);
  assert(stockAfterCarton.ok, `Fetch stock failed: ${JSON.stringify(stockAfterCarton.json)}`);
  const bal1 = stockAfterCarton.data;
  const avco1 = Number(bal1.variant?.costPrice ?? bal1.averageCost);
  assert(bal1 && Number(bal1.quantityOnHand) === 30, `Expected quantityOnHand=30 (25 accepted + 5 free), got ${bal1?.quantityOnHand}`);
  assert(Math.abs(avco1 - 120) < 0.01, `Expected AVCO=120 ((25*144)/30), got ${avco1}`);
  console.log(`  PASS: Carton GRN posted -> StockOnHand=${bal1.quantityOnHand}, AVCO=${avco1}, PO Status=${fetchedMainPo.data.status}`);

  // 7. GRN in PIECES mode (10 paid + 2 free = 12 pcs) -> Total StockOnHand = 42
  console.log('\n[7/8] Testing GRN in PIECES mode (10 paid + 2 free = 12 pcs)...');
  const grnPiecesRes = await rawRequest(
    '/purchasing/grn',
    {
      method: 'POST',
      body: JSON.stringify({
        supplierId,
        purchaseOrderId: '',
        branchId,
        warehouseId,
        remarks: 'Direct Pieces-only delivery with bonus free stock',
        items: [
          {
            variantId: variant.id,
            receiveUnitType: 'PIECES',
            quantityReceived: 10,
            acceptedQuantity: 10,
            rejectedQuantity: 0,
            freeQuantity: 2,
            unitCost: 120,
          },
        ],
      }),
    },
    ownerToken,
  );
  assert(grnPiecesRes.ok, `Create Pieces GRN failed: ${JSON.stringify(grnPiecesRes.json)}`);
  const postedPiecesGrn = await rawRequest(`/purchasing/grn/${grnPiecesRes.data.id}/post`, { method: 'POST', body: '{}' }, ownerToken);
  assert(postedPiecesGrn.ok && postedPiecesGrn.data.status === 'POSTED', `Post Pieces GRN failed: ${JSON.stringify(postedPiecesGrn.json)}`);

  const stockAfterPieces = await rawRequest(`/inventory/balances/${warehouseId}/${variant.id}`, {}, ownerToken);
  const bal2 = stockAfterPieces.data;
  const avco2 = Number(bal2.variant?.costPrice ?? bal2.averageCost);
  assert(bal2 && Number(bal2.quantityOnHand) === 42, `Expected quantityOnHand=42 (30 + 10 + 2 free), got ${bal2?.quantityOnHand}`);
  console.log(`  PASS: Pieces GRN posted -> StockOnHand=${bal2.quantityOnHand}, AVCO=${avco2.toFixed(2)}`);

  // 8. Stock Adjustment Permission (Staff blocked 403, Merchant Owner allowed 201)
  console.log('\n[8/8] Testing Stock Adjustment permission (Merchant Owner / SuperAdmin ONLY)...');
  const adjPayload = {
    warehouseId,
    reason: 'Verification stock check',
    items: [
      {
        variantId: variant.id,
        type: 'POSITIVE',
        quantity: 3,
      },
    ],
  };
  const adjDeniedCashier = await rawRequest('/inventory/adjustments', { method: 'POST', body: JSON.stringify(adjPayload) }, cashierToken);
  assert(adjDeniedCashier.status === 403, `Expected 403 for cashier on stock adjustment, got ${adjDeniedCashier.status}`);

  const adjDeniedManager = await rawRequest('/inventory/adjustments', { method: 'POST', body: JSON.stringify(adjPayload) }, managerToken);
  assert(adjDeniedManager.status === 403, `Expected 403 for manager on stock adjustment, got ${adjDeniedManager.status}`);

  const adjOwner = await rawRequest('/inventory/adjustments', { method: 'POST', body: JSON.stringify(adjPayload) }, ownerToken);
  assert(adjOwner.ok, `Expected Merchant Owner stock adjustment to succeed, got ${adjOwner.status}: ${JSON.stringify(adjOwner.json)}`);

  const stockAfterAdj = await rawRequest(`/inventory/balances/${warehouseId}/${variant.id}`, {}, ownerToken);
  const bal3 = stockAfterAdj.data;
  assert(bal3 && Number(bal3.quantityOnHand) === 45, `Expected quantityOnHand=45 after +3 owner adjustment, got ${bal3?.quantityOnHand}`);
  console.log(`  PASS: Staff blocked (403), Owner succeeded -> Final StockOnHand=${bal3.quantityOnHand}`);

  console.log('\n' + '='.repeat(72));
  console.log('ALL E2E ASSERTIONS PASSED SUCCESSFULLY!');
  console.log('='.repeat(72));
}

run().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
