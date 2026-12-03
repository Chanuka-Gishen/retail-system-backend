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
import { ProductService } from '../services/product.service';
import {
  CreateProductDto,
  UpdateProductDto,
  CreateVariantItemDto,
  UpdateVariantDto,
} from '../dto/product.dto';
import { ListProductsQueryDto } from '../dto/catalog-query.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUserContext } from '@/common/types';

@ApiTags('Catalog - Products')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('catalog')
export class ProductController {
  constructor(private productService: ProductService) {}

  @Get('products')
  @RequirePermissions(
    'catalog.product.view',
    'catalog.product.manage',
    'catalog.pricing.manage',
    'pos.sale.create',
    'purchasing.order.manage',
    'purchasing.grn.create',
    'inventory.balance.view',
  )
  @ApiOperation({ summary: 'List and filter catalog items' })
  @ApiResponse({ status: 200, description: 'Paginated list of items' })
  async listProducts(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query() query: ListProductsQueryDto,
  ) {
    return this.productService.listProducts(user.merchantId!, query);
  }

  @Get('variants')
  @RequirePermissions(
    'catalog.product.view',
    'catalog.product.manage',
    'catalog.pricing.manage',
    'pos.sale.create',
    'purchasing.order.manage',
    'purchasing.grn.create',
    'purchasing.invoice.manage',
    'inventory.balance.view',
    'inventory.transfer.create',
  )
  @ApiOperation({ summary: 'List and filter catalog item variants' })
  @ApiResponse({ status: 200, description: 'Paginated list of item variants' })
  async listVariants(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query() query: ListProductsQueryDto,
  ) {
    return this.productService.listVariants(user.merchantId!, query);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'Get full product details including variants and stock balances' })
  async getProductById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.productService.getProductById(user.merchantId!, id);
  }

  @Post('products')
  @RequirePermissions('catalog.product.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create new catalog product and variants (verifies plan maxProducts limit)' })
  async createProduct(
    @Body() dto: CreateProductDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.productService.createProduct(user.merchantId!, dto, user.userId);
  }

  @Put('products/:id')
  @RequirePermissions('catalog.product.manage')
  @ApiOperation({ summary: 'Update catalog product master details' })
  async updateProduct(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.productService.updateProduct(user.merchantId!, id, dto, user.userId);
  }

  @Post('products/:id/variants')
  @RequirePermissions('catalog.product.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Add a new variant to an existing product' })
  async addVariant(
    @Param('id') productId: string,
    @Body() dto: CreateVariantItemDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.productService.addVariant(user.merchantId!, productId, dto, user.userId);
  }

  @Put('variants/:variantId')
  @RequirePermissions('catalog.product.manage', 'catalog.pricing.manage')
  @ApiOperation({ summary: 'Update product variant pricing and barcode' })
  async updateVariant(
    @Param('variantId') variantId: string,
    @Body() dto: UpdateVariantDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.productService.updateVariant(user.merchantId!, variantId, dto, user.userId);
  }
}
