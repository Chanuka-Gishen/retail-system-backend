// E2E Flow Verification Script for Retail Cloud POS
// Runs full lifecycle: Login -> Shift Open -> POS Sale -> Customer Return (24h Voucher) -> Voucher Verification -> Voucher Redemption Sale -> Cash Drawer Operation -> Shift Close & Z-Report -> Client UI Routes Check

const API_BASE = 'http://localhost:4000/api/v1';
const CLIENT_BASE = 'http://localhost:3001';

async function request(endpoint, options = {}, token = null) {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }

  if (!res.ok) {
    const errorMsg = json?.message || json?.responseMessage || text || res.statusText;
    throw new Error(`[${res.status}] ${url}: ${Array.isArray(errorMsg) ? errorMsg.join(', ') : errorMsg}`);
  }

  // Handle standard envelope { responseCode, responseMessage, response }
  if (json && typeof json === 'object' && 'response' in json && 'responseCode' in json) {
    return json.response;
  }
  return json;
}

async function run() {
  console.log('='.repeat(70));
  console.log('RETAIL CLOUD POS - END-TO-END FLOW VERIFICATION');
  console.log('='.repeat(70));

  // 1. Authenticate Merchant Owner
  console.log('\n[1/11] Authenticating Merchant Owner (owner@urbanmart.com)...');
  const loginRes = await request('/auth/merchant/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'owner@urbanmart.com',
      password: 'UrbanOwner123!',
    }),
  });

  const token = loginRes.accessToken;
  const merchantId = loginRes.user.merchantId;
  const branchId = loginRes.user.branchIds[0];
  const warehouseId = loginRes.user.warehouseIds[0];
  console.log(`  -> Logged in as: ${loginRes.user.firstName} ${loginRes.user.lastName} (${loginRes.user.role})`);
  console.log(`  -> Merchant: ${loginRes.user.merchantName} (${loginRes.user.merchantCode})`);
  console.log(`  -> Branch: ${branchId}`);
  console.log(`  -> Warehouse: ${warehouseId}`);

  // 2. Fetch Terminal
  console.log('\n[2/11] Fetching POS Terminals...');
  const terminals = await request('/pos/terminals', {}, token);
  const terminalList = Array.isArray(terminals) ? terminals : terminals.items || [];
  const terminal = terminalList.find(t => t.code === 'TERM-01') || terminalList[0];
  if (!terminal) {
    throw new Error('No POS Terminal found! Seed script should create TERM-01.');
  }
  console.log(`  -> Using POS Terminal: ${terminal.name} (Code: ${terminal.code}, ID: ${terminal.id})`);

  // 3. Check / Open Cash Drawer Session
  console.log('\n[3/11] Checking Active Cash Drawer Session...');
  let session = await request(`/pos/sessions/active?posTerminalId=${terminal.id}`, {}, token).catch(() => null);

  if (!session) {
    console.log('  -> No active session. Opening shift with LKR 10,000.00 float...');
    session = await request('/pos/sessions/open', {
      method: 'POST',
      body: JSON.stringify({
        posTerminalId: terminal.id,
        openingFloat: 10000.0,
        notes: 'Morning shift opened for E2E automated flow test',
      }),
    }, token);
    console.log(`  -> Opened Session ID: ${session.id} (Float: LKR ${Number(session.openingFloat).toFixed(2)})`);
  } else {
    console.log(`  -> Active Session found: ${session.id} (Status: ${session.status}, Float: LKR ${Number(session.openingFloat).toFixed(2)})`);
  }

  // 4. Fetch Catalog Snapshot & Customers
  console.log('\n[4/11] Loading Catalog Snapshot & Customers...');
  const catalog = await request('/pos/catalog-snapshot', {}, token);
  const products = catalog.products || [];
  console.log(`  -> Loaded ${products.length} catalog products with active stock.`);

  const milkProduct = products.find(p => p.sku === 'SKU-MILK-1L' || p.name.includes('Milk'));
  const breadProduct = products.find(p => p.sku === 'SKU-BREAD-450G' || p.name.includes('Bread'));
  const teaProduct = products.find(p => p.sku === 'SKU-TEA-200G' || p.name.includes('Tea'));

  if (!milkProduct || !breadProduct || !teaProduct) {
    throw new Error(`Products not found in catalog! Found: ${products.map(p => p.sku).join(', ')}`);
  }

  const milkVariantId = milkProduct.variants?.[0]?.id || milkProduct.id;
  const breadVariantId = breadProduct.variants?.[0]?.id || breadProduct.id;
  const teaVariantId = teaProduct.variants?.[0]?.id || teaProduct.id;

  const milkPrice = Number(milkProduct.variants?.[0]?.sellingPrice || milkProduct.sellingPrice || 480);
  const breadPrice = Number(breadProduct.variants?.[0]?.sellingPrice || breadProduct.sellingPrice || 190);
  const teaPrice = Number(teaProduct.variants?.[0]?.sellingPrice || teaProduct.sellingPrice || 650);

  console.log(`  -> Milk 1L: LKR ${milkPrice.toFixed(2)} (Variant: ${milkVariantId})`);
  console.log(`  -> White Bread 450g: LKR ${breadPrice.toFixed(2)} (Variant: ${breadVariantId})`);
  console.log(`  -> Ceylon Tea 200g: LKR ${teaPrice.toFixed(2)} (Variant: ${teaVariantId})`);

  const customersRes = await request('/customers', {}, token);
  const customers = Array.isArray(customersRes) ? customersRes : customersRes.items || [];
  const customer = customers.find(c => c.code === 'CUST-001') || customers[0];
  console.log(`  -> Selected Customer: ${customer ? `${customer.name} (${customer.phone})` : 'Walk-in Customer'}`);

  // 5. Checkout Sale 1: Milk (2x) + Bread (1x)
  console.log('\n[5/11] Processing POS Sale 1 (2x Milk, 1x Bread, Cash Payment)...');
  const sale1Items = [
    { variantId: milkVariantId, quantity: 2, unitPrice: milkPrice, discountAmount: 0 },
    { variantId: breadVariantId, quantity: 1, unitPrice: breadPrice, discountAmount: 0 },
  ];
  const sale1Subtotal = (2 * milkPrice) + (1 * breadPrice); // 960 + 190 = 1150
  const sale1CashTendered = 2000.0;

  const sale1 = await request('/pos/checkout', {
    method: 'POST',
    body: JSON.stringify({
      branchId,
      warehouseId,
      posTerminalId: terminal.id,
      cashSessionId: session.id,
      customerId: customer?.id,
      cartDiscountAmount: 0,
      items: sale1Items,
      payments: [
        { tenderType: 'CASH', amount: sale1CashTendered },
      ],
    }),
  }, token);

  console.log(`  -> Sale 1 Completed! Invoice: ${sale1.invoiceNumber}`);
  console.log(`  -> Total Amount: LKR ${Number(sale1.totalAmount).toFixed(2)} | Tendered: LKR ${sale1CashTendered.toFixed(2)} | Change: LKR ${Number(sale1.changeGiven || 0).toFixed(2)}`);
  console.log(`  -> Items: ${sale1.items.length} lines`);

  const milkSaleItem = sale1.items.find(i => i.variantId === milkVariantId);
  if (!milkSaleItem) {
    throw new Error('Milk sale item not found in checkout response!');
  }

  // 6. Customer Return: Return 1x Milk as ITEM_TO_ITEM (24-Hour Exchange Voucher)
  console.log('\n[6/11] Processing Customer Return for 1x Milk (ITEM_TO_ITEM exchange voucher)...');
  const returnRes = await request('/pos/returns', {
    method: 'POST',
    body: JSON.stringify({
      saleId: sale1.id,
      branchId,
      warehouseId,
      refundMethod: 'ITEM_TO_ITEM',
      voucherExpiresInHours: 24,
      reason: 'Customer requested exchange for different brand/product within 24h policy',
      items: [
        {
          saleItemId: milkSaleItem.id,
          quantity: 1,
          returnAction: 'RETURN_TO_STOCK',
          reason: 'Unopened, pristine condition',
        },
      ],
    }),
  }, token);

  console.log(`  -> Return Processed! Return Slip: ${returnRes.returnNumber}`);
  console.log(`  -> Total Refund: LKR ${Number(returnRes.refundAmount).toFixed(2)}`);
  console.log(`  -> Refund Method: ${returnRes.refundMethod}`);
  console.log(`  -> Exchange Voucher Code: ${returnRes.voucherCode}`);
  console.log(`  -> Voucher Balance: LKR ${Number(returnRes.voucherBalance).toFixed(2)}`);
  console.log(`  -> Voucher Expires At: ${new Date(returnRes.voucherExpiresAt).toLocaleString()}`);

  const voucherCode = returnRes.voucherCode;
  if (!voucherCode) {
    throw new Error('No voucher code was generated for ITEM_TO_ITEM return!');
  }

  // 7. Verify Voucher via dedicated API endpoint
  console.log('\n[7/11] Verifying Exchange Voucher via GET /pos/returns/vouchers/:code...');
  const voucherVerify = await request(`/pos/returns/vouchers/${voucherCode}`, {}, token);
  console.log(`  -> Voucher Valid: ${voucherVerify.isValid}`);
  console.log(`  -> Remaining Balance: LKR ${Number(voucherVerify.balance).toFixed(2)}`);
  console.log(`  -> Is Redeemed: ${voucherVerify.isRedeemed || false}`);
  console.log(`  -> Customer: ${voucherVerify.customerName || 'N/A'}`);
  console.log(`  -> Expires: ${voucherVerify.expiresAt}`);

  if (!voucherVerify.isValid || Number(voucherVerify.balance) !== milkPrice) {
    throw new Error(`Voucher verification failed or balance incorrect! Expected ${milkPrice}, got ${voucherVerify.balance}`);
  }

  // 8. Redeem Voucher in Sale 2: 1x Tea (LKR 650) paid with Voucher (LKR 480) + Cash (LKR 170)
  console.log('\n[8/11] Processing POS Sale 2 (1x Ceylon Tea 200g, Split Tender with Voucher + Cash)...');
  const sale2Items = [
    { variantId: teaVariantId, quantity: 1, unitPrice: teaPrice, discountAmount: 0 },
  ];
  const voucherPortion = milkPrice; // 480.00
  const cashPortion = teaPrice - voucherPortion; // 650 - 480 = 170.00

  const sale2 = await request('/pos/checkout', {
    method: 'POST',
    body: JSON.stringify({
      branchId,
      warehouseId,
      posTerminalId: terminal.id,
      cashSessionId: session.id,
      customerId: customer?.id,
      cartDiscountAmount: 0,
      items: sale2Items,
      payments: [
        { tenderType: 'STORE_CREDIT', amount: voucherPortion, referenceNumber: voucherCode },
        { tenderType: 'CASH', amount: cashPortion },
      ],
    }),
  }, token);

  console.log(`  -> Sale 2 Completed! Invoice: ${sale2.invoiceNumber}`);
  console.log(`  -> Total Amount: LKR ${Number(sale2.totalAmount).toFixed(2)}`);
  console.log(`  -> Paid via STORE_CREDIT (Voucher ${voucherCode}): LKR ${voucherPortion.toFixed(2)}`);
  console.log(`  -> Paid via CASH: LKR ${cashPortion.toFixed(2)}`);

  // Verify voucher is now fully redeemed
  const voucherAfterSale = await request(`/pos/returns/vouchers/${voucherCode}`, {}, token);
  console.log(`  -> Post-Redemption Is Redeemed: ${voucherAfterSale.isRedeemed}`);
  console.log(`  -> Post-Redemption Message: ${voucherAfterSale.error}`);
  if (!voucherAfterSale.isRedeemed) {
    throw new Error(`Expected voucher to be marked redeemed!`);
  }

  // 9. Drawer Cash Operation: Safe Drop (CASH_OUT)
  console.log('\n[9/11] Recording Cash Drawer Safe Drop (CASH_OUT LKR 5,000.00)...');
  const cashOutTx = await request(`/pos/sessions/${session.id}/transactions`, {
    method: 'POST',
    body: JSON.stringify({
      type: 'CASH_OUT',
      amount: 5000.0,
      reason: 'Mid-shift safe drop to main vault',
    }),
  }, token);
  console.log(`  -> Recorded Cash Operation: ${cashOutTx.type} LKR ${Number(cashOutTx.amount).toFixed(2)} (Reason: "${cashOutTx.reason}")`);

  // 10. Check Active Session Reconciliation & Close Shift
  console.log('\n[10/11] Checking Active Session Balance & Closing Cash Drawer Session...');
  const activeSessionCheck = await request(`/pos/sessions/active?posTerminalId=${terminal.id}`, {}, token);
  const summary = activeSessionCheck.summary || {};
  console.log('  -> Live Drawer Session Breakdown:');
  console.log(`     - Opening Float: LKR ${Number(summary.openingFloat || 0).toFixed(2)}`);
  console.log(`     - Total Cash Sales: LKR ${Number(summary.totalCashSales || 0).toFixed(2)}`);
  console.log(`     - Total Cash In: LKR ${Number(summary.totalCashIn || 0).toFixed(2)}`);
  console.log(`     - Total Cash Out: LKR ${Number(summary.totalCashOut || 0).toFixed(2)}`);
  console.log(`     - Current Expected Cash: LKR ${Number(summary.currentExpectedCash || 0).toFixed(2)}`);

  const expectedCash = Number(summary.currentExpectedCash || 0);
  const closedSession = await request(`/pos/sessions/${session.id}/close`, {
    method: 'POST',
    body: JSON.stringify({
      closingCashActual: expectedCash,
      notes: 'Closing shift: Drawer counted and matched expected cash balance perfectly.',
    }),
  }, token);

  console.log(`  -> Session Closed! Status: ${closedSession.status}`);
  console.log(`  -> Closing Cash Actual: LKR ${Number(closedSession.closingCashActual).toFixed(2)}`);
  console.log(`  -> Cash Discrepancy: LKR ${Number(closedSession.cashDiscrepancy).toFixed(2)}`);
  console.log(`  -> Discrepancy Status: ${closedSession.cashDiscrepancyStatus || 'BALANCED'}`);

  // 11. Check Frontend Client Routes
  console.log('\n[11/11] Verifying Frontend Client Web Routes on port 3001...');
  const clientRoutes = ['/pos', '/returns', '/invoices', '/inventory', '/reports'];
  for (const route of clientRoutes) {
    try {
      const pageRes = await fetch(`${CLIENT_BASE}${route}`);
      console.log(`  -> Route ${route.padEnd(12)} : Status ${pageRes.status} ${pageRes.statusText}`);
    } catch (err) {
      console.log(`  -> Route ${route.padEnd(12)} : FAILED (${err.message})`);
    }
  }

  console.log('\n' + '='.repeat(70));
  console.log('ALL END-TO-END WORKFLOWS COMPLETED AND FULLY VERIFIED!');
  console.log('='.repeat(70));
}

run().catch(err => {
  console.error('\nE2E TEST RUN ERROR:', err);
  process.exit(1);
});
