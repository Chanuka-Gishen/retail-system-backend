// E2E Verification Script for Store & Warehouse Locations + Subscription Quota Enforcement + Owner-Only Guard
import { PrismaClient } from '@prisma/client';

const API_BASE = 'http://localhost:4000/api/v1';
const prisma = new PrismaClient();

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

async function login(email, password) {
  const res = await rawRequest('/auth/merchant/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  assert(res.ok && res.data?.accessToken, `Login failed for ${email}: ${JSON.stringify(res.json)}`);
  return res.data;
}

async function run() {
  console.log('='.repeat(72));
  console.log('STORE & WAREHOUSE LOCATIONS (OWNER-ONLY + SUBSCRIPTION QUOTAS) E2E TEST');
  console.log('='.repeat(72));

  const suffix = Date.now().toString().slice(-6);
  const createdBranchIds = [];
  const createdWarehouseIds = [];
  let createdOwnerAccessBranchIds = [];
  let createdOwnerAccessWhIds = [];

  try {
    console.log('\n[1/5] Authenticating Owner, Manager, and Cashier...');
    const ownerAuth = await login('owner@urbanmart.com', 'UrbanOwner123!');
    const managerAuth = await login('manager@urbanmart.com', 'Manager123!');
    const cashierAuth = await login('cashier1@urbanmart.com', 'Cashier123!');

    const ownerToken = ownerAuth.accessToken;
    const managerToken = managerAuth.accessToken;
    const cashierToken = cashierAuth.accessToken;
    const merchantId = ownerAuth.user.merchantId;

    // 2. Check billing quotas
    console.log('\n[2/5] Fetching Billing Overview Quotas & Existing Locations...');
    const overview = await rawRequest('/merchant/billing/overview', {}, ownerToken);
    assert(overview.ok && overview.data?.quotas, `Failed to load billing overview: ${JSON.stringify(overview.json)}`);
    const { branches: branchQuota, warehouses: whQuota } = overview.data.quotas;
    console.log(
      `  -> Plan: ${overview.data.subscription?.plan?.name || 'N/A'} | Branches: ${branchQuota.current}/${branchQuota.max} | Warehouses: ${whQuota.current}/${whQuota.max}`,
    );

    // 3. Verify Staff (Cashier & Manager) are blocked (403) on create & update for Branches and Warehouses
    console.log('\n[3/5] Verifying Staff (403 Forbidden) on Store & Warehouse create/edit...');
    const staffCreateWh = await rawRequest(
      '/merchant/warehouses',
      { method: 'POST', body: JSON.stringify({ code: `WH-STF-${suffix}`, name: 'Staff Warehouse' }) },
      managerToken,
    );
    assert(staffCreateWh.status === 403, `Expected 403 for manager creating warehouse, got ${staffCreateWh.status}`);

    const cashierCreateBranch = await rawRequest(
      '/merchant/branches',
      { method: 'POST', body: JSON.stringify({ code: `BR-CSH-${suffix}`, name: 'Cashier Branch' }) },
      cashierToken,
    );
    assert(cashierCreateBranch.status === 403, `Expected 403 for cashier creating branch, got ${cashierCreateBranch.status}`);

    const staffEditBranch = await rawRequest(
      `/merchant/branches/${ownerAuth.user.branchIds[0]}`,
      { method: 'PUT', body: JSON.stringify({ name: 'Hijacked Branch Name' }) },
      managerToken,
    );
    assert(staffEditBranch.status === 403, `Expected 403 for manager editing branch, got ${staffEditBranch.status}`);

    const staffEditWh = await rawRequest(
      `/merchant/warehouses/${ownerAuth.user.warehouseIds[0]}`,
      { method: 'PUT', body: JSON.stringify({ name: 'Hijacked Warehouse Name' }) },
      cashierToken,
    );
    assert(staffEditWh.status === 403, `Expected 403 for cashier editing warehouse, got ${staffEditWh.status}`);
    console.log('  PASS: Non-owner staff receive 403 Forbidden on branch/warehouse create & edit');

    // 4. Create Warehouses up to maxWarehouses, verify Edit, then assert next create hits 403 quota error
    console.log('\n[4/5] Testing Warehouse creation within plan limit, Edit, and quota overflow block...');
    const remainingWhSlots = Math.max(0, whQuota.max - whQuota.current);
    assert(remainingWhSlots >= 1, `Expected at least 1 free warehouse slot on Urban Mart plan to test creation (${whQuota.current}/${whQuota.max})`);

    for (let i = 0; i < remainingWhSlots; i++) {
      const code = `WH-TST-${suffix}-${i + 1}`;
      const whRes = await rawRequest(
        '/merchant/warehouses',
        {
          method: 'POST',
          body: JSON.stringify({
            code,
            name: `Test Warehouse ${suffix}-${i + 1}`,
            address: '99 Industrial Zone',
            phone: '0112233445',
            isMain: false,
          }),
        },
        ownerToken,
      );
      assert(whRes.ok, `Owner create warehouse slot ${i + 1} failed: ${JSON.stringify(whRes.json)}`);
      createdWarehouseIds.push(whRes.data.id);
    }

    const editWhRes = await rawRequest(
      `/merchant/warehouses/${createdWarehouseIds[0]}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          name: `Updated Test Warehouse ${suffix}`,
          address: '100 Logistics Park',
          phone: '0119988776',
          isActive: true,
        }),
      },
      ownerToken,
    );
    assert(editWhRes.ok && editWhRes.data.name === `Updated Test Warehouse ${suffix}`, `Owner edit warehouse failed: ${JSON.stringify(editWhRes.json)}`);

    const overLimitWh = await rawRequest(
      '/merchant/warehouses',
      {
        method: 'POST',
        body: JSON.stringify({
          code: `WH-OVR-${suffix}`,
          name: 'Over Limit Warehouse',
        }),
      },
      ownerToken,
    );
    assert(
      overLimitWh.status === 403 && String(overLimitWh.json?.message || overLimitWh.json?.responseMessage || '').includes('Warehouse limit reached'),
      `Expected 403 'Warehouse limit reached' error, got ${overLimitWh.status}: ${JSON.stringify(overLimitWh.json)}`,
    );
    console.log(`  PASS: Created ${remainingWhSlots} warehouse(s) up to cap (${whQuota.max}/${whQuota.max}), edited cleanly, and blocked excess with 403`);

    // 5. Create Store Locations (Branches) up to maxBranches (linked to newly created warehouse), verify Edit & quota block
    console.log('\n[5/5] Testing Store Location (Branch) creation within plan limit, Edit, and quota overflow block...');
    const remainingBranchSlots = Math.max(0, branchQuota.max - branchQuota.current);
    assert(remainingBranchSlots >= 1, `Expected at least 1 free branch slot on Urban Mart plan (${branchQuota.current}/${branchQuota.max})`);

    for (let i = 0; i < remainingBranchSlots; i++) {
      const code = `BR-TST-${suffix}-${i + 1}`;
      const brRes = await rawRequest(
        '/merchant/branches',
        {
          method: 'POST',
          body: JSON.stringify({
            code,
            name: `Test Store Branch ${suffix}-${i + 1}`,
            address: '55 High Level Road',
            phone: '0114455667',
            defaultWarehouseId: i === 0 ? createdWarehouseIds[0] : '',
            isMain: false,
          }),
        },
        ownerToken,
      );
      assert(brRes.ok, `Owner create branch slot ${i + 1} failed: ${JSON.stringify(brRes.json)}`);
      createdBranchIds.push(brRes.data.id);
    }

    const editBrRes = await rawRequest(
      `/merchant/branches/${createdBranchIds[0]}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          name: `Updated Store Branch ${suffix}`,
          defaultWarehouseId: '',
          isActive: true,
        }),
      },
      ownerToken,
    );
    assert(
      editBrRes.ok && editBrRes.data.name === `Updated Store Branch ${suffix}` && editBrRes.data.defaultWarehouseId === null,
      `Owner edit branch failed: ${JSON.stringify(editBrRes.json)}`,
    );

    const overLimitBr = await rawRequest(
      '/merchant/branches',
      {
        method: 'POST',
        body: JSON.stringify({
          code: `BR-OVR-${suffix}`,
          name: 'Over Limit Branch',
        }),
      },
      ownerToken,
    );
    assert(
      overLimitBr.status === 403 && String(overLimitBr.json?.message || overLimitBr.json?.responseMessage || '').includes('Branch limit reached'),
      `Expected 403 'Branch limit reached' error, got ${overLimitBr.status}: ${JSON.stringify(overLimitBr.json)}`,
    );

    // Verify quota shows 100% now
    const overviewFull = await rawRequest('/merchant/billing/overview', {}, ownerToken);
    assert(
      overviewFull.data.quotas.branches.current === branchQuota.max &&
        overviewFull.data.quotas.warehouses.current === whQuota.max,
      'Quotas did not reflect full usage before cleanup',
    );
    console.log(`  PASS: Created ${remainingBranchSlots} store branch(es) up to cap (${branchQuota.max}/${branchQuota.max}), edited cleanly, and blocked excess with 403`);

    console.log('\n' + '='.repeat(72));
    console.log('ALL STORE & WAREHOUSE LOCATION + QUOTA ASSERTIONS PASSED!');
    console.log('='.repeat(72));
  } finally {
    // Clean up temporary test branches, warehouses, audit logs, and owner access links so Urban Mart keeps its open demo quota
    if (createdBranchIds.length > 0) {
      await prisma.merchantUserBranchAccess.deleteMany({ where: { branchId: { in: createdBranchIds } } });
      await prisma.auditLog.deleteMany({ where: { entityType: 'Branch', entityId: { in: createdBranchIds } } });
      await prisma.branch.deleteMany({ where: { id: { in: createdBranchIds } } });
    }
    if (createdWarehouseIds.length > 0) {
      await prisma.merchantUserWarehouseAccess.deleteMany({ where: { warehouseId: { in: createdWarehouseIds } } });
      await prisma.auditLog.deleteMany({ where: { entityType: 'Warehouse', entityId: { in: createdWarehouseIds } } });
      await prisma.warehouse.deleteMany({ where: { id: { in: createdWarehouseIds } } });
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
