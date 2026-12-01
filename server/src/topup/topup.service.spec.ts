import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PaymentLink, WebhookData } from '@payos/node';
import { AstriteRepository } from '../astrite/astrite.repository';
import { NewAstriteTransaction } from '../astrite/entities/astrite-transaction.entity';
import { UsersRepository } from '../users/users.repository';
import { TopupOrder } from './entities/topup-order.entity';
import { TopupPackage } from './entities/topup-package.entity';
import { PayosService } from './payos.service';
import { TopupRepository } from './topup.repository';
import { TopupService } from './topup.service';

/**
 * Nap Astrite dung TIEN THAT — sai o day khong phai bug du lieu ma la chenh
 * lech tien that <-> Astrite da phat, va KHONG hoan tac duoc.
 *
 * Cac test duoi khoa chat 5 dieu:
 *   1. Webhook goi lai bao nhieu lan cung chi cong Astrite DUNG 1 lan.
 *   2. Chu ky sai -> 401, khong cong gi.
 *   3. So tien bao ve khac so tien cua don -> KHONG cong.
 *   4. Don da het han (EXPIRED) VAN duoc cong neu PayOS bao da tra —
 *      EXPIRED la phong doan cua server, con webhook la su that.
 *   5. Ma don khong ton tai -> tra 200 (payload thu luc dang ky webhook).
 */

const PKG: TopupPackage = {
  packageId: 'p1',
  name: '600 Astrite',
  astrite: 600,
  priceVnd: 5_000,
  isActive: true,
  isTest: false,
  sortOrder: 1,
  createdAt: '2026-08-05T00:00:00.000Z',
};

const webhookData = (over: Partial<WebhookData> = {}): WebhookData => ({
  orderCode: 111,
  amount: 5_000,
  description: 'SNAPGET 600',
  accountNumber: '0000000000',
  reference: 'FT123',
  transactionDateTime: '2026-08-05T00:00:00.000Z',
  currency: 'VND',
  paymentLinkId: 'link-1',
  code: '00',
  desc: 'success',
  ...over,
});

/** Ket qua `paymentRequests.get` cua PayOS — mac dinh link van cho tien. */
const paymentLink = (over: Partial<PaymentLink> = {}): PaymentLink => ({
  id: 'link-1',
  orderCode: 111,
  amount: 5_000,
  amountPaid: 0,
  amountRemaining: 5_000,
  status: 'PENDING',
  createdAt: '2026-08-05T00:00:00.000Z',
  transactions: [],
  cancellationReason: null,
  canceledAt: null,
  ...over,
});

const paidLink = (over: Partial<PaymentLink> = {}): PaymentLink =>
  paymentLink({
    status: 'PAID',
    amountPaid: 5_000,
    amountRemaining: 0,
    transactions: [
      {
        reference: 'FT-RECON',
        amount: 5_000,
        accountNumber: '0000000000',
        description: 'SNAPGET 600',
        transactionDateTime: '2026-08-05T00:01:00.000Z',
        virtualAccountName: null,
        virtualAccountNumber: null,
        counterAccountBankId: null,
        counterAccountBankName: null,
        counterAccountName: null,
        counterAccountNumber: null,
      },
    ],
    ...over,
  });

describe('TopupService', () => {
  let service: TopupService;
  let repo: jest.Mocked<TopupRepository>;
  let astriteRepo: jest.Mocked<AstriteRepository>;
  let usersRepo: jest.Mocked<UsersRepository>;
  let payos: jest.Mocked<PayosService>;
  let config: ConfigService;

  /** Kho don trong bo nho — dung de kiem tra idempotent that su. */
  let orders: Map<number, TopupOrder>;
  let balance: number;
  let ledger: NewAstriteTransaction[];
  let nodeEnv: string;

  const fakeTx = {} as FirebaseFirestore.Transaction;

  const putOrder = (over: Partial<TopupOrder> = {}): TopupOrder => {
    const order: TopupOrder = {
      orderCode: 111,
      uid: 'u1',
      packageId: PKG.packageId,
      packageName: PKG.name,
      astrite: PKG.astrite,
      amountVnd: PKG.priceVnd,
      status: 'PENDING',
      createdAt: '2026-08-05T00:00:00.000Z',
      ...over,
    };
    orders.set(order.orderCode, order);
    return order;
  };

  beforeEach(() => {
    orders = new Map();
    balance = 1_000;
    ledger = [];
    nodeEnv = 'development';

    repo = {
      listActivePackages: jest.fn(async () => [PKG]),
      listAllPackages: jest.fn(async () => [PKG]),
      findPackageById: jest.fn(async (id: string) => (id === PKG.packageId ? PKG : null)),
      createPackage: jest.fn(),
      updatePackage: jest.fn(),
      deletePackage: jest.fn(),
      createOrder: jest.fn(async (o: TopupOrder) => {
        if (orders.has(o.orderCode)) {
          return false;
        }
        orders.set(o.orderCode, o);
        return true;
      }),
      findOrder: jest.fn(async (code: number) => orders.get(code) ?? null),
      getOrderInTransaction: jest.fn(async (_tx, code: number) => orders.get(code) ?? null),
      setOrderInTransaction: jest.fn((_tx, code: number, patch: Partial<TopupOrder>) => {
        const cur = orders.get(code);
        if (cur) {
          orders.set(code, { ...cur, ...patch });
        }
      }),
      updateOrderStatus: jest.fn(async (code: number, status, extra = {}) => {
        const cur = orders.get(code);
        if (cur) {
          orders.set(code, { ...cur, status, ...extra });
        }
      }),
      patchOrder: jest.fn(async (code: number, patch: Partial<TopupOrder>) => {
        const cur = orders.get(code);
        if (cur) {
          orders.set(code, { ...cur, ...patch });
        }
      }),
      expireOrderIfPending: jest.fn(async (code: number) => {
        const cur = orders.get(code);
        if (cur?.status !== 'PENDING') {
          return false;
        }
        orders.set(code, { ...cur, status: 'EXPIRED' });
        return true;
      }),
      cancelOrderIfPending: jest.fn(async (code: number) => {
        const cur = orders.get(code);
        if (cur?.status !== 'PENDING') {
          return false;
        }
        orders.set(code, { ...cur, status: 'CANCELLED' });
        return true;
      }),
      listOrdersByUid: jest.fn(async () => [...orders.values()]),
      listAllOrders: jest.fn(async () => [...orders.values()]),
      listStalePendingOrders: jest.fn(async () => []),
      runTransaction: jest.fn((fn: (tx: FirebaseFirestore.Transaction) => Promise<unknown>) =>
        fn(fakeTx),
      ),
    } as unknown as jest.Mocked<TopupRepository>;

    astriteRepo = {
      getBalanceInTransaction: jest.fn(async () => balance),
      setBalanceInTransaction: jest.fn((_tx, _uid, next: number) => {
        balance = next;
      }),
      addEntryInTransaction: jest.fn((_tx, e: NewAstriteTransaction) => {
        ledger.push(e);
      }),
    } as unknown as jest.Mocked<AstriteRepository>;

    usersRepo = {
      getFullNamesByUids: jest.fn(async () => new Map([['u1', 'John Michael Smith']])),
    } as unknown as jest.Mocked<UsersRepository>;

    payos = {
      isConfigured: true,
      canSign: true,
      hasRedirectUrls: true,
      getPaymentLink: jest.fn(async (orderCode: number) => paymentLink({ orderCode })),
      createPaymentLink: jest.fn(async () => ({
        checkoutUrl: 'https://pay.payos.vn/web/link-1',
        paymentLinkId: 'link-1',
      })),
      verifyWebhook: jest.fn(async (body: { data: WebhookData }) => body.data),
      signWebhookData: jest.fn(async () => 'chu-ky-gia-lap'),
    } as unknown as jest.Mocked<PayosService>;

    config = { get: jest.fn(() => nodeEnv) } as unknown as ConfigService;

    service = new TopupService(repo, astriteRepo, usersRepo, payos, config);
  });

  /** Goi webhook nhu PayOS goi that (co buoc verify chu ky). */
  const callWebhook = (data: WebhookData) =>
    service.handleWebhook({ code: '00', desc: 'success', success: true, data, signature: 'sig' });

  describe('idempotent webhook (prevents double credit)', () => {
    it('3 calls with the same orderCode -> balance increases once, ledger has 1 row', async () => {
      putOrder();

      const first = await callWebhook(webhookData());
      const second = await callWebhook(webhookData());
      const third = await callWebhook(webhookData());

      expect(first.outcome).toBe('CREDITED');
      expect(second.outcome).toBe('ALREADY_PAID');
      expect(third.outcome).toBe('ALREADY_PAID');
      expect(balance).toBe(1_000 + PKG.astrite);
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({ type: 'TOPUP', amount: PKG.astrite, refId: '111' });
    });

    it('order moves to PAID with the bank transaction reference for reconciliation', async () => {
      putOrder();

      await callWebhook(webhookData({ reference: 'FT-9999' }));

      const saved = orders.get(111);
      expect(saved?.status).toBe('PAID');
      expect(saved?.payosReference).toBe('FT-9999');
      expect(saved?.paidAt).toBeTruthy();
    });
  });

  describe('forged webhook / unexpected data', () => {
    it('wrong signature -> 401 and no credit', async () => {
      putOrder();
      payos.verifyWebhook.mockRejectedValueOnce(new Error('Data not integrity'));

      await expect(callWebhook(webhookData())).rejects.toBeInstanceOf(UnauthorizedException);
      expect(balance).toBe(1_000);
      expect(ledger).toHaveLength(0);
    });

    it('PayOS keys not configured -> 401, cannot tell real from fake', async () => {
      Object.defineProperty(payos, 'isConfigured', { get: () => false });

      await expect(callWebhook(webhookData())).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('reported amount differs from the order amount -> NO credit, order stays PENDING', async () => {
      putOrder();

      const res = await callWebhook(webhookData({ amount: 1_000 }));

      expect(res.outcome).toBe('AMOUNT_MISMATCH');
      expect(balance).toBe(1_000);
      expect(orders.get(111)?.status).toBe('PENDING');
    });

    it('PayOS reports a failed transaction (code != 00) -> no credit', async () => {
      putOrder();

      const res = await callWebhook(webhookData({ code: '01' }));

      expect(res.outcome).toBe('NOT_SUCCESS');
      expect(balance).toBe(1_000);
    });

    it('unknown order code -> still returns 200 (test payload during webhook registration)', async () => {
      const res = await callWebhook(webhookData({ orderCode: 123 }));

      expect(res).toEqual({ received: true, outcome: 'UNKNOWN_ORDER' });
    });
  });

  describe('expired orders', () => {
    it('an EXPIRED order is still credited when PayOS reports payment — users never lose money', async () => {
      putOrder({ status: 'EXPIRED' });

      const res = await callWebhook(webhookData());

      expect(res.outcome).toBe('CREDITED');
      expect(balance).toBe(1_000 + PKG.astrite);
    });
  });

  describe('create order', () => {
    it('writes the order BEFORE calling PayOS — never a payment link without an order', async () => {
      const callOrder: string[] = [];
      repo.createOrder.mockImplementationOnce(async (o: TopupOrder) => {
        callOrder.push('createOrder');
        orders.set(o.orderCode, o);
        return true;
      });
      payos.createPaymentLink.mockImplementationOnce(async () => {
        callOrder.push('payos');
        return { checkoutUrl: 'https://pay', paymentLinkId: 'l1' } as never;
      });

      await service.createOrder('u1', PKG.packageId);

      expect(callOrder).toEqual(['createOrder', 'payos']);
    });

    it('returns checkoutUrl + amount looked up from the server package (not from the client)', async () => {
      const created = await service.createOrder('u1', PKG.packageId);

      expect(created).toMatchObject({
        checkoutUrl: 'https://pay.payos.vn/web/link-1',
        amountVnd: PKG.priceVnd,
        astrite: PKG.astrite,
      });
    });

    it('PayOS link creation fails -> order marked CANCELLED and the error is rethrown', async () => {
      payos.createPaymentLink.mockRejectedValueOnce(new Error('PayOS 500'));

      await expect(service.createOrder('u1', PKG.packageId)).rejects.toThrow('PayOS 500');
      expect([...orders.values()][0].status).toBe('CANCELLED');
    });

    it('stores checkoutUrl via patchOrder — does NOT overwrite status', async () => {
      // Ghi kem `status` o buoc nay tung la duong keo mot don da PAID ve PENDING
      // -> webhook goi lai se cong tien lan hai.
      await service.createOrder('u1', PKG.packageId);

      expect(repo.patchOrder).toHaveBeenCalledWith(
        expect.any(Number),
        expect.objectContaining({ checkoutUrl: 'https://pay.payos.vn/web/link-1' }),
      );
      expect(repo.patchOrder.mock.calls[0][1]).not.toHaveProperty('status');
      expect(repo.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('disabled package -> rejected', async () => {
      repo.findPackageById.mockResolvedValueOnce({ ...PKG, isActive: false });

      await expect(service.createOrder('u1', PKG.packageId)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('view order', () => {
    it("cannot read another user's order", async () => {
      putOrder({ uid: 'someone-else' });

      await expect(service.getOrderForUser('u1', 111)).rejects.toBeInstanceOf(ForbiddenException);
      expect(payos.getPaymentLink).not.toHaveBeenCalled();
    });
  });

  describe('create order — configuration', () => {
    it('PayOS not configured -> 503 BEFORE writing any order (no junk CANCELLED orders)', async () => {
      Object.defineProperty(payos, 'isConfigured', { get: () => false });

      await expect(service.createOrder('u1', PKG.packageId)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(repo.createOrder).not.toHaveBeenCalled();
    });

    it('missing return/cancel URL -> 503 before writing any order', async () => {
      Object.defineProperty(payos, 'hasRedirectUrls', { get: () => false });

      await expect(service.createOrder('u1', PKG.packageId)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(repo.createOrder).not.toHaveBeenCalled();
    });
  });

  // V1 (2026-12-01): webhook bi lo -> doi soat chu dong voi API PayOS
  describe('reconcile with PayOS (missed webhook)', () => {
    it('PayOS reports PAID but webhook never came -> credited once on poll', async () => {
      putOrder(); // createdAt 2026-08-05 -> du tuoi doi soat
      payos.getPaymentLink.mockResolvedValue(paidLink());

      const order = await service.getOrderForUser('u1', 111);

      expect(order.status).toBe('PAID');
      expect(order.payosReference).toBe('FT-RECON');
      expect(balance).toBe(1_000 + PKG.astrite);
      expect(ledger).toHaveLength(1);
    });

    it('webhook arriving AFTER reconciliation does not credit again', async () => {
      putOrder();
      payos.getPaymentLink.mockResolvedValue(paidLink());

      await service.reconcileOrder(111);
      const late = await callWebhook(webhookData());

      expect(late.outcome).toBe('ALREADY_PAID');
      expect(balance).toBe(1_000 + PKG.astrite);
      expect(ledger).toHaveLength(1);
    });

    it('PayOS reports a different paid amount -> NOT credited', async () => {
      putOrder();
      payos.getPaymentLink.mockResolvedValue(paidLink({ amountPaid: 1_000 }));

      expect(await service.reconcileOrder(111)).toBe('AMOUNT_MISMATCH');
      expect(balance).toBe(1_000);
      expect(orders.get(111)?.status).toBe('PENDING');
    });

    it('an EXPIRED order paid on PayOS is still credited (admin reconcile)', async () => {
      putOrder({ status: 'EXPIRED' });
      payos.getPaymentLink.mockResolvedValue(paidLink());

      const res = await service.reconcileOrderAsAdmin(111);

      expect(res.outcome).toBe('CREDITED');
      expect(res.order.status).toBe('PAID');
      expect(balance).toBe(1_000 + PKG.astrite);
    });

    it('PayOS still waiting -> order unchanged', async () => {
      putOrder();

      const order = await service.getOrderForUser('u1', 111);

      expect(order.status).toBe('PENDING');
      expect(balance).toBe(1_000);
    });

    it('PayOS error during poll -> returns current status, no throw', async () => {
      putOrder();
      payos.getPaymentLink.mockRejectedValue(new Error('PayOS down'));

      await expect(service.getOrderForUser('u1', 111)).resolves.toMatchObject({
        status: 'PENDING',
      });
    });

    it('PayOS error on admin reconcile -> 502 shown to the admin', async () => {
      putOrder();
      payos.getPaymentLink.mockRejectedValue(new Error('PayOS down'));

      await expect(service.reconcileOrderAsAdmin(111)).rejects.toBeInstanceOf(BadGatewayException);
    });

    it('fresh order (< min age) -> does not ask PayOS yet', async () => {
      putOrder({ createdAt: new Date().toISOString() });

      await service.getOrderForUser('u1', 111);

      expect(payos.getPaymentLink).not.toHaveBeenCalled();
    });

    it('polls in quick succession hit PayOS at most once per interval', async () => {
      putOrder();

      await service.getOrderForUser('u1', 111);
      await service.getOrderForUser('u1', 111);
      await service.getOrderForUser('u1', 111);

      expect(payos.getPaymentLink).toHaveBeenCalledTimes(1);
    });

    it('simulated orders are never sent to PayOS', async () => {
      putOrder({ isSimulated: true });

      expect(await service.reconcileOrder(111)).toBe('SKIPPED');
      await expect(service.reconcileOrderAsAdmin(111)).rejects.toBeInstanceOf(BadRequestException);
      expect(payos.getPaymentLink).not.toHaveBeenCalled();
    });
  });

  // V2 (2026-12-01): bam Huy tren PayOS -> don CANCELLED (da xac nhan voi PayOS)
  describe('cancel return page', () => {
    it('PayOS confirms cancellation -> order CANCELLED, app poll sees it', async () => {
      putOrder();
      payos.getPaymentLink.mockResolvedValue(
        paymentLink({ status: 'CANCELLED', canceledAt: '2026-08-05T00:02:00.000Z' }),
      );

      await service.handleCancelReturn('111');

      expect(orders.get(111)?.status).toBe('CANCELLED');
    });

    it('query string alone is NOT trusted — PayOS says still pending -> order stays PENDING', async () => {
      putOrder();

      await service.handleCancelReturn('111');

      expect(payos.getPaymentLink).toHaveBeenCalledWith(111);
      expect(orders.get(111)?.status).toBe('PENDING');
    });

    it('a PAID order is never moved to CANCELLED', async () => {
      putOrder({ status: 'PAID' });
      payos.getPaymentLink.mockResolvedValue(paymentLink({ status: 'CANCELLED' }));

      await service.handleCancelReturn('111');

      expect(orders.get(111)?.status).toBe('PAID');
    });

    it('garbage / missing orderCode or PayOS error -> silently ignored', async () => {
      putOrder();
      payos.getPaymentLink.mockRejectedValue(new Error('PayOS down'));

      await expect(service.handleCancelReturn(undefined)).resolves.toBeUndefined();
      await expect(service.handleCancelReturn('abc')).resolves.toBeUndefined();
      await expect(service.handleCancelReturn('111')).resolves.toBeUndefined();
      expect(orders.get(111)?.status).toBe('PENDING');
    });

    it('PayOS reports EXPIRED -> order EXPIRED', async () => {
      putOrder();
      payos.getPaymentLink.mockResolvedValue(paymentLink({ status: 'EXPIRED' }));

      expect(await service.reconcileOrder(111)).toBe('EXPIRED');
      expect(orders.get(111)?.status).toBe('EXPIRED');
    });
  });

  describe('expire stale orders', () => {
    it('cleans up with a conditional transaction, does NOT overwrite status directly', async () => {
      // Ghi thang se de len mot don vua duoc webhook chuyen sang PAID, va webhook
      // goi lai sau do khong con thay PAID de chan -> cong tien lan hai.
      const stale = putOrder({ orderCode: 99, createdAt: '2020-01-01T00:00:00.000Z' });
      repo.listStalePendingOrders.mockResolvedValueOnce([stale]);

      await service.listHistory('u1');

      expect(repo.expireOrderIfPending).toHaveBeenCalledWith(99);
      expect(repo.updateOrderStatus).not.toHaveBeenCalled();
    });

    it('a PAID order is never moved back to EXPIRED', async () => {
      const paid = putOrder({ orderCode: 99, status: 'PAID' });
      repo.listStalePendingOrders.mockResolvedValueOnce([paid]);

      await service.listHistory('u1');

      expect(orders.get(99)?.status).toBe('PAID');
    });
  });

  describe('simulation endpoint', () => {
    it('creates a simulated order from packageId and credits immediately (no PayOS call)', async () => {
      const res = await service.simulate('u1', { packageId: PKG.packageId });

      expect(res.outcome).toBe('CREDITED');
      expect(balance).toBe(1_000 + PKG.astrite);
      expect(payos.createPaymentLink).not.toHaveBeenCalled();
      expect(orders.get(res.orderCode)?.isSimulated).toBe(true);
    });

    it('replaying the same orderCode -> still credited once', async () => {
      const first = await service.simulate('u1', { packageId: PKG.packageId });
      const again = await service.simulate('u1', { orderCode: first.orderCode });

      expect(again.outcome).toBe('ALREADY_PAID');
      expect(ledger).toHaveLength(1);
    });

    it("cannot credit another user's wallet even with a guessed order code", async () => {
      putOrder({ uid: 'someone-else' });

      await expect(service.simulate('u1', { orderCode: 111 })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(balance).toBe(1_000);
    });

    it('production environment -> fully blocked', async () => {
      nodeEnv = 'production';

      await expect(service.simulate('u1', { packageId: PKG.packageId })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('admin stats', () => {
    it('revenue counts only PAID orders across the whole filtered set', async () => {
      putOrder({ orderCode: 1, status: 'PAID', paidAt: '2026-08-05T01:00:00.000Z' });
      putOrder({ orderCode: 2, status: 'PAID', paidAt: '2026-08-05T02:00:00.000Z' });
      putOrder({ orderCode: 3, status: 'PENDING' });

      // limit 1 -> chi tra ve 1 dong, nhung doanh thu van la ca 2 don da tra
      const { rows, summary } = await service.listAllOrders({ limit: 1 });

      expect(rows).toHaveLength(1);
      expect(summary.totalCount).toBe(3);
      expect(summary.paidCount).toBe(2);
      expect(summary.paidRevenueVnd).toBe(PKG.priceVnd * 2);
      expect(summary.pendingCount).toBe(1);
      expect(summary.byDate).toEqual([
        { date: '2026-08-05', revenueVnd: PKG.priceVnd * 2, count: 2 },
      ]);
    });

    it('date filter and revenue-by-day use the Vietnam calendar day (UTC+7)', async () => {
      // 22:30Z ngay 4 = 05:30 ngay 5 gio VN
      putOrder({ orderCode: 1, status: 'PAID', createdAt: '2026-08-04T22:30:00.000Z', paidAt: '2026-08-04T22:30:00.000Z' });
      // 20:00Z ngay 5 = 03:00 ngay 6 gio VN
      putOrder({ orderCode: 2, status: 'PAID', createdAt: '2026-08-05T20:00:00.000Z', paidAt: '2026-08-05T20:00:00.000Z' });

      const { rows, summary } = await service.listAllOrders({ date: '2026-08-05' });

      expect(rows.map((o) => o.orderCode)).toEqual([1]);
      expect(summary.byDate).toEqual([{ date: '2026-08-05', revenueVnd: PKG.priceVnd, count: 1 }]);
    });
  });
});
