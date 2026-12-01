import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Webhook, WebhookData } from '@payos/node';
import { AstriteRepository } from '../astrite/astrite.repository';
import {
  PAYOS_DESCRIPTION_MAX,
  TOPUP_ORDER_TTL_MINUTES,
  TOPUP_RECONCILE_INTERVAL_SECONDS,
  TOPUP_RECONCILE_MIN_AGE_SECONDS,
  vnDateKey,
} from '../common/constants';
import { UsersRepository } from '../users/users.repository';
import { AdminTopupsDto } from './dto/admin-topups.dto';
import { CreateTopupPackageDto } from './dto/create-package.dto';
import { SimulateTopupDto } from './dto/simulate-topup.dto';
import { UpdateTopupPackageDto } from './dto/update-package.dto';
import { AdminTopupRow, TopupOrder, TopupRevenueSummary } from './entities/topup-order.entity';
import { TopupPackage } from './entities/topup-package.entity';
import { PayosService } from './payos.service';
import { TopupRepository } from './topup.repository';

/** Ket qua tra ve cho app sau khi tao don. */
export interface CreatedOrder {
  orderCode: number;
  checkoutUrl: string;
  amountVnd: number;
  astrite: number;
  packageName: string;
}

/** Ket qua xu ly 1 lan webhook — dung de log va de test doc duoc. */
export type WebhookOutcome =
  | 'CREDITED' // cong Astrite thanh cong (lan dau tien)
  | 'ALREADY_PAID' // don da PAID roi -> bo qua (idempotent)
  | 'UNKNOWN_ORDER' // khong co don nay (vd payload thu luc dang ky webhook)
  | 'AMOUNT_MISMATCH' // so tien bao ve khac so tien cua don -> KHONG cong
  | 'NOT_SUCCESS'; // PayOS bao giao dich khong thanh cong

/**
 * Ket qua doi soat 1 don voi API PayOS ([TopupService.reconcileOrder]).
 * Gom cac ket qua cong tien cua webhook + cac trang thai chi doi soat moi co.
 */
export type ReconcileOutcome =
  | 'CREDITED' // PayOS bao PAID ma server chua cong (webhook bi lo) -> da cong bu
  | 'ALREADY_PAID' // don da PAID tu truoc
  | 'AMOUNT_MISMATCH' // PayOS bao PAID nhung so tien khac don -> KHONG cong
  | 'CANCELLED' // PayOS xac nhan link bi huy -> don chuyen CANCELLED
  | 'EXPIRED' // PayOS xac nhan link het han -> don chuyen EXPIRED
  | 'STILL_PENDING' // PayOS van cho tien (PENDING / PROCESSING / UNDERPAID / FAILED)
  | 'SKIPPED'; // khong doi soat duoc: don gia lap, chua cau hinh PayOS, don khong ton tai

/** Du lieu toi thieu de cong Astrite — chung cho webhook va doi soat. */
interface PaidReport {
  orderCode: number;
  /** So tien PayOS bao da nhan (VND). */
  amount: number;
  reference?: string;
  paymentLinkId?: string;
}

@Injectable()
export class TopupService {
  private readonly logger = new Logger(TopupService.name);

  /**
   * Moc lan cuoi hoi PayOS cho tung don (bo nho, theo instance). App poll moi
   * 3 giay — khong chan thi moi lan poll la 1 request PayOS. Mat khi restart
   * cung khong sao: chi la toi uu so lan goi, khong anh huong dung/sai.
   */
  private readonly lastReconcileAt = new Map<number, number>();

  constructor(
    private readonly repo: TopupRepository,
    private readonly astriteRepo: AstriteRepository,
    private readonly usersRepo: UsersRepository,
    private readonly payos: PayosService,
    private readonly config: ConfigService,
  ) {}

  // ==================== Goi nap ====================

  /** Goi app nhin thay (chi goi dang bat). */
  listPackagesForApp(): Promise<TopupPackage[]> {
    return this.repo.listActivePackages();
  }

  listAllPackages(): Promise<TopupPackage[]> {
    return this.repo.listAllPackages();
  }

  async createPackage(dto: CreateTopupPackageDto): Promise<TopupPackage> {
    return this.repo.createPackage({
      name: dto.name,
      astrite: dto.astrite,
      priceVnd: dto.priceVnd,
      isActive: dto.isActive ?? true,
      isTest: dto.isTest ?? false,
      sortOrder: dto.sortOrder ?? 0,
      createdAt: new Date().toISOString(),
    });
  }

  async updatePackage(packageId: string, dto: UpdateTopupPackageDto): Promise<TopupPackage> {
    await this.requirePackage(packageId);
    await this.repo.updatePackage(packageId, dto);
    return this.requirePackage(packageId);
  }

  /**
   * Xoa goi. Don da tao van giu nguyen (da chup lai ten/gia/so Astrite cua
   * chinh no), nen lich su nap khong bi vo khi xoa goi cu.
   */
  async deletePackage(packageId: string): Promise<TopupPackage> {
    const pkg = await this.requirePackage(packageId);
    await this.repo.deletePackage(packageId);
    return pkg;
  }

  // ==================== Tao don ====================

  /**
   * Tao don nap + link thanh toan PayOS.
   *
   * Thu tu co chu y: GHI DON TRUOC, goi PayOS SAU. Neu goi PayOS truoc ma ghi
   * don that bai thi se ton tai link thanh toan khong co don doi ung — nguoi
   * dung tra tien xong webhook ve khong biet cong cho ai.
   */
  async createOrder(uid: string, packageId: string): Promise<CreatedOrder> {
    const pkg = await this.requirePackage(packageId);
    if (!pkg.isActive) {
      throw new BadRequestException('This top-up package is not available right now.');
    }
    // Kiem tra cau hinh TRUOC khi ghi don: thieu khoa/URL thi chac chan khong
    // tao duoc link -> khong sinh don CANCELLED rac moi lan nguoi dung bam.
    if (!this.payos.isConfigured || !this.payos.hasRedirectUrls) {
      throw new ServiceUnavailableException(
        'Astrite top-up is not configured on the server. Please try again later.',
      );
    }

    const order = await this.insertOrder(uid, pkg);

    let link: { checkoutUrl: string; paymentLinkId: string };
    try {
      const created = await this.payos.createPaymentLink({
        orderCode: order.orderCode,
        amountVnd: order.amountVnd,
        description: buildDescription(pkg.astrite),
        expiresAtUnixSeconds: Math.floor(Date.now() / 1000) + TOPUP_ORDER_TTL_MINUTES * 60,
      });
      link = { checkoutUrl: created.checkoutUrl, paymentLinkId: created.paymentLinkId };
    } catch (e) {
      // Link khong tao duoc -> don nay se khong bao gio thanh toan duoc.
      // Danh dau CANCELLED ngay de no khong nam mai o trang thai PENDING.
      await this.repo
        .updateOrderStatus(order.orderCode, 'CANCELLED')
        .catch((err) =>
          this.logger.error(`Failed to mark order ${order.orderCode} as CANCELLED: ${err}`),
        );
      this.logger.error(`PayOS link creation failed for order ${order.orderCode}: ${describe(e)}`);
      throw e;
    }

    // `patchOrder` chu khong phai `updateOrderStatus`: don vua tao da la PENDING
    // roi, ghi de `status` o day chi tao co hoi keo mot don da PAID ve PENDING.
    await this.repo.patchOrder(order.orderCode, {
      checkoutUrl: link.checkoutUrl,
      payosPaymentLinkId: link.paymentLinkId,
    });
    this.logger.log(`Created top-up order ${order.orderCode} (${order.amountVnd} VND) for ${uid}`);

    return {
      orderCode: order.orderCode,
      checkoutUrl: link.checkoutUrl,
      amountVnd: order.amountVnd,
      astrite: order.astrite,
      packageName: order.packageName,
    };
  }

  /**
   * Trang thai don — app poll ham nay sau khi nguoi dung dong trang thanh toan.
   *
   * Don con `PENDING` qua [TOPUP_RECONCILE_MIN_AGE_SECONDS] thi hoi lai PayOS
   * (toi da 1 lan / [TOPUP_RECONCILE_INTERVAL_SECONDS]): neu webhook bi lo ma
   * nguoi dung DA tra tien, Astrite duoc cong bu ngay trong luc app dang poll.
   * PayOS loi thi bo qua, tra trang thai hien co — lan poll sau thu lai.
   */
  async getOrderForUser(uid: string, orderCode: number): Promise<TopupOrder> {
    const order = await this.findOwnOrder(uid, orderCode);
    if (order.status !== 'PENDING' || !this.shouldAutoReconcile(order)) {
      return order;
    }
    try {
      const outcome = await this.reconcileOrder(orderCode);
      if (outcome === 'STILL_PENDING' || outcome === 'SKIPPED') {
        return order;
      }
    } catch (e) {
      this.logger.warn(`Reconcile on poll failed for order ${orderCode}: ${describe(e)}`);
      return order;
    }
    return (await this.repo.findOrder(orderCode)) ?? order;
  }

  private async findOwnOrder(uid: string, orderCode: number): Promise<TopupOrder> {
    const order = await this.repo.findOrder(orderCode);
    if (!order) {
      throw new NotFoundException('Top-up order not found.');
    }
    if (order.uid !== uid) {
      // Ma don la so doan duoc -> phai chan doc don cua nguoi khac.
      throw new ForbiddenException("This top-up order isn't yours.");
    }
    return order;
  }

  /** Don du tuoi + chua hoi PayOS gan day + khong phai don gia lap. */
  private shouldAutoReconcile(order: TopupOrder): boolean {
    if (order.isSimulated || !this.payos.isConfigured) {
      return false;
    }
    const now = Date.now();
    if (now - Date.parse(order.createdAt) < TOPUP_RECONCILE_MIN_AGE_SECONDS * 1000) {
      return false;
    }
    const last = this.lastReconcileAt.get(order.orderCode) ?? 0;
    return now - last >= TOPUP_RECONCILE_INTERVAL_SECONDS * 1000;
  }

  // ==================== Doi soat voi PayOS (V1/V2 — 2026-12-01) ====================

  /**
   * Hoi API PayOS trang thai THAT cua don va dong bo ve Firestore.
   *
   * Day la duong thu hai (ngoai webhook) de cong Astrite — **dung chung
   * [creditOrderOnce]** nen van idempotent: webhook va doi soat chay dong thoi
   * cung chi cong 1 lan. Ket qua tu API PayOS (HTTPS + API key cua minh) tin
   * duoc ngang webhook da verify chu ky.
   *
   * Duoc goi tu: app poll ([getOrderForUser]), trang `/topup/cancel`
   * ([handleCancelReturn]) va nut "Reconcile" cua admin.
   *
   * Nem loi neu goi PayOS that bai — noi goi tu quyet dinh nuot hay bao.
   */
  async reconcileOrder(orderCode: number): Promise<ReconcileOutcome> {
    const order = await this.repo.findOrder(orderCode);
    if (!order || order.isSimulated || !this.payos.isConfigured) {
      return 'SKIPPED';
    }
    if (order.status === 'PAID') {
      return 'ALREADY_PAID';
    }

    this.lastReconcileAt.set(orderCode, Date.now());
    const link = await this.payos.getPaymentLink(orderCode);

    switch (link.status) {
      case 'PAID': {
        const lastTx = link.transactions.at(-1);
        const outcome = await this.creditOrderOnce({
          orderCode,
          amount: link.amountPaid,
          reference: lastTx?.reference,
          paymentLinkId: link.id,
        });
        if (outcome === 'CREDITED') {
          this.lastReconcileAt.delete(orderCode);
          this.logger.warn(
            `Order ${orderCode}: credited via PayOS reconciliation (webhook was missed).`,
          );
        } else if (outcome === 'AMOUNT_MISMATCH') {
          this.logger.error(
            `Order ${orderCode}: PayOS reports paid ${link.amountPaid} VND, order is ${order.amountVnd} VND.` +
              ' Astrite NOT credited — manual reconciliation needed.',
          );
        }
        // UNKNOWN_ORDER khong the xay ra o day (vua doc thay don).
        return outcome === 'UNKNOWN_ORDER' ? 'SKIPPED' : outcome;
      }
      case 'CANCELLED':
        if (await this.repo.cancelOrderIfPending(orderCode)) {
          this.logger.log(`Order ${orderCode}: cancelled (confirmed with PayOS).`);
        }
        this.lastReconcileAt.delete(orderCode);
        return 'CANCELLED';
      case 'EXPIRED':
        await this.repo.expireOrderIfPending(orderCode);
        this.lastReconcileAt.delete(orderCode);
        return 'EXPIRED';
      default:
        // PENDING / PROCESSING / UNDERPAID / FAILED: PayOS chua chot -> giu nguyen.
        return 'STILL_PENDING';
    }
  }

  /**
   * PayOS chuyen trinh duyet ve `/topup/cancel?orderCode=...&status=CANCELLED`.
   *
   * ⚠️ KHONG tin query string (nguoi dung go tay duoc): chi lay `orderCode` lam
   * goi y roi hoi lai PayOS qua [reconcileOrder]. Ai go ma don cua nguoi khac
   * vao day cung chi lam don do khop voi su that tren PayOS — vo hai.
   * Moi loi deu nuot: trang HTML luon phai hien ra.
   */
  async handleCancelReturn(orderCodeRaw: unknown): Promise<void> {
    const orderCode = Number(orderCodeRaw);
    if (!Number.isSafeInteger(orderCode) || orderCode <= 0) {
      return;
    }
    try {
      await this.reconcileOrder(orderCode);
    } catch (e) {
      this.logger.warn(`Reconcile on cancel failed for order ${orderCode}: ${describe(e)}`);
    }
  }

  /** Nut "Reconcile with PayOS" cua admin — loi PayOS duoc bao ra cho admin thay. */
  async reconcileOrderAsAdmin(
    orderCode: number,
  ): Promise<{ outcome: ReconcileOutcome; order: TopupOrder }> {
    const existing = await this.repo.findOrder(orderCode);
    if (!existing) {
      throw new NotFoundException('Top-up order not found.');
    }
    if (existing.isSimulated) {
      throw new BadRequestException('Simulated orders have no PayOS payment link.');
    }
    if (!this.payos.isConfigured) {
      throw new ServiceUnavailableException('PayOS is not configured on the server.');
    }
    let outcome: ReconcileOutcome;
    try {
      outcome = await this.reconcileOrder(orderCode);
    } catch (e) {
      this.logger.warn(`Admin reconcile failed for order ${orderCode}: ${describe(e)}`);
      throw new BadGatewayException("Couldn't reach PayOS. Please try again.");
    }
    const order = (await this.repo.findOrder(orderCode)) ?? existing;
    return { outcome, order };
  }

  /**
   * Lich su nap cua chinh minh. Tien the don qua han sang EXPIRED o day: quy mo
   * DATN khong dung `@nestjs/schedule` (them dependency), va nguoi dung mo lich
   * su la luc duy nhat can thay trang thai dung.
   */
  async listHistory(uid: string, limit = 50): Promise<TopupOrder[]> {
    await this.expireStaleOrders();
    return this.repo.listOrdersByUid(uid, limit);
  }

  // ==================== Webhook (PayOS goi) ====================

  /**
   * Diem vao cua webhook PayOS. **Day la NOI DUY NHAT cong Astrite tu nap tien.**
   *
   * Luon tra 200 tru khi chu ky sai (401):
   *  - Luc dang ky webhook, PayOS gui 1 payload THU voi `orderCode` khong co
   *    that. Tra 404 o day thi PayOS bao "webhook khong hop le" va khong luu URL.
   *  - Tra 4xx/5xx cho payload that se khien PayOS goi lai lien tuc.
   */
  async handleWebhook(body: Webhook): Promise<{ received: true; outcome: WebhookOutcome }> {
    if (!this.payos.isConfigured) {
      // Khong co khoa checksum thi khong the phan biet that/gia -> tu choi han.
      this.logger.error('Received a webhook but PayOS keys are not configured on the server.');
      throw new UnauthorizedException('Webhook is not configured.');
    }

    let data: WebhookData;
    try {
      data = await this.payos.verifyWebhook(body);
    } catch (e) {
      // KHONG log body: chua chu ky va thong tin giao dich.
      this.logger.warn(`Webhook rejected due to invalid signature: ${describe(e)}`);
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    const outcome = await this.applyVerifiedWebhook(data);
    return { received: true, outcome };
  }

  /**
   * Xu ly du lieu webhook DA verify chu ky.
   * Tach rieng khoi [handleWebhook] de `/topup/simulate` dung lai duoc khi may
   * dev chua co khoa checksum.
   */
  async applyVerifiedWebhook(data: WebhookData): Promise<WebhookOutcome> {
    // SDK chi kiem tra toan ven du lieu, KHONG kiem tra giao dich thanh cong.
    if (data.code !== '00') {
      this.logger.warn(`Webhook for order ${data.orderCode}: transaction failed (${data.code}).`);
      return 'NOT_SUCCESS';
    }

    const outcome = await this.creditOrderOnce(data);
    switch (outcome) {
      case 'CREDITED':
        this.logger.log(`Order ${data.orderCode}: Astrite credited.`);
        break;
      case 'ALREADY_PAID':
        // Duong nhien xay ra: PayOS goi lai khi timeout mang. Khong phai loi.
        this.logger.log(`Order ${data.orderCode}: already credited, skipped (idempotent).`);
        break;
      case 'UNKNOWN_ORDER':
        this.logger.log(`Webhook for an order code not in the system: ${data.orderCode}.`);
        break;
      case 'AMOUNT_MISMATCH':
        // Tien that -> khong tu doan. Giu don PENDING de admin doi soat tay.
        this.logger.error(
          `Order ${data.orderCode}: reported amount (${data.amount}) differs from the order amount.` +
            'Astrite NOT credited — manual reconciliation needed.',
        );
        break;
      default:
        break;
    }
    return outcome;
  }

  /**
   * Cong Astrite DUNG MOT LAN cho 1 don, trong 1 transaction Firestore.
   *
   * Chan cong 2 lan bang chinh trang thai don: doc doc trong transaction, thay
   * `PAID` la dung. Firestore serialize cac transaction cham cung doc nen 2
   * webhook den dong thoi khong the cung thay `PENDING`.
   *
   * ⚠️ Chi `PAID` moi chan. `EXPIRED` VAN cong: EXPIRED la phong doan cua server
   * (het TTL), con webhook la su that tu PayOS — tien da vao tai khoan that roi.
   * Tha cong muon con hon nguoi dung mat tien ma khong nhan duoc gi.
   */
  private async creditOrderOnce(data: PaidReport): Promise<Exclude<WebhookOutcome, 'NOT_SUCCESS'>> {
    return this.repo.runTransaction(async (tx) => {
      const order = await this.repo.getOrderInTransaction(tx, data.orderCode);
      if (!order) {
        return 'UNKNOWN_ORDER';
      }
      if (order.status === 'PAID') {
        return 'ALREADY_PAID';
      }
      if (data.amount !== order.amountVnd) {
        return 'AMOUNT_MISMATCH';
      }
      if (order.status !== 'PENDING') {
        this.logger.warn(
          `Order ${order.orderCode} is ${order.status} but PayOS reports it paid — crediting anyway.`,
        );
      }

      // Doc HET roi moi ghi (rang buoc cua transaction Firestore).
      const balance =
        (await this.astriteRepo.getBalanceInTransaction(tx, order.uid)) + order.astrite;

      this.astriteRepo.setBalanceInTransaction(tx, order.uid, balance);
      this.astriteRepo.addEntryInTransaction(tx, {
        uid: order.uid,
        type: 'TOPUP',
        amount: order.astrite,
        balanceAfter: balance,
        refId: String(order.orderCode),
      });
      this.repo.setOrderInTransaction(tx, order.orderCode, {
        status: 'PAID',
        paidAt: new Date().toISOString(),
        payosReference: data.reference,
        payosPaymentLinkId: data.paymentLinkId,
      });
      return 'CREDITED';
    });
  }

  // ==================== Gia lap (chi moi truong dev) ====================

  /**
   * Gia lap PayOS bao "da thanh toan" — tiet kiem han muc 100 giao dich cua goi
   * FREE-100 (SHOP_PLAN.md phu luc PayOS). Xem [SimulateTopupDto] de biet 2 cach dung.
   */
  async simulate(
    uid: string,
    dto: SimulateTopupDto,
  ): Promise<{ orderCode: number; outcome: WebhookOutcome }> {
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new ForbiddenException('The simulation endpoint only runs in dev.');
    }

    let orderCode = dto.orderCode;
    if (!orderCode) {
      if (!dto.packageId) {
        throw new BadRequestException('Provide packageId (new order) or orderCode (replay).');
      }
      const pkg = await this.requirePackage(dto.packageId);
      const order = await this.insertOrder(uid, pkg, { isSimulated: true });
      orderCode = order.orderCode;
    }

    // Dung `getOrderForUser` chu khong phai `findOrder`: endpoint nay tuy chi
    // chay o dev nhung van khong duoc phep cong tien vao vi nguoi khac chi vi
    // doan dung ma don.
    const order = await this.getOrderForUser(uid, orderCode);

    const data = buildFakeWebhookData(order);
    if (this.payos.canSign) {
      // Co khoa checksum -> di dung duong that: ky roi verify lai.
      const signature = await this.payos.signWebhookData(data);
      const result = await this.handleWebhook({
        code: '00',
        desc: 'success',
        success: true,
        data,
        signature,
      });
      return { orderCode, outcome: result.outcome };
    }

    this.logger.warn('No PAYOS_CHECKSUM_KEY — simulation skips signature verification.');
    return { orderCode, outcome: await this.applyVerifiedWebhook(data) };
  }

  // ==================== Admin ====================

  /** Toan bo don + thong ke doanh thu, loc trong bo nho (quy mo DATN). */
  async listAllOrders(
    filter: AdminTopupsDto,
  ): Promise<{ rows: AdminTopupRow[]; summary: TopupRevenueSummary }> {
    await this.expireStaleOrders();
    const all = await this.repo.listAllOrders();

    const matched = all.filter(
      (o) =>
        (!filter.uid || o.uid === filter.uid) &&
        (!filter.status || o.status === filter.status) &&
        (!filter.date || vnDateKey(o.createdAt) === filter.date),
    );

    const rows = matched.slice(0, filter.limit ?? 200);
    const names = await this.usersRepo.getFullNamesByUids([...new Set(rows.map((o) => o.uid))]);

    return {
      rows: rows.map((o) => ({ ...o, fullName: names.get(o.uid) ?? '' })),
      // Thong ke tren TOAN BO tap da loc, khong phai tren `rows` da cat bot —
      // nguoc lai doanh thu se giam di khi dat limit nho.
      summary: summarize(matched),
    };
  }

  // ==================== Ho tro ====================

  private async requirePackage(packageId: string): Promise<TopupPackage> {
    const pkg = await this.repo.findPackageById(packageId);
    if (!pkg) {
      throw new NotFoundException('Top-up package not found.');
    }
    return pkg;
  }

  /**
   * Ghi doc don voi ma tu sinh. `orderCode` phai la SO NGUYEN (PayOS bat buoc)
   * va duy nhat toan he thong; dung `Date.now()` (mili giay) + 2 chu so ngau
   * nhien roi dua vao `create()` de Firestore tu bao trung.
   */
  private async insertOrder(
    uid: string,
    pkg: TopupPackage,
    extra: Partial<TopupOrder> = {},
  ): Promise<TopupOrder> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const order: TopupOrder = {
        orderCode: Date.now() * 100 + Math.floor(Math.random() * 100),
        uid,
        packageId: pkg.packageId,
        packageName: pkg.name,
        astrite: pkg.astrite,
        amountVnd: pkg.priceVnd,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
        ...extra,
      };
      if (await this.repo.createOrder(order)) {
        return order;
      }
    }
    throw new BadRequestException("Couldn't create the top-up order, please try again.");
  }

  /**
   * Danh dau don PENDING qua han thanh EXPIRED — de trang lich su khong day
   * don treo. Khong lam mat tien: [creditOrderOnce] van cong cho don EXPIRED
   * neu webhook that ve muon.
   *
   * ⚠️ Dung `expireOrderIfPending` (co transaction) chu KHONG ghi thang: giua
   * luc doc danh sach va luc ghi, webhook that co the vua chuyen don sang
   * `PAID` — ghi de se keo no ve `EXPIRED` va webhook goi lai sau do se cong
   * tien lan hai.
   */
  private async expireStaleOrders(): Promise<void> {
    const cutoff = new Date(Date.now() - TOPUP_ORDER_TTL_MINUTES * 60_000).toISOString();
    const stale = await this.repo.listStalePendingOrders(cutoff);
    for (const order of stale) {
      await this.repo
        .expireOrderIfPending(order.orderCode)
        .catch((e) => this.logger.warn(`Failed to mark order ${order.orderCode}: ${describe(e)}`));
    }
  }
}

/**
 * Noi dung chuyen khoan hien tren app ngan hang. PayOS gioi han 25 ky tu —
 * dai hon la API tra 400 va nguoi dung khong nap duoc.
 */
function buildDescription(astrite: number): string {
  return `SNAPGET ${astrite}`.slice(0, PAYOS_DESCRIPTION_MAX);
}

/** Payload webhook gia lap cho `/topup/simulate` — dung dang PayOS that gui. */
function buildFakeWebhookData(order: TopupOrder): WebhookData {
  return {
    orderCode: order.orderCode,
    amount: order.amountVnd,
    description: buildDescription(order.astrite),
    accountNumber: '0000000000',
    reference: `SIMULATED-${order.orderCode}`,
    transactionDateTime: new Date().toISOString(),
    currency: 'VND',
    paymentLinkId: order.payosPaymentLinkId ?? `simulated-${order.orderCode}`,
    code: '00',
    desc: 'success',
  };
}

/** Gom thong ke doanh thu cho trang admin. */
function summarize(orders: TopupOrder[]): TopupRevenueSummary {
  const paid = orders.filter((o) => o.status === 'PAID');
  const byDate = new Map<string, { revenueVnd: number; count: number }>();
  for (const o of paid) {
    const date = vnDateKey(o.paidAt ?? o.createdAt);
    const cur = byDate.get(date) ?? { revenueVnd: 0, count: 0 };
    byDate.set(date, { revenueVnd: cur.revenueVnd + o.amountVnd, count: cur.count + 1 });
  }
  return {
    totalCount: orders.length,
    paidRevenueVnd: paid.reduce((sum, o) => sum + o.amountVnd, 0),
    paidCount: paid.length,
    pendingCount: orders.filter((o) => o.status === 'PENDING').length,
    paidAstrite: paid.reduce((sum, o) => sum + o.astrite, 0),
    byDate: [...byDate.entries()]
      .map(([date, v]) => ({ date, ...v }))
      .sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/** Lay message cua loi de log — KHONG bao gio in ca object (co the chua khoa). */
function describe(e: unknown): string {
  return e instanceof Error ? e.message : 'unknown error';
}
