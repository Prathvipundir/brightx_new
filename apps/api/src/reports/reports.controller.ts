import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { StaffOnly } from '../common/auth/auth.decorators.js';
import { toCsv } from './csv.js';
import { ReportRangeDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @StaffOnly('dashboard', 'view')
  @Get('dashboard')
  @ApiOperation({ summary: 'KPIs with change vs the previous period, work queues and a sales series' })
  dashboard(@Query() query: ReportRangeDto) {
    return this.reports.dashboard(query);
  }

  @StaffOnly('reports', 'view')
  @Get('sales')
  @ApiOperation({ summary: 'Sales by period, payment method and channel (format=csv for a download)' })
  async sales(@Query() query: ReportRangeDto, @Res({ passthrough: true }) res: Response) {
    const report = await this.reports.sales(query);
    return query.format === 'csv' ? this.csv(res, 'sales', report.series) : report;
  }

  @StaffOnly('reports', 'view')
  @Get('gst')
  @ApiOperation({ summary: 'GST summary by rate and HSN from invoices and credit notes' })
  async gst(@Query() query: ReportRangeDto, @Res({ passthrough: true }) res: Response) {
    const report = await this.reports.gst(query);
    return query.format === 'csv' ? this.csv(res, 'gst-hsn', report.byHsn) : report;
  }

  @StaffOnly('reports', 'view')
  @Get('inventory-valuation')
  @ApiOperation({ summary: 'Stock units and value at cost / retail per warehouse' })
  inventory() {
    return this.reports.inventoryValuation();
  }

  @StaffOnly('reports', 'view')
  @Get('top-products')
  @ApiOperation({ summary: 'Best sellers by revenue with return rate' })
  async topProducts(@Query() query: ReportRangeDto, @Res({ passthrough: true }) res: Response) {
    const rows = await this.reports.topProducts(query);
    return query.format === 'csv' ? this.csv(res, 'top-products', rows) : rows;
  }

  @StaffOnly('reports', 'view')
  @Get('customers')
  @ApiOperation({ summary: 'Buyers, repeat rate and top customers' })
  customers(@Query() query: ReportRangeDto) {
    return this.reports.customers(query);
  }

  @StaffOnly('reports', 'view')
  @Get('orders-export')
  @ApiOperation({ summary: 'Order register as CSV (amounts in rupees)' })
  async ordersExport(@Query() query: ReportRangeDto, @Res({ passthrough: true }) res: Response) {
    return this.csv(res, 'orders', await this.reports.ordersExport(query));
  }

  private csv(res: Response, name: string, rows: object[]) {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
    return toCsv(rows as Record<string, unknown>[]);
  }
}
