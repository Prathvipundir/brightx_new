import { EventEmitter } from 'node:events';
import { Global, Injectable, Logger, Module } from '@nestjs/common';

/** Business events emitted after the database transaction commits. */
export interface DomainEventMap {
  /** Order is confirmed: online payment captured, or COD order placed. */
  'order.confirmed': { orderId: string };
  'order.delivered': { orderId: string };
  'order.cancelled': { orderId: string };
  'refund.processed': { refundId: string; orderId: string };
  'invoice.issued': { invoiceId: string; orderId: string };
  'customer.registered': { customerId: string; referralCode?: string };
}

type Listener<K extends keyof DomainEventMap> = (payload: DomainEventMap[K]) => Promise<void> | void;

/**
 * Tiny in-process event bus. Listeners run asynchronously and their failures
 * are logged, never propagated to the code that emitted the event.
 */
@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);
  private readonly emitter = new EventEmitter({ captureRejections: false });

  on<K extends keyof DomainEventMap>(event: K, listener: Listener<K>): void {
    this.emitter.on(event, (payload: DomainEventMap[K]) => {
      Promise.resolve()
        .then(() => listener(payload))
        .catch((error: unknown) => this.logger.error({ err: error, event }, 'Event listener failed'));
    });
  }

  emit<K extends keyof DomainEventMap>(event: K, payload: DomainEventMap[K]): void {
    this.emitter.emit(event, payload);
  }
}

@Global()
@Module({ providers: [DomainEvents], exports: [DomainEvents] })
export class DomainEventsModule {}
