import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { CreateBranchDto, UpdateBranchDto } from '../dto/branch.dto';
import { AuditAction } from '@/common/types';

@Injectable()
export class BranchService {
  private readonly logger = new Logger(BranchService.name);

  constructor(private db: DatabaseService) {}

  async listBranches(merchantId: string) {
    return this.db.branch.findMany({
      where: { merchantId },
      orderBy: { createdAt: 'asc' },
      include: {
        defaultWarehouse: {
          select: { id: true, code: true, name: true },
        },
        _count: {
          select: { posTerminals: true, sales: true },
        },
      },
    });
  }

  async getBranchById(merchantId: string, id: string) {
    const branch = await this.db.branch.findFirst({
      where: { id, merchantId },
      include: {
        defaultWarehouse: true,
        posTerminals: true,
      },
    });

    if (!branch) {
      throw new NotFoundException(`Branch ${id} not found.`);
    }

    return branch;
  }

  async createBranch(merchantId: string, dto: CreateBranchDto, actorId: string) {
    // 1. Check Subscription Plan maxBranches Limit (fallback to 1 if no plan record)
    const activeSub = await this.db.merchantSubscription.findFirst({
      where: { merchantId },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });

    const maxBranches = activeSub?.plan?.maxBranches ?? 1;
    const planName = activeSub?.plan?.name ?? 'Default Starter Limit';
    const branchCount = await this.db.branch.count({ where: { merchantId } });
    if (branchCount >= maxBranches) {
      throw new ForbiddenException(
        `Branch limit reached (${maxBranches} branches max for ${planName}). Please upgrade your plan.`,
      );
    }

    // 2. Validate Default Warehouse belongs to Merchant (if provided)
    if (dto.defaultWarehouseId) {
      const wh = await this.db.warehouse.findFirst({
        where: { id: dto.defaultWarehouseId, merchantId },
      });
      if (!wh) {
        throw new NotFoundException(`Default warehouse ${dto.defaultWarehouseId} not found.`);
      }
    }

    // 3. Check Code Uniqueness within Merchant
    const existing = await this.db.branch.findUnique({
      where: {
        merchantId_code: {
          merchantId,
          code: dto.code.trim().toUpperCase(),
        },
      },
    });

    if (existing) {
      throw new ConflictException(`Branch with code ${dto.code} already exists.`);
    }

    // 4. Create Branch
    const branch = await this.db.$transaction(async (tx) => {
      if (dto.isMain) {
        await tx.branch.updateMany({
          where: { merchantId, isMain: true },
          data: { isMain: false },
        });
      }

      const b = await tx.branch.create({
        data: {
          merchantId,
          code: dto.code.trim().toUpperCase(),
          name: dto.name.trim(),
          address: dto.address?.trim() || null,
          phone: dto.phone?.trim() || null,
          isMain: dto.isMain ?? false,
          defaultWarehouseId: dto.defaultWarehouseId || null,
          isActive: true,
        },
      });

      // Keep Merchant Owners' explicit branch access synchronized with newly created store
      const ownerUsers = await tx.merchantUser.findMany({
        where: { merchantId, OR: [{ role: 'MERCHANT_OWNER' }, { isOwner: true }] },
        select: { id: true, branchAccess: { select: { id: true }, take: 1 } },
      });
      const ownersToGrant = ownerUsers.filter((u) => u.branchAccess.length > 0);
      if (ownersToGrant.length > 0) {
        await tx.merchantUserBranchAccess.createMany({
          data: ownersToGrant.map((u) => ({ merchantUserId: u.id, branchId: b.id })),
          skipDuplicates: true,
        });
      }

      await tx.auditLog.create({
        data: {
          merchantId,
          actorId,
          actorType: 'MERCHANT_USER',
          action: AuditAction.CREATE as any,
          entityType: 'Branch',
          entityId: b.id,
          newValues: { code: b.code, name: b.name, isMain: b.isMain },
        },
      });

      return b;
    });

    this.logger.log(`Created branch ${branch.code} for merchant ${merchantId}`);
    return branch;
  }

  async updateBranch(merchantId: string, id: string, dto: UpdateBranchDto, actorId: string) {
    const branch = await this.db.branch.findFirst({ where: { id, merchantId } });
    if (!branch) {
      throw new NotFoundException(`Branch ${id} not found.`);
    }

    if (dto.defaultWarehouseId) {
      const wh = await this.db.warehouse.findFirst({
        where: { id: dto.defaultWarehouseId, merchantId },
      });
      if (!wh) {
        throw new NotFoundException(`Default warehouse ${dto.defaultWarehouseId} not found.`);
      }
    }

    const updated = await this.db.$transaction(async (tx) => {
      if (dto.isMain === true) {
        await tx.branch.updateMany({
          where: { merchantId, isMain: true, id: { not: id } },
          data: { isMain: false },
        });
      }

      const b = await tx.branch.update({
        where: { id },
        data: {
          ...(dto.name ? { name: dto.name.trim() } : {}),
          ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone?.trim() || null } : {}),
          ...(dto.isMain !== undefined ? { isMain: dto.isMain } : {}),
          ...(dto.defaultWarehouseId !== undefined ? { defaultWarehouseId: dto.defaultWarehouseId || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          merchantId,
          actorId,
          actorType: 'MERCHANT_USER',
          action: AuditAction.UPDATE as any,
          entityType: 'Branch',
          entityId: b.id,
          oldValues: { name: branch.name, isMain: branch.isMain, isActive: branch.isActive },
          newValues: { name: b.name, isMain: b.isMain, isActive: b.isActive },
        },
      });

      return b;
    });

    return updated;
  }
}
