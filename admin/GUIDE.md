# 🗺️ GUIDE.md — Bản đồ **Snapget Admin** (React web)

> ## 📌 RULE BẮT BUỘC
> **Luôn cập nhật file GUIDE.md này MỖI KHI có thay đổi** (code, trang, API gọi, luồng, thiết kế) — ngay trong cùng lần làm việc, không đợi "xong tính năng". Mỗi lần cập nhật phải ghi rõ **thay đổi gì trong thiết kế**: sửa mục kiến trúc (mục 1) / cây thư mục (mục 3) / bảng task (mục 4) tương ứng, **và thêm 1 dòng vào Changelog (mục 6)**. Sửa code mà không cập nhật GUIDE = **chưa xong việc**. Chi tiết: mục 7.

> ## 🔐 RULE BẮT BUỘC — SECURITY.md
> **Mọi thay đổi liên quan BẢO MẬT phải cập nhật [`../SECURITY.md`](../SECURITY.md) NGAY trong cùng lần sửa** (song song với GUIDE này).
> Tính là thay đổi bảo mật: luồng đăng nhập admin & nơi lưu phiên/token, `RequireAuth`/bảo vệ route, interceptor gắn token và xử lý 401/403, render dữ liệu người dùng (XSS, `href`/`src` do user kiểm soát), security headers & CSP trong `firebase.json`, biến `VITE_*` và `.gitignore`, thêm chức năng quản trị mới (khóa user, cấp quyền, xóa nội dung).
> Cách cập nhật: sửa đúng mục trong SECURITY.md (đổi trạng thái ✅/⚠️/🔴 + đường dẫn:dòng), gạch việc đã làm khỏi lộ trình mục 14, đổi dòng "Cập nhật lần cuối". Sửa code bảo mật mà không cập nhật SECURITY.md = **chưa xong việc**.

> Đọc `RULES.md` (luật) trước. File này là bản đồ: kiến trúc + cây thư mục + task + tiến độ.
> Cập nhật lần cuối: **2026-12-01**.

---

## 0. Trạng thái tổng quát

- 🟢 **Admin hoàn chỉnh 11 trang** (Login / Tổng quan / Người dùng / Bài đăng / Khung ảnh / nhóm **Cửa hàng**: Vật phẩm · Gói nạp · Lịch sử mua · Lịch sử nạp / AI quest / Nhật ký) — build + lint sạch. **(2026-11-15)** Gacha đã bỏ, thay bằng Shop mua đứt (`SHOP_PLAN.md`).
- Deploy đích: Firebase Hosting site riêng (`snapget-admin-d8693.web.app`), server trên Render — xem `../DEPLOY.md`.
- ⬜ Còn lại: **test end-to-end** (seed admin + đăng nhập thật + thao tác từng trang).

---

## 1. Kiến trúc hệ thống

### 1.1 Vị trí trong monorepo

```
Admin (React SPA, web này) ──axios + Bearer Firebase ID token──► NestJS API (server/) ──► Firebase / Cloudinary
        │
        └── Firebase Web SDK: CHỈ dùng cho XÁC THỰC — đăng nhập, giữ phiên, cấp + tự làm mới ID token (giống app Android)
```

Admin **không** chạm Firestore trực tiếp — mọi dữ liệu đi qua REST API của server (endpoint surface: `../server/GUIDE.md` mục 5). Thiếu endpoint → làm ở server trước, không tự bịa.

### 1.2 Tech stack

Vite + React 18 + TS strict · AntD 5 (viVN, theme sáng #8C6239) · react-router v6 · axios + react-query · Firebase Web SDK (chỉ xác thực). **Bảng stack đầy đủ + danh sách cấm thêm: `RULES.md` mục 2** (đã chốt — không đổi nếu chưa hỏi user).

### 1.3 Phân tầng frontend (bắt buộc, xem RULES.md mục 3)

```
Page/Component ──► hook react-query (useQuery/useMutation) ──► api/*.api.ts ──► api/client.ts (axios)
```

- `api/client.ts` là **chốt chặn duy nhất** ra HTTP: gắn `Authorization: Bearer <Firebase ID token>` (`await currentUser.getIdToken()` — SDK tự làm mới), **bóc envelope** `{success, statusCode, message, data}` (lỗi ném `Error(message)` — message server đã là tiếng Việt), **401/403 → `signOut(firebaseAuth)` + đá về /login**.
- Quy ước code chi tiết (mutation/invalidate, confirm hành động nguy hiểm…): RULES.md mục 4.

### 1.4 Luồng xác thực (thống nhất với app — 2026-11-30)

```
1. Admin nhập email/password ─► signInWithEmailAndPassword (Firebase Web SDK)
2. GET /auth/admin/me (interceptor tự gắn Bearer <Firebase ID token>)
      server (FirebaseAdminGuard): verify token → check claim admin HIỆN HÀNH + disabled + mốc revoke → {uid, email}
      lỗi (không phải admin…) → signOut Firebase, báo lỗi ở form
3. AuthContext giữ {uid, email} trong state; PHIÊN do Firebase SDK giữ (IndexedDB) — không còn localStorage
4. Mọi request sau đó: interceptor gắn Firebase ID token (SDK tự làm mới mỗi giờ)
5. 401/403 → signOut + về /login. Mở lại tab: chờ onAuthStateChanged khôi phục phiên (spinner) rồi mới render route
```

Server re-check quyền admin + disabled + mốc revoke **mỗi request** → bị thu quyền/khóa là mất phiên NGAY. Lần đầu mở bản mới, key `snapget_admin_*` cũ trong localStorage bị dọn → admin đăng nhập lại 1 lần.

### 1.5 Cây route & guard

```
/login                    ── public (LoginPage)
<RequireAuth>             ── chưa có phiên admin → redirect /login
  └── / (AdminLayout: Sider menu + submenu "Cửa hàng" + Header email/đăng xuất + <Outlet/>)
        ├── /               DashboardPage     (stats + 2 biểu đồ cột 7 ngày)
        ├── /users          UsersPage         (khóa/mở, cấp/thu admin, cột Astrite)
        ├── /moments        MomentsPage       (kiểm duyệt bài đăng)
        ├── /frames         FramesPage        (CRUD khung + grant + owners)
        ├── /shop           ShopItemsPage     (Cửa hàng › Vật phẩm: niêm yết/giá/bật-tắt/tặng/owners — 2026-11-15)
        ├── /topup          TopupPackagesPage (Cửa hàng › Gói nạp: CRUD — TIỀN THẬT)
        ├── /shop-history   ShopHistoryPage   (Cửa hàng › Lịch sử mua — 2026-11-15)
        ├── /topup-history  TopupHistoryPage  (Cửa hàng › Lịch sử nạp + doanh thu)
        ├── /ai-verifications AiVerificationsPage (log AI xác minh ảnh quest — 2026-08-16)
        └── /logs           LogsPage          (audit log admin)
```

### 1.6 Triển khai

- Local: server chạy trước (`cd server && npm run start:dev`), rồi `npm run dev` → `http://localhost:5173`.
- Production: build Vite → Firebase Hosting **site thứ 2** (`snapget-admin-d8693.web.app` — KHÔNG đè site mặc định đang phục vụ invite landing + assetlinks.json); server trên Render. Origin admin phải nằm trong `CORS_ORIGINS` của server. Chi tiết `../DEPLOY.md`.
- ⚠️ Render gói free **ngủ sau 15 phút** — trước khi demo gọi `curl https://datn-8810.onrender.com/api/health` để đánh thức.

---

## 2. Chạy dự án

```bash
# 1. Server phải chạy trước
cd server && npm run start:dev          # http://localhost:3000/api, Swagger /docs

# 2. Admin
cd admin && npm install && npm run dev  # http://localhost:5173
```

- Copy `.env.example` → `.env`, điền `VITE_API_BASE_URL` + config Firebase web (Firebase Console → Project settings → General → Your apps → Web).
- Tài khoản admin đầu tiên: `cd server && npm run seed:admin -- viethoang5301314@gmail.com` (email phải đã đăng ký trong app). Sau đó đăng nhập admin web bằng email/password Firebase của tài khoản đó.
- Nếu đăng nhập báo lỗi API key (key Android bị giới hạn platform): tạo **Web App** trong Firebase Console và thay 4 biến `VITE_FIREBASE_*` trong `admin/.env`.

## 3. Cây thư mục & ý nghĩa

```
admin/
├── RULES.md      # luật code admin (đọc trước)
├── GUIDE.md               # file này
├── src/
│   ├── main.tsx           # bootstrap: ConfigProvider viVN + theme sáng (#8C6239), react-query, router
│   ├── App.tsx            # router: /login public; RequireAuth → AdminLayout → 11 trang; errorElement chống white-screen
│   ├── api/
│   │   ├── client.ts      # axios instance: baseURL từ env, Bearer Firebase ID token, bóc envelope, 401/403 → signOut + /login
│   │   ├── auth.api.ts    # fetchAdminMe() → GET /auth/admin/me (xác nhận quyền admin sau signIn)
│   │   ├── admin.api.ts   # listUsers / getStats / getDailyStats / setUserDisabled / grantAdmin / revokeAdmin
│   │   │                  #   + listMoments / deleteMoment / listLogs (kiểm duyệt + audit log)
│   │   ├── frames.api.ts  # listFrames / createFrame / updateFrame (unlockType+unlockValue) / deleteFrame / grantFrame / listFrameOwners
│   │   ├── shop.api.ts    # (2026-11-15) listShopItems / createShopItem / updateShopItem / deleteShopItem
│   │   │                  #   / grantShopItem / listShopItemOwners / listShopPurchases (thay gacha.api.ts)
│   │   └── upload.api.ts  # uploadImage(file) → POST /upload/admin (multipart, token admin)
│   ├── auth/
│   │   ├── firebase.ts    # init Firebase web app từ VITE_FIREBASE_* (giữ phiên admin)
│   │   ├── AuthContext.tsx# phiên từ onAuthStateChanged (uid + email) + login()/logout(); spinner chờ khôi phục phiên; dọn key localStorage cũ
│   │   └── RequireAuth.tsx# guard route, chưa đăng nhập → /login
│   ├── layouts/AdminLayout.tsx  # Sider menu (nhóm "Cửa hàng" là submenu) + Header (email admin, đăng xuất) + <Outlet/>
│   ├── pages/
│   │   ├── LoginPage.tsx      # form email/password → Firebase → GET /auth/admin/me; fail → signOut Firebase
│   │   ├── DashboardPage.tsx  # thẻ thống kê GET /admin/stats + 2 biểu đồ cột 7 ngày (SVG thuần DailyBarChart,
│   │   │                      #   màu #A85A1E / #0C7BB3 đã validate dataviz light+dark)
│   │   ├── UsersPage.tsx      # bảng user: search, phân trang server-side, cột Vai trò/Đăng nhập cuối/**Astrite** (sort được),
│   │   │                      #   khóa/mở, cấp + THU quyền admin, chặn thao tác lên chính mình (tag "Bạn")
│   │   ├── MomentsPage.tsx    # KIỂM DUYỆT: lưới bài mọi user (ảnh/video, tác giả, caption) + xóa bài vi phạm
│   │   ├── FramesPage.tsx     # grid khung: thêm/sửa (6 điều kiện mở khóa — mặc định SHOP — + ngưỡng N, reset ngưỡng khi đổi loại),
│   │   │                      #   xóa, cấp cho user (search debounce 300ms), drawer 👥 "Ai đang sở hữu?"
│   │   ├── ShopItemsPage.tsx  # (2026-11-15) VẬT PHẨM CỬA HÀNG: lọc loại, cột GIÁ (sort), công tắc mở bán, sửa
│   │   │                      #   tên/giá/ảnh/thứ tự, gỡ, tặng, owners. NIÊM YẾT mới: SKIN/EFFECT chọn id có trong APK
│   │   │                      #   (bảng `APK_IDS` — app thêm id thì cập nhật), FRAME chọn khung SHOP chưa lên kệ
│   │   ├── ShopHistoryPage.tsx  # (2026-11-15) LỊCH SỬ MUA: lọc uid/loại/ngày, 4 ô tổng hợp trên đúng tập đang lọc
│   │   ├── TopupPackagesPage.tsx # (2026-08-05 — G6) GÓI NẠP: CRUD, công tắc hiện-trong-app, cột "Astrite / 1.000đ"
│   │   │                      #   để so gói to có đáng tiền hơn gói nhỏ không; banner cảnh báo TIỀN THẬT
│   │   ├── TopupHistoryPage.tsx  # (2026-08-05 — G6) LỊCH SỬ NẠP: lọc uid/trạng thái/ngày, 4 ô doanh thu + theo ngày;
│   │   │                      #   hiện orderCode + mã giao dịch ngân hàng để đối soát với dashboard PayOS;
│   │   │                      #   (2026-12-01) nút Reconcile (Popconfirm) cho đơn chưa PAID → POST /topup/orders/:code/reconcile
│   │   └── LogsPage.tsx       # NHẬT KÝ admin: bảng audit log từ GET /admin/logs
│   ├── types/index.ts     # AdminUser, AdminStats, DailyStat, Frame, FrameOwner, AdminMoment, AdminLog, Paginated<T>,
│   │                      #   ShopItem, ShopItemType, ShopItemOwnersResult, AdminPurchase, AdminPurchasesResult,
│   │                      #   TopupPackage, AdminTopupOrder, TopupOrderStatus, TopupRevenueSummary… khớp DTO server
│   └── components/        # chỉ chứa component dùng lại ≥2 trang
│       └── ImageUploadField.tsx # (2026-11-15) ô tải ảnh lên /upload/admin + xem trước nền ca-rô — FramesPage + ShopItemsPage
│   └── utils/
│       └── selectedOption.ts # (2026-11-27) withSelectedUser — giữ nhãn user đã chọn trong Select tìm user (FramesPage + ShopItemsPage)
├── .env.example / .env.production.example
├── firebase.json / .firebaserc    # deploy Hosting site admin (xem ../DEPLOY.md)
└── vite.config.ts
```

## 4. Bảng task & tiến độ

| Task | TT | Ghi chú |
|---|---|---|
| Scaffold Vite + React + TS + AntD (viVN, #8C6239) | ✅ | |
| Auth Firebase ID token (thống nhất với app, 2026-11-30) + AuthContext + RequireAuth + 401/403 auto-logout | ✅ | Trước 2026-11-30: 2 bước Firebase → JWT server |
| AdminLayout + router 7 trang + errorElement | ✅ | |
| DashboardPage: stats + 2 biểu đồ cột 7 ngày (SVG thuần) | ✅ | |
| UsersPage: search/phân trang/khóa/cấp + thu admin/chặn tự thao tác | ✅ | |
| FramesPage: CRUD + 6 điều kiện mở khóa + grant + drawer owners | ✅ | |
| MomentsPage: kiểm duyệt + xóa bài vi phạm | ✅ | |
| LogsPage: audit log | ✅ | |
| **ShopItemsPage**: niêm yết + giá + bật-tắt + gỡ + tặng + owners | ✅ | 2026-11-15 — thay GachaItemsPage. Khung SHOP tự lên kệ từ FramesPage |
| **ShopHistoryPage**: lịch sử mua + lọc uid/loại/ngày + tổng hợp | ✅ | 2026-11-15 — thay GachaHistoryPage |
| UsersPage cột Astrite · Dashboard ô lượt mua | ✅ | 2026-08-05; ô lượt quay → lượt mua 2026-11-15 |
| **TopupPackagesPage**: CRUD gói nạp + bật-tắt hiện trong app | ✅ | 2026-08-05 — G6. Sửa giá KHÔNG hồi tố đơn đã tạo |
| **TopupHistoryPage**: lịch sử nạp + doanh thu (tổng · theo ngày) | ✅ | 2026-08-05 — G6. Doanh thu tính trên toàn bộ tập đã lọc. 2026-12-01: nút **Reconcile** đối soát đơn với PayOS |
| Alert khi query GET lỗi (cả 4 trang list) | ✅ | |
| Deploy Firebase Hosting (site riêng) | ✅ config | file sẵn, cần chạy lệnh deploy (../DEPLOY.md) |
| **Test end-to-end** (seed admin → đăng nhập → thao tác từng trang) | ⬜ | key đã có; còn chạy `npm run seed:admin` + login thử |

## 5. Liên kết

- API surface đầy đủ: `../server/GUIDE.md` mục 5 + Swagger `http://localhost:3000/docs`.
- Deploy: `../DEPLOY.md`. Domain chuẩn: 3 file PDF ở root repo.

---

## 6. Changelog thiết kế (mới → cũ, mỗi đợt 1-3 dòng)

- **2026-12-04 — Khung streak: nhập số ngày tuỳ ý**. `FramesPage` form Add/Edit frame: điều kiện `STREAK_MILESTONE` đổi từ Select 3/7/14/30 sang `InputNumber` 1..365 (bỏ `MILESTONE_OPTIONS`), sửa hint. Server nới validate tương ứng (`server/GUIDE.md` changelog 2026-12-04).

- **2026-12-01 — Lịch sử nạp: nút Reconcile đối soát với PayOS**. `TopupHistoryPage` thêm cột hành động: đơn chưa `PAID` và không phải giả lập có nút **Reconcile** (bọc `Popconfirm` — có thể cộng Astrite thật) gọi `reconcileTopupOrder` → `POST /topup/orders/:orderCode/reconcile` (route server mới cùng ngày); kết quả hiện bằng `message` theo `outcome` (`CREDITED` = đã bù Astrite cho user, `AMOUNT_MISMATCH` = lỗi đỏ, xem dashboard PayOS) rồi invalidate `['topup-orders']`. Type mới `ReconcileTopupOutcome`/`ReconcileTopupResult`, `AdminAction` + nhãn `LogsPage` thêm `TOPUP_ORDER_RECONCILE`. Sửa comment `TopupFilter.date` (ngày VN, không phải UTC). ⚠️ Deploy **server trước** (route mới), admin sau.

- **2026-11-30 — Thống nhất xác thực với app (Firebase ID token)**: bỏ bước đổi JWT. `client.ts` gắn `await currentUser.getIdToken()` (SDK tự làm mới), 401/403 → `signOut` + `/login`; `auth.api.ts` `adminLogin` → `fetchAdminMe()` (`GET /auth/admin/me`); `AuthContext` lấy phiên từ `onAuthStateChanged` (spinner lúc khôi phục, cờ `loggingIn` để không vào dashboard trước khi server xác nhận quyền), bỏ `localStorage` + `uidFromToken`, dọn 3 key `snapget_admin_*` cũ; `token` → `isAuthenticated` (`RequireAuth`, `LoginPage`); type `AdminLoginResult` → `AdminMe`. Cần server bản 2026-11-30 (deploy server trước). Báo cáo: `docs/bao-cao/thong-nhat-xac-thuc-admin.md`.

- **2026-11-27 — Vá lỗi sau code review admin**. (1) Lọc theo ngày ở Lịch sử nạp / Lịch sử mua giờ là **ngày giờ VN (UTC+7)** — server đổi sang `vnDateKey` (trước so với ngày UTC nên lệch 7 tiếng); "Revenue by day" cũng theo ngày VN. (2) `GET /shop/history/admin` đổi contract → **`{rows, summary}`** (như topup): Purchases/Astrite spent/Buyers/đếm theo loại tính trên TOÀN BỘ tập đã lọc, không còn tụt khi chạm limit 200; topup `summary` thêm `totalCount`; footer bảng hiện "Showing newest N of M" khi bị cắt. (3) `MomentsPage` xóa bài cuối của trang cuối → tự lùi về trang còn dữ liệu (không kẹt "No posts yet"). (4) `FramesPage` bắt buộc có ảnh khi thêm/sửa khung. (5) `client.ts` xử lý **401 và 403** như nhau (khớp RULES.md mục 5). (6) Đăng xuất → `queryClient.clear()`. (7) `ShopItemsPage` đổi loại vật phẩm reset tên; chọn id ghi đè tên nếu tên đang là tên tự điền. (8) `UsersPage` bỏ sort cột Astrite (chỉ sort được trong 1 trang). (9) Select tìm user ở modal cấp/tặng giữ nhãn user đã chọn (`utils/selectedOption.ts`).

- **2026-11-23 — Trang AI quest: mô tả ảnh thumbnail theo model y1**. `AiVerificationsPage` đổi dòng giải thích ảnh (nay là bản thu nhỏ **giữ nguyên khung, cạnh dài 640px** mà model YOLO y1 thấy; log trước 11/2026 là ảnh 224×224 cắt vuông) + comment `AiVerification.mediaUrl` ở `types/index.ts`. Không đổi API/logic. Server đổi transform Cloudinary sang `w_640,h_640,c_limit` (`server/GUIDE.md` changelog 2026-11-23). **Chưa deploy hosting** — build + deploy khi tiện.
- **2026-11-15 — Bỏ gacha → nhóm "Cửa hàng" (phần ADMIN của `SHOP_PLAN.md`)**. Xoá `gacha.api.ts` + `GachaItemsPage` + `GachaHistoryPage` (route `/gacha`, `/gacha-history`). Mới: `shop.api.ts`, **`ShopItemsPage`** (`/shop` — cột giá, niêm yết SKIN/EFFECT theo id có trong APK hoặc FRAME SHOP chưa lên kệ, sửa tên/giá/ảnh, gỡ, tặng, owners), **`ShopHistoryPage`** (`/shop-history`), component dùng chung **`components/ImageUploadField.tsx`** (tách từ FramesPage). Menu: submenu **Cửa hàng** = Vật phẩm · Gói nạp · Lịch sử mua · Lịch sử nạp (tự mở khi vào thẳng trang trong nhóm). `FramesPage`: điều kiện `GACHA` → **`SHOP`** ("Bán tại Cửa hàng", tag 🛍️, mặc định khi thêm khung). Dashboard: 2 ô lượt quay → **Lượt mua hôm nay / Tổng lượt mua** (`shopPurchasesToday/Total`). Types: `UnlockType` `SHOP`, `ShopItem`/`ShopItemType`/`ShopItemOwnersResult`/`AdminPurchase`, `AdminAction` thêm `SHOP_ITEM_*` (giữ `GACHA_ITEM_*` để log cũ hiện đúng nhãn); `LogsPage` thêm 4 nhãn. Khớp server cùng ngày (`server/GUIDE.md` mục 9).

- **2026-08-16 — Trang "AI quest" (`/ai-verifications`)**: bảng log AI xác minh ảnh quest từ `GET /admin/ai-verifications` — thumbnail 224 (đúng ảnh model nhìn), uid + momentId, lớp yêu cầu (tên Việt), kết quả (Khớp/Không khớp/Bỏ qua — tooltip lý do), thanh điểm kèm ngưỡng, **top 3 lớp** model nghĩ là gì (soi vì sao trượt), model/latency; lọc uid/kết quả/ngày; 4 ô tổng hợp trên trang. Dashboard thêm 2 ô "AI xác minh ảnh hôm nay" / "Quest AI khớp hôm nay" (`AdminStats.aiVerificationsToday/aiMatchedToday`). Types `AiVerification`, api `listAiVerifications`. Chỉ đọc — không có hành động, không audit. Bối cảnh: `QUEST_AI_PLAN.md` mục 15.3 (đã đóng), 5.2 (calibrate ngưỡng).
- **2026-08-11 — Bỏ nút "Thêm khung vào kho" ở `GachaItemsPage`**. Server (`FramesService.syncGachaPool`) giờ TỰ đồng bộ kho gacha theo điều kiện mở khóa: khung `GACHA` tự vào kho khi tạo/sửa ở `FramesPage`, đổi sang điều kiện khác (hoặc xóa khung) thì tự rút khỏi kho — luồng thêm tay thành thừa và dễ lệch. Modal của trang chỉ còn chế độ SỬA (bỏ Select chọn khung từ catalog, bỏ query `frames`, page không còn import `createGachaItem` — hàm vẫn giữ trong `gacha.api.ts` vì endpoint server còn sống); cập nhật mô tả trang + hint loại FRAME; hint điều kiện "Quay gacha" ở `FramesPage` ghi rõ hành vi tự đồng bộ. Mỗi vật phẩm thêm 2 nút: 🎁 **Tặng** (modal tìm user theo email/tên, debounce 300ms — tặng thẳng vào tài khoản, idempotent, KHÔNG cộng Astrite) và 👥 **Ai đang sở hữu?** (drawer). `LogsPage` thêm nhãn `GACHA_ITEM_GRANT`. Nhắc lại đúng phân công: **sửa** vật phẩm chỉ là metadata (tên/ảnh/phẩm chất) — asset thật của skin/hiệu ứng nằm trong APK, ẩn thì dùng công tắc `isActive`.
- **2026-08-05 — G6: 2 trang nạp tiền (PayOS — TIỀN THẬT)**. `TopupPackagesPage` (`/topup`) CRUD gói nạp + công tắc "hiện trong app" ngay trong bảng; có cột tính sẵn **"Astrite / 1.000đ"** để soi xem gói to có thực sự đáng tiền hơn gói nhỏ không (không thì không ai mua gói to), và banner cảnh báo sửa giá ở đây **đổi ngay số tiền người dùng phải trả** cho đơn tạo từ lúc đó — đơn đã tạo giữ giá của chính nó nên không hồi tố. `TopupHistoryPage` (`/topup-history`) lọc uid/trạng thái/ngày, 4 ô doanh thu + bảng theo ngày, hiện `orderCode` **và mã giao dịch ngân hàng** (`payosReference`) để đối soát với dashboard PayOS; đơn do `/topup/simulate` sinh có nhãn **"Giả lập"** để không lẫn vào doanh thu thật. `LogsPage` thêm 3 nhãn `TOPUP_PACKAGE_*`.
  - 🧭 **Doanh thu tính trên toàn bộ tập đã lọc**, không phải trên số dòng đang hiển thị — đặt `limit` nhỏ không được làm doanh thu tụt (server trả `{rows, summary}` riêng vì lý do này).
- **2026-08-05 — G3: 2 trang gacha + Astrite trên trang có sẵn**. `GachaItemsPage` (`/gacha`) quản lý kho vật phẩm: lọc theo loại, thêm khung (chọn từ catalog `/frames/admin`, **ẩn khung đã nằm trong kho** — server cũng chặn trùng vì 1 khung 2 lần = tỉ lệ nổ gấp đôi), sửa tên/phẩm chất/ảnh/thứ tự, công tắc bật-tắt ngay trong bảng, xóa (kèm cảnh báo người đã sở hữu vẫn giữ). Skin/hiệu ứng **chỉ sửa** — asset nằm trong APK, tạo mới sẽ ra vật phẩm app không hiển thị được. `GachaHistoryPage` (`/gacha-history`) lọc theo uid/bậc/ngày + 4 ô tổng hợp và đếm theo bậc **tính trên đúng tập đang lọc**. `UsersPage` thêm cột Astrite (sort được), `DashboardPage` thêm 2 ô lượt quay, `LogsPage` thêm 3 nhãn `GACHA_ITEM_*`. **Bỏ `GachaBannerPage`** — user chốt hardcode banner trong APK.
- **2026-08-05 — Đồng bộ contract G2 (gacha)**: `UnlockType` bỏ `QUEST_RANDOM`, thêm `GACHA`; `FramesPage` đổi nhãn điều kiện thành "Quay gacha" (tag 🎲, mô tả "vào kho vật phẩm gacha phẩm chất R") và dùng `GACHA` làm mặc định khi thêm khung. Lý do: thưởng "xong 2/2 quest" ở server đổi sang **+60 Astrite**, khung giờ mở khóa qua gacha. Doc khung cũ được server map sang `GACHA` khi đọc nên trang không cần xử lý gì thêm. ⏭️ 5 trang gacha/nạp (mục 7 của `GACHA_PLAN.md`) làm ở phase G3.
- **2026-07-26 — Đợt hoàn thiện**: thêm 2 trang MomentsPage (kiểm duyệt, `/moments`) + LogsPage (audit log, `/logs`); Sider 5 mục; API mới `listMoments/deleteMoment/listLogs`.
- **2026-07-26 — Vá lỗi sau review**: uid fallback decode từ JWT; form khung reset ngưỡng N khi đổi loại; errorElement router; xóa khung đóng drawer + invalidate; search grant debounce; Alert lỗi GET; login fail signOut Firebase.
- **2026-07-26 — Đại tu 4 trang**: Users thêm cột Vai trò/Đăng nhập cuối + thu quyền + chặn tự thao tác; Frames 6 điều kiện mở khóa + drawer owners; Dashboard 2 biểu đồ 7 ngày.

## 7. Cách cập nhật file này (bắt buộc — xem RULE đầu file)

1. **Mỗi thay đổi** (dù nhỏ) → cập nhật NGAY, ghi rõ **thay đổi gì trong thiết kế** vào **Changelog mục 6** (mới nhất lên đầu).
2. Trang/route/API-call mới → sửa **cây mục 3** + **cây route mục 1.5** + **bảng task mục 4**.
3. Đổi luồng auth/data → sửa **mục 1**. Đổi contract API → sửa ở server trước (ruler server), ghi cả 2 GUIDE.
4. Đổi ngày "Cập nhật lần cuối" ở đầu file.
