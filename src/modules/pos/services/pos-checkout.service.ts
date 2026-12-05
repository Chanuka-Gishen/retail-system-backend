import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../../database/database.service';
import {
  CreateCheckoutDto,
  CreateSalesInvoiceDto,
  ListSalesQueryDto,
  RecordInvoicePaymentDto,
} from '../dto/checkout.dto';
import {
  SaleStatus,
  QuotationStatus,
  CreditNoteStatus,
  MovementType,
  TenderType,
  CashSessionStatus,
  Prisma,
} from '@prisma/client';
import { generateSequentialCode } from '../../../common/utils/sequence';

@Injectable()
export class PosCheckoutService {
  constructor(private db: DatabaseService) {}

  async createSalesInvoice(
    merchantId: string,
    dto: CreateSalesInvoiceDto,
    cashierId: string,
  ) {
    return this.checkout(
      merchantId,
      {
        branchId: dto.branchId,
        warehouseId: dto.warehouseId,
        customerId: dto.customerId,
        invoiceNumber: dto.invoiceNumber,
        quotationId: dto.quotationId,
        cartDiscountAmount: dto.cartDiscountAmount ?? 0,
        dueDate: dto.dueDate,
        notes: dto.notes,
        items: dto.items,
        payments: dto.payments ?? [],
      },
      cashierId,
      {
        allowPartialPayment: true,
        sourceChannel: 'INVOICE',
      },
    );
  }

  async checkout(
    merchantId: string,
    dto: CreateCheckoutDto,
    cashierId: string,
    options?: {
      allowPartialPayment?: boolean;
      sourceChannel?: string;
    },
  ) {
    const allowPartialPayment = Boolean(options?.allowPartialPayment);
    const sourceChannel = options?.sourceChannel || 'POS';
    // 1. Idempotency Check (clientOperationId)
    if (dto.clientOperationId) {
      const existingSale = await this.db.sale.findUnique({
        where: {
          merchantId_clientOperationId: {
            merchantId,
            clientOperationId: dto.clientOperationId,
          },
        },
        include: {
          items: {
            include: {
              variant: {
                select: { id: true, sku: true, variantName: true, product: { select: { name: true } } },
              },
            },
          },
          payments: true,
          customer: { select: { id: true, name: true, phone: true } },
          cashier: { select: { id: true, firstName: true, lastName: true } },
          branch: { select: { id: true, code: true, name: true } },
        },
      });

      if (existingSale) {
        return existingSale;
      }
    }

    // 2. Validate Branch
    let branch =
      dto.branchId && dto.branchId !== '00000000-0000-0000-0000-000000000000'
        ? await this.db.branch.findFirst({
            where: { id: dto.branchId, merchantId, isActive: true },
          })
        : null;

    if (!branch) {
      // Fallback to merchant's main branch or first active branch
      branch = await this.db.branch.findFirst({
        where: { merchantId, isActive: true },
        orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }],
      });
    }

    if (!branch) {
      throw new NotFoundException(`No active branch found for merchant ${merchantId}.`);
    }

    // 3. Resolve Warehouse
    let warehouseId = dto.warehouseId || branch.defaultWarehouseId;
    if (!warehouseId) {
      const mainWh = await this.db.warehouse.findFirst({
        where: { merchantId, isMain: true, isActive: true },
      });
      if (mainWh) warehouseId = mainWh.id;
    }

    let warehouse = warehouseId
      ? await this.db.warehouse.findFirst({
          where: { id: warehouseId, merchantId, isActive: true },
        })
      : null;

    if (!warehouse) {
      warehouse = await this.db.warehouse.findFirst({
        where: { merchantId, isActive: true },
        orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }],
      });
      if (warehouse) warehouseId = warehouse.id;
    }

    if (!warehouse || !warehouseId) {
      throw new NotFoundException(`No active warehouse found for merchant ${merchantId}.`);
    }

    // 4. Resolve Cash Drawer Session (only for POS channel; Back-office invoices don't require cash sessions)
    let cashSessionId = dto.cashSessionId;
    if (sourceChannel === 'POS') {
      if (!cashSessionId) {
        // Auto-detect open session for terminal or cashier
        const activeSession = await this.db.cashSession.findFirst({
          where: {
            merchantId,
            branchId: branch.id,
            status: CashSessionStatus.OPEN,
            ...(dto.posTerminalId
              ? { posTerminalId: dto.posTerminalId }
              : { openedById: cashierId }),
          },
        });
        if (activeSession) {
          cashSessionId = activeSession.id;
        }
      } else {
        const session = await this.db.cashSession.findFirst({
          where: { id: cashSessionId, merchantId },
        });
        if (!session) {
          if (!dto.isOfflineSync) {
            throw new BadRequestException(`Specified cash session ${cashSessionId} not found.`);
          }
          cashSessionId = undefined;
        } else if (session.status !== CashSessionStatus.OPEN && !dto.isOfflineSync) {
          throw new BadRequestException(`Specified cash session ${cashSessionId} is not in OPEN status.`);
        }
      }
    } else {
      cashSessionId = undefined;
    }

    // 5. Load and Validate Catalog Variants with Batches
    const variantIds = dto.items.map((i) => i.variantId);
    const variants = await this.db.productVariant.findMany({
      where: { id: { in: variantIds }, merchantId },
      include: {
        product: {
          include: { taxProfile: true },
        },
        batches: {
          where: {
            warehouseId,
            isActive: true,
            quantityOnHand: { gt: 0 },
          },
          orderBy: [
            { expiryDate: 'asc' },
            { receivedDate: 'asc' },
          ],
        },
      },
    });

    if (variants.length !== variantIds.length) {
      throw new BadRequestException('One or more product variants were not found in catalog.');
    }

    const variantMap = new Map(variants.map((v) => [v.id, v]));
    const now = new Date();

    // 6. Pricing, Discounts & Tax Calculations (supporting Batch Prices, FEFO/FIFO, and Expiry Check)
    let subtotal = 0;
    let itemDiscountsTotal = 0;
    let totalTax = 0;
    let totalBeforeCartDiscount = 0;

    const computedItems: Array<{
      variantId: string;
      quantity: number;
      unitPrice: number;
      unitCost: number;
      discountAmount: number;
      taxAmount: number;
      lineTotal: number;
      batchId?: string;
      batchNumber?: string;
      imeiNumber?: string;
      serialNumber?: string;
      expiryDate?: Date | null;
      batchesToDeduct: Array<{ id: string; quantity: number }>;
    }> = [];

    for (const item of dto.items) {
      const variant = variantMap.get(item.variantId)!;
      const quantity = Number(item.quantity);
      let unitPrice = item.unitPrice !== undefined ? Number(item.unitPrice) : 0;
      let unitCost = Number(variant.costPrice);
      let selectedBatchId: string | undefined = item.batchId;
      let selectedBatchNumber: string | undefined = undefined;
      let selectedExpiryDate: Date | null | undefined = undefined;
      const batchesToDeduct: Array<{ id: string; quantity: number }> = [];

      // Check variant batches for this warehouse
      const availableBatches = variant.batches || [];
      const nonExpiredBatches = availableBatches.filter(
        (b) => !b.expiryDate || new Date(b.expiryDate) >= now,
      );

      if (selectedBatchId) {
        // Specific batch requested by cashier
        const explicitBatch = availableBatches.find((b) => b.id === selectedBatchId) ||
          await this.db.productBatch.findFirst({
            where: { id: selectedBatchId, merchantId, warehouseId },
          });

        if (!explicitBatch) {
          throw new BadRequestException(`Specified batch ${selectedBatchId} not found in this warehouse.`);
        }

        // Validate expiry
        if (explicitBatch.expiryDate && new Date(explicitBatch.expiryDate) < now) {
          throw new BadRequestException(
            `Batch "${explicitBatch.batchNumber}" for "${variant.sku}" expired on ${explicitBatch.expiryDate.toISOString().slice(0, 10)}. Expired items cannot be sold.`,
          );
        }

        selectedBatchNumber = explicitBatch.batchNumber;
        selectedExpiryDate = explicitBatch.expiryDate;
        if (item.unitPrice === undefined) {
          unitPrice = Number(explicitBatch.sellingPrice);
        }
        unitCost = Number(explicitBatch.costPrice);

        if (Number(explicitBatch.quantityOnHand) < quantity) {
          throw new BadRequestException(
            `Insufficient stock in batch "${explicitBatch.batchNumber}". Available: ${explicitBatch.quantityOnHand}, requested: ${quantity}.`,
          );
        }
        batchesToDeduct.push({ id: explicitBatch.id, quantity });
      } else if (availableBatches.length > 0) {
        // FEFO / FIFO Auto-allocation
        if (nonExpiredBatches.length === 0) {
          throw new BadRequestException(
            `All available stock for variant "${variant.sku}" has expired. Expired items cannot be sold.`,
          );
        }

        const primaryBatch = nonExpiredBatches[0]!;
        selectedBatchId = primaryBatch.id;
        selectedBatchNumber = primaryBatch.batchNumber;
        selectedExpiryDate = primaryBatch.expiryDate;

        if (item.unitPrice === undefined) {
          unitPrice = Number(primaryBatch.sellingPrice);
        }
        unitCost = Number(primaryBatch.costPrice);

        // Allocate across non-expired batches in FEFO order
        let remainingNeeded = quantity;
        for (const b of nonExpiredBatches) {
          if (remainingNeeded <= 0) break;
          const bOnHand = Number(b.quantityOnHand);
          if (bOnHand <= 0) continue;
          const alloc = Math.min(remainingNeeded, bOnHand);
          batchesToDeduct.push({ id: b.id, quantity: alloc });
          remainingNeeded = Math.round((remainingNeeded - alloc) * 1000) / 1000;
        }

        if (remainingNeeded > 0) {
          throw new BadRequestException(
            `Insufficient non-expired batch stock in warehouse "${warehouse.name}" for "${variant.sku}". Requested: ${quantity}, short by: ${remainingNeeded}.`,
          );
        }
      } else {
        // Unbatched stock fallback
        if (item.unitPrice === undefined) {
          unitPrice = Number(variant.sellingPrice);
        }
      }

      // Verify minimum selling price guard
      if (variant.minSellingPrice && unitPrice < Number(variant.minSellingPrice)) {
        throw new BadRequestException(
          `Unit price (${unitPrice}) for variant "${variant.sku}" cannot be below minimum selling price (${variant.minSellingPrice}).`,
        );
      }

      // Discount Calculation (auto-apply variant discount if item discount not explicitly set)
      let discountAmount = Number(item.discountAmount ?? 0);
      if (discountAmount <= 0) {
        if (Number(variant.discountPercentage) > 0) {
          discountAmount = Math.round(unitPrice * quantity * (Number(variant.discountPercentage) / 100) * 100) / 100;
        } else if (Number(variant.discountAmount) > 0) {
          discountAmount = Math.min(unitPrice * quantity, Math.round(Number(variant.discountAmount) * quantity * 100) / 100);
        }
      }

      const netLine = Math.max(0, unitPrice * quantity - discountAmount);
      let lineTax = 0;
      let lineTotal = netLine;

      const taxProfile = variant.product?.taxProfile;
      if (taxProfile && taxProfile.isActive) {
        const rate = Number(taxProfile.ratePercentage);
        if (taxProfile.isInclusive) {
          lineTax = netLine - netLine / (1 + rate / 100);
          lineTotal = netLine;
        } else {
          lineTax = netLine * (rate / 100);
          lineTotal = netLine + lineTax;
        }
      }

      lineTax = Math.round(lineTax * 100) / 100;
      lineTotal = Math.round(lineTotal * 100) / 100;

      subtotal += unitPrice * quantity;
      itemDiscountsTotal += discountAmount;
      totalTax += lineTax;
      totalBeforeCartDiscount += lineTotal;

      computedItems.push({
        variantId: item.variantId,
        quantity,
        unitPrice,
        unitCost,
        discountAmount,
        taxAmount: lineTax,
        lineTotal,
        batchId: selectedBatchId,
        batchNumber: selectedBatchNumber,
        imeiNumber: item.imeiNumber?.trim() || variant.imeiNumber || undefined,
        serialNumber: item.serialNumber?.trim() || variant.serialNumber || undefined,
        expiryDate: selectedExpiryDate,
        batchesToDeduct,
      });
    }

    const cartDiscount = Number(dto.cartDiscountAmount ?? 0);
    const discountAmount = Math.round((itemDiscountsTotal + cartDiscount) * 100) / 100;
    const totalAmount = Math.max(0, Math.round((totalBeforeCartDiscount - cartDiscount) * 100) / 100);
    subtotal = Math.round(subtotal * 100) / 100;
    totalTax = Math.round(totalTax * 100) / 100;

    // 7. Validate Payments & Calculate Change / Partial Invoice Balance Due
    const inputPayments = dto.payments || [];
    let totalPaid = 0;
    let hasCashPayment = false;
    for (const p of inputPayments) {
      totalPaid += Number(p.amount);
      if (p.tenderType === TenderType.CASH) {
        hasCashPayment = true;
      }
    }
    totalPaid = Math.round(totalPaid * 100) / 100;

    if (!allowPartialPayment && totalPaid < totalAmount) {
      throw new BadRequestException(
        `Insufficient payment tendered. Total due: LKR ${totalAmount.toFixed(2)}, total paid: LKR ${totalPaid.toFixed(2)}.`,
      );
    }

    const isPartiallyPaidInvoice = allowPartialPayment && totalPaid + 0.005 < totalAmount;
    const unpaidInvoiceBalance = isPartiallyPaidInvoice
      ? Math.max(0, Math.round((totalAmount - totalPaid) * 100) / 100)
      : 0;
    const saleStatus: SaleStatus = isPartiallyPaidInvoice
      ? SaleStatus.PARTIALLY_PAID
      : SaleStatus.COMPLETED;

    const changeGiven =
      !isPartiallyPaidInvoice && totalPaid > totalAmount && hasCashPayment
        ? Math.round((totalPaid - totalAmount) * 100) / 100
        : 0;
    const paidAmount = totalPaid;

    // 7.5 Load Merchant Settings & Validate Customer Credit Limit + Loyalty Redemption
    const merchantConfig = await this.db.merchant.findUnique({
      where: { id: merchantId },
      select: { loyaltyPointValue: true, loyaltyEarnAmount: true },
    });
    const loyaltyPointValue = Math.max(0.01, Number(merchantConfig?.loyaltyPointValue ?? 1));
    const loyaltyEarnAmount = Math.max(1, Number(merchantConfig?.loyaltyEarnAmount ?? 100));

    const creditAmountRequested = inputPayments
      .filter((p) => p.tenderType === TenderType.CREDIT)
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const loyaltyAmountRequested = inputPayments
      .filter((p) => p.tenderType === TenderType.LOYALTY_POINTS)
      .reduce((sum, p) => sum + Number(p.amount), 0);

    const totalCreditExposure = Math.round((creditAmountRequested + unpaidInvoiceBalance) * 100) / 100;

    if ((creditAmountRequested > 0 || loyaltyAmountRequested > 0 || unpaidInvoiceBalance > 0) && !dto.customerId) {
      throw new BadRequestException(
        unpaidInvoiceBalance > 0
          ? 'A registered customer must be attached to issue a partially paid or unpaid sales invoice.'
          : 'A registered customer must be attached to use Customer Credit or Loyalty Points.',
      );
    }

    let loyaltyPointsToDeduct = 0;
    if (dto.customerId && (totalCreditExposure > 0 || loyaltyAmountRequested > 0)) {
      const cust = await this.db.customer.findFirst({
        where: { id: dto.customerId, merchantId },
      });
      if (!cust) {
        throw new NotFoundException(`Customer ${dto.customerId} not found.`);
      }

      if (totalCreditExposure > 0) {
        const creditLimit = Number(cust.creditLimit || 0);
        const currentBalance = Number(cust.outstandingBalance || 0);
        if (creditLimit <= 0) {
          throw new BadRequestException(
            `Customer "${cust.name}" has no approved credit limit (LKR 0.00). Credit or partial balance invoices require an approved credit limit.`,
          );
        }
        if (currentBalance + totalCreditExposure > creditLimit + 0.001) {
          const availableCredit = Math.max(0, creditLimit - currentBalance);
          throw new BadRequestException(
            `Customer credit limit exceeded for "${cust.name}"! Requested balance: LKR ${totalCreditExposure.toFixed(2)}, available credit: LKR ${availableCredit.toFixed(2)} (Limit: LKR ${creditLimit.toFixed(2)}, Balance: LKR ${currentBalance.toFixed(2)}).`,
          );
        }
      }

      if (loyaltyAmountRequested > 0) {
        loyaltyPointsToDeduct = Math.ceil(loyaltyAmountRequested / loyaltyPointValue);
        if (cust.loyaltyPoints < loyaltyPointsToDeduct) {
          throw new BadRequestException(
            `Insufficient loyalty points for "${cust.name}". Available: ${cust.loyaltyPoints} pts, required: ${loyaltyPointsToDeduct} pts (1 pt = LKR ${loyaltyPointValue.toFixed(2)}).`,
          );
        }
      }
    }

    // 8. Generate Ordered Sequential Invoice Number (unless custom invoiceNumber explicitly provided)
    let invoiceNumber = dto.invoiceNumber?.trim()?.toUpperCase();
    if (!invoiceNumber) {
      const salesCount = await this.db.sale.count({ where: { merchantId, branchId: branch.id } });
      invoiceNumber = await generateSequentialCode(
        `INV-${branch.code}`,
        salesCount,
        async (candidate) => {
          const match = await this.db.sale.findUnique({
            where: { merchantId_invoiceNumber: { merchantId, invoiceNumber: candidate } },
            select: { id: true },
          });
          return Boolean(match);
        },
        5,
      );
    }

    // 9. Execute Atomic Sale & Stock Deduction Transaction
    const saleId = randomUUID();

    return this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      // 9.1 Verify and deduct inventory for each item
      for (const item of computedItems) {
        const variant = variantMap.get(item.variantId)!;

        // Deduct from batches atomically (guarding against negative batch stock)
        for (const bDeduct of item.batchesToDeduct) {
          const batchUpdated = await tx.productBatch.updateMany({
            where: {
              id: bDeduct.id,
              quantityOnHand: { gte: bDeduct.quantity },
            },
            data: {
              quantityOnHand: { decrement: bDeduct.quantity },
              quantitySold: { increment: bDeduct.quantity },
            },
          });
          if (batchUpdated.count === 0) {
            throw new BadRequestException(
              `Insufficient batch stock in warehouse "${warehouse.name}" for "${variant.sku}".`,
            );
          }
        }

        const balance = await tx.stockBalance.findUnique({
          where: {
            merchantId_warehouseId_variantId: {
              merchantId,
              warehouseId,
              variantId: item.variantId,
            },
          },
        });

        const currentOnHand = balance ? Number(balance.quantityOnHand) : 0;
        const currentAllocated = balance ? Number(balance.quantityAllocated) : 0;
        const currentAvailable = balance
          ? Number(balance.quantityAvailable)
          : 0;

        if (
          !balance ||
          currentOnHand < item.quantity ||
          currentAvailable < item.quantity
        ) {
          throw new BadRequestException(
            `Insufficient stock in warehouse "${warehouse.name}" for "${variant.sku}". Available: ${Math.max(0, Math.min(currentOnHand, currentAvailable))}, requested: ${item.quantity}.`,
          );
        }

        const newOnHand = currentOnHand - item.quantity;
        const newAvailable = Math.max(0, newOnHand - currentAllocated);

        // Atomic conditional update to prevent concurrent overselling below 0
        const balanceUpdated = await tx.stockBalance.updateMany({
          where: {
            id: balance.id,
            quantityOnHand: { gte: item.quantity },
            quantityAvailable: { gte: item.quantity },
          },
          data: {
            quantityOnHand: { decrement: item.quantity },
            quantityAvailable: newAvailable,
          },
        });

        if (balanceUpdated.count === 0) {
          throw new BadRequestException(
            `Insufficient stock in warehouse "${warehouse.name}" for "${variant.sku}".`,
          );
        }

        // Append Strictly Immutable InventoryMovement Ledger
        await tx.inventoryMovement.create({
          data: {
            merchantId,
            warehouseId,
            variantId: item.variantId,
            movementType: MovementType.SALE_DEDUCTION,
            quantity: -item.quantity,
            unitCost: item.unitCost,
            runningBalance: newOnHand,
            batchNumber: item.batchNumber,
            referenceType: 'SALE',
            referenceId: saleId, // Reference sale UUID
            notes: dto.isOfflineSync
              ? `POS Offline Sale Sync: ${invoiceNumber}${item.batchNumber ? ' [Batch ' + item.batchNumber + ']' : ''}`
              : `POS Sale: ${invoiceNumber}${item.batchNumber ? ' [Batch ' + item.batchNumber + ']' : ''}`,
            createdById: cashierId,
          },
        });
      }

      // 9.2 Create Sale Record
      const sale = await tx.sale.create({
        data: {
          id: saleId,
          merchantId,
          branchId: branch.id,
          warehouseId,
          posTerminalId: dto.posTerminalId,
          cashSessionId,
          customerId: dto.customerId,
          cashierId,
          invoiceNumber,
          clientOperationId: dto.clientOperationId?.trim(),
          quotationId: dto.quotationId || null,
          subtotal,
          taxAmount: totalTax,
          discountAmount,
          totalAmount,
          paidAmount,
          changeGiven,
          status: saleStatus,
          sourceChannel,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          notes: dto.notes?.trim() || null,
          isOfflineSync: dto.isOfflineSync ?? false,
          syncedAt: dto.isOfflineSync ? new Date() : null,
          createdAt: dto.completedAt ? new Date(dto.completedAt) : new Date(),
          items: {
            create: computedItems.map((ci) => ({
              merchantId,
              variantId: ci.variantId,
              quantity: ci.quantity,
              unitCost: ci.unitCost,
              unitPrice: ci.unitPrice,
              discountAmount: ci.discountAmount,
              taxAmount: ci.taxAmount,
              lineTotal: ci.lineTotal,
              batchId: ci.batchId,
              batchNumber: ci.batchNumber,
              imeiNumber: ci.imeiNumber,
              serialNumber: ci.serialNumber,
              expiryDate: ci.expiryDate,
            })),
          },
          payments: {
            create: inputPayments.map((p) => ({
              merchantId,
              tenderType: p.tenderType,
              amount: p.amount,
              referenceNumber: p.referenceNumber?.trim(),
            })),
          },
        },
        include: {
          branch: { select: { id: true, code: true, name: true, address: true, phone: true } },
          warehouse: { select: { id: true, code: true, name: true } },
          posTerminal: { select: { id: true, code: true, name: true } },
          cashSession: { select: { id: true, status: true, openingFloat: true } },
          customer: { select: { id: true, code: true, name: true, phone: true, loyaltyPoints: true } },
          cashier: { select: { id: true, firstName: true, lastName: true } },
          items: {
            include: {
              variant: {
                select: {
                  id: true,
                  sku: true,
                  barcode: true,
                  imeiNumber: true,
                  serialNumber: true,
                  variantName: true,
                  product: { select: { id: true, name: true, unit: true } },
                },
              },
            },
          },
          payments: true,
        },
      });

      // 9.2b Update Source Quotation conversion progress if converted from quotation
      if (dto.quotationId) {
        const quotation = await tx.quotation.findFirst({
          where: { id: dto.quotationId, merchantId },
          include: { items: true },
        });
        if (quotation && quotation.status !== QuotationStatus.CANCELLED) {
          for (const soldItem of dto.items) {
            const matchQItem = soldItem.quotationItemId
              ? quotation.items.find((qi) => qi.id === soldItem.quotationItemId)
              : quotation.items.find(
                  (qi) =>
                    qi.variantId === soldItem.variantId &&
                    Number(qi.convertedQuantity) < Number(qi.quantity),
                );
            if (matchQItem) {
              const nextConv = Math.min(
                Number(matchQItem.quantity),
                Math.round((Number(matchQItem.convertedQuantity) + Number(soldItem.quantity)) * 1000) / 1000,
              );
              await tx.quotationItem.update({
                where: { id: matchQItem.id },
                data: { convertedQuantity: nextConv },
              });
              matchQItem.convertedQuantity = new Prisma.Decimal(nextConv);
            }
          }

          const allConverted = quotation.items.every(
            (qi) => Number(qi.convertedQuantity) >= Number(qi.quantity) - 0.0005,
          );
          await tx.quotation.update({
            where: { id: quotation.id },
            data: {
              status: allConverted
                ? QuotationStatus.CONVERTED
                : QuotationStatus.PARTIALLY_CONVERTED,
              convertedSaleId: sale.id,
              convertedAt: new Date(),
            },
          });
        }
      }

      // 9.3 Update Customer Credit Balance & Loyalty Points if customer attached
      if (dto.customerId) {
        const earnedPoints = Math.floor(Math.min(totalPaid, totalAmount) / loyaltyEarnAmount);
        const netPointsDelta = earnedPoints - loyaltyPointsToDeduct;

        if (totalCreditExposure > 0 || netPointsDelta !== 0) {
          await tx.customer.update({
            where: { id: dto.customerId },
            data: {
              ...(totalCreditExposure > 0
                ? { outstandingBalance: { increment: totalCreditExposure } }
                : {}),
              ...(netPointsDelta > 0
                ? { loyaltyPoints: { increment: netPointsDelta } }
                : netPointsDelta < 0
                ? { loyaltyPoints: { decrement: Math.abs(netPointsDelta) } }
                : {}),
            },
          });
        }
      }

      // 9.4 Process Store Credit / Exchange Voucher Redemption
      for (const p of inputPayments) {
        if (p.tenderType === TenderType.STORE_CREDIT && p.referenceNumber) {
          const voucherCode = p.referenceNumber.trim().toUpperCase();
          const voucher = await tx.customerReturn.findFirst({
            where: {
              merchantId,
              voucherCode,
            },
          });

          if (voucher) {
            const currentBal = Number(voucher.voucherBalance || 0);
            const appliedAmt = Math.min(Number(p.amount), currentBal);
            const newBal = Math.max(0, currentBal - appliedAmt);
            const isFullyRedeemed = newBal <= 0.001;

            await tx.customerReturn.update({
              where: { id: voucher.id },
              data: {
                voucherBalance: newBal,
                isVoucherRedeemed: isFullyRedeemed,
                voucherRedeemedAt: new Date(),
                voucherRedeemedSaleId: sale.id,
              },
            });
          } else {
            const cn = await tx.customerCreditNote.findFirst({
              where: {
                merchantId,
                creditNoteNumber: voucherCode,
              },
            });
            if (cn && cn.status !== CreditNoteStatus.VOIDED && Number(cn.remainingAmount) > 0) {
              const currentRemaining = Number(cn.remainingAmount);
              const appliedAmt = Math.min(Number(p.amount), currentRemaining);
              const nextApplied = Math.round((Number(cn.appliedAmount) + appliedAmt) * 100) / 100;
              const nextRemaining = Math.max(0, Math.round((Number(cn.totalAmount) - nextApplied) * 100) / 100);
              await tx.customerCreditNote.update({
                where: { id: cn.id },
                data: {
                  appliedAmount: nextApplied,
                  remainingAmount: nextRemaining,
                  status: nextRemaining <= 0.005 ? CreditNoteStatus.APPLIED : CreditNoteStatus.PARTIALLY_APPLIED,
                },
              });
            }
          }
        }
      }

      return sale;
    });
  }

  async recordInvoicePayment(
    merchantId: string,
    saleId: string,
    dto: RecordInvoicePaymentDto,
    actorId: string,
  ) {
    const sale = await this.db.sale.findFirst({
      where: { id: saleId, merchantId },
      include: { customer: true, payments: true },
    });
    if (!sale) {
      throw new NotFoundException(`Sales invoice ${saleId} not found.`);
    }
    if (sale.sourceChannel === 'POS') {
      throw new BadRequestException(
        'Partial installment payments are only supported on Back-Office Sales Invoices, not POS Terminal bills.',
      );
    }
    if (
      sale.status !== SaleStatus.PARTIALLY_PAID &&
      Number(sale.paidAmount) >= Number(sale.totalAmount) - 0.005
    ) {
      throw new BadRequestException(
        `Invoice ${sale.invoiceNumber} is already ${sale.status} and has no remaining balance.`,
      );
    }

    const totalAmount = Number(sale.totalAmount);
    const currentPaid = Number(sale.paidAmount);
    const remainingDue = Math.max(0, Math.round((totalAmount - currentPaid) * 100) / 100);
    if (remainingDue <= 0.005) {
      throw new BadRequestException(`Invoice ${sale.invoiceNumber} is already paid in full.`);
    }

    const paymentsInput = dto.payments || [];
    if (paymentsInput.length === 0 && !dto.creditNoteId) {
      throw new BadRequestException('Please specify at least one payment method or a Credit Note to apply.');
    }

    return this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      let totalSettledThisTx = 0;
      let cashChangeGiven = 0;

      // 1. Optional Credit Note settlement
      if (dto.creditNoteId) {
        const cn = await tx.customerCreditNote.findFirst({
          where: { id: dto.creditNoteId, merchantId },
        });
        if (!cn) {
          throw new NotFoundException(`Credit Note ${dto.creditNoteId} not found.`);
        }
        if (cn.status === CreditNoteStatus.VOIDED || cn.status === CreditNoteStatus.APPLIED || Number(cn.remainingAmount) <= 0.005) {
          throw new BadRequestException(`Credit Note ${cn.creditNoteNumber} has no remaining usable balance.`);
        }
        if (sale.customerId && cn.customerId && cn.customerId !== sale.customerId) {
          throw new BadRequestException(`Credit Note ${cn.creditNoteNumber} belongs to a different customer.`);
        }

        const cnAvail = Number(cn.remainingAmount);
        const requestedCnAmt = dto.creditNoteAmount ? Math.min(Number(dto.creditNoteAmount), cnAvail) : cnAvail;
        const applyCnAmt = Math.min(requestedCnAmt, Math.max(0, remainingDue - totalSettledThisTx));
        if (applyCnAmt <= 0.005) {
          throw new BadRequestException('Credit note amount must be greater than zero.');
        }

        const nextApplied = Math.round((Number(cn.appliedAmount) + applyCnAmt) * 100) / 100;
        const nextRemaining = Math.max(0, Math.round((Number(cn.totalAmount) - nextApplied) * 100) / 100);

        await tx.customerCreditNote.update({
          where: { id: cn.id },
          data: {
            appliedAmount: nextApplied,
            remainingAmount: nextRemaining,
            status: nextRemaining <= 0.005 ? CreditNoteStatus.APPLIED : CreditNoteStatus.PARTIALLY_APPLIED,
          },
        });

        await tx.salePayment.create({
          data: {
            saleId: sale.id,
            merchantId,
            tenderType: TenderType.STORE_CREDIT,
            amount: applyCnAmt,
            referenceNumber: cn.creditNoteNumber,
          },
        });

        totalSettledThisTx = Math.round((totalSettledThisTx + applyCnAmt) * 100) / 100;
      }

      // 2. Monetary payments (CASH, CARD, BANK_TRANSFER, etc.)
      for (const p of paymentsInput) {
        const amt = Math.round(Number(p.amount) * 100) / 100;
        if (amt <= 0) continue;

        const stillRemaining = Math.max(0, Math.round((remainingDue - totalSettledThisTx) * 100) / 100);
        if (stillRemaining <= 0.005) {
          throw new BadRequestException('Payment exceeds the remaining invoice balance due.');
        }

        if (p.tenderType !== TenderType.CASH && amt > stillRemaining + 0.01) {
          throw new BadRequestException(
            `Non-cash payment (${amt.toFixed(2)}) cannot exceed remaining balance due (${stillRemaining.toFixed(2)}).`,
          );
        }

        const appliedAmt = Math.min(amt, stillRemaining);
        if (p.tenderType === TenderType.CASH && amt > stillRemaining) {
          cashChangeGiven = Math.round((cashChangeGiven + (amt - stillRemaining)) * 100) / 100;
        }

        await tx.salePayment.create({
          data: {
            saleId: sale.id,
            merchantId,
            tenderType: p.tenderType,
            amount: appliedAmt,
            referenceNumber: p.referenceNumber?.trim() || (dto.notes ? dto.notes.trim().slice(0, 90) : undefined),
          },
        });

        totalSettledThisTx = Math.round((totalSettledThisTx + appliedAmt) * 100) / 100;
      }

      if (totalSettledThisTx <= 0) {
        throw new BadRequestException('Total payment amount must be greater than zero.');
      }

      const newPaidAmount = Math.min(
        totalAmount,
        Math.round((currentPaid + totalSettledThisTx) * 100) / 100,
      );
      const isNowPaid = newPaidAmount >= totalAmount - 0.005;

      const updatedSale = await tx.sale.update({
        where: { id: sale.id },
        data: {
          paidAmount: newPaidAmount,
          changeGiven: Math.round((Number(sale.changeGiven) + cashChangeGiven) * 100) / 100,
          status: isNowPaid ? SaleStatus.COMPLETED : SaleStatus.PARTIALLY_PAID,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          customer: true,
          cashier: { select: { id: true, firstName: true, lastName: true } },
          payments: true,
        },
      });

      if (sale.customerId && sale.customer) {
        const currentCustBal = Number(sale.customer.outstandingBalance || 0);
        const decrementAmt = Math.min(currentCustBal, totalSettledThisTx);
        if (decrementAmt > 0) {
          await tx.customer.update({
            where: { id: sale.customerId },
            data: {
              outstandingBalance: Math.max(0, Math.round((currentCustBal - decrementAmt) * 100) / 100),
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          merchantId,
          actorId,
          actorType: 'MERCHANT_USER',
          action: 'UPDATE' as any,
          entityType: 'SaleInvoicePayment',
          entityId: sale.id,
          newValues: {
            invoiceNumber: sale.invoiceNumber,
            settledAmount: totalSettledThisTx,
            newPaidAmount,
            status: updatedSale.status,
          },
        },
      });

      return updatedSale;
    });
  }

  private resolvePeriodBounds(period?: string, startDate?: string, endDate?: string) {
    if (startDate || endDate) {
      return {
        ...(startDate && { gte: new Date(startDate) }),
        ...(endDate && { lte: new Date(endDate) }),
      };
    }

    if (!period || period === 'ALL' || period === 'CUSTOM') {
      return undefined;
    }

    const now = new Date();
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);

    switch (period.toUpperCase()) {
      case 'TODAY':
        break;
      case 'YESTERDAY':
        start.setDate(start.getDate() - 1);
        end.setDate(end.getDate() - 1);
        break;
      case 'DAYS_7':
        start.setDate(start.getDate() - 6);
        break;
      case 'DAYS_30':
        start.setDate(start.getDate() - 29);
        break;
      case 'THIS_WEEK': {
        const day = start.getDay();
        const diff = start.getDate() - day + (day === 0 ? -6 : 1);
        start.setDate(diff);
        break;
      }
      case 'WEEKS_4':
        start.setDate(start.getDate() - 27);
        break;
      case 'WEEKS_12':
        start.setDate(start.getDate() - 83);
        break;
      case 'THIS_MONTH':
        start.setDate(1);
        break;
      case 'MONTHS_3':
        start.setMonth(start.getMonth() - 3);
        break;
      case 'MONTHS_6':
        start.setMonth(start.getMonth() - 6);
        break;
      case 'THIS_YEAR':
        start.setMonth(0, 1);
        break;
      default:
        return undefined;
    }

    return { gte: start, lte: end };
  }

  async listSales(merchantId: string, query: ListSalesQueryDto) {
    const {
      branchId,
      warehouseId,
      posTerminalId,
      cashSessionId,
      cashierId,
      customerId,
      status,
      sourceChannel,
      search,
      period,
      startDate,
      endDate,
      page = 1,
      limit = 20,
    } = query;
    const skip = (page - 1) * limit;
    const dateRange = this.resolvePeriodBounds(period, startDate, endDate);

    const where: Prisma.SaleWhereInput = {
      merchantId,
      ...(branchId && { branchId }),
      ...(warehouseId && { warehouseId }),
      ...(posTerminalId && { posTerminalId }),
      ...(cashSessionId && { cashSessionId }),
      ...(cashierId && { cashierId }),
      ...(customerId && { customerId }),
      ...(status && { status }),
      ...(sourceChannel && { sourceChannel }),
      ...(search && {
        OR: [
          { invoiceNumber: { contains: search, mode: 'insensitive' } },
          { clientOperationId: { contains: search, mode: 'insensitive' } },
          { customer: { name: { contains: search, mode: 'insensitive' } } },
          { customer: { phone: { contains: search, mode: 'insensitive' } } },
        ],
      }),
      ...(dateRange && { createdAt: dateRange }),
    };

    const [total, items, aggregates, completedCount, partiallyPaidCount, refundedCount] =
      await Promise.all([
        this.db.sale.count({ where }),
        this.db.sale.findMany({
          where,
          skip,
          take: limit,
          include: {
            branch: { select: { id: true, code: true, name: true } },
            posTerminal: { select: { id: true, code: true, name: true } },
            cashier: { select: { id: true, firstName: true, lastName: true } },
            customer: { select: { id: true, name: true, phone: true } },
            payments: { select: { tenderType: true, amount: true, referenceNumber: true } },
            _count: { select: { items: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
        this.db.sale.aggregate({
          where,
          _sum: {
            totalAmount: true,
            paidAmount: true,
          },
        }),
        this.db.sale.count({ where: { ...where, status: SaleStatus.COMPLETED } }),
        this.db.sale.count({ where: { ...where, status: SaleStatus.PARTIALLY_PAID } }),
        this.db.sale.count({
          where: { ...where, status: { in: [SaleStatus.REFUNDED, SaleStatus.PARTIALLY_REFUNDED] } },
        }),
      ]);

    const grossVolume = Number(aggregates._sum.totalAmount || 0);
    const totalPaid = Number(aggregates._sum.paidAmount || 0);

    return {
      items,
      summary: {
        totalInvoices: total,
        grossVolume,
        totalPaid,
        totalDue: Math.max(0, Math.round((grossVolume - totalPaid) * 100) / 100),
        completedCount,
        partiallyPaidCount,
        refundedCount,
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getSaleById(merchantId: string, id: string) {
    const sale = await this.db.sale.findFirst({
      where: { id, merchantId },
      include: {
        branch: true,
        warehouse: true,
        posTerminal: true,
        cashSession: true,
        customer: true,
        cashier: { select: { id: true, firstName: true, lastName: true, email: true } },
        items: {
          include: {
            variant: {
              include: {
                product: { select: { id: true, code: true, name: true, unit: true, itemIdentifierType: true } },
              },
            },
          },
        },
        payments: true,
        returns: true,
        creditNotes: true,
        tradeInsApplied: true,
      },
    });

    if (!sale) {
      throw new NotFoundException(`Sale ${id} not found.`);
    }

    return sale;
  }

  async getReceipt(merchantId: string, id: string) {
    const sale = await this.getSaleById(merchantId, id);
    const merchant = await this.db.merchant.findUnique({
      where: { id: merchantId },
      select: { businessName: true, tradeName: true, taxNumber: true, contactEmail: true, contactPhone: true, shopType: true },
    });

    const grandTotal = Number(sale.totalAmount);
    const paidAmount = Number(sale.paidAmount);
    const balanceDue = Math.max(0, Math.round((grandTotal - paidAmount) * 100) / 100);

    return {
      receiptNumber: sale.invoiceNumber,
      issuedAt: sale.createdAt,
      dueDate: sale.dueDate,
      sourceChannel: sale.sourceChannel,
      status: sale.status,
      notes: sale.notes,
      store: {
        companyName: merchant?.tradeName || merchant?.businessName,
        taxNumber: merchant?.taxNumber,
        shopType: merchant?.shopType || 'RETAIL',
        branchName: sale.branch.name,
        branchAddress: sale.branch.address,
        branchPhone: sale.branch.phone,
      },
      cashier: `${sale.cashier.firstName} ${sale.cashier.lastName}`,
      counter: sale.posTerminal?.name || (sale.sourceChannel === 'INVOICE' ? 'Sales Invoicing Desk' : 'Main Checkout'),
      customer: sale.customer ? { name: sale.customer.name, phone: sale.customer.phone } : null,
      items: sale.items.map((item) => ({
        sku: item.variant.sku,
        name: item.variant.product.name,
        imeiNumber: item.imeiNumber || item.variant.imeiNumber,
        serialNumber: item.serialNumber || item.variant.serialNumber,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discount: Number(item.discountAmount),
        tax: Number(item.taxAmount),
        lineTotal: Number(item.lineTotal),
        batchNumber: item.batchNumber,
        expiryDate: item.expiryDate,
      })),
      pricing: {
        subtotal: Number(sale.subtotal),
        discountTotal: Number(sale.discountAmount),
        taxTotal: Number(sale.taxAmount),
        grandTotal,
        paidAmount,
        balanceDue,
        changeGiven: Number(sale.changeGiven),
      },
      tenders: sale.payments.map((p) => ({
        tenderType: p.tenderType,
        amount: Number(p.amount),
        reference: p.referenceNumber,
        paidAt: p.createdAt,
      })),
      footer: {
        returnPolicy: 'Goods once sold can be exchanged within 7 days with original receipt.',
        thankYouMessage: 'Thank you for shopping with us!',
      },
    };
  }
}
