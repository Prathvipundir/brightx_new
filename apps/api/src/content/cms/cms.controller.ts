import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@brightxstain/database';
import { AuditResource, Public, StaffOnly } from '../../common/auth/auth.decorators.js';
import { paginate, skipTake } from '../../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../../common/utils/query.js';
import { uniqueSlug } from '../../common/utils/slug.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { BlockKeysQueryDto, CmsBlockDto, CmsPageDto, CmsPageQueryDto, UpdateCmsPageDto } from './cms.dto.js';

@Injectable()
export class CmsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Published pages, plus scheduled pages whose time has come. */
  private livePage(now = new Date()): Prisma.CmsPageWhereInput {
    return { OR: [{ status: 'PUBLISHED' }, { status: 'SCHEDULED', publishAt: { lte: now } }] };
  }

  async publicList(query: CmsPageQueryDto) {
    const where: Prisma.CmsPageWhereInput = { AND: [this.livePage(), { type: query.type ?? { in: ['CONTENT', 'BLOG', 'LANDING'] } }] };
    const [rows, total] = await Promise.all([
      this.prisma.cmsPage.findMany({
        where,
        select: { id: true, title: true, slug: true, type: true, excerpt: true, authorName: true, publishedAt: true, publishAt: true },
        orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
        ...skipTake(query),
      }),
      this.prisma.cmsPage.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async publicPage(slug: string) {
    const page = await this.prisma.cmsPage.findFirst({ where: { AND: [{ slug }, this.livePage()] } });
    if (!page) throw new NotFoundException('Page not found');
    return { ...page, sections: (page.sections as { visible?: boolean }[]).filter((s) => s.visible !== false) };
  }

  async home() {
    const page = await this.prisma.cmsPage.findFirst({ where: { AND: [{ type: 'HOME' }, this.livePage()] }, orderBy: { updatedAt: 'desc' } });
    if (!page) throw new NotFoundException('No home page is published');
    return { ...page, sections: (page.sections as { visible?: boolean }[]).filter((s) => s.visible !== false) };
  }

  async list(query: CmsPageQueryDto) {
    const where: Prisma.CmsPageWhereInput = { type: query.type, status: query.status, ...searchAny(query.q, ['title', 'slug']) };
    const [rows, total] = await Promise.all([
      this.prisma.cmsPage.findMany({ where, orderBy: parseSort(query.sort, ['title', 'updatedAt', 'publishedAt'], '-updatedAt'), ...skipTake(query) }),
      this.prisma.cmsPage.count({ where }),
    ]);
    return paginate(rows, total, query);
  }

  async get(id: string) {
    const page = await this.prisma.cmsPage.findUnique({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');
    return page;
  }

  async create(dto: CmsPageDto) {
    const slug = dto.slug ?? (await uniqueSlug(dto.title, async (s) => Boolean(await this.prisma.cmsPage.findUnique({ where: { slug: s } }))));
    return this.prisma.cmsPage.create({
      data: {
        ...dto,
        slug,
        sections: (dto.sections ?? []) as Prisma.InputJsonValue,
        publishedAt: dto.status === 'PUBLISHED' ? new Date() : null,
      },
    });
  }

  async update(id: string, dto: UpdateCmsPageDto) {
    const current = await this.get(id);
    return this.prisma.cmsPage.update({
      where: { id },
      data: {
        ...dto,
        sections: dto.sections ? (dto.sections as Prisma.InputJsonValue) : undefined,
        publishedAt: dto.status === 'PUBLISHED' && current.status !== 'PUBLISHED' ? new Date() : undefined,
      },
    });
  }

  async remove(id: string) {
    await this.prisma.cmsPage.delete({ where: { id } });
  }

  async blocks(keys: string[]) {
    const rows = await this.prisma.cmsBlock.findMany({ where: { key: { in: keys }, isActive: true } });
    return Object.fromEntries(rows.map((row) => [row.key, row.content]));
  }

  listBlocks() {
    return this.prisma.cmsBlock.findMany({ orderBy: { key: 'asc' } });
  }

  upsertBlock(key: string, dto: CmsBlockDto) {
    if (!/^[a-z0-9-]{2,80}$/.test(key)) throw new NotFoundException('Invalid block key');
    const content = dto.content as Prisma.InputJsonValue;
    return this.prisma.cmsBlock.upsert({
      where: { key },
      update: { title: dto.title, content, isActive: dto.isActive },
      create: { key, title: dto.title, content, isActive: dto.isActive ?? true },
    });
  }
}

@ApiTags('CMS')
@AuditResource('cms')
@Controller('cms')
export class CmsController {
  constructor(private readonly cms: CmsService) {}

  @Public()
  @Get('home')
  @ApiOperation({ summary: 'The published home page layout' })
  home() {
    return this.cms.home();
  }

  @Public()
  @Get('published')
  @ApiOperation({ summary: 'Published pages / blog posts' })
  published(@Query() query: CmsPageQueryDto) {
    return this.cms.publicList(query);
  }

  @Public()
  @Get('published/:slug')
  @ApiOperation({ summary: 'A published page by slug (hidden sections removed)' })
  page(@Param('slug') slug: string) {
    return this.cms.publicPage(slug);
  }

  @Public()
  @Get('blocks')
  @ApiOperation({ summary: 'Active content blocks by key, e.g. ?keys=announcements,faq' })
  blocks(@Query() query: BlockKeysQueryDto) {
    return this.cms.blocks(query.keys.split(','));
  }

  @StaffOnly('cms', 'view')
  @Get('pages')
  @ApiOperation({ summary: 'List pages', description: 'Sort: `title`, `updatedAt`, `publishedAt`.' })
  list(@Query() query: CmsPageQueryDto) {
    return this.cms.list(query);
  }

  @StaffOnly('cms', 'view')
  @Get('pages/:id')
  @ApiOperation({ summary: 'Page detail (any status)' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.cms.get(id);
  }

  @StaffOnly('cms', 'create')
  @Post('pages')
  @ApiOperation({ summary: 'Create a page' })
  create(@Body() dto: CmsPageDto) {
    return this.cms.create(dto);
  }

  @StaffOnly('cms', 'edit')
  @Patch('pages/:id')
  @ApiOperation({ summary: 'Update a page (publishing stamps publishedAt)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCmsPageDto) {
    return this.cms.update(id, dto);
  }

  @StaffOnly('cms', 'delete')
  @Delete('pages/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a page' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.cms.remove(id);
  }

  @StaffOnly('cms', 'view')
  @Get('blocks/all')
  @ApiOperation({ summary: 'All content blocks (admin)' })
  allBlocks() {
    return this.cms.listBlocks();
  }

  @StaffOnly('cms', 'edit')
  @Put('blocks/:key')
  @ApiOperation({ summary: 'Create or replace a content block' })
  upsertBlock(@Param('key') key: string, @Body() dto: CmsBlockDto) {
    return this.cms.upsertBlock(key, dto);
  }
}
