# BÁO CÁO: BỔ SUNG TÍNH NĂNG NHẮN TIN & TỐI ƯU BÀN PHÍM

> **Ngày thực hiện:** 30/11/2026 · **Nhánh:** `huyenvt` · **Trạng thái:** đã code + test tự động; **chưa commit, chưa deploy server, chưa cài APK lên máy thật**
> **Phạm vi:** Backend NestJS (`server/`) và App Android (`Snapget/`). Trang quản trị không liên quan.

---

## 1. Tóm tắt

| # | Yêu cầu | Kết quả | Nằm ở đâu trong app |
|---|---|---|---|
| 1 | Xoá tin nhắn đã gửi trong vòng 5 phút | ✅ **Thu hồi với mọi người**, chỗ tin hiện "Message unsent" | Nhấn giữ tin của mình → icon ↶ đỏ → xác nhận |
| 2 | Bàn phím bật lên thì màn hình được đẩy lên (mọi màn có nhập liệu) | ✅ Màn đăng nhập, màn đăng bài (caption), chat 1-1, chat nhóm | Tự động |
| 3a | Xem lại ảnh đã gửi | ✅ Lưới ảnh/video của cả hội thoại | Icon 🖼 trên thanh tiêu đề chat |
| 3b | Tìm kiếm trong hội thoại | ✅ Không phân biệt hoa/thường và dấu tiếng Việt; bấm kết quả → nhảy tới tin | Icon 🔍 trên thanh tiêu đề chat |
| 4a | Xoá lịch sử tin nhắn | ✅ **Chỉ phía mình**, người kia vẫn còn | ⋮ ở chat 1-1 · cài đặt nhóm · nhấn giữ hội thoại |
| 4b | Xoá nhóm (chỉ người lập nhóm) | ✅ Xoá nhóm và toàn bộ tin nhắn | Cài đặt nhóm → "Delete group" |
| 5 | Ghim hội thoại lên đầu (tối đa 4 nhóm + người) | ✅ Mục "Pinned" trên cùng | Nhấn giữ hội thoại → "Pin to top" |
| 6 | Tắt thông báo khi nhấn giữ hội thoại | ✅ Bật/tắt, cho cả chat 1-1 và nhóm | Nhấn giữ hội thoại → "Mute notifications" |

Bốn quyết định hành vi do bạn chốt trước khi làm:
- Xoá tin = thu hồi, có dòng thông báo.
- Xoá lịch sử chỉ phía mình.
- Tắt thông báo là bật/tắt đơn giản.
- Bấm kết quả tìm kiếm thì nhảy tới tin đó.

**Kiểm thử:**
- Server: 331/331 unit test (thêm 19), 25/25 e2e (thêm 11), lint sạch.
- App: 47/47 unit test (thêm 6), `assembleDebug` build được, Spotless sạch.

---

## 2. Thiết kế

### 2.1 Dữ liệu mới (Firestore)

| Nơi | Field | Ý nghĩa |
|---|---|---|
| `messages/{id}` | `unsent`, `unsentAt` | Tin đã thu hồi. Doc vẫn được giữ để thread hiện "Message unsent" đúng vị trí; `content`, media và reaction bị xoá |
| `messages/{id}` | `replyToUnsent` | Tin **gốc** mà tin này trả lời đã bị thu hồi. `replyToContent` (bản chụp trích dẫn) cũng bị xoá, để nội dung đã thu hồi không lộ qua phần trích dẫn |
| **`chatPrefs/{uid}`** (collection mới) | `pinned[]` | Hội thoại đã ghim theo thứ tự ghim; khoá dạng `u:<uid bạn>` / `g:<groupId>`; tối đa 4 |
| | `mutedUsers[]` | Bạn bè đã tắt thông báo chat 1-1. Nhóm vẫn dùng `chatGroups.mutedBy` như cũ |
| | `clearedAt{key: ISO}` | Mốc "xoá lịch sử" theo từng hội thoại: tin có `sendTime` ≤ mốc bị ẩn với riêng người đó |

**Vì sao `chatPrefs` là 1 document/người:** mọi cài đặt hội thoại của một người đọc được trong 1 lần đọc. Ví dụ, khi mở thread chỉ cần đọc thêm đúng 1 document để biết mốc xoá lịch sử.

**Không cần tạo index Firestore mới:** query mới duy nhất là `replyToId ==` (một điều kiện).

### 2.2 API mới (server)

| Method | Đường dẫn | Chức năng | Quyền |
|---|---|---|---|
| POST | `/api/messages/:id/unsend` | Thu hồi tin | Chỉ người gửi, ≤ 5 phút |
| GET | `/api/messages/prefs` | Danh sách ghim (còn hiệu lực) + người đã tắt thông báo | Bản thân |
| POST | `/api/messages/prefs/pins` | Ghim / bỏ ghim `{type, id, pinned}` | USER phải là bạn; GROUP phải là thành viên; tối đa 4 |
| GET | `/api/messages/with/:uid/search?q=` | Tìm trong chat 1-1 | Như đọc thread |
| GET | `/api/messages/groups/:id/search?q=` | Tìm trong nhóm | Thành viên |
| GET | `/api/messages/with/:uid/media` | Ảnh/video chat 1-1 | Như đọc thread |
| GET | `/api/messages/groups/:id/media` | Ảnh/video nhóm | Thành viên |
| POST | `/api/messages/with/:uid/clear` | Xoá lịch sử phía mình | Bản thân |
| POST | `/api/messages/groups/:id/clear` | Xoá lịch sử nhóm phía mình | Thành viên |
| PATCH | `/api/messages/with/:uid/mute` | Tắt/bật thông báo chat 1-1 | Bản thân |
| DELETE | `/api/messages/groups/:id` | Xoá nhóm + toàn bộ tin | Chỉ người lập nhóm |

Tất cả route **chỉ thêm mới**. Không route hay field cũ nào bị đổi, nên app bản cũ vẫn chạy bình thường với server mới.

### 2.3 Một "thread nhìn thấy được" dùng chung

`MessagesService.visibleThread(uid, target)` gom thread của hội thoại, kiểm tra quyền (nhóm phải là thành viên) và bỏ các tin trước mốc `clearedAt` của người đang xem. Thread, tìm kiếm và lưới ảnh đều dùng hàm này. Nhờ vậy:
- Xoá lịch sử có hiệu lực đồng nhất ở mọi nơi: tin cũ không còn hiện trong thread, kết quả tìm kiếm hay lưới ảnh.
- Vị trí `indexFromEnd` trả về khi tìm kiếm **khớp đúng** với cách phân trang của thread. App dựa vào đó để biết cần tải bao nhiêu trang tin cũ khi nhảy tới một kết quả nằm xa.

---

## 3. Chi tiết từng tính năng

### 3.1 Thu hồi tin (yêu cầu 1)

- **Server** (`unsend`): kiểm tra tin tồn tại, người gọi là người gửi, tin chưa bị thu hồi, và tin gửi chưa quá `MESSAGE_UNSEND_WINDOW_MINUTES` = 5 phút **theo giờ server**. Sau đó, trong cùng một batch:
  - đánh dấu `unsent`, xoá `content`, `attachmentUrl/Type` và `reactions`;
  - xoá `replyToContent` của mọi tin đang trả lời tin này.

  Tin đã thu hồi không thả cảm xúc và không trả lời được nữa (400).
- **App:**
  - Nhấn giữ tin → hàng icon 😊 ↩ có thêm **↶ màu đỏ**, chỉ với tin của mình còn trong 5 phút (`canUnsend`).
  - Bấm vào thì hiện hộp xác nhận "Unsend message?".
  - Tin hiển thị dạng bong bóng viền mờ, chữ nghiêng: "You unsent a message" (mình) hoặc "Message unsent" (người khác).
  - Trích dẫn của tin đã thu hồi hiện "Message unsent".
  - Danh sách hội thoại hiện preview tương ứng.
- Đồng hồ điện thoại lệch chỉ ảnh hưởng việc **hiện** nút. Giới hạn thật nằm ở server: quá hạn thì báo *"You can only unsend a message within 5 minutes of sending it."*.

### 3.2 Bàn phím đẩy màn hình lên (yêu cầu 2)

**Nguyên nhân:** app bật edge-to-edge, nên `windowSoftInputMode="adjustResize"` trong manifest không còn tự co màn hình; mỗi màn phải tự xử lý bằng `imePadding`.

| Màn | Trước | Sau |
|---|---|---|
| Đăng nhập | Cuộn được nhưng **không có `imePadding`** → bàn phím che ô mật khẩu và nút Sign in | `KeyboardAwareColumn`: nội dung co lên trên bàn phím, cuộn được, ô đang gõ tự hiện; đóng bàn phím thì vẫn căn giữa như cũ |
| Đăng bài (ô caption trên ảnh) | Bàn phím che ô caption | `KeyboardAwareColumn`: ảnh và ô caption nằm trên bàn phím; đóng bàn phím thì bố cục `SpaceEvenly` giữ nguyên |
| Chat 1-1, chat nhóm | Thanh nhập đã nổi lên, nhưng danh sách tin **không cuộn** → tin mới nhất bị đẩy xuống dưới bàn phím | `ScrollToBottomWhenKeyboardOpens`: nếu lúc mở bàn phím đang ở cuối hội thoại thì tự cuộn về tin mới nhất; đang đọc tin cũ thì không bị kéo đi |
| Các hộp thoại / bottom sheet có ô nhập (đổi tên, ngày sinh, tạo nhóm…) | Hệ thống tự đẩy | Không cần sửa |

`KeyboardAwareColumn` là component dùng chung mới (`core/designsystem/component/layout/`), dùng được cho các màn form sau này.

### 3.3 Xem lại ảnh (yêu cầu 3a)

- Icon **PhotoLibrary** trên thanh tiêu đề chat 1-1 và nhóm mở sheet **"Photos & videos"**: lưới 3 cột, mới nhất trước, tối đa 200.
- Lưới gồm ảnh gửi trong chat **và** ảnh/video đính kèm khi trả lời bài đăng. Video hiện ảnh bìa và nút ▶.
- Bấm một ô sẽ mở trình xem toàn màn hình sẵn có (`MediaViewerDialog`).
- Ảnh trong tin đã thu hồi và ảnh trước mốc xoá lịch sử không hiện.

### 3.4 Tìm kiếm trong hội thoại (yêu cầu 3b)

- Icon 🔍: thanh tiêu đề thành ô tìm kiếm (tự mở bàn phím), ô nhập tin ẩn đi, kết quả phủ lên vùng tin nhắn. Nút Back của hệ thống sẽ đóng tìm kiếm, không thoát khỏi chat.
- Gõ xong 350 ms thì gửi truy vấn (debounce).
- Server khớp **không phân biệt hoa/thường và dấu tiếng Việt**, ví dụ "di an" khớp "Đi ăn". Chỉ tìm trong tin chữ/emoji chưa bị thu hồi, mới nhất trước, tối đa 50 kết quả.
- Mỗi kết quả hiện tên người gửi, thời gian và đoạn tin, trong đó từ khoá được **tô đậm** (kể cả khi gõ không dấu).
- **Bấm một kết quả:**
  - Tin đã nằm trong các tin đang tải → cuộn tới ngay.
  - Tin cũ hơn → app tải thêm các trang 100 tin, ghép vào thread rồi cuộn tới (`jumpToMessage`).
  - Tin được tô nền vàng nhạt trong 2 giây.
- Thêm hai chỉnh sửa để cú nhảy ổn định:
  - `mergeThread` giữ lại các tin cũ vừa tải thêm. Trước đây, lần tải lại tự động 5 giây sau chỉ lấy 50 tin mới nhất, làm đoạn cũ biến mất.
  - `AutoScrollToBottom` chỉ cuộn xuống khi **tin mới nhất** thay đổi. Trước đây nó cuộn mỗi khi số tin tăng, nên việc tải thêm tin cũ cũng kéo màn hình về cuối.

### 3.5 Xoá lịch sử phía mình (yêu cầu 4a)

- Server ghi mốc `clearedAt` = bây giờ vào `chatPrefs/{uid}`. Tin của người kia (hoặc các thành viên nhóm khác) **không bị đụng tới**.
- Sau đó thread, tìm kiếm, lưới ảnh và preview hội thoại đều chỉ còn tin gửi **sau** mốc. Hội thoại 1-1 bị xoá hết sẽ trở lại dạng dòng "Say hi" của bạn bè.
- Có 3 chỗ để xoá, đều có hộp xác nhận nói rõ "chỉ xoá phía bạn":
  - menu ⋮ ở chat 1-1;
  - hàng "Delete chat history" trong cài đặt nhóm;
  - menu nhấn giữ hội thoại ở màn Messages.

### 3.6 Xoá nhóm (yêu cầu 4b)

- Server kiểm tra người gọi là `createdBy` **trên bản đọc trong transaction**, xoá nhóm, rồi dọn toàn bộ tin nhắn của nhóm (theo lô; dọn lỗi chỉ ghi log, giống khi người cuối rời nhóm).
- App: hàng **"Delete group"** màu đỏ ở cuối cài đặt nhóm, **chỉ người lập nhóm thấy**. Hộp xác nhận ghi rõ xoá cho tất cả và không hoàn tác được. Xoá xong thì thoát khỏi màn chat.
- Thành viên khác đang mở nhóm: lần tải lại tự động kế tiếp nhận lỗi 404 → thông báo *"This group is no longer available."* và tự thoát. Trường hợp **bị xoá khỏi nhóm** khi đang mở (403) cũng xử lý như vậy; trước đây màn chat cứ đứng im.

### 3.7 Ghim hội thoại (yêu cầu 5)

- Nhấn giữ một dòng hội thoại 1-1 hoặc nhóm sẽ mở sheet hành động; chọn **"Pin to top"** / **"Unpin chat"**.
- Mục **"Pinned"** nằm trên cùng màn Messages, theo thứ tự ghim, gồm cả người lẫn nhóm. Các dòng đã ghim không lặp lại ở mục dưới. Cạnh tên có icon 📌.
- Tối đa **4**. Ghim cái thứ 5 thì báo *"You can pin up to 4 chats. Unpin one first."* (app chặn trước, server cũng chặn).
- Mục ghim **hết hiệu lực** (đã huỷ kết bạn, đã rời hoặc bị xoá khỏi nhóm, nhóm bị xoá) được server tự loại khi đọc và khi ghim mới, nên không chiếm chỗ trong giới hạn 4.
- Lưu trên server nên đồng bộ giữa các máy.

### 3.8 Tắt thông báo khi nhấn giữ (yêu cầu 6)

- Cùng sheet nhấn giữ: **"Mute notifications"** / **"Unmute notifications"**; cạnh tên có icon 🔕.
- **Chat 1-1:** server lưu vào `chatPrefs.mutedUsers` của người tắt. Khi bạn kia gửi tin, server đọc cài đặt của người nhận; nếu đã tắt thì **không gửi thông báo đẩy**, tin vẫn được lưu bình thường.
- **Nhóm:** dùng lại cơ chế đang có (`chatGroups.mutedBy`, giống switch Mute trong cài đặt nhóm), nên hai chỗ luôn khớp nhau.

---

## 4. Danh sách file thay đổi

### Server
| File | Nội dung |
|---|---|
| `src/messages/messages.controller.ts` | 11 route mới |
| `src/messages/messages.service.ts` | `visibleThread`, `searchConversation`, `listConversationMedia`, `clearHistory`, `unsend`, `getPrefs`, `setPinned`, `setUserMuted`, `deleteGroup`, `activePins`; lọc `clearedAt` ở thread/hội thoại; bỏ push khi người nhận đã tắt thông báo; chặn react/reply tin đã thu hồi; `normalizeForSearch` |
| `src/messages/messages.repository.ts` | `unsendMessage` (kèm xoá trích dẫn ở tin reply), `getChatPrefs`, `setPinned`, `setUserMuted`, `setClearedAt`; map `unsent`/`replyToUnsent` |
| `src/messages/entities/message.entity.ts` | Field `unsent`, `replyToUnsent`; kiểu `ChatPrefs`, `ConversationKey`, `PinnedConversation`, `MessageSearchHit`, `ConversationMediaItem` |
| `src/messages/dto/search-messages.dto.ts`, `pin-conversation.dto.ts` | **Mới** — validate truy vấn (trim, 1–100 ký tự) và yêu cầu ghim |
| `src/messages/dto/mute-group.dto.ts` | Dùng chung cho tắt thông báo 1-1 |
| `src/common/constants.ts` | `MESSAGE_UNSEND_WINDOW_MINUTES`, `MAX_PINNED_CONVERSATIONS`, `MESSAGE_SEARCH_MAX_RESULTS`, `CONVERSATION_MEDIA_MAX_ITEMS`, collection `CHAT_PREFS` |
| `src/messages/messages.service.spec.ts`, `test/app.e2e-spec.ts` | +19 unit, +11 e2e |

### App
| File | Nội dung |
|---|---|
| `feature/message/ConversationTools.kt` | **Mới** — UI dùng chung: thanh tìm kiếm, panel kết quả, sheet ảnh, sheet nhấn giữ hội thoại, hộp xác nhận, bong bóng tin đã thu hồi |
| `feature/message/MessageRules.kt` | **Mới** — logic thuần: cửa sổ 5 phút, `canUnsend`, chuẩn hoá không dấu, vị trí khớp từ khoá |
| `feature/message/data/ChatTarget.kt` | **Mới** — đại diện một hội thoại (USER / GROUP) |
| `core/constants/MessageConstants.kt` | **Mới** — 5 phút, tối đa 4 ghim (khớp server) |
| `core/designsystem/component/layout/KeyboardAwareColumn.kt` | **Mới** — cột cho màn form, tự né bàn phím |
| `feature/message/ChatScreen.kt` | Nút tìm kiếm/ảnh/⋮; chế độ tìm kiếm; nhảy + tô nổi bật; thu hồi; bong bóng thu hồi; `AutoScrollToBottom` theo tin mới nhất; cuộn khi bàn phím mở |
| `feature/message/GroupChatScreen.kt` | Như trên cho nhóm; truyền xoá lịch sử / xoá nhóm vào sheet |
| `feature/message/GroupSettingsSheet.kt` | Hàng "Delete chat history", "Delete group" (người lập) + xác nhận |
| `feature/message/MessageScreen.kt` | Mục Pinned, nhấn giữ → sheet hành động, icon 📌/🔕, xác nhận xoá lịch sử |
| `feature/message/MessageViewModel.kt` | State + hàm: thu hồi, xoá lịch sử, tìm kiếm (debounce), nhảy tới tin, ảnh, ghim, tắt thông báo, xoá nhóm; giữ tin cũ khi poll; xử lý nhóm bị xoá / bị kick |
| `feature/message/data/MessageRepository.kt`, `core/network/api/MessageApi.kt`, `core/network/dto/MessageDtos.kt` | Endpoint + DTO mới |
| `feature/auth/LoginScreen.kt`, `feature/post/SubmitPhotoScreen.kt` | Dùng `KeyboardAwareColumn` |
| `test/.../feature/message/MessageRulesTest.kt` | +6 unit test |

### Tài liệu
`RULES.md` (bảng thực thể: `Message` + `Chat_Prefs`), `server/GUIDE.md` (collection, endpoint, changelog), `GUIDE.md` (changelog), `DESIGN.md` (catalog 7.8 / 7.9 / 7.15), `SECURITY.md` (ma trận quyền mục 4.2).

---

## 5. Kiểm thử

### 5.1 Đã chạy

| Hạng mục | Kết quả |
|---|---|
| Server build | ✅ |
| Server unit test | ✅ 331/331 (`messages.service.spec.ts`: 46 → **65**) |
| Server e2e | ✅ 25/25 — 11 case mới xác nhận các route nhắn tin mới **có guard** (không token → 401) |
| Server lint | ✅ |
| App unit test | ✅ 47/47 (`MessageRulesTest` mới: 6) |
| App `assembleDebug` | ✅ build ra APK |
| App Spotless (ktlint) | ✅ |

Test mới phía server phủ các trường hợp sau:
- **Thu hồi:** trong 5 phút, quá 5 phút, tin người khác, đã thu hồi rồi, tin không tồn tại, không react/reply được tin đã thu hồi.
- **Xoá lịch sử:** thread ẩn tin cũ, khoá nhóm `g:`, thành viên mới được xoá, danh sách hội thoại bỏ tin cũ.
- **Tìm kiếm:** không dấu, không phân biệt hoa/thường, bỏ tin thu hồi và tin không phải chữ, đúng `indexFromEnd`, nhóm phải là thành viên.
- **Lưới ảnh:** ảnh + video đính kèm, đúng thứ tự.
- **Xoá nhóm:** người lập xoá được, thành viên thường bị chặn.
- **Ghim:** thứ tự ghim, giới hạn 4, ghim hết hiệu lực không chiếm chỗ, không ghim được người lạ / nhóm không tham gia, bỏ ghim.
- **Tắt thông báo 1-1:** không gửi thông báo đẩy khi người nhận đã tắt, vẫn lưu tin, người không tắt vẫn nhận thông báo.

### 5.2 Chưa kiểm chứng — cần test tay

Không có emulator hay điện thoại kết nối, nên giao diện chưa chạy trên máy thật. Sau khi deploy server và cài APK mới, cần kiểm tra:

| # | Kịch bản | Kỳ vọng |
|---|---|---|
| T1 | Gửi tin → nhấn giữ trong 5 phút | Có icon ↶ đỏ; thu hồi xong cả hai máy thấy "Message unsent" (máy kia sau ≤ 5 giây) |
| T2 | Nhấn giữ tin đã gửi hơn 5 phút / tin của người khác | Không có icon ↶ |
| T3 | Trả lời một tin rồi thu hồi tin gốc | Phần trích dẫn ở tin trả lời thành "Message unsent" |
| T4 | Mở chat, chạm ô nhập khi đang ở cuối hội thoại | Bàn phím lên, tin mới nhất vẫn hiện ngay trên ô nhập |
| T5 | Màn đăng nhập: chạm ô mật khẩu | Ô mật khẩu và nút Sign in nằm trên bàn phím (cuộn được) |
| T6 | Màn đăng bài: chạm ô caption | Ô caption hiện trên bàn phím |
| T7 | 🔍 → gõ "di an" (có tin "Đi ăn") | Có kết quả, từ khoá được tô đậm; bấm → cuộn tới tin, nền vàng 2 giây |
| T8 | Tìm một tin rất cũ (ngoài 50 tin gần nhất) | Tải thêm rồi nhảy tới đúng tin; 5–10 giây sau danh sách không bị nhảy |
| T9 | Icon 🖼 | Lưới ảnh đúng hội thoại; bấm mở toàn màn hình; video phát được |
| T10 | Xoá lịch sử ở chat 1-1 | Phía mình trống; máy bên kia vẫn còn đủ tin |
| T11 | Người lập nhóm xoá nhóm khi thành viên khác đang mở nhóm | Người lập thoát ra; thành viên kia nhận "This group is no longer available." và tự thoát |
| T12 | Thành viên thường mở cài đặt nhóm | Không thấy "Delete group" |
| T13 | Ghim 4 hội thoại (trộn người + nhóm) rồi ghim cái thứ 5 | Mục Pinned đúng thứ tự; cái thứ 5 báo giới hạn |
| T14 | Tắt thông báo một bạn rồi nhờ bạn đó gửi tin | Không có thông báo đẩy, tin vẫn hiện khi mở app; bật lại thì có thông báo |
| T15 | Tắt thông báo một nhóm bằng nhấn giữ | Switch Mute trong cài đặt nhóm cũng ở trạng thái bật |

---

## 6. Ảnh hưởng & lưu ý

- **Tương thích ngược:** chỉ thêm route và field. App bản cũ vẫn hoạt động; nó không biết `unsent` nên tin đã thu hồi hiện như **bong bóng trống**, cho tới khi cập nhật APK.
- **Chi phí đọc:** mỗi lần tải thread (app tự tải lại 5 giây/lần khi đang mở chat) thêm **1 lần đọc** `chatPrefs/{uid}`; mỗi tin 1-1 gửi đi thêm 1 lần đọc `chatPrefs` của người nhận. Ở quy mô đồ án thì không đáng kể.
- **Tìm kiếm** chạy trong bộ nhớ trên toàn bộ tin của hội thoại, theo đúng pattern các query hiện có. Với hội thoại vài chục nghìn tin thì nên chuyển sang dịch vụ full-text; ở quy mô đồ án thì đủ.
- **Thu hồi** không xoá file ảnh/ghi âm trên Cloudinary (giống xoá moment).

---

## 7. Triển khai

1. Commit trên `huyenvt` → merge `main` → push (Render tự deploy server).
2. Build và cài APK mới. Các tính năng chỉ hiện trên APK mới.
3. Không cần biến môi trường mới, không cần index Firestore mới. Collection `chatPrefs` tự được tạo ở lần ghi đầu tiên.
4. Chạy checklist test tay ở mục 5.2.
