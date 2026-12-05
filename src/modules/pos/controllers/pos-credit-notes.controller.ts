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
import { PosCreditNotesService } from '../services/pos-credit-notes.service';
import {
  ApplyCreditNoteDto,
  CreateCreditNoteDto,
  ListCreditNotesQueryDto,
} from '../dto/credit-note.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TenantGuard } from '../../../common/guards/tenant.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AuthenticatedUserContext } from '@/common/types';

@ApiTags('Sales - Credit Notes')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
@Controller('sales/credit-notes')
export class PosCreditNotesController {
  constructor(private creditNotesService: PosCreditNotesService) {}

  @Post()
  @RequirePermissions('pos.sale.create', 'pos.sale.view', 'pos.return.process')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a customer sales credit note (with optional inventory restock)' })
  async createCreditNote(
    @Body() dto: CreateCreditNoteDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.creditNotesService.createCreditNote(user.merchantId!, dto, user.userId);
  }

  @Get()
  @RequirePermissions('pos.sale.view', 'pos.sale.create', 'pos.return.process', 'sales.reports.view')
  @ApiOperation({ summary: 'List sales credit notes with period and status filters' })
  async listCreditNotes(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query() query: ListCreditNotesQueryDto,
  ) {
    return this.creditNotesService.listCreditNotes(user.merchantId!, query);
  }

  @Get(':id')
  @RequirePermissions('pos.sale.view', 'pos.sale.create', 'pos.return.process')
  @ApiOperation({ summary: 'Get detailed credit note by ID' })
  async getCreditNoteById(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.creditNotesService.getCreditNoteById(user.merchantId!, id);
  }

  @Post(':id/apply')
  @RequirePermissions('pos.sale.create', 'pos.sale.view')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apply credit note balance toward a PARTIALLY_PAID sales invoice' })
  async applyCreditNote(
    @Param('id') id: string,
    @Body() dto: ApplyCreditNoteDto,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.creditNotesService.applyCreditNoteToInvoice(user.merchantId!, id, dto, user.userId);
  }

  @Post(':id/void')
  @RequirePermissions('pos.sale.void', 'pos.sale.create', 'pos.return.process')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Void an unused OPEN credit note' })
  async voidCreditNote(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUserContext,
  ) {
    return this.creditNotesService.voidCreditNote(user.merchantId!, id);
  }
}
