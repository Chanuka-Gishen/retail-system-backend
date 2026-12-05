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
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { PosCheckoutService } from '../services/pos-checkout.service';
import {
  CreateCheckoutDto,
  CreateSalesInvoiceDto,
  ListSalesQueryDto,
  RecordInvoicePaymentDto,
} from '../dto/checkout.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUserContext } from '@/common/types';

@ApiTags('POS - Checkout & Sales')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('pos')
export class PosCheckoutController {
  constructor(private checkoutService: PosCheckoutService) {}

  @Post('checkout')
  @RequirePermissions('pos.sale.create')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Process atomic POS checkout sale with stock deduction and payment verification',
  })
  @ApiResponse({ status: 201, description: 'Sale processed successfully' })
  @ApiResponse({ status: 400, description: 'Insufficient stock or invalid tender payment' })
  async checkout(
    @Body() dto: CreateCheckoutDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.checkoutService.checkout(user.merchantId!, dto, user.userId);
  }

  @Post('sales/invoices')
  @RequirePermissions('pos.sale.create', 'pos.sale.view')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a standalone Sales Invoice (no POS session required; supports partial payments)',
  })
  async createSalesInvoice(
    @Body() dto: CreateSalesInvoiceDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.checkoutService.createSalesInvoice(user.merchantId!, dto, user.userId);
  }

  @Post('sales/:id/payments')
  @RequirePermissions('pos.sale.create', 'pos.sale.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Record a partial or full installment payment against a PARTIALLY_PAID sales invoice',
  })
  async recordInvoicePayment(
    @Param('id') id: string,
    @Body() dto: RecordInvoicePaymentDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.checkoutService.recordInvoicePayment(user.merchantId!, id, dto, user.userId);
  }

  @Get('sales')
  @RequirePermissions('pos.sale.view', 'pos.sale.create', 'pos.return.process', 'reports.branch.view', 'sales.reports.view')
  @ApiOperation({ summary: 'List and filter sales transactions' })
  @ApiResponse({ status: 200, description: 'Paginated list of sales' })
  async listSales(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query() query: ListSalesQueryDto,
  ) {
    return this.checkoutService.listSales(user.merchantId!, query);
  }

  @Get('sales/:id')
  @RequirePermissions('pos.sale.view', 'pos.sale.create', 'pos.return.process')
  @ApiOperation({ summary: 'Get detailed sale transaction with items and payments' })
  @ApiResponse({ status: 200, description: 'Sale transaction details' })
  @ApiResponse({ status: 404, description: 'Sale not found' })
  async getSaleById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.checkoutService.getSaleById(user.merchantId!, id);
  }

  @Get('sales/:id/receipt')
  @ApiOperation({ summary: 'Get print-ready receipt object for POS thermal printer' })
  @ApiResponse({ status: 200, description: 'Receipt data structure' })
  @ApiResponse({ status: 404, description: 'Sale not found' })
  async getReceipt(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.checkoutService.getReceipt(user.merchantId!, id);
  }
}
