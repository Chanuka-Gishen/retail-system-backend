import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { CreateTradeInDto, ListTradeInsQueryDto } from '../dto/trade-in.dto';
import { PosCheckoutService } from './pos-checkout.service';
import { PosCreditNotesService } from './pos-credit-notes.service';
import {
  MovementType,
  Prisma,
  TenderType,
  TradeInStatus,
} from '@prisma/client';
import { generateSequentialCode } from '../../../common/utils/sequence';

@Injectable()
export class PosTradeInsService {
  constructor(
    private db: DatabaseService,
    private checkoutService: PosCheckoutService,
    private creditNotesService: PosCreditNotesService,
  ) {}

  async lookupForTradeIn(merchantId: string, q: string) {
    const clean = (q || '').trim();
    if (!clean) {
      return { sales: [], variants: [] };
    }

    const [sales, variants] = await Promise.all([
      this.db.sale.findMany({
        where: {
          merchantId,
          status: { notIn: ['VOIDED', 'REFUNDED'] },
          OR: [
            { invoiceNumber: { contains: clean, mode: 'insensitive' } },
            { customer: { phone: { contains: clean, mode: 'insensitive' } } },
            { customer: { name: { contains: clean, mode: 'insensitive' } } },
            {
              items: {
                some: {
                  OR: [
                    { imeiNumber: { contains: clean, mode: 'insensitive' } },
                    { serialNumber: { contains: clean, mode: 'insensitive' } },
                    { variant: { sku: { contains: clean, mode: 'insensitive' } } },
                    { variant: { imeiNumber: { contains: clean, mode: 'insensitive' } } },
                    { variant: { serialNumber: { contains: clean, mode: 'insensitive' } } },
                  ],
                },
              },
            },
          ],
        },
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { id: true, name: true, phone: true, creditLimit: true, outstandingBalance: true } },
          items: {
            include: {
              variant: {
                include: {
                  product: { select: { id: true, code: true, name: true } },
                },
              },
            },
          },
        },
      }),
      this.db.productVariant.findMany({
        where: {
          merchantId,
          isActive: true,
          OR: [
            { sku: { contains: clean, mode: 'insensitive' } },
            { barcode: { contains: clean, mode: 'insensitive' } },
            { imeiNumber: { contains: clean, mode: 'insensitive' } },
            { serialNumber: { contains: clean, mode: 'insensitive' } },
            { variantName: { contains: clean, mode: 'insensitive' } },
            { product: { name: { contains: clean, mode: 'insensitive' } } },
          ],
        },
        take: 12,
        include: {
          product: { select: { id: true, code: true, name: true, itemIdentifierType: true } },
        },
      }),
    ]);

    return { sales, variants };
  }

  async createTradeIn(
    merchantId: string,
    dto: CreateTradeInDto,
    actorId: string,
  ) {
    const branch = await this.db.branch.findFirst({
      where: { id: dto.branchId, merchantId, isActive: true },
    });
    if (!branch) {
      throw new NotFoundException(`Branch ${dto.branchId} not found.`);
    }

    let warehouseId = dto.warehouseId || branch.defaultWarehouseId;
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
    }
    if (!warehouse) {
      throw new NotFoundException('No active warehouse found for inventory restock.');
    }
    warehouseId = warehouse.id;

    if (dto.customerId) {
      const cust = await this.db.customer.findFirst({
        where: { id: dto.customerId, merchantId },
      });
      if (!cust) {
        throw new NotFoundException(`Customer ${dto.customerId} not found.`);
      }
    }

    if (dto.originalSaleId) {
      const origSale = await this.db.sale.findFirst({
        where: { id: dto.originalSaleId, merchantId },
      });
      if (!origSale) {
        throw new NotFoundException(`Original sale ${dto.originalSaleId} not found.`);
      }
    }

    const settlementMode = dto.settlementMode || 'APPLY_TO_PURCHASE';
    if (settlementMode === 'APPLY_TO_PURCHASE') {
      if (!dto.newPurchase || !dto.newPurchase.items || dto.newPurchase.items.length === 0) {
        throw new BadRequestException(
          'Please select the new product(s) the customer is trading into, or choose Issue Credit Note.',
        );
      }
    }

    const qty = Number(dto.quantity ?? 1);
    const tradeInValue = Math.round(Number(dto.tradeInValue) * 100) / 100;
    const resaleSellingPrice = Math.round(
      Number(dto.resaleSellingPrice ?? tradeInValue) * 100,
    ) / 100;

    // Sequential Trade-In code
    const tradeCount = await this.db.tradeIn.count({ where: { merchantId } });
    const tradeInNumber = await generateSequentialCode(
      `TRD-${branch.code}`,
      tradeCount,
      async (candidate) => {
        const match = await this.db.tradeIn.findUnique({
          where: { merchantId_tradeInNumber: { merchantId, tradeInNumber: candidate } },
          select: { id: true },
        });
        return Boolean(match);
      },
      5,
    );

    // Pre-compute purchase total if applying to new purchase so TRADE_IN tender matches net payable cleanly
    let purchaseNetBeforeTradeIn = 0;
    if (settlementMode === 'APPLY_TO_PURCHASE' && dto.newPurchase) {
      const targetIds = dto.newPurchase.items.map((i) => i.variantId);
      const targetVars = await this.db.productVariant.findMany({
        where: { id: { in: targetIds }, merchantId },
        include: { product: { include: { taxProfile: true } } },
      });
      if (targetVars.length !== targetIds.length) {
        throw new BadRequestException('One or more target purchase items were not found.');
      }
      const tvMap = new Map(targetVars.map((v) => [v.id, v]));
      for (const item of dto.newPurchase.items) {
        const tv = tvMap.get(item.variantId)!;
        const up = item.unitPrice !== undefined ? Number(item.unitPrice) : Number(tv.sellingPrice);
        const q = Number(item.quantity);
        const disc = Number(item.discountAmount ?? 0);
        const netLine = Math.max(0, up * q - disc);
        let lineTotal = netLine;
        if (tv.product?.taxProfile && tv.product.taxProfile.isActive && !tv.product.taxProfile.isInclusive) {
          lineTotal += netLine * (Number(tv.product.taxProfile.ratePercentage) / 100);
        }
        purchaseNetBeforeTradeIn += lineTotal;
      }
      purchaseNetBeforeTradeIn = Math.max(
        0,
        Math.round((purchaseNetBeforeTradeIn - Number(dto.newPurchase.cartDiscountAmount ?? 0)) * 100) / 100,
      );
    }

    // 1. Restock traded-in device into inventory at its reduced trade-in valuation price
    const restockResult = await this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      let resolvedVariantId = dto.receivedVariantId;
      let resolvedItemCode = dto.itemCode?.trim();

      if (resolvedVariantId && !dto.createDedicatedUsedItem) {
        const existingVar = await tx.productVariant.findFirst({
          where: { id: resolvedVariantId, merchantId },
        });
        if (!existingVar) {
          throw new NotFoundException(`Catalog variant ${resolvedVariantId} not found.`);
        }
        resolvedItemCode = resolvedItemCode || existingVar.sku;
      } else {
        // Create a dedicated Pre-Owned / Trade-In catalog item & variant so unit pricing & IMEI stay distinct
        const prodCount = await tx.product.count({ where: { merchantId } });
        const generatedCode = await generateSequentialCode(
          'TRD-ITM',
          prodCount,
          async (candidate) => {
            const [pHit, vHit] = await Promise.all([
              tx.product.findUnique({ where: { merchantId_code: { merchantId, code: candidate } }, select: { id: true } }),
              tx.productVariant.findUnique({ where: { merchantId_sku: { merchantId, sku: candidate } }, select: { id: true } }),
            ]);
            return Boolean(pHit || vHit);
          },
          4,
        );

        const suffix = dto.imeiNumber?.trim()
          ? ` [Trade-In IMEI ${dto.imeiNumber.trim()}]`
          : dto.serialNumber?.trim()
          ? ` [Trade-In SN ${dto.serialNumber.trim()}]`
          : ' (Pre-Owned Trade-In)';
        const displayName = dto.itemName.trim().includes('Trade-In')
          ? dto.itemName.trim()
          : `${dto.itemName.trim()}${suffix}`;

        const newProd = await tx.product.create({
          data: {
            merchantId,
            code: generatedCode,
            name: displayName,
            description: `Trade-In unit ${tradeInNumber} (${dto.conditionGrade || 'GOOD'})${dto.conditionNotes ? ` - ${dto.conditionNotes.trim()}` : ''}`,
            itemIdentifierType: dto.imeiNumber ? 'IMEI' : dto.serialNumber ? 'SERIAL' : 'SKU',
            unit: 'PCS',
            piecesPerCarton: 1,
            hasVariants: false,
            isActive: true,
          },
        });

        const newVar = await tx.productVariant.create({
          data: {
            productId: newProd.id,
            merchantId,
            sku: generatedCode,
            imeiNumber: dto.imeiNumber?.trim() || null,
            serialNumber: dto.serialNumber?.trim() || null,
            variantName: displayName,
            costPrice: tradeInValue,
            sellingPrice: resaleSellingPrice,
            piecesPerCarton: 1,
            reorderPoint: 0,
            isActive: true,
          },
        });

        const allWh = await tx.warehouse.findMany({ where: { merchantId, isActive: true }, select: { id: true } });
        for (const w of allWh) {
          await tx.stockBalance.create({
            data: {
              merchantId,
              warehouseId: w.id,
              variantId: newVar.id,
              quantityOnHand: 0,
              quantityAllocated: 0,
              quantityAvailable: 0,
            },
          });
        }

        resolvedVariantId = newVar.id;
        resolvedItemCode = generatedCode;
      }

      // Create Trade-In inventory batch with reduced trade-in valuation as costPrice and resale price as sellingPrice
      const batchNo = tradeInNumber;
      await tx.productBatch.create({
        data: {
          merchantId,
          warehouseId: warehouseId!,
          variantId: resolvedVariantId!,
          batchNumber: batchNo,
          costPrice: tradeInValue,
          sellingPrice: resaleSellingPrice,
          quantityReceived: qty,
          quantityOnHand: qty,
          quantitySold: 0,
          isActive: true,
        },
      });

      let balance = await tx.stockBalance.findUnique({
        where: {
          merchantId_warehouseId_variantId: {
            merchantId,
            warehouseId: warehouseId!,
            variantId: resolvedVariantId!,
          },
        },
      });

      if (!balance) {
        balance = await tx.stockBalance.create({
          data: {
            merchantId,
            warehouseId: warehouseId!,
            variantId: resolvedVariantId!,
            quantityOnHand: qty,
            quantityAllocated: 0,
            quantityAvailable: qty,
          },
        });
      } else {
        const alloc = Number(balance.quantityAllocated || 0);
        const newOnHand = Number(balance.quantityOnHand) + qty;
        const newAvailable = Math.max(0, newOnHand - alloc);
        balance = await tx.stockBalance.update({
          where: { id: balance.id },
          data: {
            quantityOnHand: newOnHand,
            quantityAvailable: newAvailable,
          },
        });
      }

      await tx.inventoryMovement.create({
        data: {
          merchantId,
          warehouseId: warehouseId!,
          variantId: resolvedVariantId!,
          movementType: MovementType.ADJUSTMENT_POSITIVE,
          quantity: qty,
          unitCost: tradeInValue,
          runningBalance: balance.quantityOnHand,
          batchNumber: batchNo,
          referenceType: 'TRADE_IN',
          referenceId: branch.id,
          notes: `Trade-In ${tradeInNumber}: ${dto.itemName.trim()} restocked at reduced value LKR ${tradeInValue.toFixed(2)} (Resale: LKR ${resaleSellingPrice.toFixed(2)})`,
          createdById: actorId,
        },
      });

      const tradeIn = await tx.tradeIn.create({
        data: {
          merchantId,
          branchId: branch.id,
          warehouseId: warehouseId!,
          customerId: dto.customerId || null,
          originalSaleId: dto.originalSaleId || null,
          receivedVariantId: resolvedVariantId!,
          targetVariantId: dto.newPurchase?.items?.[0]?.variantId || null,
          createdById: actorId,
          tradeInNumber,
          itemName: dto.itemName.trim(),
          itemCode: resolvedItemCode || null,
          imeiNumber: dto.imeiNumber?.trim() || null,
          serialNumber: dto.serialNumber?.trim() || null,
          conditionGrade: dto.conditionGrade || 'GOOD',
          conditionNotes: dto.conditionNotes?.trim() || null,
          quantity: qty,
          originalSoldPrice: dto.originalSoldPrice ?? null,
          tradeInValue,
          resaleSellingPrice,
          restockedBatchNo: batchNo,
          status: TradeInStatus.VALUED,
        },
      });

      return { tradeIn, resolvedVariantId: resolvedVariantId! };
    });

    // 2. Apply trade-in value toward new phone purchase OR issue Credit Note
    let targetSale: any = null;
    let issuedCreditNote: any = null;

    if (settlementMode === 'APPLY_TO_PURCHASE' && dto.newPurchase) {
      const appliedTradeInAmt = Math.min(tradeInValue, purchaseNetBeforeTradeIn);
      const excessCreditAmt = Math.max(
        0,
        Math.round((tradeInValue - appliedTradeInAmt) * 100) / 100,
      );

      const mergedPayments = [
        ...(appliedTradeInAmt > 0
          ? [
              {
                tenderType: TenderType.TRADE_IN,
                amount: appliedTradeInAmt,
                referenceNumber: tradeInNumber,
              },
            ]
          : []),
        ...(dto.newPurchase.payments || []),
      ];

      const isInvoice = (dto.newPurchase.settlementChannel || 'INVOICE') === 'INVOICE';

      targetSale = await this.checkoutService.checkout(
        merchantId,
        {
          branchId: branch.id,
          warehouseId,
          customerId: dto.customerId,
          cartDiscountAmount: dto.newPurchase.cartDiscountAmount ?? 0,
          dueDate: dto.newPurchase.dueDate,
          notes:
            dto.newPurchase.notes?.trim() ||
            `Trade-In Applied (${tradeInNumber}: ${dto.itemName.trim()} @ LKR ${tradeInValue.toFixed(2)})`,
          items: dto.newPurchase.items,
          payments: mergedPayments,
        },
        actorId,
        {
          allowPartialPayment: isInvoice,
          sourceChannel: isInvoice ? 'TRADE_IN' : 'POS',
        },
      );

      if (excessCreditAmt > 0.01) {
        issuedCreditNote = await this.creditNotesService.createCreditNote(
          merchantId,
          {
            branchId: branch.id,
            warehouseId,
            customerId: dto.customerId,
            saleId: targetSale.id,
            sourceType: 'TRADE_IN',
            reason: `Excess Trade-In balance from ${tradeInNumber} (${dto.itemName.trim()})`,
            items: [
              {
                description: `Trade-In Excess Credit (${tradeInNumber})`,
                imeiNumber: dto.imeiNumber,
                serialNumber: dto.serialNumber,
                quantity: 1,
                unitPrice: excessCreditAmt,
                restockToInventory: false,
              },
            ],
          },
          actorId,
        );
      }

      await this.db.tradeIn.update({
        where: { id: restockResult.tradeIn.id },
        data: {
          targetSaleId: targetSale.id,
          creditNoteId: issuedCreditNote?.id || null,
          status: TradeInStatus.APPLIED,
        },
      });
    } else {
      issuedCreditNote = await this.creditNotesService.createCreditNote(
        merchantId,
        {
          branchId: branch.id,
          warehouseId,
          customerId: dto.customerId,
          saleId: dto.originalSaleId,
          sourceType: 'TRADE_IN',
          reason: `Trade-In Credit for ${dto.itemName.trim()} (${tradeInNumber})`,
          items: [
            {
              variantId: restockResult.resolvedVariantId,
              description: `Trade-In Device: ${dto.itemName.trim()}`,
              imeiNumber: dto.imeiNumber,
              serialNumber: dto.serialNumber,
              quantity: qty,
              unitPrice: Math.round((tradeInValue / qty) * 100) / 100,
              restockToInventory: false, // Already restocked as dedicated Trade-In batch above
            },
          ],
        },
        actorId,
      );

      await this.db.tradeIn.update({
        where: { id: restockResult.tradeIn.id },
        data: {
          creditNoteId: issuedCreditNote.id,
          status: TradeInStatus.CREDITED,
        },
      });
    }

    return this.getTradeInById(merchantId, restockResult.tradeIn.id);
  }

  private resolvePeriodBounds(period?: string) {
    if (!period || period === 'ALL' || period === 'CUSTOM') return undefined;
    const now = new Date();
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);

    switch (period.toUpperCase()) {
      case 'TODAY':
        break;
      case 'DAYS_7':
        start.setDate(start.getDate() - 6);
        break;
      case 'DAYS_30':
        start.setDate(start.getDate() - 29);
        break;
      case 'THIS_WEEK': {
        const day = start.getDay();
        start.setDate(start.getDate() - day + (day === 0 ? -6 : 1));
        break;
      }
      case 'WEEKS_4':
        start.setDate(start.getDate() - 27);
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
      default:
        return undefined;
    }
    return { gte: start, lte: end };
  }

  async listTradeIns(merchantId: string, query: ListTradeInsQueryDto) {
    const { status, period, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;
    const dateRange = this.resolvePeriodBounds(period);

    const where: Prisma.TradeInWhereInput = {
      merchantId,
      ...(status && { status }),
      ...(dateRange && { createdAt: dateRange }),
      ...(search && {
        OR: [
          { tradeInNumber: { contains: search, mode: 'insensitive' } },
          { itemName: { contains: search, mode: 'insensitive' } },
          { imeiNumber: { contains: search, mode: 'insensitive' } },
          { serialNumber: { contains: search, mode: 'insensitive' } },
          { customer: { name: { contains: search, mode: 'insensitive' } } },
          { customer: { phone: { contains: search, mode: 'insensitive' } } },
        ],
      }),
    };

    const [total, items, agg] = await Promise.all([
      this.db.tradeIn.count({ where }),
      this.db.tradeIn.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
          customer: { select: { id: true, name: true, phone: true } },
          originalSale: { select: { id: true, invoiceNumber: true } },
          targetSale: { select: { id: true, invoiceNumber: true, totalAmount: true, paidAmount: true, status: true } },
          creditNote: { select: { id: true, creditNoteNumber: true, remainingAmount: true, status: true } },
          receivedVariant: { select: { id: true, sku: true, imeiNumber: true, serialNumber: true } },
          targetVariant: { select: { id: true, sku: true, variantName: true } },
        },
      }),
      this.db.tradeIn.aggregate({
        where,
        _sum: { tradeInValue: true, resaleSellingPrice: true },
      }),
    ]);

    return {
      items,
      summary: {
        totalCount: total,
        totalTradeInValuation: Number(agg._sum.tradeInValue || 0),
        totalResaleValue: Number(agg._sum.resaleSellingPrice || 0),
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getTradeInById(merchantId: string, id: string) {
    const ti = await this.db.tradeIn.findFirst({
      where: { id, merchantId },
      include: {
        branch: true,
        warehouse: true,
        customer: true,
        originalSale: { select: { id: true, invoiceNumber: true, createdAt: true, totalAmount: true } },
        targetSale: {
          include: {
            payments: true,
            items: { include: { variant: { include: { product: { select: { name: true } } } } } },
          },
        },
        creditNote: true,
        receivedVariant: { include: { product: true } },
        targetVariant: { include: { product: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!ti) {
      throw new NotFoundException(`Trade-In record ${id} not found.`);
    }
    return ti;
  }
}
