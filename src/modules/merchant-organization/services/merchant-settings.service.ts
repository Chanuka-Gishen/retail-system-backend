import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { UpdateMerchantSettingsDto } from '../dto/settings.dto';
import { AuditAction } from '@/common/types';

@Injectable()
export class MerchantSettingsService {
  constructor(private db: DatabaseService) {}

  async getSettings(merchantId: string) {
    const merchant = await this.db.merchant.findUnique({
      where: { id: merchantId },
      select: {
        id: true,
        code: true,
        businessName: true,
        tradeName: true,
        currency: true,
        timezone: true,
        shopType: true,
        loyaltyPointValue: true,
        loyaltyEarnAmount: true,
        exchangeVoucherExpiryHours: true,
      },
    });

    if (!merchant) {
      throw new NotFoundException('Merchant organization not found.');
    }

    return {
      merchantId: merchant.id,
      code: merchant.code,
      businessName: merchant.businessName,
      tradeName: merchant.tradeName,
      currency: merchant.currency,
      timezone: merchant.timezone,
      shopType: merchant.shopType || 'RETAIL',
      loyaltyPointValue: Number(merchant.loyaltyPointValue ?? 1),
      loyaltyEarnAmount: Number(merchant.loyaltyEarnAmount ?? 100),
      exchangeVoucherExpiryHours: Number(merchant.exchangeVoucherExpiryHours ?? 24),
    };
  }

  async updateSettings(merchantId: string, dto: UpdateMerchantSettingsDto, actorId: string) {
    const existing = await this.db.merchant.findUnique({
      where: { id: merchantId },
      select: {
        id: true,
        shopType: true,
        loyaltyPointValue: true,
        loyaltyEarnAmount: true,
        exchangeVoucherExpiryHours: true,
      },
    });
    if (!existing) {
      throw new NotFoundException('Merchant organization not found.');
    }

    const updated = await this.db.$transaction(async (tx) => {
      const m = await tx.merchant.update({
        where: { id: merchantId },
        data: {
          ...(dto.shopType !== undefined ? { shopType: dto.shopType as any } : {}),
          ...(dto.loyaltyPointValue !== undefined ? { loyaltyPointValue: dto.loyaltyPointValue } : {}),
          ...(dto.loyaltyEarnAmount !== undefined ? { loyaltyEarnAmount: dto.loyaltyEarnAmount } : {}),
          ...(dto.exchangeVoucherExpiryHours !== undefined
            ? { exchangeVoucherExpiryHours: dto.exchangeVoucherExpiryHours }
            : {}),
        },
        select: {
          id: true,
          code: true,
          businessName: true,
          tradeName: true,
          currency: true,
          timezone: true,
          shopType: true,
          loyaltyPointValue: true,
          loyaltyEarnAmount: true,
          exchangeVoucherExpiryHours: true,
        },
      });

      await tx.auditLog.create({
        data: {
          merchantId,
          actorId,
          actorType: 'MERCHANT_USER',
          action: AuditAction.UPDATE as any,
          entityType: 'MerchantSettings',
          entityId: merchantId,
          oldValues: {
            shopType: existing.shopType,
            loyaltyPointValue: Number(existing.loyaltyPointValue),
            loyaltyEarnAmount: Number(existing.loyaltyEarnAmount),
            exchangeVoucherExpiryHours: existing.exchangeVoucherExpiryHours,
          },
          newValues: {
            shopType: m.shopType,
            loyaltyPointValue: Number(m.loyaltyPointValue),
            loyaltyEarnAmount: Number(m.loyaltyEarnAmount),
            exchangeVoucherExpiryHours: m.exchangeVoucherExpiryHours,
          },
        },
      });

      return m;
    });

    return {
      merchantId: updated.id,
      code: updated.code,
      businessName: updated.businessName,
      tradeName: updated.tradeName,
      currency: updated.currency,
      timezone: updated.timezone,
      shopType: updated.shopType || 'RETAIL',
      loyaltyPointValue: Number(updated.loyaltyPointValue),
      loyaltyEarnAmount: Number(updated.loyaltyEarnAmount),
      exchangeVoucherExpiryHours: Number(updated.exchangeVoucherExpiryHours),
    };
  }
}
