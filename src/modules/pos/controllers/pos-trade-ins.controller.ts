import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PosTradeInsService } from '../services/pos-trade-ins.service';
import { CreateTradeInDto, ListTradeInsQueryDto } from '../dto/trade-in.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUserContext } from '@/common/types';

@ApiTags('POS & Sales - Device Trade-In')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('pos/trade-ins')
export class PosTradeInsController {
  constructor(private tradeInsService: PosTradeInsService) {}

  @Get('lookup')
  @RequirePermissions('pos.sale.view', 'pos.sale.create', 'pos.return.process')
  @ApiOperation({ summary: 'Lookup original invoice, IMEI/Serial, or catalog item for Trade-In intake' })
  async lookup(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query('q') q: string,
  ) {
    return this.tradeInsService.lookupForTradeIn(user.merchantId!, q);
  }

  @Post()
  @RequirePermissions('pos.sale.create', 'pos.sale.view', 'pos.return.process')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Record device trade-in (restocks at reduced valuation price and applies to new purchase or issues Credit Note)',
  })
  async createTradeIn(
    @Body() dto: CreateTradeInDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.tradeInsService.createTradeIn(user.merchantId!, dto, user.userId);
  }

  @Get()
  @RequirePermissions('pos.sale.view', 'pos.sale.create', 'pos.return.process')
  @ApiOperation({ summary: 'List device trade-ins with period and status filters' })
  async listTradeIns(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query() query: ListTradeInsQueryDto,
  ) {
    return this.tradeInsService.listTradeIns(user.merchantId!, query);
  }

  @Get(':id')
  @RequirePermissions('pos.sale.view', 'pos.sale.create', 'pos.return.process')
  @ApiOperation({ summary: 'Get detailed Trade-In valuation and settlement record' })
  async getTradeInById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.tradeInsService.getTradeInById(user.merchantId!, id);
  }
}
