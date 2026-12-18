# Snapget

Ứng dụng Android chia sẻ ảnh/video ngắn với nhóm bạn nhỏ, gồm app, API server, web quản trị và dịch vụ AI xác minh ảnh.

## 1. Cấu trúc thư mục

```
datn/
├── Snapget/            App Android (Kotlin, Jetpack Compose, Hilt)
│   └── app/src/main/java/com/example/snapget/
│       ├── core/         Phần dùng chung: network, model, design system, DI, FCM
│       ├── feature/      Từng tính năng: camera, message, friends, quest, shop...
│       └── navigation/   Điều hướng giữa các màn hình
├── server/             API server (NestJS), kết nối Firebase và Cloudinary
│   ├── src/              Mã nguồn, mỗi thư mục là một module
│   └── scripts/          Script tạo dữ liệu mẫu, cấp quyền admin
├── admin/              Web quản trị (React, Vite, Ant Design)
│   └── src/              api/, pages/, auth/, layouts/...
├── ml/                 Huấn luyện mô hình nhận diện ảnh
│   └── ai-service/       Dịch vụ AI (FastAPI) để server gọi xác minh ảnh
├── hosting/            Trang tĩnh cho link mời kết bạn (Firebase Hosting)
└── docs/               Tài liệu, báo cáo, sơ đồ dữ liệu
```

Luồng chính: `App / Admin → server → Firestore, Cloudinary, FCM, AI service`.

## 2. Chạy server

Yêu cầu: Node.js 20 trở lên, một project Firebase và một tài khoản Cloudinary. Các lệnh dùng PowerShell, bắt đầu từ thư mục gốc.

**Bước 1. Cài thư viện và tạo file cấu hình**

```powershell
cd server
npm install
Copy-Item .env.example .env
```

**Bước 2. Thêm khóa Firebase**

Vào Firebase Console > Project settings > Service accounts > Generate new private key. Lưu file tải về thành `server/firebase-service-account.json`.

**Bước 3. Điền `server/.env`**

| Biến | Giá trị |
|---|---|
| `FIREBASE_PROJECT_ID` | ID project Firebase |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Lấy ở Cloudinary Dashboard |
| `PAYOS_*` | Tùy chọn. Để trống 3 khóa thì tắt nạp tiền |
| `AI_SERVICE_*`, `CRON_SECRET` | Tùy chọn. Để trống thì tắt quest AI |

Không commit `.env` và file khóa Firebase.

**Bước 4. Chạy**

```powershell
npm run start:dev
```

- Kiểm tra: <http://localhost:3000/api/health>
- Tài liệu API (Swagger): <http://localhost:3000/docs>

Chạy bản production: `npm run build`, sau đó `npm run start:prod`.

**Bước 5. Tạo dữ liệu ban đầu** (chỉ làm một lần với project Firebase mới)

```powershell
npm run seed:admin -- email@example.com   # cấp quyền admin cho tài khoản
npm run seed:frames                       # khung ảnh mẫu
npm run seed:shop                         # mặt hàng cửa hàng
npm run seed:topup                        # gói nạp
```

## 3. Chạy web quản trị

Server phải đang chạy. Mở terminal mới ở thư mục gốc:

```powershell
cd admin
npm install
Copy-Item .env.example .env
npm run dev
```

Điền `VITE_FIREBASE_API_KEY` và `VITE_FIREBASE_APP_ID` trong `admin/.env` trước khi chạy `npm run dev`. Mở <http://localhost:5173> và đăng nhập bằng tài khoản đã cấp quyền admin.

## 4. Xuất file APK

Yêu cầu: JDK 17 hoặc 21, Android SDK, file `Snapget/app/google-services.json`.

**Bước 1.** Tạo hoặc sửa `Snapget/local.properties`:

```properties
sdk.dir=C\:\\Users\\<tên máy>\\AppData\\Local\\Android\\Sdk
server.base.url=https://datn-8810.onrender.com/api/
```

Chọn `server.base.url` theo nơi chạy server (phải có dấu `/` ở cuối):

| Trường hợp | URL |
|---|---|
| Server đã deploy | `https://datn-8810.onrender.com/api/` |
| Server trên máy tính, app trên emulator | `http://10.0.2.2:3000/api/` |
| Server trên máy tính, app trên điện thoại cùng Wi-Fi | `http://<IP máy tính>:3000/api/` |

URL được đóng cứng vào APK, nên đổi URL thì phải build lại.

**Bước 2.** Build:

```powershell
cd Snapget
.\gradlew.bat assembleDebug
```

File tạo ra: `Snapget/app/build/outputs/apk/debug/app-debug.apk`

**Bước 3.** Chép APK sang điện thoại (Android 7.0 trở lên) rồi mở để cài, hoặc cắm cáp, bật USB debugging và chạy `.\gradlew.bat installDebug`.

Lưu ý:

- Build trên máy khác thì phải thêm SHA-1 của máy đó vào Firebase Console, nếu không đăng nhập Google sẽ lỗi. Xem SHA-1 bằng `.\gradlew.bat signingReport`.
- `assembleRelease` chưa cấu hình khóa ký, nên APK release chưa cài được ngay.

## Tài liệu thêm

[Server](server/GUIDE.md) · [Admin](admin/GUIDE.md) · [App Android](Snapget/README.md) · [AI service](ml/ai-service/README.md)
