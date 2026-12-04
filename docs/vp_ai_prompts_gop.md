# Prompt gộp cho Visual Paradigm — mỗi UC một biểu đồ

Sinh tự động từ `docs/diagrams/seq_*.puml`. Phần đầu là luồng mở trang chung; mỗi chức năng là một nhánh của khối **alt** lớn. Chỉ vẽ **luồng đúng** — bỏ nhánh lỗi / Cancel.

Cách dùng: Tools → AI Diagram Generation → **Sequence Diagram** → dán **một** khối prompt → Generate. Biểu đồ dài, AI dễ bỏ sót — đối chiếu lại theo số thứ tự message và sửa tay phần lệch.

## Quản lý khung ảnh (68 message)

```text
Create ONE UML sequence diagram titled "Quản lý khung ảnh".

Use EXACTLY these lifelines from left to right. Do not add, remove or rename any lifeline:
1. Actor "Quản trị viên"
2. Boundary ":FramesPage"
3. Control ":frames.api"
4. Control ":FramesController"
5. Control ":FramesService"
6. Entity ":FramesRepository"
7. Entity ":UsersRepository"

Use EXACTLY these 68 messages in this order. Keep every label text exactly as written (Vietnamese text and method names). Do not translate, add, remove, merge or reorder messages. Number the messages 1, 2, 3...
1. Quản trị viên -> :FramesPage : "mở trang Frames" [call, solid]
2. :FramesPage -> :frames.api : "listFrames()" [call, solid]
3. :frames.api -> :FramesController : "listAsAdmin()" [call, solid]
4. :FramesController -> :FramesService : "listAll()" [call, solid]
5. :FramesService -> :FramesRepository : "list()" [call, solid]
6. :FramesRepository -> :FramesService : "Frame[]" [reply, dashed]
7. :FramesService -> :FramesController : "Frame[]" [reply, dashed]
8. :FramesController -> :frames.api : "Frame[]" [reply, dashed]
9. :frames.api -> :FramesPage : "Frame[]" [reply, dashed]
10. :FramesPage -> Quản trị viên : "hiển thị danh sách khung ảnh" [reply, dashed]
11. Quản trị viên -> :FramesPage : "nhấn Add frame" [call, solid]
12. :FramesPage -> Quản trị viên : "hiển thị popup Add frame" [reply, dashed]
13. Quản trị viên -> :FramesPage : "nhập tên, chọn điều kiện mở khóa, tải ảnh PNG, nhấn Add" [call, solid]
14. :FramesPage -> :frames.api : "createFrame(body)" [call, solid]
15. :frames.api -> :FramesController : "create(dto)" [call, solid]
16. :FramesController -> :FramesService : "create(dto)" [call, solid]
17. :FramesService -> :FramesRepository : "create(frame)" [call, solid]
18. :FramesRepository -> :FramesService : "Frame" [reply, dashed]
19. :FramesService -> :FramesController : "Frame" [reply, dashed]
20. :FramesController -> :frames.api : "Frame" [reply, dashed]
21. :frames.api -> :FramesPage : "Frame" [reply, dashed]
22. :FramesPage -> Quản trị viên : "hiển thị khung mới trong danh sách" [reply, dashed]
23. Quản trị viên -> :FramesPage : "nhấn icon chỉnh sửa" [call, solid]
24. :FramesPage -> Quản trị viên : "hiển thị popup Edit frame" [reply, dashed]
25. Quản trị viên -> :FramesPage : "đổi tên, điều kiện hoặc ảnh, nhấn Save" [call, solid]
26. :FramesPage -> :frames.api : "updateFrame(frameId, body)" [call, solid]
27. :frames.api -> :FramesController : "update(frameId, dto)" [call, solid]
28. :FramesController -> :FramesService : "update(frameId, dto)" [call, solid]
29. :FramesService -> :FramesRepository : "update(frameId, patch)" [call, solid]
30. :FramesRepository -> :FramesService : "Success" [reply, dashed]
31. :FramesService -> :FramesController : "Frame" [reply, dashed]
32. :FramesController -> :frames.api : "Frame" [reply, dashed]
33. :frames.api -> :FramesPage : "Frame" [reply, dashed]
34. :FramesPage -> Quản trị viên : "cập nhật khung trong danh sách" [reply, dashed]
35. Quản trị viên -> :FramesPage : "nhấn icon thùng rác" [call, solid]
36. :FramesPage -> Quản trị viên : "hiển thị hộp xác nhận Delete this frame?" [reply, dashed]
37. Quản trị viên -> :FramesPage : "nhấn Delete" [call, solid]
38. :FramesPage -> :frames.api : "deleteFrame(frameId)" [call, solid]
39. :frames.api -> :FramesController : "delete(frameId)" [call, solid]
40. :FramesController -> :FramesService : "delete(frameId)" [call, solid]
41. :FramesService -> :FramesRepository : "delete(frameId)" [call, solid]
42. :FramesRepository -> :FramesService : "Success" [reply, dashed]
43. :FramesService -> :FramesController : "Success" [reply, dashed]
44. :FramesController -> :frames.api : "Success" [reply, dashed]
45. :frames.api -> :FramesPage : "Success" [reply, dashed]
46. :FramesPage -> Quản trị viên : "xóa khung khỏi danh sách" [reply, dashed]
47. Quản trị viên -> :FramesPage : "nhấn icon Who owns this?" [call, solid]
48. :FramesPage -> :frames.api : "listFrameOwners(frameId)" [call, solid]
49. :frames.api -> :FramesController : "listOwners(frameId)" [call, solid]
50. :FramesController -> :FramesService : "listOwners(frameId)" [call, solid]
51. :FramesService -> :UsersRepository : "listByUnlockedFrame(frameId)" [call, solid]
52. :UsersRepository -> :FramesService : "User[]" [reply, dashed]
53. :FramesService -> :FramesController : "{frame, owners}" [reply, dashed]
54. :FramesController -> :frames.api : "{frame, owners}" [reply, dashed]
55. :frames.api -> :FramesPage : "{frame, owners}" [reply, dashed]
56. :FramesPage -> Quản trị viên : "hiển thị danh sách người sở hữu" [reply, dashed]
57. Quản trị viên -> :FramesPage : "nhấn icon quà tặng" [call, solid]
58. :FramesPage -> Quản trị viên : "hiển thị popup Grant frame" [reply, dashed]
59. Quản trị viên -> :FramesPage : "tìm và chọn người dùng, nhấn Grant frame" [call, solid]
60. :FramesPage -> :frames.api : "grantFrame(frameId, uid)" [call, solid]
61. :frames.api -> :FramesController : "grant(frameId, uid)" [call, solid]
62. :FramesController -> :FramesService : "unlockForUser(uid, frameId)" [call, solid]
63. :FramesService -> :UsersRepository : "unlockFrame(uid, frameId)" [call, solid]
64. :UsersRepository -> :FramesService : "Success" [reply, dashed]
65. :FramesService -> :FramesController : "Success" [reply, dashed]
66. :FramesController -> :frames.api : "Success" [reply, dashed]
67. :frames.api -> :FramesPage : "Success" [reply, dashed]
68. :FramesPage -> Quản trị viên : "thông báo đã tặng khung" [reply, dashed]

Combined fragments (all of type "alt", each covering all lifelines):
- Main alt with 5 operands: operand [Thêm khung ảnh] = messages 11-22; operand [Sửa khung ảnh] = messages 23-34; operand [Xóa khung ảnh] = messages 35-46; operand [Xem người sở hữu khung] = messages 47-56; operand [Tặng khung] = messages 57-68.

Show activation bars from each call a lifeline receives until it sends its reply. Do not add any other fragments, notes or lifelines.
```

## Quản lý cửa hàng (83 message)

```text
Create ONE UML sequence diagram titled "Quản lý cửa hàng".

Use EXACTLY these lifelines from left to right. Do not add, remove or rename any lifeline:
1. Actor "Quản trị viên"
2. Boundary ":ShopItemsPage"
3. Boundary ":ShopHistoryPage"
4. Control ":shop.api"
5. Control ":ShopController"
6. Control ":ShopService"
7. Entity ":ShopRepository"
8. Entity ":UsersRepository"

Use EXACTLY these 83 messages in this order. Keep every label text exactly as written (Vietnamese text and method names). Do not translate, add, remove, merge or reorder messages. Number the messages 1, 2, 3...
1. Quản trị viên -> :ShopItemsPage : "mở menu Shop, chọn Items" [call, solid]
2. :ShopItemsPage -> :shop.api : "listShopItems()" [call, solid]
3. :shop.api -> :ShopController : "listItemsAsAdmin()" [call, solid]
4. :ShopController -> :ShopService : "listAllItems()" [call, solid]
5. :ShopService -> :ShopRepository : "listAllItems()" [call, solid]
6. :ShopRepository -> :ShopService : "ShopItem[]" [reply, dashed]
7. :ShopService -> :ShopController : "ShopItem[]" [reply, dashed]
8. :ShopController -> :shop.api : "ShopItem[]" [reply, dashed]
9. :shop.api -> :ShopItemsPage : "ShopItem[]" [reply, dashed]
10. :ShopItemsPage -> Quản trị viên : "hiển thị danh sách vật phẩm" [reply, dashed]
11. Quản trị viên -> :ShopItemsPage : "nhấn List item" [call, solid]
12. :ShopItemsPage -> Quản trị viên : "hiển thị popup List a new item" [reply, dashed]
13. Quản trị viên -> :ShopItemsPage : "chọn loại và id, nhập tên, giá, ảnh, nhấn List" [call, solid]
14. :ShopItemsPage -> :shop.api : "createShopItem(body)" [call, solid]
15. :shop.api -> :ShopController : "createItem(dto)" [call, solid]
16. :ShopController -> :ShopService : "createItem(dto)" [call, solid]
17. :ShopService -> :ShopRepository : "findItemByRef(itemType, refId)" [call, solid]
18. :ShopRepository -> :ShopService : "ShopItem | null" [reply, dashed]
19. :ShopService -> :ShopRepository : "createItem(item)" [call, solid]
20. :ShopRepository -> :ShopService : "ShopItem" [reply, dashed]
21. :ShopService -> :ShopController : "ShopItem" [reply, dashed]
22. :ShopController -> :shop.api : "ShopItem" [reply, dashed]
23. :shop.api -> :ShopItemsPage : "ShopItem" [reply, dashed]
24. :ShopItemsPage -> Quản trị viên : "hiển thị vật phẩm trong danh sách" [reply, dashed]
25. Quản trị viên -> :ShopItemsPage : "nhấn Edit" [call, solid]
26. :ShopItemsPage -> Quản trị viên : "hiển thị popup Edit (khóa loại và id)" [reply, dashed]
27. Quản trị viên -> :ShopItemsPage : "đổi tên, giá, ảnh hoặc thứ tự, nhấn Save" [call, solid]
28. :ShopItemsPage -> :shop.api : "updateShopItem(itemId, body)" [call, solid]
29. :shop.api -> :ShopController : "updateItem(itemId, dto)" [call, solid]
30. :ShopController -> :ShopService : "updateItem(itemId, dto)" [call, solid]
31. :ShopService -> :ShopRepository : "updateItem(itemId, patch)" [call, solid]
32. :ShopRepository -> :ShopService : "Success" [reply, dashed]
33. :ShopService -> :ShopController : "ShopItem" [reply, dashed]
34. :ShopController -> :shop.api : "ShopItem" [reply, dashed]
35. :shop.api -> :ShopItemsPage : "ShopItem" [reply, dashed]
36. :ShopItemsPage -> Quản trị viên : "cập nhật vật phẩm trong danh sách" [reply, dashed]
37. Quản trị viên -> :ShopItemsPage : "gạt công tắc mở bán" [call, solid]
38. :ShopItemsPage -> :shop.api : "updateShopItem(itemId, {isActive})" [call, solid]
39. :shop.api -> :ShopController : "updateItem(itemId, dto)" [call, solid]
40. :ShopController -> :ShopService : "updateItem(itemId, dto)" [call, solid]
41. :ShopService -> :ShopRepository : "updateItem(itemId, patch)" [call, solid]
42. :ShopRepository -> :ShopService : "Success" [reply, dashed]
43. :ShopService -> :ShopController : "ShopItem" [reply, dashed]
44. :ShopController -> :shop.api : "ShopItem" [reply, dashed]
45. :shop.api -> :ShopItemsPage : "ShopItem" [reply, dashed]
46. :ShopItemsPage -> Quản trị viên : "cập nhật trạng thái hiển thị trong Shop" [reply, dashed]
47. Quản trị viên -> :ShopItemsPage : "nhấn icon thùng rác" [call, solid]
48. :ShopItemsPage -> Quản trị viên : "hiển thị hộp xác nhận Remove item from the Shop?" [reply, dashed]
49. Quản trị viên -> :ShopItemsPage : "nhấn Remove" [call, solid]
50. :ShopItemsPage -> :shop.api : "deleteShopItem(itemId)" [call, solid]
51. :shop.api -> :ShopController : "deleteItem(itemId)" [call, solid]
52. :ShopController -> :ShopService : "deleteItem(itemId)" [call, solid]
53. :ShopService -> :ShopRepository : "deleteItem(itemId)" [call, solid]
54. :ShopRepository -> :ShopService : "Success" [reply, dashed]
55. :ShopService -> :ShopController : "ShopItem" [reply, dashed]
56. :ShopController -> :shop.api : "ShopItem" [reply, dashed]
57. :shop.api -> :ShopItemsPage : "ShopItem" [reply, dashed]
58. :ShopItemsPage -> Quản trị viên : "xóa vật phẩm khỏi danh sách" [reply, dashed]
59. Quản trị viên -> :ShopItemsPage : "nhấn icon quà tặng" [call, solid]
60. :ShopItemsPage -> Quản trị viên : "hiển thị popup Gift" [reply, dashed]
61. Quản trị viên -> :ShopItemsPage : "tìm và chọn người dùng, nhấn Gift" [call, solid]
62. :ShopItemsPage -> :shop.api : "grantShopItem(itemId, uid)" [call, solid]
63. :shop.api -> :ShopController : "grantItem(itemId, uid)" [call, solid]
64. :ShopController -> :ShopService : "grantItem(itemId, uid)" [call, solid]
65. :ShopService -> :UsersRepository : "findByUid(uid)" [call, solid]
66. :UsersRepository -> :ShopService : "User" [reply, dashed]
67. :ShopService -> :UsersRepository : "unlockCollectible(uid, field, value)" [call, solid]
68. :UsersRepository -> :ShopService : "Success" [reply, dashed]
69. :ShopService -> :ShopController : "ShopItem" [reply, dashed]
70. :ShopController -> :shop.api : "ShopItem" [reply, dashed]
71. :shop.api -> :ShopItemsPage : "ShopItem" [reply, dashed]
72. :ShopItemsPage -> Quản trị viên : "thông báo đã tặng vật phẩm" [reply, dashed]
73. Quản trị viên -> :ShopHistoryPage : "chọn menu Purchase history, chọn bộ lọc" [call, solid]
74. :ShopHistoryPage -> :shop.api : "listShopPurchases(filter)" [call, solid]
75. :shop.api -> :ShopController : "listPurchasesAsAdmin(query)" [call, solid]
76. :ShopController -> :ShopService : "listAllPurchases(filter)" [call, solid]
77. :ShopService -> :ShopRepository : "listAllPurchases(1000)" [call, solid]
78. :ShopRepository -> :ShopService : "ShopPurchase[]" [reply, dashed]
79. :ShopService -> :ShopService : "lọc theo người mua, loại, ngày; tính thống kê" [call, solid]
80. :ShopService -> :ShopController : "{rows, summary}" [reply, dashed]
81. :ShopController -> :shop.api : "{rows, summary}" [reply, dashed]
82. :shop.api -> :ShopHistoryPage : "{rows, summary}" [reply, dashed]
83. :ShopHistoryPage -> Quản trị viên : "hiển thị lịch sử mua và thống kê" [reply, dashed]

Combined fragments (all of type "alt", each covering all lifelines):
- Main alt with 6 operands: operand [Thêm vật phẩm] = messages 11-24; operand [Sửa vật phẩm] = messages 25-36; operand [Ẩn/hiện vật phẩm] = messages 37-46; operand [Gỡ vật phẩm] = messages 47-58; operand [Tặng vật phẩm] = messages 59-72; operand [Xem lịch sử mua hàng] = messages 73-83.

Show activation bars from each call a lifeline receives until it sends its reply. Do not add any other fragments, notes or lifelines.
```

## Quản lý gói nạp (67 message)

```text
Create ONE UML sequence diagram titled "Quản lý gói nạp".

Use EXACTLY these lifelines from left to right. Do not add, remove or rename any lifeline:
1. Actor "Quản trị viên"
2. Boundary ":TopupPackagesPage"
3. Boundary ":TopupHistoryPage"
4. Control ":topup.api"
5. Control ":TopupController"
6. Control ":TopupService"
7. Entity ":TopupRepository"

Use EXACTLY these 67 messages in this order. Keep every label text exactly as written (Vietnamese text and method names). Do not translate, add, remove, merge or reorder messages. Number the messages 1, 2, 3...
1. Quản trị viên -> :TopupPackagesPage : "mở menu Shop, chọn Top-up packages" [call, solid]
2. :TopupPackagesPage -> :topup.api : "listTopupPackages()" [call, solid]
3. :topup.api -> :TopupController : "listPackagesAsAdmin()" [call, solid]
4. :TopupController -> :TopupService : "listAllPackages()" [call, solid]
5. :TopupService -> :TopupRepository : "listAllPackages()" [call, solid]
6. :TopupRepository -> :TopupService : "TopupPackage[]" [reply, dashed]
7. :TopupService -> :TopupController : "TopupPackage[]" [reply, dashed]
8. :TopupController -> :topup.api : "TopupPackage[]" [reply, dashed]
9. :topup.api -> :TopupPackagesPage : "TopupPackage[]" [reply, dashed]
10. :TopupPackagesPage -> Quản trị viên : "hiển thị danh sách gói nạp" [reply, dashed]
11. Quản trị viên -> :TopupPackagesPage : "nhấn Add package" [call, solid]
12. :TopupPackagesPage -> Quản trị viên : "hiển thị popup Add package" [reply, dashed]
13. Quản trị viên -> :TopupPackagesPage : "nhập tên gói, số Astrite, giá VND, nhấn Add" [call, solid]
14. :TopupPackagesPage -> :topup.api : "createTopupPackage(body)" [call, solid]
15. :topup.api -> :TopupController : "createPackage(dto)" [call, solid]
16. :TopupController -> :TopupService : "createPackage(dto)" [call, solid]
17. :TopupService -> :TopupRepository : "createPackage(pkg)" [call, solid]
18. :TopupRepository -> :TopupService : "TopupPackage" [reply, dashed]
19. :TopupService -> :TopupController : "TopupPackage" [reply, dashed]
20. :TopupController -> :topup.api : "TopupPackage" [reply, dashed]
21. :topup.api -> :TopupPackagesPage : "TopupPackage" [reply, dashed]
22. :TopupPackagesPage -> Quản trị viên : "hiển thị gói mới trong danh sách" [reply, dashed]
23. Quản trị viên -> :TopupPackagesPage : "nhấn Edit" [call, solid]
24. :TopupPackagesPage -> Quản trị viên : "hiển thị popup Edit" [reply, dashed]
25. Quản trị viên -> :TopupPackagesPage : "đổi tên, số Astrite, giá hoặc thứ tự, nhấn Save" [call, solid]
26. :TopupPackagesPage -> :topup.api : "updateTopupPackage(packageId, body)" [call, solid]
27. :topup.api -> :TopupController : "updatePackage(packageId, dto)" [call, solid]
28. :TopupController -> :TopupService : "updatePackage(packageId, dto)" [call, solid]
29. :TopupService -> :TopupRepository : "updatePackage(packageId, patch)" [call, solid]
30. :TopupRepository -> :TopupService : "Success" [reply, dashed]
31. :TopupService -> :TopupController : "TopupPackage" [reply, dashed]
32. :TopupController -> :topup.api : "TopupPackage" [reply, dashed]
33. :topup.api -> :TopupPackagesPage : "TopupPackage" [reply, dashed]
34. :TopupPackagesPage -> Quản trị viên : "cập nhật gói trong danh sách" [reply, dashed]
35. Quản trị viên -> :TopupPackagesPage : "gạt công tắc hiển thị" [call, solid]
36. :TopupPackagesPage -> :topup.api : "updateTopupPackage(packageId, {isActive})" [call, solid]
37. :topup.api -> :TopupController : "updatePackage(packageId, dto)" [call, solid]
38. :TopupController -> :TopupService : "updatePackage(packageId, dto)" [call, solid]
39. :TopupService -> :TopupRepository : "updatePackage(packageId, patch)" [call, solid]
40. :TopupRepository -> :TopupService : "Success" [reply, dashed]
41. :TopupService -> :TopupController : "TopupPackage" [reply, dashed]
42. :TopupController -> :topup.api : "TopupPackage" [reply, dashed]
43. :topup.api -> :TopupPackagesPage : "TopupPackage" [reply, dashed]
44. :TopupPackagesPage -> Quản trị viên : "cập nhật trạng thái hiển thị gói trong app" [reply, dashed]
45. Quản trị viên -> :TopupPackagesPage : "nhấn icon thùng rác" [call, solid]
46. :TopupPackagesPage -> Quản trị viên : "hiển thị hộp xác nhận Delete package?" [reply, dashed]
47. Quản trị viên -> :TopupPackagesPage : "nhấn Delete" [call, solid]
48. :TopupPackagesPage -> :topup.api : "deleteTopupPackage(packageId)" [call, solid]
49. :topup.api -> :TopupController : "deletePackage(packageId)" [call, solid]
50. :TopupController -> :TopupService : "deletePackage(packageId)" [call, solid]
51. :TopupService -> :TopupRepository : "deletePackage(packageId)" [call, solid]
52. :TopupRepository -> :TopupService : "Success" [reply, dashed]
53. :TopupService -> :TopupController : "TopupPackage" [reply, dashed]
54. :TopupController -> :topup.api : "TopupPackage" [reply, dashed]
55. :topup.api -> :TopupPackagesPage : "TopupPackage" [reply, dashed]
56. :TopupPackagesPage -> Quản trị viên : "xóa gói khỏi danh sách" [reply, dashed]
57. Quản trị viên -> :TopupHistoryPage : "chọn menu Top-up history, chọn bộ lọc" [call, solid]
58. :TopupHistoryPage -> :topup.api : "listTopupOrders(filter)" [call, solid]
59. :topup.api -> :TopupController : "listOrdersAsAdmin(query)" [call, solid]
60. :TopupController -> :TopupService : "listAllOrders(filter)" [call, solid]
61. :TopupService -> :TopupRepository : "listAllOrders()" [call, solid]
62. :TopupRepository -> :TopupService : "TopupOrder[]" [reply, dashed]
63. :TopupService -> :TopupService : "lọc theo người dùng, trạng thái, ngày; tính doanh thu đơn PAID" [call, solid]
64. :TopupService -> :TopupController : "{rows, summary}" [reply, dashed]
65. :TopupController -> :topup.api : "{rows, summary}" [reply, dashed]
66. :topup.api -> :TopupHistoryPage : "{rows, summary}" [reply, dashed]
67. :TopupHistoryPage -> Quản trị viên : "hiển thị lịch sử nạp và doanh thu" [reply, dashed]

Combined fragments (all of type "alt", each covering all lifelines):
- Main alt with 5 operands: operand [Thêm gói nạp] = messages 11-22; operand [Sửa gói nạp] = messages 23-34; operand [Ẩn/hiện gói nạp] = messages 35-44; operand [Xóa gói nạp] = messages 45-56; operand [Xem lịch sử nạp và doanh thu] = messages 57-67.

Show activation bars from each call a lifeline receives until it sends its reply. Do not add any other fragments, notes or lifelines.
```

---

# Module Quản trị người dùng

## Quản lý người dùng (70 message)

```text
Create ONE UML sequence diagram titled "Quản lý người dùng".

Use EXACTLY these lifelines from left to right. Do not add, remove or rename any lifeline:
1. Actor "Quản trị viên"
2. Boundary ":UsersPage"
3. Control ":admin.api"
4. Control ":AdminController"
5. Control ":AdminService"
6. Entity ":AdminRepository"
7. Boundary ":FirebaseAuth"

Use EXACTLY these 70 messages in this order. Keep every label text exactly as written (Vietnamese text and method names). Do not translate, add, remove, merge or reorder messages. Number the messages 1, 2, 3...
1. Quản trị viên -> :UsersPage : "mở trang Users" [call, solid]
2. :UsersPage -> :admin.api : "listUsers({page, limit})" [call, solid]
3. :admin.api -> :AdminController : "listUsers(query)" [call, solid]
4. :AdminController -> :AdminService : "listUsers(query)" [call, solid]
5. :AdminService -> :FirebaseAuth : "listUsers(1000)" [call, solid]
6. :FirebaseAuth -> :AdminService : "UserRecord[]" [reply, dashed]
7. :AdminService -> :AdminRepository : "getAllUserSummaries()" [call, solid]
8. :AdminRepository -> :AdminService : "Map<uid, {fullName, astrite}>" [reply, dashed]
9. :AdminService -> :AdminService : "ghép thông tin, phân trang" [call, solid]
10. :AdminService -> :AdminController : "PaginatedResult<AdminUserRow>" [reply, dashed]
11. :AdminController -> :admin.api : "PaginatedResult<AdminUserRow>" [reply, dashed]
12. :admin.api -> :UsersPage : "Paginated<AdminUser>" [reply, dashed]
13. :UsersPage -> Quản trị viên : "hiển thị danh sách người dùng" [reply, dashed]
14. Quản trị viên -> :UsersPage : "nhập email hoặc tên, nhấn Enter" [call, solid]
15. :UsersPage -> :admin.api : "listUsers({page: 1, limit, search})" [call, solid]
16. :admin.api -> :AdminController : "listUsers(query)" [call, solid]
17. :AdminController -> :AdminService : "listUsers(query)" [call, solid]
18. :AdminService -> :FirebaseAuth : "listUsers(1000)" [call, solid]
19. :FirebaseAuth -> :AdminService : "UserRecord[]" [reply, dashed]
20. :AdminService -> :AdminRepository : "getAllUserSummaries()" [call, solid]
21. :AdminRepository -> :AdminService : "Map<uid, {fullName, astrite}>" [reply, dashed]
22. :AdminService -> :AdminService : "lọc theo email/tên, phân trang" [call, solid]
23. :AdminService -> :AdminController : "PaginatedResult<AdminUserRow>" [reply, dashed]
24. :AdminController -> :admin.api : "PaginatedResult<AdminUserRow>" [reply, dashed]
25. :admin.api -> :UsersPage : "Paginated<AdminUser>" [reply, dashed]
26. :UsersPage -> Quản trị viên : "hiển thị người dùng phù hợp" [reply, dashed]
27. Quản trị viên -> :UsersPage : "nhấn Grant admin" [call, solid]
28. :UsersPage -> Quản trị viên : "hiển thị hộp xác nhận Grant admin rights to this user?" [reply, dashed]
29. Quản trị viên -> :UsersPage : "nhấn Grant" [call, solid]
30. :UsersPage -> :admin.api : "grantAdmin(uid)" [call, solid]
31. :admin.api -> :AdminController : "grantAdmin(uid)" [call, solid]
32. :AdminController -> :AdminService : "grantAdmin(actor, uid)" [call, solid]
33. :AdminService -> :FirebaseAuth : "getUser(uid)" [call, solid]
34. :FirebaseAuth -> :AdminService : "UserRecord" [reply, dashed]
35. :AdminService -> :FirebaseAuth : "setCustomUserClaims(uid, {admin: true})" [call, solid]
36. :FirebaseAuth -> :AdminService : "Success" [reply, dashed]
37. :AdminService -> :AdminController : "{uid, admin: true}" [reply, dashed]
38. :AdminController -> :admin.api : "{uid, admin: true}" [reply, dashed]
39. :admin.api -> :UsersPage : "{uid, admin: true}" [reply, dashed]
40. :UsersPage -> Quản trị viên : "thông báo Admin granted, người dùng phải đăng nhập lại" [reply, dashed]
41. Quản trị viên -> :UsersPage : "nhấn Revoke" [call, solid]
42. :UsersPage -> Quản trị viên : "hiển thị hộp xác nhận Revoke this user's admin rights?" [reply, dashed]
43. Quản trị viên -> :UsersPage : "nhấn Revoke" [call, solid]
44. :UsersPage -> :admin.api : "revokeAdmin(uid)" [call, solid]
45. :admin.api -> :AdminController : "revokeAdmin(uid)" [call, solid]
46. :AdminController -> :AdminService : "revokeAdmin(actor, uid)" [call, solid]
47. :AdminService -> :FirebaseAuth : "getUser(uid)" [call, solid]
48. :FirebaseAuth -> :AdminService : "UserRecord" [reply, dashed]
49. :AdminService -> :FirebaseAuth : "setCustomUserClaims(uid, {admin: false})" [call, solid]
50. :FirebaseAuth -> :AdminService : "Success" [reply, dashed]
51. :AdminService -> :AdminController : "{uid, admin: false}" [reply, dashed]
52. :AdminController -> :admin.api : "{uid, admin: false}" [reply, dashed]
53. :admin.api -> :UsersPage : "{uid, admin: false}" [reply, dashed]
54. :UsersPage -> Quản trị viên : "thông báo Admin revoked, có hiệu lực ngay" [reply, dashed]
55. Quản trị viên -> :UsersPage : "nhấn Disable hoặc Enable" [call, solid]
56. :UsersPage -> Quản trị viên : "hiển thị hộp xác nhận Disable/Enable this account?" [reply, dashed]
57. Quản trị viên -> :UsersPage : "nhấn Disable hoặc Enable" [call, solid]
58. :UsersPage -> :admin.api : "setUserDisabled(uid, disabled)" [call, solid]
59. :admin.api -> :AdminController : "setDisabled(uid, dto)" [call, solid]
60. :AdminController -> :AdminService : "setUserDisabled(actor, uid, disabled)" [call, solid]
61. :AdminService -> :FirebaseAuth : "getUser(uid)" [call, solid]
62. :FirebaseAuth -> :AdminService : "UserRecord" [reply, dashed]
63. :AdminService -> :FirebaseAuth : "updateUser(uid, {disabled})" [call, solid]
64. :FirebaseAuth -> :AdminService : "Success" [reply, dashed]
65. :AdminService -> :FirebaseAuth : "revokeRefreshTokens(uid)" [call, solid]
66. :FirebaseAuth -> :AdminService : "Success" [reply, dashed]
67. :AdminService -> :AdminController : "{uid, disabled}" [reply, dashed]
68. :AdminController -> :admin.api : "{uid, disabled}" [reply, dashed]
69. :admin.api -> :UsersPage : "{uid, disabled}" [reply, dashed]
70. :UsersPage -> Quản trị viên : "thông báo Account disabled/enabled" [reply, dashed]

Combined fragments (each covering all lifelines):
- Main alt with 4 operands: operand [Tìm kiếm người dùng] = messages 14-26; operand [Cấp quyền admin] = messages 27-40; operand [Thu hồi quyền admin] = messages 41-54; operand [Khóa/mở khóa người dùng] = messages 55-70.
- Nested opt INSIDE operand [Khóa/mở khóa người dùng]: operand [Khóa tài khoản] = messages 65-66.

Show activation bars from each call a lifeline receives until it sends its reply. Do not add any other fragments, notes or lifelines.
```

## Quản lý bài đăng (29 message)

```text
Create ONE UML sequence diagram titled "Quản lý bài đăng".

Use EXACTLY these lifelines from left to right. Do not add, remove or rename any lifeline:
1. Actor "Quản trị viên"
2. Boundary ":MomentsPage"
3. Control ":admin.api"
4. Control ":AdminController"
5. Control ":AdminService"
6. Entity ":MomentsRepository"
7. Entity ":AdminRepository"

Use EXACTLY these 29 messages in this order. Keep every label text exactly as written (Vietnamese text and method names). Do not translate, add, remove, merge or reorder messages. Number the messages 1, 2, 3...
1. Quản trị viên -> :MomentsPage : "mở trang Posts" [call, solid]
2. :MomentsPage -> :admin.api : "listMoments({page, limit})" [call, solid]
3. :admin.api -> :AdminController : "listMoments(query)" [call, solid]
4. :AdminController -> :AdminService : "listMoments(query)" [call, solid]
5. :AdminService -> :MomentsRepository : "listAll()" [call, solid]
6. :MomentsRepository -> :AdminService : "Moment[]" [reply, dashed]
7. :AdminService -> :AdminRepository : "getAllFullNames()" [call, solid]
8. :AdminRepository -> :AdminService : "Map<uid, fullName>" [reply, dashed]
9. :AdminService -> :AdminService : "ghép tên tác giả, phân trang" [call, solid]
10. :AdminService -> :AdminController : "PaginatedResult<AdminMomentRow>" [reply, dashed]
11. :AdminController -> :admin.api : "PaginatedResult<AdminMomentRow>" [reply, dashed]
12. :admin.api -> :MomentsPage : "Paginated<AdminMoment>" [reply, dashed]
13. :MomentsPage -> Quản trị viên : "hiển thị lưới bài đăng" [reply, dashed]
14. Quản trị viên -> :MomentsPage : "nhấn vào ảnh/video của bài đăng" [call, solid]
15. :MomentsPage -> Quản trị viên : "mở ảnh/video gốc ở tab mới" [reply, dashed]
16. Quản trị viên -> :MomentsPage : "nhấn Delete post" [call, solid]
17. :MomentsPage -> Quản trị viên : "hiển thị hộp xác nhận Delete this post?" [reply, dashed]
18. Quản trị viên -> :MomentsPage : "nhấn Delete" [call, solid]
19. :MomentsPage -> :admin.api : "deleteMoment(momentId)" [call, solid]
20. :admin.api -> :AdminController : "deleteMoment(momentId)" [call, solid]
21. :AdminController -> :AdminService : "deleteMoment(actor, momentId)" [call, solid]
22. :AdminService -> :MomentsRepository : "findById(momentId)" [call, solid]
23. :MomentsRepository -> :AdminService : "Moment" [reply, dashed]
24. :AdminService -> :MomentsRepository : "delete(momentId)" [call, solid]
25. :MomentsRepository -> :AdminService : "Success" [reply, dashed]
26. :AdminService -> :AdminController : "{momentId}" [reply, dashed]
27. :AdminController -> :admin.api : "{momentId}" [reply, dashed]
28. :admin.api -> :MomentsPage : "{momentId}" [reply, dashed]
29. :MomentsPage -> Quản trị viên : "thông báo Violating post deleted., làm mới lưới bài đăng" [reply, dashed]

Combined fragments (each covering all lifelines):
- Main alt with 2 operands: operand [Xem ảnh/video bài đăng] = messages 14-15; operand [Xóa bài đăng của người dùng] = messages 16-29.

Show activation bars from each call a lifeline receives until it sends its reply. Do not add any other fragments, notes or lifelines.
```
