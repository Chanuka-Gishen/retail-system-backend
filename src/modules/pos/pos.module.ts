import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { PosTerminalController } from './controllers/pos-terminal.controller';
import { CashSessionController } from './controllers/cash-session.controller';
import { PosCheckoutController } from './controllers/pos-checkout.controller';
import { PosReturnsController } from './controllers/pos-returns.controller';
import { PosSyncController } from './controllers/pos-sync.controller';
import { PosQuotationsController } from './controllers/pos-quotations.controller';
import { PosCreditNotesController } from './controllers/pos-credit-notes.controller';
import { PosTradeInsController } from './controllers/pos-trade-ins.controller';
import { PosTerminalService } from './services/pos-terminal.service';
import { CashSessionService } from './services/cash-session.service';
import { PosCheckoutService } from './services/pos-checkout.service';
import { PosReturnsService } from './services/pos-returns.service';
import { PosSyncService } from './services/pos-sync.service';
import { PosQuotationsService } from './services/pos-quotations.service';
import { PosCreditNotesService } from './services/pos-credit-notes.service';
import { PosTradeInsService } from './services/pos-trade-ins.service';

@Module({
  imports: [DatabaseModule],
  controllers: [
    PosTerminalController,
    CashSessionController,
    PosCheckoutController,
    PosReturnsController,
    PosSyncController,
    PosQuotationsController,
    PosCreditNotesController,
    PosTradeInsController,
  ],
  providers: [
    PosTerminalService,
    CashSessionService,
    PosCheckoutService,
    PosReturnsService,
    PosSyncService,
    PosQuotationsService,
    PosCreditNotesService,
    PosTradeInsService,
  ],
  exports: [
    PosTerminalService,
    CashSessionService,
    PosCheckoutService,
    PosReturnsService,
    PosSyncService,
    PosQuotationsService,
    PosCreditNotesService,
    PosTradeInsService,
  ],
})
export class PosModule {}
