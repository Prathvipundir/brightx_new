import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AuditAction, AuditResource, Public, StaffOnly } from '../../common/auth/auth.decorators.js';
import {
  ImageAltDto,
  ImageQueryDto,
  RedirectDto,
  ResolveQueryDto,
  SeoEntryDto,
  SeoQueryDto,
  UpdateRedirectDto,
  UpdateSeoEntryDto,
} from './seo.dto.js';
import { SeoService } from './seo.service.js';

@ApiTags('SEO')
@AuditResource('seo')
@Controller('seo')
export class SeoController {
  constructor(private readonly seo: SeoService) {}

  /* ------------------------------ Public ------------------------------- */

  @Public()
  @SkipThrottle()
  @Get('meta')
  @ApiOperation({ summary: 'Title, description, canonical URL, robots and OG image for a storefront path' })
  meta(@Query() query: ResolveQueryDto) {
    return this.seo.resolve(query.path);
  }

  @Public()
  @Get('structured-data/organization')
  @ApiOperation({ summary: 'Organization + WebSite JSON-LD' })
  organization() {
    return this.seo.organization();
  }

  @Public()
  @Get('structured-data/products/:slug')
  @ApiOperation({ summary: 'Product + BreadcrumbList JSON-LD' })
  product(@Param('slug') slug: string) {
    return this.seo.product(slug);
  }

  @Public()
  @Get('structured-data/categories/:slug')
  @ApiOperation({ summary: 'BreadcrumbList JSON-LD for a category' })
  category(@Param('slug') slug: string) {
    return this.seo.categoryBreadcrumb(slug);
  }

  @Public()
  @Get('sitemap.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=3600')
  @ApiProduces('application/xml')
  @ApiOperation({ summary: 'XML sitemap (products, categories, brands, pages)' })
  sitemap() {
    return this.seo.sitemap();
  }

  @Public()
  @Get('sitemap')
  @ApiOperation({ summary: 'Sitemap entries as JSON (used by the storefront’s /sitemap.xml route)' })
  sitemapEntries() {
    return this.seo.sitemapEntries();
  }

  @Public()
  @Get('robots.txt')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @ApiProduces('text/plain')
  @ApiOperation({ summary: 'robots.txt (blocks everything when indexing is disabled in settings)' })
  robots() {
    return this.seo.robots();
  }

  @Public()
  @SkipThrottle()
  @Get('redirects/match')
  @ApiOperation({ summary: 'Redirect for a path, if any (counts a hit)' })
  async match(@Query() query: ResolveQueryDto) {
    const hit = await this.seo.matchRedirect(query.path);
    if (!hit) throw new NotFoundException('No redirect');
    return hit;
  }

  @Public()
  @SkipThrottle()
  @Get('redirects/active')
  @ApiOperation({ summary: 'All active redirects (cached by the storefront middleware)' })
  active() {
    return this.seo.activeRedirects();
  }

  /* ------------------------------- Admin -------------------------------- */

  @StaffOnly('seo', 'view')
  @Get('audit')
  @ApiOperation({ summary: 'SEO health: missing meta, missing ALT text, duplicate titles' })
  audit() {
    return this.seo.audit();
  }

  @StaffOnly('seo', 'view')
  @Get('entries')
  @ApiOperation({ summary: 'List SEO entries', description: 'Sort: `path`, `name`, `updatedAt`.' })
  entries(@Query() query: SeoQueryDto) {
    return this.seo.listEntries(query);
  }

  @StaffOnly('seo', 'create')
  @Post('entries')
  @ApiOperation({ summary: 'Create an SEO entry for a path' })
  createEntry(@Body() dto: SeoEntryDto) {
    return this.seo.createEntry(dto);
  }

  @StaffOnly('seo', 'edit')
  @Patch('entries/:id')
  @ApiOperation({ summary: 'Update an SEO entry' })
  updateEntry(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSeoEntryDto) {
    return this.seo.updateEntry(id, dto);
  }

  @StaffOnly('seo', 'delete')
  @Delete('entries/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an SEO entry' })
  removeEntry(@Param('id', ParseUUIDPipe) id: string) {
    return this.seo.removeEntry(id);
  }

  @StaffOnly('seo', 'view')
  @Get('redirects')
  @ApiOperation({ summary: 'List redirects', description: 'Sort: `fromPath`, `hits`, `createdAt`.' })
  redirects(@Query() query: SeoQueryDto) {
    return this.seo.listRedirects(query);
  }

  @StaffOnly('seo', 'create')
  @Post('redirects')
  @ApiOperation({ summary: 'Create a redirect (loops and chains are refused)' })
  createRedirect(@Body() dto: RedirectDto) {
    return this.seo.createRedirect(dto);
  }

  @StaffOnly('seo', 'edit')
  @Patch('redirects/:id')
  @ApiOperation({ summary: 'Update a redirect' })
  updateRedirect(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRedirectDto) {
    return this.seo.updateRedirect(id, dto);
  }

  @StaffOnly('seo', 'delete')
  @Delete('redirects/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a redirect' })
  removeRedirect(@Param('id', ParseUUIDPipe) id: string) {
    return this.seo.removeRedirect(id);
  }

  @StaffOnly('seo', 'view')
  @Get('images')
  @ApiOperation({ summary: 'Product images with ALT text (filter missingAlt=true)' })
  images(@Query() query: ImageQueryDto) {
    return this.seo.images(query);
  }

  @StaffOnly('seo', 'edit')
  @Patch('images/:id')
  @ApiOperation({ summary: 'Set the ALT text of a product image' })
  imageAlt(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ImageAltDto) {
    return this.seo.updateImageAlt(id, dto.alt);
  }

  @StaffOnly('seo', 'edit')
  @AuditAction('fill-missing-alt')
  @Post('images/fill-missing-alt')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate ALT text for images that have none (never overwrites existing text)' })
  fillAlt() {
    return this.seo.fillMissingAlt();
  }
}
