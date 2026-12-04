import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { QuotationStatus, Prisma } from '@prisma/client';
import { DatabaseService } from '../../database/database.service';
import { PosCheckoutService } from './pos-checkout.service';
import {
  CreateQuotationDto,
  UpdateQuotationDto,
  ConvertQuotationToSaleDto,
  ListQuotationsQueryDto,
} from '../dto/quotation.dto';
import { generateSequentialCode } from '../../../common/utils/sequence';

@Injectable()
export class PosQuotationsService {
  constructor(
    private db: DatabaseService,
    private checkoutService: PosCheckoutService,
  ) {}

  private async resolveBranchAndWarehouse(
    merchantId: string,
    requestedBranchId?: string,
    requestedWarehouseId?: string,
  ) {
    let branch =
      requestedBranchId && requestedBranchId !== '00000000-0000-0000-0000-000000000000'
        ? await this.db.branch.findFirst({
            where: { id: requestedBranchId, merchantId, isActive: true },
          })
        : null;

    if (!branch) {
      branch = await this.db.branch.findFirst({
        where: { merchantId, isActive: true },
        orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }],
      });
    }
    if (!branch) {
      throw new NotFoundException(`No active branch found for merchant ${merchantId}.`);
    }

    let warehouseId = requestedWarehouseId || branch.defaultWarehouseId || undefined;
    if (!warehouseId) {
      const wh = await this.db.warehouse.findFirst({
        where: { merchantId, isActive: true },
        orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }],
      });
      if (wh) warehouseId = wh.id;
    }

    return { branch, warehouseId };
  }

  private async computeQuotationLines(
    merchantId: string,
    items: Array<{
      variantId: string;
      quantity: number;
      unitPrice?: number;
      discountAmount?: number;
      notes?: string;
    }>,
    billDiscountAmount = 0,
  ) {
    const variantIds = Array.from(new Set(items.map((i) => i.variantId)));
    const variants = await this.db.productVariant.findMany({
      where: { id: { in: variantIds }, merchantId },
      include: {
        product: { include: { taxProfile: true } },
      },
    });

    if (variants.length !== variantIds.length) {
      throw new BadRequestException('One or more product variants were not found in catalog.');
    }

    const variantMap = new Map(variants.map((v) => [v.id, v]));

    let subtotal = 0;
    let itemDiscountsTotal = 0;
    let totalTax = 0;
    let totalBeforeBillDiscount = 0;

    const computedItems = items.map((item) => {
      const variant = variantMap.get(item.variantId)!;
      const quantity = Math.round(Number(item.quantity) * 1000) / 1000;
      const unitPrice =
        item.unitPrice !== undefined ? Number(item.unitPrice) : Number(variant.sellingPrice);
      const grossLine = Math.round(unitPrice * quantity * 100) / 100;
      const itemDisc = Math.min(grossLine, Math.max(0, Number(item.discountAmount ?? 0)));
      const netLine = Math.round((grossLine - itemDisc) * 100) / 100;

      const taxProfile = variant.product.taxProfile;
      const taxRate = taxProfile ? Number(taxProfile.ratePercentage) : 0;
      const isInclusive = taxProfile ? Boolean(taxProfile.isInclusive) : true;

      let taxAmount = 0;
      if (taxRate > 0) {
        taxAmount = isInclusive
          ? Math.round((netLine - netLine / (1 + taxRate / 100)) * 100) / 100
          : Math.round(netLine * (taxRate / 100) * 100) / 100;
      }

      const lineTotal = isInclusive
        ? netLine
        : Math.round((netLine + taxAmount) * 100) / 100;

      subtotal = Math.round((subtotal + grossLine) * 100) / 100;
      itemDiscountsTotal = Math.round((itemDiscountsTotal + itemDisc) * 100) / 100;
      totalTax = Math.round((totalTax + taxAmount) * 100) / 100;
      totalBeforeBillDiscount = Math.round((totalBeforeBillDiscount + lineTotal) * 100) / 100;

      return {
        variantId: variant.id,
        quantity,
        unitPrice,
        discountAmount: itemDisc,
        taxAmount,
        lineTotal,
        notes: item.notes?.trim() || null,
      };
    });

    const billDisc = Math.min(totalBeforeBillDiscount, Math.max(0, Number(billDiscountAmount || 0)));
    const totalDiscount = Math.round((itemDiscountsTotal + billDisc) * 100) / 100;
    const totalAmount = Math.round(Math.max(0, totalBeforeBillDiscount - billDisc) * 100) / 100;

    return {
      subtotal,
      taxAmount: totalTax,
      discountAmount: totalDiscount,
      totalAmount,
      computedItems,
    };
  }

  private includeQuotationRelations() {
    return {
      branch: { select: { id: true, code: true, name: true, address: true, phone: true } },
      warehouse: { select: { id: true, code: true, name: true } },
      customer: {
        select: {
          id: true,
          code: true,
          name: true,
          phone: true,
          loyaltyPoints: true,
          creditLimit: true,
          outstandingBalance: true,
        },
      },
      createdBy: { select: { id: true, firstName: true, lastName: true } },
      convertedSales: {
        select: { id: true, invoiceNumber: true, totalAmount: true, createdAt: true },
        orderBy: { createdAt: 'desc' as const },
      },
      items: {
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              barcode: true,
              variantName: true,
              sellingPrice: true,
              product: {
                select: {
                  id: true,
                  name: true,
                  unit: true,
                  taxProfile: { select: { ratePercentage: true, isInclusive: true } },
                },
              },
            },
          },
        },
      },
    };
  }

  async createQuotation(merchantId: string, dto: CreateQuotationDto, actorId: string) {
    const { branch, warehouseId } = await this.resolveBranchAndWarehouse(
      merchantId,
      dto.branchId,
      dto.warehouseId,
    );

    if (dto.customerId) {
      const cust = await this.db.customer.findFirst({
        where: { id: dto.customerId, merchantId },
      });
      if (!cust) {
        throw new NotFoundException(`Customer ${dto.customerId} not found.`);
      }
    }

    const { subtotal, taxAmount, discountAmount, totalAmount, computedItems } =
      await this.computeQuotationLines(merchantId, dto.items, dto.discountAmount);

    let quotationNumber = dto.quotationNumber?.trim();
    if (!quotationNumber) {
      const totalCount = await this.db.quotation.count({ where: { merchantId } });
      quotationNumber = await generateSequentialCode(
        `QUO-${branch.code || 'B01'}`,
        totalCount,
        async (candidate) => {
          const existing = await this.db.quotation.findFirst({
            where: { merchantId, quotationNumber: candidate },
            select: { id: true },
          });
          return Boolean(existing);
        },
        5,
      );
    }

    return this.db.quotation.create({
      data: {
        merchantId,
        branchId: branch.id,
        warehouseId,
        customerId: dto.customerId || null,
        createdById: actorId,
        quotationNumber,
        subtotal,
        taxAmount,
        discountAmount,
        totalAmount,
        status: QuotationStatus.OPEN,
        validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
        notes: dto.notes?.trim() || null,
        items: {
          create: computedItems.map((ci) => ({
            merchantId,
            variantId: ci.variantId,
            quantity: ci.quantity,
            convertedQuantity: 0,
            unitPrice: ci.unitPrice,
            discountAmount: ci.discountAmount,
            taxAmount: ci.taxAmount,
            lineTotal: ci.lineTotal,
            notes: ci.notes,
          })),
        },
      },
      include: this.includeQuotationRelations(),
    });
  }

  async updateQuotation(merchantId: string, id: string, dto: UpdateQuotationDto) {
    const existing = await this.db.quotation.findFirst({
      where: { id, merchantId },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException(`Quotation ${id} not found.`);
    }
    if (
      existing.status === QuotationStatus.CONVERTED ||
      existing.status === QuotationStatus.CANCELLED
    ) {
      throw new BadRequestException(
        `Quotation ${existing.quotationNumber} is ${existing.status} and cannot be edited.`,
      );
    }
    if (existing.items.some((i) => Number(i.convertedQuantity) > 0)) {
      throw new BadRequestException(
        `Quotation ${existing.quotationNumber} already has partially converted items and cannot replace lines.`,
      );
    }

    if (dto.customerId) {
      const cust = await this.db.customer.findFirst({
        where: { id: dto.customerId, merchantId },
      });
      if (!cust) {
        throw new NotFoundException(`Customer ${dto.customerId} not found.`);
      }
    }

    const sourceItems =
      dto.items ??
      existing.items.map((i) => ({
        variantId: i.variantId,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unitPrice),
        discountAmount: Number(i.discountAmount),
        notes: i.notes || undefined,
      }));

    const existingItemDisc = existing.items.reduce(
      (s, i) => s + Number(i.discountAmount || 0),
      0,
    );
    const existingBillDisc = Math.max(0, Number(existing.discountAmount || 0) - existingItemDisc);
    const billDisc = dto.discountAmount !== undefined ? dto.discountAmount : existingBillDisc;

    const { subtotal, taxAmount, discountAmount, totalAmount, computedItems } =
      await this.computeQuotationLines(merchantId, sourceItems, billDisc);

    return this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      if (dto.items) {
        await tx.quotationItem.deleteMany({ where: { quotationId: id, merchantId } });
      }
      return tx.quotation.update({
        where: { id },
        data: {
          ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
          ...(dto.validUntil !== undefined
            ? { validUntil: dto.validUntil ? new Date(dto.validUntil) : null }
            : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          subtotal,
          taxAmount,
          discountAmount,
          totalAmount,
          ...(dto.items
            ? {
                items: {
                  create: computedItems.map((ci) => ({
                    merchantId,
                    variantId: ci.variantId,
                    quantity: ci.quantity,
                    convertedQuantity: 0,
                    unitPrice: ci.unitPrice,
                    discountAmount: ci.discountAmount,
                    taxAmount: ci.taxAmount,
                    lineTotal: ci.lineTotal,
                    notes: ci.notes,
                  })),
                },
              }
            : {}),
        },
        include: this.includeQuotationRelations(),
      });
    });
  }

  async listQuotations(merchantId: string, query: ListQuotationsQueryDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.QuotationWhereInput = {
      merchantId,
      ...(query.status && { status: query.status }),
      ...(query.customerId && { customerId: query.customerId }),
      ...(query.search && {
        OR: [
          { quotationNumber: { contains: query.search.trim(), mode: 'insensitive' } },
          { customer: { name: { contains: query.search.trim(), mode: 'insensitive' } } },
          { customer: { phone: { contains: query.search.trim(), mode: 'insensitive' } } },
        ],
      }),
    };

    const [items, total] = await Promise.all([
      this.db.quotation.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: this.includeQuotationRelations(),
      }),
      this.db.quotation.count({ where }),
    ]);

    return {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getQuotationById(merchantId: string, id: string) {
    const quotation = await this.db.quotation.findFirst({
      where: { id, merchantId },
      include: this.includeQuotationRelations(),
    });
    if (!quotation) {
      throw new NotFoundException(`Quotation ${id} not found.`);
    }
    return quotation;
  }

  async cancelQuotation(merchantId: string, id: string) {
    const existing = await this.db.quotation.findFirst({
      where: { id, merchantId },
    });
    if (!existing) {
      throw new NotFoundException(`Quotation ${id} not found.`);
    }
    if (existing.status === QuotationStatus.CONVERTED) {
      throw new BadRequestException('A fully converted quotation cannot be cancelled.');
    }
    return this.db.quotation.update({
      where: { id },
      data: { status: QuotationStatus.CANCELLED },
      include: this.includeQuotationRelations(),
    });
  }

  async convertToSale(
    merchantId: string,
    quotationId: string,
    dto: ConvertQuotationToSaleDto,
    cashierId: string,
  ) {
    const quotation = await this.db.quotation.findFirst({
      where: { id: quotationId, merchantId },
      include: { items: true },
    });

    if (!quotation) {
      throw new NotFoundException(`Quotation ${quotationId} not found.`);
    }
    if (quotation.status === QuotationStatus.CANCELLED) {
      throw new BadRequestException(`Quotation ${quotation.quotationNumber} has been cancelled.`);
    }
    if (quotation.status === QuotationStatus.CONVERTED) {
      throw new BadRequestException(`Quotation ${quotation.quotationNumber} has already been fully converted.`);
    }

    const qItemMap = new Map(quotation.items.map((item) => [item.id, item]));
    const checkoutItems = dto.items.map((sel) => {
      const qItem = qItemMap.get(sel.quotationItemId);
      if (!qItem) {
        throw new BadRequestException(
          `Quotation item ${sel.quotationItemId} does not belong to quotation ${quotation.quotationNumber}.`,
        );
      }

      const remainingQty = Math.max(
        0,
        Math.round((Number(qItem.quantity) - Number(qItem.convertedQuantity)) * 1000) / 1000,
      );
      if (remainingQty <= 0) {
        throw new BadRequestException(`Quotation item ${qItem.id} has already been fully converted.`);
      }

      const targetQty = sel.quantity !== undefined ? Number(sel.quantity) : remainingQty;
      if (targetQty <= 0 || targetQty > remainingQty + 0.0001) {
        throw new BadRequestException(
          `Requested quantity (${targetQty}) exceeds remaining quoted quantity (${remainingQty}).`,
        );
      }

      const quotedDisc = Number(qItem.discountAmount || 0);
      const proportionalDisc =
        sel.discountAmount !== undefined
          ? Number(sel.discountAmount)
          : Math.round((quotedDisc * (targetQty / Number(qItem.quantity))) * 100) / 100;

      return {
        variantId: qItem.variantId,
        quotationItemId: qItem.id,
        quantity: targetQty,
        unitPrice: sel.unitPrice !== undefined ? Number(sel.unitPrice) : Number(qItem.unitPrice),
        discountAmount: proportionalDisc,
        batchId: sel.batchId,
      };
    });

    const sale = await this.checkoutService.checkout(
      merchantId,
      {
        branchId: dto.branchId || quotation.branchId,
        warehouseId: dto.warehouseId || quotation.warehouseId || undefined,
        posTerminalId: dto.posTerminalId,
        cashSessionId: dto.cashSessionId,
        customerId: dto.customerId || quotation.customerId || undefined,
        invoiceNumber: dto.invoiceNumber,
        quotationId: quotation.id,
        cartDiscountAmount: dto.cartDiscountAmount ?? 0,
        items: checkoutItems,
        payments: dto.payments,
      },
      cashierId,
    );

    const updatedQuotation = await this.getQuotationById(merchantId, quotation.id);
    return { sale, quotation: updatedQuotation };
  }
}
