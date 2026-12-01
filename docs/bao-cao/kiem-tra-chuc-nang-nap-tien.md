# BÁO CÁO KIỂM TRA: CHỨC NĂNG NẠP TIỀN (NẠP ASTRITE QUA PAYOS)

> **Ngày kiểm tra:** 01/12/2026 · **Nhánh:** `main` · **Hình thức:** đọc code toàn luồng và chạy test tự động; **không sửa code**, không thực hiện giao dịch tiền thật
> **Phạm vi:** Backend NestJS (`server/src/topup`, `server/src/astrite`), App Android (`Snapget/…/feature/shop`), trang quản trị (`admin/src/pages/Topup*`)

---

## 1. Tóm tắt

Người dùng mua **gói nạp** (ví dụ 600 Astrite = 20.000đ), sau đó thanh toán bằng app ngân hàng qua cổng **PayOS** (VietQR). Server **chỉ cộng Astrite khi nhận webhook từ PayOS có chữ ký hợp lệ**. App và trang trả về của trình duyệt không có đường nào để tự cộng tiền.

**Đánh giá chung:** phần lõi tiền tệ được thiết kế chắc chắn:

- Giá do server quyết định.
- Webhook được xác thực chữ ký.
- Cộng tiền idempotent trong transaction Firestore.
- Không có race condition làm cộng hai lần.
- Đơn hết hạn vẫn được cộng nếu tiền thật đã vào.

Kiểm tra **không thấy lỗi nào làm mất tiền hoặc cộng sai tiền**. Có **8 vấn đề** về độ tin cậy, trải nghiệm và tài liệu, trong đó 2 vấn đề mức **Trung bình** nên xử lý trước khi demo:

| # | Vấn đề | Mức | Ảnh hưởng | Trạng thái (01/12) |
|---|---|---|---|---|
| V1 | Không có cơ chế **đối soát chủ động** với PayOS khi webhook bị lỡ (server Render ngủ, lỗi mạng) | 🟠 Trung bình | Người dùng đã trả tiền nhưng không nhận Astrite, cần admin xử lý tay | ✅ Đã sửa ([mục 8](#8-cập-nhật-0112-đã-sửa-v1-v2-v5-v7-và-cấu-hình-payos)) |
| V2 | Bấm **Huỷ** trên trang PayOS không chuyển đơn sang `CANCELLED`; app vẫn hiện "Waiting for payment confirmation..." khoảng 3 phút | 🟠 Trung bình | Trải nghiệm khó hiểu, đơn treo `PENDING` đến khi hết hạn | ✅ Đã sửa |
| V3 | `GET /topup/orders/:orderCode` không tự đánh dấu `EXPIRED`; sau 60 lần poll, banner chờ vẫn còn mãi | 🟡 Thấp | Banner không tự biến mất | 🟡 Giảm một phần: khi PayOS báo link `EXPIRED`, đơn được cập nhật lúc poll |
| V4 | Đơn lệch số tiền (`AMOUNT_MISMATCH`) chỉ ghi log, **không có cờ** để admin thấy trên trang quản trị | 🟡 Thấp | Khó phát hiện để đối soát | ⏳ Chưa sửa; nút Reconcile của admin hiện lỗi đỏ khi gặp trường hợp này |
| V5 | Khi server chưa cấu hình khoá PayOS, mỗi lần bấm nạp vẫn **ghi một đơn rác** rồi chuyển `CANCELLED` | 🟡 Thấp | Dữ liệu rác trong `topupOrders` | ✅ Đã sửa |
| V6 | Gói test **5.201.314 Astrite / 2.000đ** đang bật công khai ở production | ℹ️ Lưu ý | Chủ đích (đã chốt 05/08/2026), cần tắt sau khi bảo vệ | ⏳ Tắt sau buổi bảo vệ |
| V7 | Comment và tài liệu ghi "ngày UTC" nhưng code dùng **giờ Việt Nam (UTC+7)** | ℹ️ Tài liệu | Dễ hiểu nhầm khi bảo trì | ✅ Đã sửa |
| V8 | App có API `getHistory` nhưng **không có màn lịch sử nạp** | ℹ️ Tính năng | Người dùng không tự xem được đơn cũ | ⏳ Chưa làm |

**Kiểm thử:**
- Unit test của module `topup` và `astrite`: **30/30 pass** (22 test cho `topup`).
- E2E **không chạy được** trên máy kiểm tra vì thiếu `server/.env` (`FIREBASE_SERVICE_ACCOUNT`). Đây là do môi trường, không phải lỗi code.

---

## 2. Thành phần tham gia

| Tầng | File chính | Vai trò |
|---|---|---|
| App Android | [ShopViewModel.kt](../../Snapget/app/src/main/java/com/example/snapget/feature/shop/ShopViewModel.kt), [ShopScreen.kt](../../Snapget/app/src/main/java/com/example/snapget/feature/shop/ShopScreen.kt), [TopupComponents.kt](../../Snapget/app/src/main/java/com/example/snapget/feature/shop/TopupComponents.kt) | Tab **Astrite** trong Shop: danh sách gói, mở trang thanh toán (Chrome Custom Tabs), poll trạng thái đơn, popup "Payment confirmed" |
| App Android | [TopupRepository.kt](../../Snapget/app/src/main/java/com/example/snapget/feature/shop/data/TopupRepository.kt), [TopupApi.kt](../../Snapget/app/src/main/java/com/example/snapget/core/network/api/TopupApi.kt), [TopupDtos.kt](../../Snapget/app/src/main/java/com/example/snapget/core/network/dto/TopupDtos.kt) | Gọi 4 endpoint `/topup/*`; body tạo đơn **chỉ có `packageId`** |
| Server | [topup.controller.ts](../../server/src/topup/topup.controller.ts) | Endpoint cho user, PayOS (public) và admin |
| Server | [topup.service.ts](../../server/src/topup/topup.service.ts) | Nghiệp vụ: tạo đơn, xử lý webhook, cộng Astrite, giả lập, thống kê |
| Server | [payos.service.ts](../../server/src/topup/payos.service.ts) | Nơi **duy nhất** gọi SDK `@payos/node` v2: tạo link, verify và ký webhook |
| Server | [topup.repository.ts](../../server/src/topup/topup.repository.ts), [astrite.repository.ts](../../server/src/astrite/astrite.repository.ts) | Firestore: `topupPackages`, `topupOrders`, `users.astrite`, `astriteTransactions` (sổ cái) |
| Admin | [TopupPackagesPage.tsx](../../admin/src/pages/TopupPackagesPage.tsx), [TopupHistoryPage.tsx](../../admin/src/pages/TopupHistoryPage.tsx) | CRUD gói nạp; lịch sử đơn toàn hệ thống và thống kê doanh thu |
| Bên ngoài | PayOS (my.payos.vn) | Tạo trang thanh toán VietQR, gọi webhook về server |

### 2.1 Endpoint

| Method | Đường dẫn | Bảo vệ | Mô tả |
|---|---|---|---|
| GET | `/api/topup/packages` | Firebase token | Gói đang bật (sắp theo `sortOrder`, rồi giá) |
| POST | `/api/topup/orders` | Firebase token | Tạo đơn và trả `checkoutUrl` |
| GET | `/api/topup/orders/:orderCode` | Firebase token, chỉ chủ đơn | Trạng thái đơn (app poll) |
| GET | `/api/topup/history?limit=` | Firebase token | Lịch sử của chính mình (mặc định 50, tối đa 200) |
| POST | `/api/topup/simulate` | Firebase token, **chỉ khi `NODE_ENV ≠ production`** | Giả lập webhook để test, không tốn lượt giao dịch PayOS |
| POST | `/api/topup/webhook` | Public, **xác thực bằng chữ ký** | PayOS báo kết quả thanh toán |
| GET | `/api/topup/return`, `/api/topup/cancel` | Public | Trang HTML "bạn có thể đóng tab"; **không** ảnh hưởng dữ liệu |
| GET | `/api/topup/packages/admin` | Admin | Tất cả gói, kể cả gói tắt |
| GET | `/api/topup/history/admin` | Admin | Đơn toàn hệ thống, lọc theo uid/trạng thái/ngày, kèm thống kê |
| POST · PATCH · DELETE | `/api/topup/packages[/:id]` | Admin | Thêm/sửa/xoá gói, ghi audit log |

### 2.2 Dữ liệu

**`topupPackages/{autoId}`:** `name`, `astrite`, `priceVnd` (≥ 1.000đ, giới hạn của PayOS), `isActive`, `isTest`, `sortOrder`, `createdAt`.

**`topupOrders/{orderCode}`:** doc id **chính là `orderCode`**. Đây là nền tảng của cơ chế chống cộng hai lần.

| Field | Ý nghĩa |
|---|---|
| `orderCode` | `Date.now() × 100 + 2 chữ số ngẫu nhiên` (khoảng 1,8·10¹⁴, nhỏ hơn 2⁵³). Tạo bằng `create()` nên trùng mã thì Firestore báo lỗi, server thử lại tối đa 5 lần |
| `uid`, `packageId` | Người nạp, gói |
| `packageName`, `astrite`, `amountVnd` | **Chụp lại lúc tạo đơn**. Admin sửa giá gói sau đó không làm lệch đơn đang chờ |
| `status` | `PENDING`, `PAID`, `CANCELLED`, `EXPIRED` |
| `checkoutUrl`, `payosPaymentLinkId`, `payosReference` | Dùng để đối soát với PayOS và ngân hàng |
| `isSimulated` | Đơn sinh từ `/simulate` |
| `createdAt`, `paidAt` | ISO string |

**Sổ cái `astriteTransactions`:** mỗi lần cộng ghi một dòng `type: 'TOPUP'`, `amount`, `balanceAfter`, `refId = orderCode`.

---

## 3. Luồng chi tiết

### 3.1 Luồng chính: nạp thành công

```mermaid
sequenceDiagram
    autonumber
    actor U as Người dùng
    participant A as App (ShopViewModel)
    participant S as Server (TopupService)
    participant DB as Firestore
    participant P as PayOS
    participant B as App ngân hàng

    U->>A: Mở Shop → tab Astrite
    A->>S: GET /topup/packages
    S->>DB: topupPackages (isActive = true)
    S-->>A: danh sách gói
    U->>A: Bấm gói "600 Astrite"
    A->>S: POST /topup/orders { packageId }
    S->>DB: đọc gói (giá, Astrite LẤY TỪ SERVER)
    S->>DB: create topupOrders/{orderCode} status=PENDING
    S->>P: paymentRequests.create(orderCode, amount, "SNAPGET 600", expiredAt=+30')
    P-->>S: checkoutUrl, paymentLinkId
    S->>DB: patchOrder(checkoutUrl, paymentLinkId) — KHÔNG đụng status
    S-->>A: { orderCode, checkoutUrl, amountVnd, astrite }
    A->>U: Mở checkoutUrl bằng Chrome Custom Tabs, hiện banner chờ
    U->>B: Quét VietQR, chuyển khoản
    B->>P: Tiền vào tài khoản
    P->>S: POST /topup/webhook { data, signature }
    S->>S: verify chữ ký (PAYOS_CHECKSUM_KEY), sai thì 401
    S->>S: data.code == "00"?
    S->>DB: TRANSACTION: đọc đơn → kiểm tra → astrite += N, ghi sổ cái, status=PAID
    S-->>P: 200 { received, outcome: CREDITED }
    P-->>U: Chuyển trình duyệt về /topup/return ("Payment successful")
    U->>A: Quay lại app
    loop mỗi 3 giây, tối đa 60 lần khi app ở foreground
        A->>S: GET /topup/orders/{orderCode}
        S-->>A: status
    end
    A->>S: GET /shop/catalog (đọc lại số dư từ server)
    A->>U: Popup "Payment confirmed: +600 Astrite"
```

Các bước chính trong code:

1. **Tạo đơn:** [topup.service.ts:100](../../server/src/topup/topup.service.ts#L100). Thứ tự có chủ ý: **ghi đơn trước, gọi PayOS sau**. Nếu làm ngược lại mà ghi đơn thất bại, sẽ có link thanh toán không có đơn tương ứng, và webhook về sẽ không biết cộng cho ai.
2. **Tạo link lỗi:** đơn được đánh dấu `CANCELLED` ngay, rồi lỗi được ném lại cho app.
3. **Lưu link:** dùng `patchOrder`, hàm này không bao giờ ghi `status`, để tránh kéo một đơn đã `PAID` (nếu webhook về cực nhanh) ngược về `PENDING`.
4. **Webhook:** [topup.service.ts:179](../../server/src/topup/topup.service.ts#L179) gọi tiếp `applyVerifiedWebhook` ([:204](../../server/src/topup/topup.service.ts#L204)), rồi `creditOrderOnce` ([:247](../../server/src/topup/topup.service.ts#L247)).
5. **App poll:** [ShopScreen.kt](../../Snapget/app/src/main/java/com/example/snapget/feature/shop/ShopScreen.kt) dùng `repeatOnLifecycle(STARTED)`. Khi người dùng đang ở trang PayOS, app ở background nên không poll; quay lại app thì poll ngay. App **chỉ tin `status == PAID` từ server**, không đọc URL trả về (người dùng có thể sửa thanh địa chỉ).

### 3.2 Quyết định trong transaction cộng tiền

`creditOrderOnce` chạy trong **một transaction Firestore**: đọc đơn và số dư trước, ghi sau.

```mermaid
flowchart TD
    W[Webhook đã verify chữ ký] --> C{data.code == '00'?}
    C -- Không --> NS[NOT_SUCCESS<br/>không cộng, trả 200]
    C -- Có --> T[[Mở transaction]]
    T --> O{Đơn tồn tại?}
    O -- Không --> UO[UNKNOWN_ORDER<br/>trả 200: payload thử lúc đăng ký webhook]
    O -- Có --> PD{status == PAID?}
    PD -- Có --> AP[ALREADY_PAID<br/>idempotent, bỏ qua]
    PD -- Không --> AM{amount == amountVnd?}
    AM -- Không --> MM[AMOUNT_MISMATCH<br/>KHÔNG cộng, giữ PENDING, log ERROR]
    AM -- Có --> CR[Cộng Astrite + ghi sổ cái TOPUP<br/>status = PAID, paidAt, reference]
    CR --> OK[CREDITED]
```

### 3.3 Vòng đời trạng thái đơn

```mermaid
stateDiagram-v2
    [*] --> PENDING: POST /topup/orders
    PENDING --> CANCELLED: tạo link PayOS thất bại
    PENDING --> PAID: webhook hợp lệ
    PENDING --> EXPIRED: quá 30 phút (đánh dấu khi có người mở lịch sử)
    EXPIRED --> PAID: webhook về muộn → VẪN cộng
    CANCELLED --> PAID: webhook hợp lệ → VẪN cộng (log WARN)
    PAID --> [*]
```

- **`EXPIRED` vẫn được cộng:** `EXPIRED` chỉ là phỏng đoán của server, còn webhook là sự thật từ PayOS (tiền đã vào tài khoản). Cộng muộn tốt hơn để người dùng mất tiền. Link PayOS cũng được đặt `expiredAt` bằng TTL 30 phút, nên trên thực tế PayOS sẽ tự chặn thanh toán quá hạn.
- **Đánh dấu `EXPIRED`** ([topup.service.ts:410](../../server/src/topup/topup.service.ts#L410)) chạy khi gọi `listHistory` hoặc `listAllOrders`, bằng `expireOrderIfPending` có transaction. Nhờ vậy không thể ghi đè một đơn vừa chuyển `PAID` về `EXPIRED`; nếu bị ghi đè, webhook gọi lại sau đó sẽ cộng lần hai.

### 3.4 Luồng phụ

| Luồng | Hành vi hiện tại |
|---|---|
| Người dùng bấm **Huỷ** trên PayOS | PayOS chuyển về `/topup/cancel` (trang HTML tĩnh). Đơn **vẫn `PENDING`**, xem V2 |
| Người dùng đóng trang, không trả tiền | App poll 3 phút rồi dừng, banner vẫn còn đến khi bấm **Dismiss**. Đơn thành `EXPIRED` sau 30 phút (khi có người mở lịch sử) |
| App bị hệ điều hành kill khi đang ở trình duyệt | `pendingOrderCode` chỉ nằm trong ViewModel nên bị mất. Tiền **vẫn được cộng** ở server; mở lại Shop thì số dư đúng, chỉ không có popup chúc mừng |
| Bấm nạp liên tục | Chặn bằng `creatingPackageId` (chỉ khi đang gọi API). Throttler toàn cục 120 request/phút/IP |
| Server chưa có khoá PayOS | App vẫn chạy; tạo đơn trả **503** "Astrite top-up is not configured…"; webhook trả 401 |
| Admin sửa hoặc xoá gói khi có đơn đang chờ | Đơn đã chụp giá và Astrite nên không bị ảnh hưởng; lịch sử vẫn giữ |
| Môi trường dev | `POST /topup/simulate { packageId }` tạo đơn giả và cộng ngay. `{ orderCode }` phát lại webhook để test idempotent. Có khoá checksum thì ký thật và đi qua `verify` thật |

---

## 4. Các cơ chế an toàn đã xác nhận

| # | Rủi ro | Cơ chế chặn | Vị trí | Test |
|---|---|---|---|---|
| A1 | Client tự khai giá ("trả 1đ, cộng 5 triệu Astrite") | DTO tạo đơn **chỉ có `packageId`**; `ValidationPipe` bật `forbidNonWhitelisted` nên gửi thêm field sẽ bị 400. Giá và Astrite đọc từ `topupPackages` | `create-order.dto.ts` | ✅ |
| A2 | Giả mạo webhook | `webhooks.verify()` bằng `PAYOS_CHECKSUM_KEY`; sai thì **401**. Chưa có khoá thì cũng 401 (không phân biệt được thật/giả) | `topup.service.ts:179` | ✅ 2 test |
| A3 | PayOS gọi lại nhiều lần, hoặc 2 webhook đến đồng thời | Doc id = `orderCode` + transaction đọc trạng thái; Firestore tuần tự hoá các transaction chạm cùng doc | `creditOrderOnce` | ✅ 3 lần gọi chỉ cộng 1 lần, sổ cái 1 dòng |
| A4 | Số tiền thực trả khác giá đơn | So `data.amount` với `amountVnd`; lệch thì **không cộng** | `creditOrderOnce` | ✅ |
| A5 | Giao dịch thất bại nhưng chữ ký đúng | Kiểm tra `data.code === '00'` (SDK chỉ kiểm tra toàn vẹn dữ liệu) | `applyVerifiedWebhook` | ✅ |
| A6 | Đọc đơn người khác (`orderCode` đoán được) | So `order.uid` với `uid` trong token; khác thì **403** | `getOrderForUser` | ✅ |
| A7 | Dùng `/simulate` cộng tiền vào ví người khác hoặc ở production | Chặn khi `NODE_ENV=production`; dùng `getOrderForUser` | `simulate` | ✅ 2 test |
| A8 | Ghi đè `PAID` về `PENDING` hoặc `EXPIRED` dẫn đến cộng hai lần | `patchOrder` không ghi `status`; `expireOrderIfPending` có transaction | repository | ✅ 2 test |
| A9 | Lộ khoá hoặc dữ liệu giao dịch trong log | Chỉ log `orderCode` và `e.message`; không log body webhook | `payos.service.ts`, `describe()` | Đọc code |
| A10 | Payload thử khi đăng ký webhook trên my.payos.vn | `UNKNOWN_ORDER` vẫn trả 200, nên PayOS chấp nhận URL | `applyVerifiedWebhook` | ✅ |
| A11 | Field mới của PayOS làm vỡ chữ ký | Body webhook khai báo bằng **interface**, không phải class DTO, nên `ValidationPipe` không lọc field | controller | Đọc code |
| A12 | Đơn đã tạo bị đổi giá khi admin sửa gói | Đơn chụp `packageName`, `astrite`, `amountVnd` lúc tạo | entity | ✅ |

---

## 5. Chi tiết các vấn đề

### V1 — Không đối soát chủ động khi lỡ webhook 🟠

**Hiện trạng:** webhook là **đường duy nhất** chuyển đơn sang `PAID`. Server được deploy trên Render (`*.onrender.com`). Nếu dùng gói miễn phí, server sẽ ngủ khi không có request và khởi động lại mất khá lâu. Webhook đến đúng lúc đó có thể timeout. Nếu PayOS không gọi lại thành công, hoặc webhook bị lỗi 5xx (ví dụ Firestore lỗi tạm thời), đơn sẽ nằm ở `PENDING` rồi `EXPIRED`, dù **tiền thật đã vào tài khoản**.

**Hậu quả:** người dùng mất tiền trên thực tế. Admin chỉ phát hiện được bằng cách tự so sánh dashboard PayOS với trang lịch sử nạp.

**Đề xuất:** thêm hàm `reconcileOrder(orderCode)` gọi `payos.paymentRequests.get(orderCode)`. Nếu PayOS báo `PAID` thì đi vào chính `creditOrderOnce` (đã idempotent, an toàn khi chạy song song với webhook). Gọi hàm này ở:
- `getOrderForUser` khi đơn `PENDING` đã tạo quá khoảng 1 phút (app đang poll),
- một nút **"Đối soát với PayOS"** trên trang admin cho đơn `PENDING`/`EXPIRED`.

### V2 — Huỷ thanh toán không cập nhật đơn 🟠

**Hiện trạng:**
- `GET /topup/cancel` ([topup.controller.ts:136](../../server/src/topup/topup.controller.ts#L136)) chỉ trả trang HTML. Comment trong entity ghi `CANCELLED` dùng cho trường hợp "người dùng bấm huỷ ở trang PayOS", nhưng **không có code nào làm việc đó**.
- Ở app, sau khi huỷ, người dùng quay lại vẫn thấy banner "Waiting for payment confirmation..." và app poll thêm khoảng 3 phút.

**Đề xuất:**
- Server: ở `/topup/cancel`, đọc `orderCode` từ query nhưng **không tin trực tiếp** giá trị này. Gọi `paymentRequests.get(orderCode)` để xác nhận trạng thái `CANCELLED` từ PayOS, rồi chuyển đơn bằng một transaction có điều kiện `PENDING → CANCELLED`, giống `expireOrderIfPending`.
- App: khi poll nhận `CANCELLED`, nhánh `!order.isWaiting` đã có sẵn ([ShopViewModel.kt:272](../../Snapget/app/src/main/java/com/example/snapget/feature/shop/ShopViewModel.kt#L272)) sẽ hiện "Payment wasn't completed." mà không cần sửa app.

### V3 — Poll không tự kết thúc 🟡

`getOrderForUser` không gọi `expireStaleOrders`, nên đơn quá 30 phút vẫn trả về `PENDING`. App giới hạn 60 lần poll (khoảng 3 phút) cho mỗi lần vào foreground. Hết số lần thì ngừng poll nhưng **không xoá `pendingOrderCode`**, nên banner còn mãi đến khi người dùng bấm Dismiss.

**Đề xuất:** trong `getOrderForUser`, nếu đơn `PENDING` đã quá TTL thì gọi `expireOrderIfPending(orderCode)` (sau bước đối soát ở V1) và trả về trạng thái mới. Khi đó app tự thoát vòng poll qua nhánh `!isWaiting`.

### V4 — Đơn lệch tiền không hiện cho admin 🟡

`AMOUNT_MISMATCH` chỉ ghi `logger.error` và giữ đơn `PENDING`. Sau 30 phút đơn thành `EXPIRED`, nên trên trang admin trông giống hệt một đơn bị bỏ dở.

**Đề xuất:** ghi thêm vào đơn các field `reconcileNeeded: true` và `reportedAmountVnd` (bằng `patchOrder`, không đụng `status`). Trang admin hiện tag đỏ "Cần đối soát".

### V5 — Đơn rác khi chưa cấu hình PayOS 🟡

`createOrder` ghi đơn trước, sau đó `payos.createPaymentLink` mới ném 503 nếu thiếu khoá. Kết quả: mỗi lần bấm sinh một đơn `CANCELLED`.

**Đề xuất:** kiểm tra `payos.isConfigured` (và return/cancel URL) **trước** `insertOrder`. Thứ tự "ghi đơn trước, gọi PayOS sau" vẫn giữ nguyên cho trường hợp đã cấu hình.

### V6 — Gói test giá rẻ đang bật 

Gói **5.201.314 Astrite / 2.000đ** (`isTest: true`, `isActive: true`) hiện công khai. Đây là quyết định có chủ đích (chốt 05/08/2026, ghi trong `topup-package.entity.ts` và `scripts/seed-topup.ts`) để demo bằng tiền thật với chi phí thấp. **Cần tắt (`isActive=false`) sau buổi bảo vệ**, nếu không bất kỳ ai cũng mua được lượng Astrite rất lớn với giá 2.000đ.

### V7 — Tài liệu ghi UTC nhưng code dùng giờ Việt Nam

Bộ lọc `date` và thống kê `byDate` dùng `vnDateKey` (UTC+7), và test cũng xác nhận điều này. Nhưng có hai comment vẫn ghi UTC:
- [topup-order.entity.ts:54](../../server/src/topup/entities/topup-order.entity.ts#L54): "Doanh thu theo ngay UTC"
- [admin/src/api/topup.api.ts:21](../../admin/src/api/topup.api.ts#L21): "YYYY-MM-DD (UTC)"

Chỉ cần sửa comment thành "ngày Việt Nam (UTC+7)".

### V8 — App không có màn lịch sử nạp

`TopupApi.getHistory()` và `TopupRepository.getHistory()` đã có nhưng không được gọi ở đâu. Người dùng không xem được đơn nạp cũ và trạng thái của chúng; khi cần khiếu nại cũng không có `orderCode` để báo admin.

**Đề xuất:** thêm danh sách "Top-up history" ở cuối tab Astrite: tên gói, số tiền, trạng thái, thời gian, mã đơn.

---

## 6. Kết quả kiểm thử

### 6.1 Unit test (Jest, `npx jest src/topup src/astrite`)

```
Test Suites: 2 passed, 2 total
Tests:       30 passed, 30 total
```

22 test của `topup.service.spec.ts` theo nhóm:

| Nhóm | Test |
|---|---|
| Webhook | gọi 3 lần cùng `orderCode` thì số dư chỉ tăng 1 lần, sổ cái 1 dòng · đơn chuyển `PAID` và lưu `reference` · sai chữ ký trả 401 · chưa cấu hình khoá trả 401 · lệch tiền không cộng · `code ≠ 00` không cộng · mã đơn lạ vẫn trả 200 · đơn `EXPIRED` vẫn được cộng |
| Tạo đơn | ghi đơn trước khi gọi PayOS · giá lấy từ server · PayOS lỗi thì đơn `CANCELLED` và ném lỗi lại · lưu link bằng `patchOrder`, không ghi `status` · gói tắt bị từ chối |
| Đọc đơn | không đọc được đơn người khác |
| Hết hạn | dọn bằng transaction có điều kiện · đơn `PAID` không bao giờ thành `EXPIRED` |
| Giả lập | tạo đơn giả và cộng ngay · phát lại vẫn chỉ cộng 1 lần · không cộng được vào ví người khác · production bị chặn |
| Admin | doanh thu chỉ tính đơn `PAID` trên toàn tập đã lọc · lọc ngày theo giờ Việt Nam |

### 6.2 E2E (`npm run test:e2e`)

**Không chạy được** trên máy kiểm tra: `Config validation error: "FIREBASE_SERVICE_ACCOUNT" is required` vì thư mục `server/` không có `.env`. Có 3 test e2e liên quan nạp tiền cần chạy lại trên máy có `.env`:
- webhook chữ ký rác trả 401 và không cộng tiền,
- `GET /topup/packages` không token trả 401,
- `GET /topup/cancel` trả HTML 200.

### 6.3 Chưa kiểm tra

- Giao dịch tiền thật end-to-end trên PayOS (để tránh tốn lượt của gói FREE-100).
- App Android chưa có unit test cho luồng nạp: không có test cho `ShopViewModel.buyPackage` và `refreshPendingOrder`, chỉ có `ShopUiStateTest`.

**Kịch bản kiểm thử thủ công đề xuất** (dùng `/topup/simulate` ở môi trường dev):

| # | Bước | Kỳ vọng |
|---|---|---|
| 1 | `POST /topup/simulate { packageId }` | `outcome: CREDITED`; số dư tăng đúng `astrite`; sổ cái có 1 dòng `TOPUP` |
| 2 | Gọi lại 3 lần với `{ orderCode }` vừa tạo | `ALREADY_PAID`; số dư không đổi |
| 3 | App: bấm gói → mở PayOS → bấm Huỷ → quay lại app | Hiện tại banner chờ khoảng 3 phút (V2). Sau khi sửa: toast "Payment wasn't completed." |
| 4 | Admin tắt gói đang có đơn `PENDING` → trả tiền đơn đó (simulate) | Vẫn cộng đúng số Astrite đã chụp trong đơn |
| 5 | `POST /topup/webhook` với chữ ký rác | 401; không có thay đổi trong DB |

---

## 7. Thứ tự đề xuất xử lý

| Ưu tiên | Việc | Nơi sửa | Ước lượng |
|---|---|---|---|
| 1 | V1: hàm `reconcileOrder` gọi PayOS, dùng khi poll và có nút cho admin | Server + Admin | ~0,5 ngày |
| 2 | V2 + V3: xử lý `/topup/cancel` có xác nhận PayOS; tự đánh dấu `EXPIRED` trong `getOrderForUser` | Server | ~2 giờ |
| 3 | V4: cờ `reconcileNeeded` và tag trên admin | Server + Admin | ~1 giờ |
| 4 | V5, V7: kiểm tra cấu hình trước khi ghi đơn; sửa comment | Server + Admin | ~15 phút |
| 5 | V8: danh sách lịch sử nạp trong tab Astrite | App | ~2 giờ |
| — | V6: tắt gói test sau khi bảo vệ | Trang admin (thao tác, không sửa code) | 1 phút |

---

## 8. Cập nhật 01/12: đã sửa V1, V2, V5, V7 và cấu hình PayOS

> **Trạng thái:** đã sửa code, unit test pass; **chưa commit, chưa deploy server/admin**. App Android **không cần sửa**.

### 8.1 V1: đối soát chủ động với PayOS

Thêm hàm `TopupService.reconcileOrder(orderCode)`:

1. Gọi `PayosService.getPaymentLink(orderCode)`, tức `paymentRequests.get` của SDK. Request đi qua HTTPS bằng API key của server, nên kết quả tin được ngang webhook đã verify.
2. PayOS báo `PAID`: đi vào **chính `creditOrderOnce`**, cùng transaction idempotent với webhook, vẫn so `amountPaid` với `amountVnd`. Webhook về sau đó sẽ nhận `ALREADY_PAID` và không cộng thêm.
3. PayOS báo `CANCELLED` hoặc `EXPIRED`: đơn chuyển trạng thái bằng transaction có điều kiện (chỉ khi vẫn `PENDING`).
4. Các trạng thái còn lại (`PENDING`, `PROCESSING`, `UNDERPAID`, `FAILED`): giữ nguyên.

Hàm này được gọi ở 3 nơi:

| Nơi | Điều kiện | Khi PayOS lỗi |
|---|---|---|
| App poll `GET /topup/orders/:orderCode` | Đơn `PENDING` đã tạo ≥ 20 giây; mỗi đơn hỏi PayOS tối đa 1 lần/10 giây (`TOPUP_RECONCILE_*` trong `constants.ts`) | Trả trạng thái hiện có, lần poll sau thử lại |
| Trang `/topup/cancel` | Có `orderCode` hợp lệ trong query | Bỏ qua, trang HTML vẫn hiện |
| Admin: nút **Reconcile** trên trang Lịch sử nạp → `POST /topup/orders/:orderCode/reconcile` | Đơn chưa `PAID`, không phải đơn giả lập; ghi audit `TOPUP_ORDER_RECONCILE` | Báo lỗi 502 cho admin |

### 8.2 V2: bấm Huỷ trên PayOS

`GET /topup/cancel` giờ đọc `orderCode` mà PayOS gắn vào URL, nhưng **không tin trực tiếp** giá trị này: server hỏi lại PayOS, và chỉ khi PayOS xác nhận `CANCELLED` mới gọi `cancelOrderIfPending`. Hàm này không bao giờ kéo một đơn `PAID` về `CANCELLED`.

Ở app, lần poll tiếp theo nhận `CANCELLED` và đi vào nhánh `!isWaiting` có sẵn: toast "Payment wasn't completed." rồi banner biến mất. Không cần sửa app.

### 8.3 V5, V7

- **V5:** `createOrder` kiểm tra `payos.isConfigured` và return/cancel URL **trước** khi ghi đơn. Thiếu cấu hình thì trả 503, không còn đơn `CANCELLED` rác.
- **V7:** sửa comment "UTC" thành "ngày Việt Nam (UTC+7)" ở `topup-order.entity.ts` và `admin/src/api/topup.api.ts`.

### 8.4 Cấu hình PayOS

Thêm script [server/scripts/payos-setup.ts](../../server/scripts/payos-setup.ts) và biến tuỳ chọn `PAYOS_WEBHOOK_URL`. Các bước làm một lần (cũng ghi trong `server/.env.example`):

| Bước | Việc | Ghi chú |
|---|---|---|
| 1 | Điền `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` (my.payos.vn › kênh thanh toán › Thông tin xác thực) cùng `PAYOS_RETURN_URL`, `PAYOS_CANCEL_URL` vào `server/.env` **và** Environment của Render | Không dán khoá vào chat hay commit |
| 2 | Deploy server; mở `https://datn-8810.onrender.com/api/health` để đánh thức | Gói free của Render ngủ sau 15 phút |
| 3 | `npm run payos:check` | Chỉ kiểm tra `.env`: đủ khoá, URL dùng https, không trỏ localhost, có tiền tố `/api/topup/...`. Khoá chỉ in 4 ký tự cuối |
| 4 | `npm run payos:setup` | Đăng ký URL webhook với PayOS. PayOS gọi thử ngay, nên server phải đang chạy **cùng bộ khoá** |
| 5 | `npm run seed:topup` | Nếu Firestore chưa có gói nạp |

### 8.5 Kiểm thử

- `topup.service.spec.ts`: **39 test pass** (thêm 17):
  - Đối soát: PayOS báo PAID thì cộng 1 lần khi poll; webhook về muộn không cộng thêm; lệch tiền không cộng; đơn `EXPIRED` vẫn được bù qua admin; PayOS lỗi lúc poll không ném lỗi; PayOS lỗi ở admin trả 502; đơn mới tạo chưa hỏi PayOS; poll liên tục chỉ hỏi PayOS 1 lần; đơn giả lập không gửi PayOS.
  - Huỷ: PayOS xác nhận thì đơn `CANCELLED`; chỉ có query string thì đơn vẫn `PENDING`; đơn `PAID` không bị huỷ; mã đơn rác hoặc PayOS lỗi thì bỏ qua; PayOS báo `EXPIRED` thì đơn `EXPIRED`.
  - Cấu hình: thiếu khoá hoặc thiếu URL thì trả 503 trước khi ghi đơn.
- Toàn bộ server: **15 suite / 348 test pass**; `tsc` sạch; `nest build` OK. Admin: `tsc` + ESLint sạch, `vite build` OK.
- E2E vẫn chưa chạy được vì máy kiểm tra thiếu `server/.env`.

### 8.6 Thứ tự deploy

1. **Server trước** (route admin mới `POST /topup/orders/:orderCode/reconcile`).
2. Admin sau: `cd admin && npm run build && npx firebase-tools deploy --only hosting:admin`.
3. App Android: không cần build lại.
