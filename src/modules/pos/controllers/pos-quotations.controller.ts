import {
  Controller,
  Get,
  Post,
  Put,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { PosQuotationsService } from '../services/pos-quotations.service';
import {
  CreateQuotationDto,
  UpdateQuotationDto,
  ConvertQuotationToSaleDto,
  ListQuotationsQueryDto,
} from '../dto/quotation.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUserContext } from '@/common/types';

@ApiTags('POS - Quotations')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('pos/quotations')
export class PosQuotationsController {
  constructor(private quotationsService: PosQuotationsService) {}

  @Post()
  @RequirePermissions('pos.sale.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a quotation invoice (with custom unit prices, no stock deduction)' })
  @ApiResponse({ status: 201, description: 'Quotation created successfully' })
  async createQuotation(
    @Body() dto: CreateQuotationDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.quotationsService.createQuotation(user.merchantId!, dto, user.userId);
  }

  @Get()
  @RequirePermissions('pos.sale.view', 'pos.sale.create')
  @ApiOperation({ summary: 'List and filter quotation invoices' })
  async listQuotations(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query() query: ListQuotationsQueryDto,
  ) {
    return this.quotationsService.listQuotations(user.merchantId!, query);
  }

  @Get(':id')
  @RequirePermissions('pos.sale.view', 'pos.sale.create')
  @ApiOperation({ summary: 'Get quotation invoice details with line items' })
  async getQuotationById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.quotationsService.getQuotationById(user.merchantId!, id);
  }

  @Put(':id')
  @RequirePermissions('pos.sale.create')
  @ApiOperation({ summary: 'Update an open quotation invoice' })
  async updateQuotation(
    @Param('id') id: string,
    @Body() dto: UpdateQuotationDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.quotationsService.updateQuotation(user.merchantId!, id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions('pos.sale.create')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an open or partially converted quotation' })
  async cancelQuotation(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.quotationsService.cancelQuotation(user.merchantId!, id);
  }

  @Post(':id/convert')
  @RequirePermissions('pos.sale.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Convert selected quotation items into a completed POS sale' })
  async convertToSale(
    @Param('id') id: string,
    @Body() dto: ConvertQuotationToSaleDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.quotationsService.convertToSale(user.merchantId!, id, dto, user.userId);
  }
}
