# BÁO CÁO SỬA LỖI: MODULE NHẮN TIN

> **Ngày thực hiện:** 30/11/2026 · **Nhánh:** `huyenvt` · **Trạng thái:** đã sửa code, đã chạy test tự động; **chưa commit, chưa deploy server, chưa build lại APK**
> **Phạm vi:** App Android (`Snapget/` — lỗi A, B) và Backend NestJS (`server/` — lỗi C, D, E, F). Trang quản trị không liên quan.
> **Nguồn:** 6 lỗi phát hiện ở đợt kiểm tra module Nhắn tin cùng ngày. Hai chức năng **chưa có** (xoá nhóm, gửi video) không thuộc đợt này.

---

## 1. Tóm tắt

| # | Lỗi | Nơi sửa | Kết quả |
|---|---|---|---|
| A | Tạo nhóm chọn được 20 bạn → nhóm 21 người, bấm Create mới báo lỗi | App | ✅ Chọn tối đa 19 bạn, có bộ đếm "x/20 including you", ô tick tự khoá khi đủ |
| B | Gửi tin **nhóm** thất bại thì mất chữ đã gõ | App | ✅ Trả lại chữ và tin đang trả lời, giống chat 1-1 |
| C | Nhóm bị xoá nhưng tin nhắn còn lại vĩnh viễn trong database | Server | ✅ Xoá luôn tin nhắn của nhóm (theo lô, best-effort) |
| D | Thêm/xoá thành viên, rời nhóm cùng lúc có thể ghi đè nhau | Server | ✅ Chạy trong Firestore transaction; tắt thông báo dùng thao tác mảng nguyên tử |
| E | URL ảnh/ghi âm/sticker/đính kèm nhận chuỗi bất kỳ (bảo mật) | Server | ✅ Chỉ nhận URL do app tạo: Cloudinary, sticker Twemoji của app |
| F | Tên test cũ "wires friend streak" (friend streak đã bỏ) | Server | ✅ Đổi tên |

**Kiểm thử:** server 312/312 unit test (riêng messages 46, trước là 30), e2e 14/14, lint sạch. App build được, 41/41 unit test, Spotless sạch.

---

## 2. Chi tiết từng lỗi

### 2.1 Lỗi A — Tạo nhóm vượt giới hạn 20 người

**Trước:** `CreateGroupDialog` ([MessageScreen.kt](../../Snapget/app/src/main/java/com/example/snapget/feature/message/MessageScreen.kt)) cho tick không giới hạn. Người tạo tự được thêm vào nhóm, nên ai có đủ 20 bạn mà chọn hết sẽ tạo nhóm 21 người. Phải bấm Create rồi mới nhận lỗi `A group chat can have at most 20 members.`.

**Sau:** làm giống dialog **Invite friends** đã có trong `GroupSettingsSheet`:

- Chọn tối đa `MAX_GROUP_SIZE - 1` = 19 bạn. Khi đủ, các ô chưa tick bị khoá (vẫn bỏ tick được).
- Nhãn đổi từ `Pick members (n)` thành `Pick members (n+1/20 including you)`.
- Dùng hằng `MAX_GROUP_SIZE` có sẵn ở `core/constants/GroupConstants.kt` (khớp server).

### 2.2 Lỗi B — Gửi tin nhóm lỗi thì mất chữ

**Trước:** ô nhập được xoá ngay khi bấm Gửi. Chat 1-1 có `onFailed` để trả lại chữ khi gửi lỗi (từ 15/11), nhưng chat nhóm thì không.

**Sau:**

- `MessageViewModel.sendGroupMessage` thêm tham số `onFailed: () -> Unit = {}` và gọi nó trong `catch`.
- `GroupChatScreen` giữ bản nháp (chữ + tin đang trả lời). Khi gửi lỗi, nếu người dùng chưa gõ gì mới thì trả bản nháp lại ô nhập.
- Code giống hệt luồng chat 1-1 trong `ChatScreen`.
- Tham số có giá trị mặc định nên chỗ gửi sticker (`sendGroupMessage(groupId, url, messageType = "STICKER")`) không phải sửa.

### 2.3 Lỗi C — Tin nhắn của nhóm đã xoá bị bỏ lại

**Trước:** người cuối cùng rời nhóm thì server chỉ xoá document nhóm. Toàn bộ tin nhắn có `groupId` đó nằm lại collection `messages` vĩnh viễn, không ai truy cập được (vì phải là thành viên mới đọc được) và vẫn tốn dung lượng.

**Sau:**

- Thêm `MessagesRepository.deleteGroupMessages(groupId)`: lấy mọi tin có `groupId` đó và xoá theo lô 450 (giới hạn batch của Firestore là 500).
- `leaveGroup`: sau khi transaction xoá nhóm thành công thì gọi hàm này. Bước dọn tin chạy **best-effort**: nhóm đã biến mất nguyên tử trong transaction, nên nếu dọn tin lỗi thì chỉ ghi log cảnh báo, người dùng vẫn rời nhóm thành công.
- File ảnh/ghi âm trên Cloudinary **không** bị xoá, giống cách xoá moment hiện nay.

### 2.4 Lỗi D — Thao tác thành viên ghi đè nhau

**Trước:** `addMembers`, `removeMember`, `leaveGroup` và `setGroupMuted` đều đọc nhóm, tính mảng `memberIds`/`mutedBy` mới, rồi **ghi đè cả mảng**. Hai thao tác gần như cùng lúc sẽ cho kết quả sai:

| Tình huống | Hậu quả |
|---|---|
| 2 thành viên cùng thêm người | Người được thêm ở thao tác ghi trước bị mất |
| Người tạo xoá X trong lúc người khác thêm Y | X "sống lại" trong nhóm |
| 2 lần thêm cùng lúc khi nhóm gần đầy | Vượt giới hạn 20 |

**Sau:**

- Thêm `MessagesRepository.mutateGroupInTransaction(groupId, decide)`. Hàm này đọc nhóm **trong** Firestore transaction, đưa bản mới nhất cho `decide` tính toán, rồi ghi kết quả: cập nhật một phần, hoặc xoá nhóm. Firestore tự chạy lại `decide` nếu nhóm bị sửa giữa chừng, nên mọi kiểm tra (là thành viên, là người tạo, giới hạn 20, phải là bạn bè) đều dựa trên dữ liệu mới nhất.
- `addMembers`, `removeMember`, `leaveGroup` chuyển sang dùng hàm này. Logic nghiệp vụ và thông báo lỗi giữ nguyên.
- `setGroupMuted` dùng `FieldValue.arrayUnion` / `arrayRemove` (`setMemberMuted`) thay vì ghi đè mảng `mutedBy`.
- `updateGroup` (đổi tên/ảnh nhóm) giữ nguyên, vì nó chỉ cập nhật trường riêng, không đụng mảng thành viên.
- Bỏ `deleteGroup` (không còn chỗ nào dùng; việc xoá nhóm nằm trong transaction).

### 2.5 Lỗi E — URL trong tin nhắn không được kiểm tra (bảo mật)

**Trước:** `content` của tin PHOTO/VOICE/STICKER và `attachmentUrl` nhận chuỗi bất kỳ. App luôn gửi URL hợp lệ, nhưng gọi API trực tiếp thì gửi được ảnh từ trang lạ. App và trang admin sẽ tự tải ảnh đó, làm lộ IP và thời điểm người nhận mở tin, hoặc hiển thị nội dung lừa đảo.

**Sau:** thêm `MessagesService.assertMessageUrls()`, chạy cho **mọi** tin (1-1 và nhóm) trước khi ghi:

| Trường | Chấp nhận | Lỗi trả về (400) |
|---|---|---|
| `content` của PHOTO, VOICE | `https://res.cloudinary.com/...` (file upload qua `/upload`) | `Media must be uploaded through Snapget.` |
| `content` của STICKER | Bộ sticker Twemoji của app (`https://cdn.jsdelivr.net/gh/twitter/twemoji@...`), hoặc Cloudinary | `Unknown sticker.` |
| `attachmentUrl` (trả lời bài đăng) | `https://res.cloudinary.com/...` | `Attachment must be uploaded through Snapget.` |
| `attachmentUrl` / `attachmentType` | Phải đi cùng nhau | `attachmentUrl and attachmentType must be sent together.` |
| `content` của TEXT, EMOJI | Không kiểm tra (là văn bản) | — |

**Chi tiết với sticker:** jsDelivr phục vụ file từ **bất kỳ** repo GitHub nào, nên không thể chỉ kiểm tra host. So prefix chuỗi cũng chưa đủ: `.../twemoji@14.0.2/../../evil/repo@1/x.png` vẫn khớp prefix, nhưng app (OkHttp) sẽ chuẩn hoá `../` và tải ảnh từ repo khác. Vì vậy server chuẩn hoá URL (`new URL(...)`) và yêu cầu URL gốc **trùng** bản đã chuẩn hoá. Đã thử chạy với `../`, `%2e%2e`, `http://`, host giả `cdn.jsdelivr.net.evil.com`, chữ hoa: tất cả đều bị chặn.

**Không ảnh hưởng người dùng hợp lệ** (đã rà mọi nơi app gửi các trường này):

| Nguồn trong app | Giá trị |
|---|---|
| Gửi ảnh / ghi âm (`MessageViewModel.sendMedia` → `/upload`) | `secure_url` Cloudinary |
| Gửi sticker (`stickerCatalog` trong `ChatMedia.kt`) | `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/...` |
| Trả lời bài đăng (`PostViewModel.sendMessageToAuthor`) | `thumbnailUrl` của moment (upload qua `/upload` → Cloudinary) + `attachmentType` luôn đi kèm |

⚠️ **Rủi ro nhỏ:** trường `mediaUrl` của moment chỉ kiểm tra là URL, không giới hạn host. Nếu production còn moment rất cũ có ảnh **ngoài** Cloudinary (thời prototype), trả lời bài đó sẽ nhận lỗi 400 `Attachment must be uploaded through Snapget.`. Mọi moment đăng từ khi app chuyển sang upload qua server đều dùng Cloudinary.

### 2.6 Lỗi F — Tên test lỗi thời

Test `'1-1 send succeeds + wires friend streak'` được đổi thành `'1-1 send succeeds (friends only)'`. Friend streak đã bỏ từ 15/11. Nội dung test không đổi.

---

## 3. Danh sách file thay đổi

| File | Lỗi | Thay đổi |
|---|---|---|
| `Snapget/.../feature/message/MessageScreen.kt` | A | Giới hạn chọn + bộ đếm trong `CreateGroupDialog`; import `MAX_GROUP_SIZE` |
| `Snapget/.../feature/message/GroupChatScreen.kt` | B | Giữ bản nháp, truyền `onFailed` |
| `Snapget/.../feature/message/MessageViewModel.kt` | B | `sendGroupMessage(onFailed)` |
| `server/src/messages/messages.repository.ts` | C, D | `GroupMutation`, `mutateGroupInTransaction`, `setMemberMuted`, `deleteGroupMessages`; bỏ `deleteGroup` |
| `server/src/messages/messages.service.ts` | C, D, E | 3 thao tác thành viên qua transaction; mute nguyên tử; dọn tin khi xoá nhóm; `assertMember`, `assertMessageUrls`, `isAppSticker` |
| `server/src/common/constants.ts` | E | `CHAT_MEDIA_ALLOWED_HOSTS`, `CHAT_STICKER_URL_PREFIX` |
| `server/src/messages/messages.service.spec.ts` | C–F | Mock transaction; sửa assert; +16 test |
| `server/GUIDE.md`, `GUIDE.md`, `SECURITY.md` | — | Endpoint, changelog, bảng DTO, dòng cập nhật |

---

## 4. Ảnh hưởng tới phần khác

- **Contract API không đổi** với client hợp lệ: đường dẫn, body và response giữ nguyên. Chỉ request có URL lạ mới bị 400.
- **App bản cũ** vẫn chạy với server mới (gửi đúng các URL ở bảng 2.5). Lỗi A, B chỉ được sửa trên APK mới.
- **Không module nào khác** gọi `MessagesService.send` hay `deleteGroup` (đã grep toàn bộ `server/src`).
- **Hiệu năng:** mỗi thao tác thành viên giờ là 1 transaction (1 lần đọc + 1 lần ghi, như trước). Rời nhóm khi là người cuối tốn thêm 1 query và các batch xoá tin.
- **Dữ liệu cũ:** tin nhắn đã gửi trước đây (kể cả có URL lạ) giữ nguyên. Tin của các nhóm đã bị xoá **trước** đợt này vẫn nằm lại, vì việc dọn chỉ chạy với nhóm bị xoá từ giờ.

---

## 5. Kiểm thử

### 5.1 Đã chạy

| Hạng mục | Kết quả |
|---|---|
| Server `npm run build` | ✅ |
| Server unit test | ✅ 15 suite / **312** test (`messages.service.spec.ts`: 30 → **46**) |
| Server e2e | ✅ 14/14 |
| Server ESLint + Prettier (`src/messages`, `constants.ts`) | ✅ sạch |
| App `./gradlew :app:testDebugUnitTest` (JDK 21) | ✅ BUILD SUCCESSFUL, 41/41 (biên dịch toàn bộ app) |
| App `spotlessKotlinCheck` | ✅ sạch |

Test mới phía server:

- **C:** người cuối rời nhóm → xoá nhóm **và** gọi dọn tin; dọn tin lỗi → rời nhóm vẫn thành công.
- **D:** mock transaction đọc nhóm qua `findGroup` (bản mới nhất); assert trên mutation được ghi. Thêm test giới hạn 20 người tính trên bản đọc trong transaction, xoá thành viên bỏ luôn họ khỏi `mutedBy`, mute gọi `setMemberMuted` và không ghi đè mảng.
- **E:** 4 trường hợp hợp lệ, 6 trường hợp URL lạ bị chặn (host lạ, http, không phải URL, host giả, repo GitHub khác, `../`). Ngoài ra: TEXT chứa link vẫn gửi được, kiểm tra đính kèm (sai host / thiếu type / thiếu URL), tin nhóm cũng bị kiểm tra.

A và B nằm trong code giao diện Compose, không có unit test (repo chưa có MockK hay test UI), nên cần kiểm tra tay.

### 5.2 Cần test tay (sau khi deploy server + cài APK mới)

| # | Kịch bản | Kỳ vọng |
|---|---|---|
| T1 | Tạo nhóm với tài khoản có ≥ 19 bạn, tick đến người thứ 19 | Các ô còn lại bị khoá, nhãn `20/20 including you`, tạo thành công |
| T2 | Bật chế độ máy bay, gửi tin vào nhóm | Báo lỗi, chữ đã gõ (và tin đang trả lời) quay lại ô nhập |
| T3 | Gửi ảnh, ghi âm, sticker trong chat 1-1 và nhóm | Gửi được như trước |
| T4 | Trả lời một bài đăng ảnh / video từ Feed | Tin kèm ảnh/video như trước |
| T5 | Cả nhóm lần lượt rời; người cuối rời | Nhóm biến mất; collection `messages` không còn tin có `groupId` đó |
| T6 | Thêm, xoá thành viên, tắt/bật thông báo nhóm | Hoạt động như trước |
| T7 | Gọi API trực tiếp `POST /api/messages` với `{"receiverId":"<bạn>","messageType":"PHOTO","content":"https://evil.example.com/a.gif"}` | 400 `Media must be uploaded through Snapget.` |

---

## 6. Triển khai

1. Commit trên `huyenvt` → merge `main` → push (Render tự deploy server).
2. Build APK mới cho lỗi A, B.
3. Không cần đổi biến môi trường. Không cần tạo index Firestore mới (`deleteGroupMessages` dùng query 1 điều kiện `groupId ==`, giống `listByGroup` đã có).
