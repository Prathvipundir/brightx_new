import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@brightxstain/database';
import { TokenService } from '../auth/token.service.js';
import type { AuthUser } from '../common/auth/auth.types.js';
import { paginate, skipTake } from '../common/dto/pagination.dto.js';
import { parseSort, searchAny } from '../common/utils/query.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AdminUpdateCustomerDto,
  CreateAddressDto,
  CustomerQueryDto,
  UpdateAddressDto,
  UpdateProfileDto,
} from './customers.dto.js';

const MAX_ADDRESSES = 20;

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  /* ------------------------------- Admin -------------------------------- */

  async list(query: CustomerQueryDto) {
    const where: Prisma.CustomerWhereInput = {
      status: query.status,
      segment: query.segment,
      tierId: query.tierId,
      source: query.source,
      userId: query.registered === undefined ? undefined : query.registered ? { not: null } : null,
      totalSpent: query.minSpent === undefined ? undefined : { gte: query.minSpent },
      ...searchAny(query.q, ['name', 'email', 'phone']),
    };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        include: { tier: { select: { id: true, name: true } } },
        orderBy: parseSort(query.sort, ['name', 'email', 'createdAt', 'totalSpent', 'ordersCount', 'pointsBalance']),
        ...skipTake(query),
      }),
      this.prisma.customer.count({ where }),
    ]);
    return paginate(data, total, query);
  }

  /** Customer 360: profile, addresses, notes, recent orders and order stats. */
  async detail(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: {
        tier: true,
        addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
        notes: { orderBy: { createdAt: 'desc' } },
        user: { select: { lastLoginAt: true, status: true } },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    const [recentOrders, stats, returns, reviews] = await Promise.all([
      this.prisma.order.findMany({
        where: { customerId: id },
        orderBy: { placedAt: 'desc' },
        take: 10,
        select: { id: true, number: true, status: true, paymentStatus: true, grandTotal: true, placedAt: true },
      }),
      this.prisma.order.aggregate({
        where: { customerId: id, status: { not: 'CANCELLED' } },
        _avg: { grandTotal: true },
        _max: { placedAt: true },
        _min: { placedAt: true },
      }),
      this.prisma.returnRequest.count({ where: { customerId: id } }),
      this.prisma.review.count({ where: { customerId: id } }),
    ]);
    return {
      ...customer,
      recentOrders,
      stats: {
        averageOrderValue: Math.round(stats._avg.grandTotal ?? 0),
        firstOrderAt: stats._min.placedAt,
        lastOrderAt: stats._max.placedAt,
        returns,
        reviews,
      },
    };
  }

  async adminUpdate(id: string, dto: AdminUpdateCustomerDto) {
    const existing = await this.prisma.customer.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Customer not found');
    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.update({ where: { id }, data: dto });
      if (customer.userId && dto.name) {
        await tx.user.update({ where: { id: customer.userId }, data: { name: dto.name } });
      }
      // Blocking signs the customer out (at the next refresh).
      if (dto.status === 'BLOCKED' && existing.status !== 'BLOCKED' && customer.userId) {
        await this.tokens.revokeAllForUser(customer.userId, tx);
      }
      return customer;
    });
  }

  async addNote(customerId: string, body: string, author: AuthUser) {
    await this.ensureExists(customerId);
    return this.prisma.customerNote.create({
      data: { customerId, body, authorId: author.id, authorName: author.name },
    });
  }

  async deleteNote(customerId: string, noteId: string): Promise<void> {
    const { count } = await this.prisma.customerNote.deleteMany({ where: { id: noteId, customerId } });
    if (!count) throw new NotFoundException('Note not found');
  }

  /* ------------------------------ Self-service -------------------------- */

  /** The customer's own view of their account: no staff-only fields (segment, tags, source, status). */
  async profile(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true, email: true, name: true, phone: true, gender: true, birthday: true,
        newsletterOptIn: true, smsOptIn: true, whatsappOptIn: true,
        pointsBalance: true, totalSpent: true, ordersCount: true, referralCode: true, createdAt: true,
        tier: { select: { id: true, name: true, perks: true } },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async updateProfile(customerId: string, dto: UpdateProfileDto) {
    await this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.update({ where: { id: customerId }, data: dto });
      if (customer.userId && (dto.name || dto.phone)) {
        await tx.user.update({
          where: { id: customer.userId },
          data: { name: dto.name, phone: dto.phone },
        });
      }
    });
    return this.profile(customerId);
  }

  /* ------------------------------- Addresses ---------------------------- */

  addresses(customerId: string) {
    return this.prisma.address.findMany({
      where: { customerId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async createAddress(customerId: string, dto: CreateAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { customerId } });
      if (count >= MAX_ADDRESSES) {
        throw new ConflictException(`You can save up to ${MAX_ADDRESSES} addresses`);
      }
      const isDefault = dto.isDefault === true || count === 0;
      if (isDefault) await tx.address.updateMany({ where: { customerId }, data: { isDefault: false } });
      return tx.address.create({ data: { ...dto, customerId, isDefault } });
    });
  }

  async updateAddress(customerId: string, id: string, dto: UpdateAddressDto) {
    await this.ownedAddress(customerId, id);
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.address.updateMany({ where: { customerId }, data: { isDefault: false } });
      // Un-defaulting is done by making another address the default.
      return tx.address.update({
        where: { id },
        data: { ...dto, isDefault: dto.isDefault ? true : undefined },
      });
    });
  }

  async setDefaultAddress(customerId: string, id: string) {
    return this.updateAddress(customerId, id, { isDefault: true });
  }

  async deleteAddress(customerId: string, id: string): Promise<void> {
    const address = await this.ownedAddress(customerId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.address.delete({ where: { id } });
      if (address.isDefault) {
        const next = await tx.address.findFirst({ where: { customerId }, orderBy: { createdAt: 'asc' } });
        if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    });
  }

  async ownedAddress(customerId: string, id: string) {
    const address = await this.prisma.address.findFirst({ where: { id, customerId } });
    if (!address) throw new NotFoundException('Address not found');
    return address;
  }

  private async ensureExists(id: string): Promise<void> {
    if (!(await this.prisma.customer.findUnique({ where: { id }, select: { id: true } }))) {
      throw new NotFoundException('Customer not found');
    }
  }
}
