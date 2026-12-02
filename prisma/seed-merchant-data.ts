import {
  PrismaClient,
  MerchantUserRole,
  MovementType,
  AccountCategory,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

export async function seedMerchantData() {
  console.log('[Seed] Seeding rich catalog, inventory, and staff data for Urban Mart...');

  // 1. Locate Merchant
  const merchant = await prisma.merchant.findUniqueOrThrow({
    where: { code: 'MCH-TEST001' },
    include: {
      branches: true,
      warehouses: true,
      users: true,
    },
  });

  const branch = merchant.branches[0];
  const warehouse = merchant.warehouses[0];
  const owner = merchant.users.find((u) => u.isOwner) || merchant.users[0];

  console.log(`[Seed] Target Merchant: ${merchant.businessName} (${merchant.id})`);
  console.log(`[Seed] Branch: ${branch.name} (${branch.id})`);
  console.log(`[Seed] Warehouse: ${warehouse.name} (${warehouse.id})`);

  // 2. POS Terminal
  const terminal = await prisma.posTerminal.upsert({
    where: { id: randomUUID() }, // fallback
    create: {
      merchantId: merchant.id,
      branchId: branch.id,
      code: 'TERM-01',
      name: 'Counter 01 Main Register',
      hardwareIdentifier: 'HW-POS-COLOMBO-01',
      isActive: true,
    },
    update: {},
  });
  console.log(`[Seed] POS Terminal ready: ${terminal.name} (${terminal.code})`);

  // 3. Staff Users
  const cashierPassword = await bcrypt.hash('Cashier123!', 10);
  const managerPassword = await bcrypt.hash('Manager123!', 10);

  const cashier = await prisma.merchantUser.upsert({
    where: {
      merchantId_email: {
        merchantId: merchant.id,
        email: 'cashier1@urbanmart.com',
      },
    },
    update: { passwordHash: cashierPassword, isActive: true },
    create: {
      merchantId: merchant.id,
      email: 'cashier1@urbanmart.com',
      passwordHash: cashierPassword,
      firstName: 'Kamal',
      lastName: 'Bandara',
      role: MerchantUserRole.CASHIER,
      isOwner: false,
      isActive: true,
    },
  });

  const manager = await prisma.merchantUser.upsert({
    where: {
      merchantId_email: {
        merchantId: merchant.id,
        email: 'manager@urbanmart.com',
      },
    },
    update: { passwordHash: managerPassword, isActive: true },
    create: {
      merchantId: merchant.id,
      email: 'manager@urbanmart.com',
      passwordHash: managerPassword,
      firstName: 'Dilshan',
      lastName: 'Fernando',
      role: MerchantUserRole.BRANCH_MANAGER,
      isOwner: false,
      isActive: true,
    },
  });

  // Assign branch & warehouse access to staff
  for (const staff of [cashier, manager]) {
    await prisma.merchantUserBranchAccess.upsert({
      where: {
        merchantUserId_branchId: {
          merchantUserId: staff.id,
          branchId: branch.id,
        },
      },
      update: {},
      create: {
        merchantUserId: staff.id,
        branchId: branch.id,
      },
    });

    await prisma.merchantUserWarehouseAccess.upsert({
      where: {
        merchantUserId_warehouseId: {
          merchantUserId: staff.id,
          warehouseId: warehouse.id,
        },
      },
      update: {},
      create: {
        merchantUserId: staff.id,
        warehouseId: warehouse.id,
      },
    });
  }
  console.log('[Seed] Staff users provisioned: cashier1@urbanmart.com & manager@urbanmart.com');

  // 4. Categories
  const categoryDefs = [
    { code: 'CAT-BEV', name: 'Beverages & Dairy', description: 'Milk, soft drinks, tea, and juices' },
    { code: 'CAT-BAK', name: 'Bakery & Confectionery', description: 'Fresh bread, buns, and cakes' },
    { code: 'CAT-GROC', name: 'Fresh Produce & Grocery', description: 'Rice, sugar, fruits, and staples' },
    { code: 'CAT-SNCK', name: 'Snacks & Packaged Foods', description: 'Biscuits, chips, and snacks' },
    { code: 'CAT-CARE', name: 'Personal Care & Household', description: 'Soaps, shampoos, and cleaning supplies' },
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of categoryDefs) {
    const c = await prisma.category.upsert({
      where: {
        merchantId_code: {
          merchantId: merchant.id,
          code: cat.code,
        },
      },
      update: { name: cat.name, description: cat.description },
      create: {
        merchantId: merchant.id,
        code: cat.code,
        name: cat.name,
        description: cat.description,
        isActive: true,
      },
    });
    categoryMap.set(cat.code, c.id);
  }
  console.log(`[Seed] ${categoryMap.size} Product categories ready.`);

  // 5. Suppliers
  const supplierDefs = [
    { code: 'SUP-001', name: 'Ceylon Beverage Holdings PLC', email: 'orders@ceylonbev.lk', phone: '+94112987654' },
    { code: 'SUP-002', name: 'Prima Ceylon Bakery Supplies Ltd', email: 'sales@primaceylon.lk', phone: '+94112341234' },
    { code: 'SUP-003', name: 'Keells Food & Dairy Products Ltd', email: 'distribution@keellsfoods.lk', phone: '+94114567890' },
    { code: 'SUP-004', name: 'Dilmah Ceylon Tea Co.', email: 'trade@dilmahtea.com', phone: '+94112888999' },
  ];

  const supplierMap = new Map<string, string>();
  for (const sup of supplierDefs) {
    const s = await prisma.supplier.upsert({
      where: {
        merchantId_code: {
          merchantId: merchant.id,
          code: sup.code,
        },
      },
      update: { name: sup.name, email: sup.email, phone: sup.phone },
      create: {
        merchantId: merchant.id,
        code: sup.code,
        name: sup.name,
        email: sup.email,
        phone: sup.phone,
        city: 'Colombo',
      },
    });
    supplierMap.set(sup.code, s.id);
  }
  console.log(`[Seed] ${supplierMap.size} Suppliers ready.`);

  // 6. Products, Variants, Batches & Stock Balances
  const productDefs = [
    {
      code: 'PRD-MILK',
      name: 'Highland Fresh Milk 1L',
      categoryCode: 'CAT-BEV',
      supplierCode: 'SUP-003',
      unit: 'LTR',
      sku: 'SKU-MILK-1L',
      barcode: '479201900101',
      costPrice: 390.0,
      sellingPrice: 480.0,
      initialQty: 120,
      batchNumber: 'B-MILK-202611',
      expiryDays: 14,
    },
    {
      code: 'PRD-BREAD',
      name: 'Prima Sandwich Bread 450g',
      categoryCode: 'CAT-BAK',
      supplierCode: 'SUP-002',
      unit: 'PCS',
      sku: 'SKU-BREAD-450G',
      barcode: '479201900102',
      costPrice: 150.0,
      sellingPrice: 190.0,
      initialQty: 80,
      batchNumber: 'B-BREAD-202611',
      expiryDays: 5,
    },
    {
      code: 'PRD-TEA',
      name: 'Dilmah Premium Ceylon Tea 200g',
      categoryCode: 'CAT-BEV',
      supplierCode: 'SUP-004',
      unit: 'PACK',
      sku: 'SKU-TEA-200G',
      barcode: '479201900103',
      costPrice: 500.0,
      sellingPrice: 650.0,
      initialQty: 60,
      batchNumber: 'B-TEA-202610',
      expiryDays: 365,
    },
    {
      code: 'PRD-COKE',
      name: 'Coca-Cola Pet Bottle 1.5L',
      categoryCode: 'CAT-BEV',
      supplierCode: 'SUP-001',
      unit: 'PCS',
      sku: 'SKU-COKE-15L',
      barcode: '479201900104',
      costPrice: 330.0,
      sellingPrice: 420.0,
      initialQty: 100,
      batchNumber: 'B-COKE-202611',
      expiryDays: 180,
    },
    {
      code: 'PRD-BISCUIT',
      name: 'Munchee Super Cream Cracker 500g',
      categoryCode: 'CAT-SNCK',
      supplierCode: 'SUP-002',
      unit: 'PACK',
      sku: 'SKU-BISCUIT-SCC',
      barcode: '479201900105',
      costPrice: 290.0,
      sellingPrice: 380.0,
      initialQty: 90,
      batchNumber: 'B-CRACK-202610',
      expiryDays: 240,
    },
    {
      code: 'PRD-RICE',
      name: 'Keeri Samba Rice 5kg',
      categoryCode: 'CAT-GROC',
      supplierCode: 'SUP-003',
      unit: 'PACK',
      sku: 'SKU-RICE-5KG',
      barcode: '479201900106',
      costPrice: 1180.0,
      sellingPrice: 1450.0,
      initialQty: 50,
      batchNumber: 'B-RICE-202611',
      expiryDays: 180,
    },
    {
      code: 'PRD-APPLES',
      name: 'Fresh Royal Gala Apples (per kg)',
      categoryCode: 'CAT-GROC',
      supplierCode: 'SUP-003',
      unit: 'KG',
      sku: 'SKU-APPLE-KG',
      barcode: '479201900107',
      costPrice: 720.0,
      sellingPrice: 950.0,
      initialQty: 75,
      batchNumber: 'B-APPL-202611',
      expiryDays: 20,
    },
    {
      code: 'PRD-SOAP',
      name: 'Sunlight Lemon Fresh Soap 120g',
      categoryCode: 'CAT-CARE',
      supplierCode: 'SUP-001',
      unit: 'PCS',
      sku: 'SKU-SOAP-120G',
      barcode: '479201900108',
      costPrice: 120.0,
      sellingPrice: 160.0,
      initialQty: 150,
      batchNumber: 'B-SOAP-202611',
      expiryDays: 730,
    },
    {
      code: 'PRD-SHAMPOO',
      name: 'Dandex Anti-Dandruff Shampoo 175ml',
      categoryCode: 'CAT-CARE',
      supplierCode: 'SUP-001',
      unit: 'PCS',
      sku: 'SKU-SHAMP-175M',
      barcode: '479201900109',
      costPrice: 400.0,
      sellingPrice: 520.0,
      initialQty: 40,
      batchNumber: 'B-SHAM-202609',
      expiryDays: 540,
    },
    {
      code: 'PRD-SUGAR',
      name: 'Pure White Refined Sugar 1kg',
      categoryCode: 'CAT-GROC',
      supplierCode: 'SUP-002',
      unit: 'KG',
      sku: 'SKU-SUGAR-1KG',
      barcode: '479201900110',
      costPrice: 220.0,
      sellingPrice: 280.0,
      initialQty: 200,
      batchNumber: 'B-SUG-202611',
      expiryDays: 365,
    },
  ];

  for (const p of productDefs) {
    const categoryId = categoryMap.get(p.categoryCode);
    const supplierId = supplierMap.get(p.supplierCode);

    // 6.1 Create Product
    const product = await prisma.product.upsert({
      where: {
        merchantId_code: {
          merchantId: merchant.id,
          code: p.code,
        },
      },
      update: { name: p.name, categoryId, unit: p.unit },
      create: {
        merchantId: merchant.id,
        categoryId,
        code: p.code,
        name: p.name,
        unit: p.unit,
        hasVariants: false,
        isActive: true,
      },
    });

    // 6.2 Create Product Variant
    const variant = await prisma.productVariant.upsert({
      where: {
        merchantId_sku: {
          merchantId: merchant.id,
          sku: p.sku,
        },
      },
      update: {
        variantName: p.name,
        barcode: p.barcode,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
      },
      create: {
        merchantId: merchant.id,
        productId: product.id,
        sku: p.sku,
        barcode: p.barcode,
        variantName: p.name,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        reorderPoint: 15,
        isActive: true,
      },
    });

    // 6.3 Create Stock Balance in warehouse
    const stockBalance = await prisma.stockBalance.upsert({
      where: {
        merchantId_warehouseId_variantId: {
          merchantId: merchant.id,
          warehouseId: warehouse.id,
          variantId: variant.id,
        },
      },
      update: {
        quantityOnHand: p.initialQty,
        quantityAvailable: p.initialQty,
      },
      create: {
        merchantId: merchant.id,
        warehouseId: warehouse.id,
        variantId: variant.id,
        quantityOnHand: p.initialQty,
        quantityAvailable: p.initialQty,
        quantityAllocated: 0,
      },
    });

    // 6.4 Create Product Batch
    const expiryDate = new Date(Date.now() + p.expiryDays * 24 * 3600 * 1000);
    await prisma.productBatch.upsert({
      where: {
        merchantId_warehouseId_variantId_batchNumber: {
          merchantId: merchant.id,
          warehouseId: warehouse.id,
          variantId: variant.id,
          batchNumber: p.batchNumber,
        },
      },
      update: {
        quantityOnHand: p.initialQty,
        quantityReceived: p.initialQty,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        expiryDate,
      },
      create: {
        merchantId: merchant.id,
        warehouseId: warehouse.id,
        variantId: variant.id,
        batchNumber: p.batchNumber,
        costPrice: p.costPrice,
        sellingPrice: p.sellingPrice,
        quantityReceived: p.initialQty,
        quantityOnHand: p.initialQty,
        quantitySold: 0,
        expiryDate,
        supplierId,
      },
    });

    // 6.5 Record Immutable Inventory Ledger Movement
    await prisma.inventoryMovement.create({
      data: {
        merchantId: merchant.id,
        warehouseId: warehouse.id,
        variantId: variant.id,
        movementType: MovementType.PURCHASE_RECEIPT,
        quantity: p.initialQty,
        unitCost: p.costPrice,
        runningBalance: stockBalance.quantityOnHand,
        referenceType: 'OPENING_STOCK',
        referenceId: randomUUID(),
        batchNumber: p.batchNumber,
        notes: `Opening inventory stocktake for ${p.name}`,
        createdById: owner.id,
      },
    });
  }
  console.log(`[Seed] 10 Products, variants, batches and stock balances populated in ${warehouse.name}.`);

  // 7. Customers
  const customerDefs = [
    { code: 'CUST-001', name: 'Nimal Perera', phone: '+94771112233', email: 'nimal@gmail.com', points: 120 },
    { code: 'CUST-002', name: 'Kasun Silva', phone: '+94714445566', email: 'kasun.silva@yahoo.com', points: 45 },
    { code: 'CUST-003', name: 'Anura Fernando', phone: '+94768889900', email: 'anura.f@outlook.com', points: 0 },
  ];

  for (const c of customerDefs) {
    await prisma.customer.upsert({
      where: {
        merchantId_code: {
          merchantId: merchant.id,
          code: c.code,
        },
      },
      update: { name: c.name, phone: c.phone, email: c.email, loyaltyPoints: c.points },
      create: {
        merchantId: merchant.id,
        code: c.code,
        name: c.name,
        phone: c.phone,
        email: c.email,
        loyaltyPoints: c.points,
        creditLimit: 50000.0,
      },
    });
  }
  console.log('[Seed] 3 Retail customers seeded with loyalty accounts.');

  // 8. Chart of Accounts
  const accountDefs = [
    { code: '1010', name: 'Cash on Hand (Registers)', category: AccountCategory.ASSET },
    { code: '1020', name: 'Commercial Bank Operating Account', category: AccountCategory.ASSET },
    { code: '1200', name: 'Merchandise Inventory Asset', category: AccountCategory.ASSET },
    { code: '2010', name: 'Trade Accounts Payable', category: AccountCategory.LIABILITY },
    { code: '2050', name: 'Sales VAT / Taxes Payable', category: AccountCategory.LIABILITY },
    { code: '3010', name: 'Retained Earnings', category: AccountCategory.EQUITY },
    { code: '4010', name: 'Retail Sales Revenue', category: AccountCategory.REVENUE },
    { code: '5010', name: 'Cost of Goods Sold (COGS)', category: AccountCategory.EXPENSE },
  ];

  for (const acc of accountDefs) {
    await prisma.chartOfAccounts.upsert({
      where: {
        merchantId_accountCode: {
          merchantId: merchant.id,
          accountCode: acc.code,
        },
      },
      update: { accountName: acc.name, category: acc.category },
      create: {
        merchantId: merchant.id,
        accountCode: acc.code,
        accountName: acc.name,
        category: acc.category,
        isSystemAccount: true,
      },
    });
  }
  console.log('[Seed] Chart of Accounts ledger populated.');

  console.log('[Seed] All rich merchant test data seeded successfully!');
}

if (require.main === module) {
  seedMerchantData()
    .catch((err) => {
      console.error(err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
