import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { CreateWarehouseDto, UpdateWarehouseDto } from '../dto/warehouse.dto';
import { AuditAction } from '@/common/types';

@Injectable()
export class WarehouseService {
  private readonly logger = new Logger(WarehouseService.name);

  constructor(private db: DatabaseService) {}

  async listWarehouses(merchantId: string) {
    return this.db.warehouse.findMany({
      where: { merchantId },
      orderBy: { createdAt: 'asc' },
      include: {
        _count: {
          select: { stockBalances: true, inventoryMovements: true },
        },
      },
    });
  }

  async getWarehouseById(merchantId: string, id: string) {
    const warehouse = await this.db.warehouse.findFirst({
      where: { id, merchantId },
    });

    if (!warehouse) {
      throw new NotFoundException(`Warehouse ${id} not found.`);
    }

    return warehouse;
  }

  async createWarehouse(merchantId: string, dto: CreateWarehouseDto, actorId: string) {
    // 1. Check Subscription Plan maxWarehouses Limit (fallback to 1 if no plan record)
    const activeSub = await this.db.merchantSubscription.findFirst({
      where: { merchantId },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });

    const maxWarehouses = activeSub?.plan?.maxWarehouses ?? 1;
    const planName = activeSub?.plan?.name ?? 'Default Starter Limit';
    const warehouseCount = await this.db.warehouse.count({ where: { merchantId } });
    if (warehouseCount >= maxWarehouses) {
      throw new ForbiddenException(
        `Warehouse limit reached (${maxWarehouses} warehouses max for ${planName}). Please upgrade your plan.`,
      );
    }

    // 2. Check Code Uniqueness within Merchant
    const existing = await this.db.warehouse.findUnique({
      where: {
        merchantId_code: {
          merchantId,
          code: dto.code.trim().toUpperCase(),
        },
      },
    });

    if (existing) {
      throw new ConflictException(`Warehouse with code ${dto.code} already exists.`);
    }

    // 3. Create Warehouse
    const warehouse = await this.db.$transaction(async (tx) => {
      if (dto.isMain) {
        await tx.warehouse.updateMany({
          where: { merchantId, isMain: true },
          data: { isMain: false },
        });
      }

      const w = await tx.warehouse.create({
        data: {
          merchantId,
          code: dto.code.trim().toUpperCase(),
          name: dto.name.trim(),
          address: dto.address?.trim() || null,
          phone: dto.phone?.trim() || null,
          isMain: dto.isMain ?? false,
          isActive: true,
        },
      });

      // Keep Merchant Owners' explicit warehouse access synchronized with newly created warehouse
      const ownerUsers = await tx.merchantUser.findMany({
        where: { merchantId, OR: [{ role: 'MERCHANT_OWNER' }, { isOwner: true }] },
        select: { id: true, warehouseAccess: { select: { id: true }, take: 1 } },
      });
      const ownersToGrant = ownerUsers.filter((u) => u.warehouseAccess.length > 0);
      if (ownersToGrant.length > 0) {
        await tx.merchantUserWarehouseAccess.createMany({
          data: ownersToGrant.map((u) => ({ merchantUserId: u.id, warehouseId: w.id })),
          skipDuplicates: true,
        });
      }

      await tx.auditLog.create({
        data: {
          merchantId,
          actorId,
          actorType: 'MERCHANT_USER',
          action: AuditAction.CREATE as any,
          entityType: 'Warehouse',
          entityId: w.id,
          newValues: { code: w.code, name: w.name, isMain: w.isMain },
        },
      });

      return w;
    });

    this.logger.log(`Created warehouse ${warehouse.code} for merchant ${merchantId}`);
    return warehouse;
  }

  async updateWarehouse(
    merchantId: string,
    id: string,
    dto: UpdateWarehouseDto,
    actorId: string,
  ) {
    const warehouse = await this.db.warehouse.findFirst({ where: { id, merchantId } });
    if (!warehouse) {
      throw new NotFoundException(`Warehouse ${id} not found.`);
    }

    const updated = await this.db.$transaction(async (tx) => {
      if (dto.isMain === true) {
        await tx.warehouse.updateMany({
          where: { merchantId, isMain: true, id: { not: id } },
          data: { isMain: false },
        });
      }

      const w = await tx.warehouse.update({
        where: { id },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
          ...(dto.isMain !== undefined ? { isMain: dto.isMain } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          merchantId,
          actorId,
          actorType: 'MERCHANT_USER',
          action: AuditAction.UPDATE as any,
          entityType: 'Warehouse',
          entityId: w.id,
          oldValues: { name: warehouse.name, isMain: warehouse.isMain, isActive: warehouse.isActive },
          newValues: { name: w.name, isMain: w.isMain, isActive: w.isActive },
        },
      });

      return w;
    });

    return updated;
  }
}
