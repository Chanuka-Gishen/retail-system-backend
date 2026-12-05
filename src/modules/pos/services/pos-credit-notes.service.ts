import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import {
  ApplyCreditNoteDto,
  CreateCreditNoteDto,
  ListCreditNotesQueryDto,
} from '../dto/credit-note.dto';
import { PosCheckoutService } from './pos-checkout.service';
import {
  CreditNoteStatus,
  MovementType,
  Prisma,
} from '@prisma/client';
import { generateSequentialCode } from '../../../common/utils/sequence';

@Injectable()
export class PosCreditNotesService {
  constructor(
    private db: DatabaseService,
    private checkoutService: PosCheckoutService,
  ) {}

  async createCreditNote(
    merchantId: string,
    dto: CreateCreditNoteDto,
    actorId: string,
  ) {
    const branch = await this.db.branch.findFirst({
      where: { id: dto.branchId, merchantId, isActive: true },
    });
    if (!branch) {
      throw new NotFoundException(`Branch ${dto.branchId} not found.`);
    }

    let customerId = dto.customerId;
    if (dto.saleId) {
      const sale = await this.db.sale.findFirst({
        where: { id: dto.saleId, merchantId },
        select: { id: true, customerId: true },
      });
      if (!sale) {
        throw new NotFoundException(`Sales invoice ${dto.saleId} not found.`);
      }
      if (!customerId && sale.customerId) {
        customerId = sale.customerId;
      }
    }

    if (customerId) {
      const cust = await this.db.customer.findFirst({
        where: { id: customerId, merchantId },
        select: { id: true },
      });
      if (!cust) {
        throw new NotFoundException(`Customer ${customerId} not found.`);
      }
    }

    let warehouseId = dto.warehouseId || branch.defaultWarehouseId;
    if (!warehouseId) {
      const mainWh = await this.db.warehouse.findFirst({
        where: { merchantId, isActive: true },
        orderBy: [{ isMain: 'desc' }, { createdAt: 'asc' }],
      });
      warehouseId = mainWh?.id;
    }

    // Validate variant references if provided
    const variantIds = dto.items
      .map((i) => i.variantId)
      .filter((id): id is string => Boolean(id));
    const variants = variantIds.length
      ? await this.db.productVariant.findMany({
          where: { id: { in: variantIds }, merchantId },
          select: { id: true, costPrice: true, sku: true },
        })
      : [];
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    let subtotal = 0;
    const lineRows = dto.items.map((item) => {
      if (item.variantId && !variantMap.has(item.variantId)) {
        throw new BadRequestException(`Catalog variant ${item.variantId} not found.`);
      }
      const lineTotal = Math.round(Number(item.quantity) * Number(item.unitPrice) * 100) / 100;
      subtotal += lineTotal;
      return {
        variantId: item.variantId || null,
        description: item.description.trim(),
        imeiNumber: item.imeiNumber?.trim() || null,
        serialNumber: item.serialNumber?.trim() || null,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        lineTotal,
        restockToInventory: Boolean(item.restockToInventory && item.variantId),
      };
    });

    subtotal = Math.round(subtotal * 100) / 100;
    const taxAmount = Math.round(Number(dto.taxAmount ?? 0) * 100) / 100;
    const totalAmount = Math.round((subtotal + taxAmount) * 100) / 100;

    if (totalAmount <= 0) {
      throw new BadRequestException('Credit note total amount must be greater than zero.');
    }

    const cnCount = await this.db.customerCreditNote.count({ where: { merchantId } });
    const creditNoteNumber = await generateSequentialCode(
      `CN-${branch.code}`,
      cnCount,
      async (candidate) => {
        const match = await this.db.customerCreditNote.findUnique({
          where: {
            merchantId_creditNoteNumber: { merchantId, creditNoteNumber: candidate },
          },
          select: { id: true },
        });
        return Boolean(match);
      },
      5,
    );

    const created = await this.db.$transaction(async (tx: Prisma.TransactionClient) => {
      const creditNote = await tx.customerCreditNote.create({
        data: {
          merchantId,
          branchId: branch.id,
          warehouseId: warehouseId || null,
          customerId: customerId || null,
          saleId: dto.saleId || null,
          createdById: actorId,
          creditNoteNumber,
          sourceType: dto.sourceType || 'SALES_ADJUSTMENT',
          reason: dto.reason?.trim() || null,
          subtotal,
          taxAmount,
          totalAmount,
          appliedAmount: 0,
          remainingAmount: totalAmount,
          status: CreditNoteStatus.OPEN,
          expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
          items: {
            create: lineRows.map((lr) => ({
              merchantId,
              variantId: lr.variantId,
              description: lr.description,
              imeiNumber: lr.imeiNumber,
              serialNumber: lr.serialNumber,
              quantity: lr.quantity,
              unitPrice: lr.unitPrice,
              lineTotal: lr.lineTotal,
              restockToInventory: lr.restockToInventory,
            })),
          },
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          warehouse: { select: { id: true, code: true, name: true } },
          customer: { select: { id: true, name: true, phone: true } },
          sale: { select: { id: true, invoiceNumber: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          items: true,
        },
      });

      // Restock items if requested
      if (warehouseId) {
        for (const lr of lineRows) {
          if (!lr.restockToInventory || !lr.variantId) continue;

          let balance = await tx.stockBalance.findUnique({
            where: {
              merchantId_warehouseId_variantId: {
                merchantId,
                warehouseId,
                variantId: lr.variantId,
              },
            },
          });

          if (!balance) {
            balance = await tx.stockBalance.create({
              data: {
                merchantId,
                warehouseId,
                variantId: lr.variantId,
                quantityOnHand: lr.quantity,
                quantityAllocated: 0,
                quantityAvailable: lr.quantity,
              },
            });
          } else {
            const alloc = Number(balance.quantityAllocated || 0);
            const newOnHand = Number(balance.quantityOnHand) + lr.quantity;
            const newAvailable = Math.max(0, newOnHand - alloc);
            balance = await tx.stockBalance.update({
              where: { id: balance.id },
              data: {
                quantityOnHand: newOnHand,
                quantityAvailable: newAvailable,
              },
            });
          }

          const variant = variantMap.get(lr.variantId);
          await tx.inventoryMovement.create({
            data: {
              merchantId,
              warehouseId,
              variantId: lr.variantId,
              movementType: MovementType.SALE_RETURN,
              quantity: lr.quantity,
              unitCost: variant ? Number(variant.costPrice) : lr.unitPrice,
              runningBalance: balance.quantityOnHand,
              referenceType: 'CREDIT_NOTE',
              referenceId: creditNote.id,
              notes: `Credit Note ${creditNoteNumber} restock: ${lr.description}`,
              createdById: actorId,
            },
          });
        }
      }

      return creditNote;
    });

    // Optionally apply immediately to a PARTIALLY_PAID invoice
    if (dto.applyToSaleId) {
      await this.checkoutService.recordInvoicePayment(
        merchantId,
        dto.applyToSaleId,
        { creditNoteId: created.id },
        actorId,
      );
      return this.getCreditNoteById(merchantId, created.id);
    }

    return created;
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

  async listCreditNotes(merchantId: string, query: ListCreditNotesQueryDto) {
    const { customerId, status, period, search, page = 1, limit = 20 } = query;
    const skip = (page - 1) * limit;
    const dateRange = this.resolvePeriodBounds(period);

    const where: Prisma.CustomerCreditNoteWhereInput = {
      merchantId,
      ...(customerId && { customerId }),
      ...(status && { status }),
      ...(dateRange && { createdAt: dateRange }),
      ...(search && {
        OR: [
          { creditNoteNumber: { contains: search, mode: 'insensitive' } },
          { reason: { contains: search, mode: 'insensitive' } },
          { customer: { name: { contains: search, mode: 'insensitive' } } },
          { customer: { phone: { contains: search, mode: 'insensitive' } } },
        ],
      }),
    };

    const [total, items, agg] = await Promise.all([
      this.db.customerCreditNote.count({ where }),
      this.db.customerCreditNote.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          customer: { select: { id: true, name: true, phone: true } },
          sale: { select: { id: true, invoiceNumber: true } },
          createdBy: { select: { id: true, firstName: true, lastName: true } },
          items: true,
        },
      }),
      this.db.customerCreditNote.aggregate({
        where,
        _sum: { totalAmount: true, remainingAmount: true, appliedAmount: true },
      }),
    ]);

    return {
      items,
      summary: {
        totalCount: total,
        totalIssued: Number(agg._sum.totalAmount || 0),
        totalApplied: Number(agg._sum.appliedAmount || 0),
        totalRemaining: Number(agg._sum.remainingAmount || 0),
      },
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getCreditNoteById(merchantId: string, id: string) {
    const cn = await this.db.customerCreditNote.findFirst({
      where: { id, merchantId },
      include: {
        branch: true,
        warehouse: true,
        customer: true,
        sale: { select: { id: true, invoiceNumber: true, totalAmount: true } },
        createdBy: { select: { id: true, firstName: true, lastName: true } },
        items: true,
        tradeIn: true,
      },
    });
    if (!cn) {
      throw new NotFoundException(`Credit Note ${id} not found.`);
    }
    return cn;
  }

  async applyCreditNoteToInvoice(
    merchantId: string,
    id: string,
    dto: ApplyCreditNoteDto,
    actorId: string,
  ) {
    return this.checkoutService.recordInvoicePayment(
      merchantId,
      dto.saleId,
      {
        creditNoteId: id,
        creditNoteAmount: dto.amount,
      },
      actorId,
    );
  }

  async voidCreditNote(merchantId: string, id: string) {
    const cn = await this.db.customerCreditNote.findFirst({
      where: { id, merchantId },
    });
    if (!cn) {
      throw new NotFoundException(`Credit Note ${id} not found.`);
    }
    if (Number(cn.appliedAmount) > 0) {
      throw new BadRequestException(
        `Credit Note ${cn.creditNoteNumber} already has LKR ${Number(cn.appliedAmount).toFixed(2)} applied and cannot be voided.`,
      );
    }
    if (cn.status === CreditNoteStatus.VOIDED) {
      throw new BadRequestException(`Credit Note ${cn.creditNoteNumber} is already voided.`);
    }
    return this.db.customerCreditNote.update({
      where: { id: cn.id },
      data: {
        status: CreditNoteStatus.VOIDED,
        remainingAmount: 0,
      },
    });
  }
}
