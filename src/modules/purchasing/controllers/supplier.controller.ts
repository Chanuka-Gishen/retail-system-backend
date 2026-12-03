import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { SupplierService } from '../services/supplier.service';
import {
  CreateSupplierDto,
  UpdateSupplierDto,
  UpdateSupplierStatusDto,
  CreateSupplierContactDto,
  UpdateSupplierContactDto,
  CreateSupplierCategoryDto,
  UpdateSupplierCategoryDto,
  ListSuppliersQueryDto,
} from '../dto/supplier.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { MerchantOwnerGuard } from '../../../common/guards/merchant-owner.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUserContext } from '@/common/types';

@ApiTags('Purchasing - Suppliers')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('purchasing/suppliers')
export class SupplierController {
  constructor(private supplierService: SupplierService) {}

  @Get()
  @RequirePermissions(
    'purchasing.supplier.manage',
    'purchasing.order.manage',
    'purchasing.grn.create',
    'purchasing.invoice.manage',
    'purchasing.payments.manage',
    'purchasing.reports.view',
  )
  @ApiOperation({ summary: 'List and search suppliers' })
  @ApiResponse({ status: 200, description: 'Paginated list of suppliers' })
  async listSuppliers(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query() query: ListSuppliersQueryDto,
  ) {
    return this.supplierService.listSuppliers(user.merchantId!, query);
  }

  @Get('categories')
  @ApiOperation({ summary: 'List supplier categories' })
  async listCategories(@CurrentUser() user: AuthenticatedUserContext) {
    return this.supplierService.listCategories(user.merchantId!);
  }

  @Post('categories')
  @UseGuards(MerchantOwnerGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create supplier category (Merchant Owner only)' })
  async createCategory(
    @Body() dto: CreateSupplierCategoryDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.createCategory(user.merchantId!, dto);
  }

  @Put('categories/:id')
  @UseGuards(MerchantOwnerGuard)
  @ApiOperation({ summary: 'Update supplier category (Merchant Owner only)' })
  async updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierCategoryDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.updateCategory(user.merchantId!, id, dto);
  }

  @Get(':id/dashboard')
  @ApiOperation({ summary: 'Get live KPI dashboard for supplier' })
  @ApiResponse({ status: 200, description: 'Supplier dashboard metrics and history' })
  async getSupplierDashboard(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.getSupplierDashboard(user.merchantId!, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get supplier details by ID with recent orders and GRNs' })
  @ApiResponse({ status: 200, description: 'Supplier profile' })
  async getSupplierById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.getSupplierById(user.merchantId!, id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create new supplier profile' })
  @ApiResponse({ status: 201, description: 'Supplier created' })
  async createSupplier(
    @Body() dto: CreateSupplierDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.createSupplier(user.merchantId!, dto, user.userId);
  }

  @Put(':id')
  @UseGuards(MerchantOwnerGuard)
  @ApiOperation({ summary: 'Update supplier details (Merchant Owner only)' })
  @ApiResponse({ status: 200, description: 'Supplier updated' })
  async updateSupplier(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.updateSupplier(user.merchantId!, id, dto);
  }

  @Put(':id/status')
  @UseGuards(MerchantOwnerGuard)
  @ApiOperation({ summary: 'Update supplier status (Merchant Owner only)' })
  async updateSupplierStatus(
    @Param('id') id: string,
    @Body() dto: UpdateSupplierStatusDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.updateSupplierStatus(user.merchantId!, id, dto);
  }

  @Post(':id/contacts')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add contact to supplier' })
  async addContact(
    @Param('id') supplierId: string,
    @Body() dto: CreateSupplierContactDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.addContact(user.merchantId!, supplierId, dto);
  }

  @Put(':id/contacts/:contactId')
  @UseGuards(MerchantOwnerGuard)
  @ApiOperation({ summary: 'Update supplier contact (Merchant Owner only)' })
  async updateContact(
    @Param('id') supplierId: string,
    @Param('contactId') contactId: string,
    @Body() dto: UpdateSupplierContactDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.updateContact(user.merchantId!, supplierId, contactId, dto);
  }

  @Delete(':id/contacts/:contactId')
  @UseGuards(MerchantOwnerGuard)
  @ApiOperation({ summary: 'Remove contact from supplier (Merchant Owner only)' })
  async deleteContact(
    @Param('id') supplierId: string,
    @Param('contactId') contactId: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.supplierService.deleteContact(user.merchantId!, supplierId, contactId);
  }
}
