# BÁO CÁO SỬA LỖI: NHÓM CHỨC NĂNG TÀI KHOẢN NGƯỜI DÙNG

> **Ngày thực hiện:** 30/11/2026 · **Nhánh:** `huyenvt` · **Trạng thái:** đã sửa code, đã chạy test tự động; **chưa commit, chưa deploy server, chưa build lại APK**
> **Phạm vi:** App Android (`Snapget/`) và Backend NestJS (`server/`). Trang quản trị (`admin/`) không sửa.
> **Nguồn:** 5 lỗi phát hiện ở đợt kiểm tra chức năng đăng nhập, đăng xuất, quên mật khẩu, đổi mật khẩu và cập nhật profile cùng ngày.

---

## 1. Tóm tắt

| # | Lỗi | Nơi sửa | Kết quả |
|---|---|---|---|
| 1 | Lỗi đăng nhập/đăng ký hiện **nguyên văn câu tiếng Anh kỹ thuật** của Firebase | App | ✅ Lỗi được map sang câu dễ hiểu theo từng mã lỗi; lỗi lạ dùng câu chung, không lộ chi tiết kỹ thuật |
| 2 | Quên mật khẩu: mọi lỗi đều thành **"Failed to send password reset"** | App | ✅ Báo đúng nguyên nhân (mất mạng, quá nhiều lần, email sai…) nhưng **không tiết lộ** email nào đã có tài khoản |
| 3 | Server cho đặt **tên rỗng / toàn khoảng trắng**; giới hạn độ dài lệch với app | Server | ✅ Tên được trim; rỗng trả 400. Giới hạn 100 ký tự giữ lại có chủ đích (lý do ở mục 2.3) |
| 4 | `avatar` nhận **chuỗi bất kỳ** (kể cả `javascript:…`) — SECURITY.md V1/P8 | Server | ✅ Chỉ nhận URL `https` của Cloudinary hoặc Google |
| 5 | `logoutFromAllDevices()` **không dọn dữ liệu trên máy** như `logout()` | App | ✅ Dọn cache ảnh, cache user, widget như `logout()` |

**Kiểm thử:** server 296/296 unit test pass (thêm 17), e2e 14/14 pass. App 37/37 unit test pass (thêm 7), biên dịch được, Spotless/ktlint sạch.

---

## 2. Chi tiết từng lỗi

### 2.1 Lỗi 1 — Thông báo lỗi đăng nhập khó hiểu

**Trước:** `AuthViewModel` ghép thẳng `e.message` của Firebase vào thông báo:

| Tình huống | Thông báo cũ |
|---|---|
| Sai mật khẩu | `Login failed: The supplied auth credential is incorrect, malformed or has expired.` |
| Đăng ký email đã có | `Registration failed: The email address is already in use by another account.` |
| Mất mạng | `Login failed: A network error (such as timeout, interrupted connection or unreachable host) has occurred.` |
| Huỷ chọn tài khoản Google | `Google sign-in failed: activity is cancelled by the user.` |

**Sau:** thêm file `feature/auth/AuthErrorMessages.kt` gồm 3 hàm:

- `authErrorMessage(e, AuthAction)`: nhận diện loại exception (`FirebaseAuthException`, `FirebaseNetworkException`, `FirebaseTooManyRequestsException`, `GetCredentialCancellationException`, `AppException`).
- `messageForAuthCode(code, AuthAction)`: map mã lỗi Firebase sang câu hiển thị. Hàm chỉ nhận chuỗi nên unit test được mà không cần Firebase.
- `genericMessage(AuthAction)`: câu chung cho từng thao tác (đăng nhập, đăng ký, đặt lại mật khẩu, Google).

| Mã lỗi / exception | Thông báo mới |
|---|---|
| `ERROR_INVALID_CREDENTIAL`, `ERROR_INVALID_LOGIN_CREDENTIALS`, `ERROR_WRONG_PASSWORD`, `ERROR_USER_NOT_FOUND` | `Incorrect email or password.` |
| `ERROR_INVALID_EMAIL` | `Invalid email address.` |
| `ERROR_USER_DISABLED` | `This account has been disabled.` |
| `ERROR_EMAIL_ALREADY_IN_USE` | `An account with this email already exists. Try signing in instead.` |
| `ERROR_WEAK_PASSWORD` | `Password is too weak. Use at least 8 characters.` |
| `ERROR_ACCOUNT_EXISTS_WITH_DIFFERENT_CREDENTIAL` | `This email is already registered with a different sign-in method.` |
| `ERROR_TOO_MANY_REQUESTS` / `FirebaseTooManyRequestsException` | `Too many attempts. Please wait a moment and try again.` |
| `ERROR_NETWORK_REQUEST_FAILED` / `FirebaseNetworkException` | `No internet connection. Check your network and try again.` |
| `ERROR_OPERATION_NOT_ALLOWED` | `This sign-in method is not enabled.` |
| `GetCredentialCancellationException` (huỷ Google) | `Google sign-in was cancelled.` |
| `AppException` (câu do app tự soạn, ví dụ "No Google account on this device…") | Giữ nguyên câu đó |
| Mã lạ / exception khác | Câu chung theo thao tác, ví dụ `Sign-in failed. Please try again.` (**không** hiện `e.message`) |

`AuthViewModel` dùng các hàm trên cho cả 4 luồng: `login`, `register`, `loginWithGoogle`, `resetPassword`. Thông báo lỗi gốc vẫn được `AuthRepository` ghi vào Logcat để debug.

### 2.2 Lỗi 2 — Quên mật khẩu báo lỗi chung chung

**Trước:** `AuthRepository.resetPassword()` bắt mọi exception rồi trả `false`, nên ViewModel không biết lý do và chỉ hiện `Failed to send password reset`.

**Sau:**

- `resetPassword()` đổi kiểu trả về từ `Boolean` sang `Unit` và **ném lại exception** (vẫn log trước khi ném).
- `AuthViewModel.resetPassword()` bắt exception rồi map bằng `authErrorMessage(e, AuthAction.RESET_PASSWORD)`.
- Riêng nhóm lỗi "sai thông tin / không có tài khoản" ở luồng này trả câu trung tính: `We couldn't send a reset link to this email. Check the address and try again.` Mục đích là **không xác nhận email có tồn tại hay không**, tránh bị dò danh sách tài khoản. Unit test kiểm tra câu này không chứa "no account".
- Hàm `resetPassword()` chỉ có một chỗ gọi (`AuthViewModel`). Đã grep toàn bộ `app/src`.

### 2.3 Lỗi 3 — Tên hiển thị rỗng / lệch giới hạn độ dài

**Trước:** `UpdateUserDto.fullName` chỉ có `@IsString @MaxLength(100)`. UI app đã chặn tên rỗng, nhưng **gọi API trực tiếp** (Postman, app sửa đổi) vẫn đặt được `""` hoặc `"   "`. Khi đó tên hiển thị trống ở danh sách bạn bè, chat và trang admin.

**Sau** (`server/src/users/dto/update-user.dto.ts`):

```ts
@IsOptional()
@Transform(trimString)                       // cắt khoảng trắng 2 đầu trước khi validate
@IsString()
@IsNotEmpty({ message: 'Name cannot be empty.' })
@MaxLength(FULL_NAME_MAX_LENGTH, { message: 'Name must be at most 100 characters.' })
fullName?: string;
```

- `ValidationPipe` global đang bật `transform: true`, nên giá trị **lưu vào Firestore là tên đã trim**. Ví dụ `"  Huyen  "` được lưu thành `"Huyen"`.
- Không gửi `fullName` thì vẫn hợp lệ (cập nhật riêng ngày sinh hoặc avatar).
- **Giữ 100 ký tự ở server, 30 ký tự ở UI app (có chủ đích):** lần đầu đăng nhập Google, app đẩy tên Google lên server qua chính endpoint này, và tên Google (tên đầy đủ tiếng Việt) có thể dài hơn 30 ký tự. Nếu hạ server xuống 30, lần đồng bộ đó sẽ lỗi 400. Giới hạn đã chuyển thành hằng số `FULL_NAME_MAX_LENGTH` trong `common/constants.ts` kèm chú thích lý do.

### 2.4 Lỗi 4 — `avatar` nhận chuỗi bất kỳ (bảo mật)

**Trước:** `avatar` chỉ có `@IsString`. Người dùng có thể đặt `avatar = "javascript:…"` hoặc URL của trang ngoài. Giá trị này hiển thị ở app và trang admin, đồng thời được đẩy lên `photoURL` của Firebase Auth. Lỗi đã được ghi trong SECURITY.md (V1, lộ trình P8).

**Sau:**

```ts
@IsOptional()
@IsUrl(
  { protocols: ['https'], require_protocol: true, host_whitelist: AVATAR_ALLOWED_HOSTS },
  { message: 'Avatar must be an image uploaded through Snapget.' },
)
avatar?: string;
```

với `AVATAR_ALLOWED_HOSTS = ['res.cloudinary.com', /^[a-z0-9-]+\.googleusercontent\.com$/]` (đặt trong `common/constants.ts`, cùng kiểu với `COOP_MEDIA_ALLOWED_HOSTS` đã có).

**Vì sao không ảnh hưởng người dùng hợp lệ:** đã rà mọi nơi trong app gửi `avatar` lên server. Chỉ có 2 nguồn, và cả 2 đều nằm trong allowlist:

| Nguồn | Giá trị | Host |
|---|---|---|
| Sửa avatar ở màn Profile (`ProfileRepository.uploadAvatar` → `POST /upload`) | `secure_url` Cloudinary do server trả | `res.cloudinary.com` |
| Đăng nhập Google lần đầu (`AuthRepository.syncWithServer`) | `photoUrl` của tài khoản Google | `lh3.googleusercontent.com` |

Avatar server tự lấy từ token khi tạo hồ sơ (`ensureUser`) không đi qua DTO này, nên không bị ảnh hưởng. Trang admin không sửa avatar.

Kết quả kiểm tra allowlist (chạy thật bằng `validator.isURL`, khớp với unit test):

| URL | Kết quả |
|---|---|
| `https://res.cloudinary.com/.../a.jpg` | ✅ nhận |
| `https://lh3.googleusercontent.com/a/...` | ✅ nhận |
| `http://res.cloudinary.com/a.jpg` (không https) | ❌ 400 |
| `https://evil.example.com/a.jpg` (host lạ) | ❌ 400 |
| `https://res.cloudinary.com.evil.com/a` (giả mạo hậu tố) | ❌ 400 |
| `https://googleusercontent.com/a` (thiếu subdomain) | ❌ 400 |
| `javascript:alert(1)` / `not a url` / `""` | ❌ 400 |

### 2.5 Lỗi 5 — Đăng xuất mọi thiết bị không dọn dữ liệu

**Trước:** `AuthViewModel.logoutFromAllDevices()` chỉ đổi trạng thái về `Unauthenticated`, mà không gọi `clearLocalSessionData()` như `logout()`. Hệ quả là cache ảnh riêng tư (Coil, tới 512MB), cache user, mã mời đang chờ và widget vẫn còn trên máy.

**Sau:** gọi `clearLocalSessionData()` khi đăng xuất thành công, giống `logout()`.

**Lưu ý:** hiện **chưa có màn hình nào gọi** `logoutFromAllDevices()`. Lỗi được sửa để tránh dính lỗi khi sau này có người gắn hàm vào UI. Hàm này vẫn chỉ đăng xuất **trên máy hiện tại**, như comment cảnh báo trong `AuthRepository` (cần endpoint `revokeRefreshTokens` ở server mới đăng xuất mọi máy được thật).

---

## 3. Danh sách file thay đổi

| File | Loại | Nội dung |
|---|---|---|
| `Snapget/app/src/main/java/com/example/snapget/feature/auth/AuthErrorMessages.kt` | **Thêm** | Map exception / mã lỗi Firebase → thông báo (lỗi 1, 2) |
| `Snapget/app/src/main/java/com/example/snapget/feature/auth/AuthViewModel.kt` | Sửa | 4 luồng dùng `authErrorMessage`; `resetPassword` bắt exception; `logoutFromAllDevices` dọn dữ liệu (lỗi 1, 2, 5) |
| `Snapget/app/src/main/java/com/example/snapget/feature/auth/data/AuthRepository.kt` | Sửa | `resetPassword()` ném exception thay vì trả `false` (lỗi 2) |
| `Snapget/app/src/test/java/com/example/snapget/feature/auth/AuthErrorMessagesTest.kt` | **Thêm** | 7 unit test |
| `server/src/users/dto/update-user.dto.ts` | Sửa | Trim + cấm rỗng `fullName`; `@IsUrl` + allowlist cho `avatar` (lỗi 3, 4) |
| `server/src/common/constants.ts` | Sửa | Thêm `AVATAR_ALLOWED_HOSTS`, `FULL_NAME_MAX_LENGTH` |
| `server/src/users/dto/update-user.dto.spec.ts` | **Thêm** | 17 unit test (mô phỏng đúng `ValidationPipe`: `plainToInstance` rồi `validate`) |
| `server/GUIDE.md` | Sửa | Mô tả endpoint `PATCH /users/me` + changelog |
| `GUIDE.md` | Sửa | Changelog + ngày cập nhật |
| `SECURITY.md` | Sửa | V1 → đã vá, P8 → xong, bảng DTO 5.2, dòng "Cập nhật lần cuối" |

---

## 4. Ảnh hưởng tới các phần khác

- **Contract API không đổi** với client hợp lệ: đường dẫn, body và response của `PATCH /users/me` giữ nguyên. Chỉ request **không hợp lệ** (tên rỗng, avatar lạ) bị từ chối với 400. App hiển thị thông báo của server qua `serverMessage()` có sẵn.
- **App bản cũ đang cài trên máy người dùng:** vẫn chạy bình thường với server mới, vì chỉ gửi URL Cloudinary/Google và UI đã chặn tên rỗng. App bản cũ vẫn hiện thông báo lỗi kiểu cũ cho tới khi cài APK mới.
- **Trang admin:** không gọi `PATCH /users/me`, nên không ảnh hưởng.
- **Dữ liệu cũ:** hồ sơ đang lưu avatar hoặc tên không hợp lệ (nếu có) **không bị sửa hay xoá**. Quy tắc chỉ áp dụng cho lần cập nhật kế tiếp.
- **Màn đăng nhập:** chỉ đổi nội dung chuỗi lỗi, không đổi bố cục. Lỗi vẫn hiện inline dưới nút như trước.

---

## 5. Kiểm thử

### 5.1 Đã chạy

| Hạng mục | Kết quả |
|---|---|
| Server `npm run build` | ✅ |
| Server unit test | ✅ 15 suite / **296** test (trước đợt: 279; thêm 17 của `update-user.dto.spec.ts`) |
| Server e2e (`FIREBASE_SERVICE_ACCOUNT` giả, không cần Firebase thật) | ✅ 14/14 |
| Server ESLint + Prettier các file đã sửa | ✅ sạch |
| App `./gradlew :app:testDebugUnitTest` (JDK 21) | ✅ BUILD SUCCESSFUL, **37/37** test (thêm 7 của `AuthErrorMessagesTest`). Task này biên dịch toàn bộ mã nguồn app nên cũng xác nhận app build được |
| App `./gradlew spotlessKotlinCheck` (ktlint) | ✅ sạch |

Ghi chú môi trường:

- JDK đi kèm Android Studio là bản 25, Gradle 8.11 của dự án không chạy được với bản này. Mình đã chạy bằng JDK 21 có sẵn trên máy (`C:/Program Files/Java/jdk-21.0.12.1`).
- `preBuild` của app tự chạy `spotlessApply`. Đã kiểm tra `git status`: không file nào ngoài danh sách mục 3 bị định dạng lại.
- `spotless/license-header.kt` là file rỗng, nên các file `.kt` (kể cả file cũ) không có license header. File mới theo đúng thực tế này.

### 5.2 Chưa kiểm chứng — cần test tay

Không có emulator hay điện thoại kết nối, nên phần giao diện chưa chạy thật. Sau khi build APK mới và deploy server, cần kiểm tra:

| # | Kịch bản | Kỳ vọng |
|---|---|---|
| T1 | Đăng nhập sai mật khẩu | `Incorrect email or password.` |
| T2 | Đăng ký bằng email đã có | `An account with this email already exists. Try signing in instead.` |
| T3 | Tắt mạng rồi đăng nhập | `No internet connection. Check your network and try again.` |
| T4 | Bấm Google rồi huỷ chọn tài khoản | `Google sign-in was cancelled.` |
| T5 | Quên mật khẩu với email hợp lệ | Snackbar `Password reset link sent to your email`, quay về màn đăng nhập |
| T6 | Quên mật khẩu khi tắt mạng | `No internet connection…` (trước đây là `Failed to send password reset`) |
| T7 | Đổi tên thành tên có khoảng trắng 2 đầu | Lưu thành tên đã trim |
| T8 | Đổi avatar từ thư viện ảnh | Thành công như trước (URL Cloudinary) |
| T9 | Đăng nhập Google bằng tài khoản **mới** | Hồ sơ nhận tên + ảnh Google như trước |
| T10 | Gọi API trực tiếp: `PATCH /api/users/me` với `{"fullName":"   "}` / `{"avatar":"https://evil.com/a.jpg"}` | 400 `Name cannot be empty.` / 400 `Avatar must be an image uploaded through Snapget.` |

---

## 6. Triển khai

1. Commit trên `huyenvt` → merge vào `main` → push (Render tự deploy server). Kiểm tra nhanh T10 bằng Swagger `/docs` với Firebase ID token của một tài khoản test.
2. Build APK mới cho phần app (lỗi 1, 2, 5 chỉ có hiệu lực trên APK mới).
3. Không cần đổi biến môi trường hay deploy lại trang admin.

---

## 7. Việc liên quan còn lại

- **Đổi mật khẩu** vẫn chưa có (ngoài phạm vi đợt này). Hướng làm: xác thực lại bằng mật khẩu cũ, rồi `updatePassword`; ẩn mục này với tài khoản Google.
- **Trang admin chưa có "Quên mật khẩu".**
- File `docs/bao-cao/01-quan-ly-ho-so-dang-nhap-dang-xuat.md` (đang nằm trong `stash@{0}`): sau khi `git stash pop`, cần cập nhật dòng `UpdateUserDto` ở bảng DTO mục 1.0.5 (thêm trim/`@IsNotEmpty` cho `fullName` và `@IsUrl` + allowlist cho `avatar`).
- Chạy `codegraph init` trong `server/` và `Snapget/` theo luật RULES.md. Máy chưa cài lệnh `codegraph` nên bước này chưa làm.
