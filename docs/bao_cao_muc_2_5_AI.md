# 2.5. Thiết kế dịch vụ AI xác minh ảnh nhiệm vụ

## 2.5.1. Bài toán và yêu cầu

Nhiệm vụ chụp ảnh hằng ngày (quest AI) yêu cầu người dùng đăng một bức ảnh có chứa đối tượng theo chủ đề, ví dụ "Chụp một chiếc ô". Dịch vụ AI trả lời câu hỏi: **bức ảnh vừa đăng có chứa đối tượng nhiệm vụ yêu cầu hay không**. Nội dung câu nhiệm vụ do nhóm viết sẵn; máy chủ chọn chủ đề theo ngày và tránh lặp lại 3 ngày gần nhất.

- Đầu vào: đường dẫn ảnh vừa đăng và danh sách lớp đối tượng được chấp nhận của nhiệm vụ.
- Đầu ra: khớp hoặc không khớp, kèm điểm tin cậy, ngưỡng, lớp đã khớp và điểm từng lớp.

Yêu cầu thiết kế:
- **Ưu tiên giảm từ chối nhầm.** Từ chối nhầm ảnh đúng làm người dùng mất động lực, còn chấp nhận nhầm chỉ khiến họ nhận thêm 30 Astrite (chưa bằng 1/10 giá khung ảnh rẻ nhất).
- **Nhanh và chạy trên CPU.** Xác minh diễn ra ngay khi đăng bài, mỗi lần gọi phải xong trong 3 giây.
- **Chịu lỗi.** Dịch vụ AI gặp sự cố thì bài vẫn được đăng, chỉ bỏ qua bước xác minh.
- **Chi phí bằng 0.** Huấn luyện trên Google Colab, triển khai trên Google Cloud Run (free tier), lưu mô hình trên Hugging Face.

## 2.5.2. Kiến trúc dịch vụ AI

Dịch vụ AI là một microservice độc lập (Hình 2.25). Ứng dụng không gọi trực tiếp dịch vụ AI: máy chủ NestJS gửi yêu cầu xác minh bằng khoá API bí mật và tự quyết định việc hoàn thành nhiệm vụ, cộng thưởng.

*Hình 2.25. Kiến trúc dịch vụ AI xác minh ảnh*

- **Máy chủ NestJS**: chọn nhiệm vụ trong ngày, gửi ảnh đi xác minh khi người dùng đăng bài, cộng thưởng và ghi nhật ký `aiVerifications`.
- **Cloudinary**: lưu ảnh gốc; máy chủ gửi đường dẫn ảnh đã thu nhỏ, cạnh dài tối đa 640 điểm ảnh, giữ nguyên tỉ lệ.
- **Dịch vụ AI (FastAPI trên Cloud Run, 1 vCPU, 512 MB)**: nạp hai mô hình ONNX, gồm mô hình chính phát hiện 9 lớp đồ vật và mô hình phụ đếm người.
- **Hugging Face Model repo**: mỗi phiên bản mô hình gồm `model.onnx`, `thresholds.json` (ngưỡng từng lớp) và `model_meta.json`. Dịch vụ tải ba tệp này khi khởi động, nên đổi hoặc quay lui phiên bản không cần sửa mã nguồn.

| Điểm cuối | Đầu vào | Đầu ra |
|---|---|---|
| `POST /verify` (khoá API) | `imageUrl`, `targetClasses` | `matched`, `matchedClass`, `score`, `threshold`, `scores`, `modelVersion`, `latencyMs` |
| `GET /health` (công khai) | – | Trạng thái, phiên bản các mô hình đã nạp |

*Bảng 2.24. Các điểm cuối của dịch vụ AI*

**Chịu lỗi:** dịch vụ AI lỗi, trả mã khác 200 hoặc quá 3 giây thì máy chủ ghi kết quả `SKIPPED` và vẫn tạo bài đăng bình thường.

## 2.5.3. Dữ liệu

### a. Lớp đối tượng và nhiệm vụ

Mô hình chính học **9 lớp, mỗi lớp gán nhãn riêng**: cup, bottle, book, chair, laptop, keyboard, umbrella, bicycle, motorcycle. Khi chấm điểm, các lớp dễ nhầm với nhau được **gộp thành một nhiệm vụ**. Lớp book vẫn được mô hình học nhưng không dùng để ra đề, do kết quả kém (mục 2.5.7). Cùng với nhiệm vụ đếm người, hệ thống có 6 nhiệm vụ (Bảng 2.25).

| Nhiệm vụ | Lớp được chấp nhận | Mô hình chấm |
|---|---|---|
| Xe đạp hoặc xe máy | bicycle, motorcycle | Mô hình chính |
| Máy tính xách tay hoặc bàn phím | laptop, keyboard | Mô hình chính |
| Chiếc ô | umbrella | Mô hình chính |
| Cái ghế | chair | Mô hình chính |
| Cốc hoặc chai | cup, bottle | Mô hình chính |
| Chụp cùng bạn bè | từ 2 người trở lên | Mô hình phụ đếm người |

*Bảng 2.25. Các nhiệm vụ AI và lớp được chấp nhận*

### b. Nguồn dữ liệu và xử lý lệch miền

Dữ liệu huấn luyện kết hợp bốn nguồn (Hình 2.26):
- COCO 2017: tối đa 2.000 ảnh mỗi lớp và khoảng 1.500 ảnh nền.
- Các bộ dữ liệu có khung bao trên Kaggle.
- Ảnh Internet bối cảnh Việt Nam, gán nhãn bán tự động (YOLO11x vẽ trước, nhóm soát lại).
- Ảnh tự chụp bằng điện thoại tại Việt Nam: 1.840 ảnh huấn luyện và 718 ảnh kiểm thử.

*Hình 2.26. Quy trình dữ liệu, huấn luyện và triển khai mô hình*

Ảnh COCO chủ yếu là ảnh ngang chụp bằng máy ảnh ở bối cảnh phương Tây, khác xa ảnh dọc chụp bằng điện thoại trên Snapget (**lệch miền dữ liệu**). Ba biện pháp được áp dụng:
- Định nghĩa lớp theo bối cảnh Việt Nam (ghế nhựa, ly trà sữa, xe số, xe tay ga…).
- Cắt khoảng 20% ảnh ngang thành ảnh dọc 3:4.
- Lặp ảnh tự chụp 3 lần khi huấn luyện để cân bằng với ảnh COCO.

### c. Chia tập và chống rò rỉ

Tập kiểm thử ảnh thật chỉ gồm ảnh tự chụp và không dùng khi huấn luyện. Tập này được chia 40% làm **real-calib** (chọn ngưỡng) và 60% làm **real-test** (báo cáo kết quả, 431 ảnh).

Chống rò rỉ dữ liệu:
- Mỗi vật thể hoặc địa điểm chỉ thuộc một tập.
- Ảnh gần trùng giữa tập huấn luyện và kiểm thử bị loại bằng mã băm cảm nhận dHash.

Tập dữ liệu có thêm **ảnh âm khó** (vật dễ nhầm, ảnh chụp màn hình) với nhãn rỗng để mô hình học cách từ chối.

## 2.5.4. Mô hình và huấn luyện

Mô hình chính là **YOLO11s** (Ultralytics), mô hình phát hiện vật thể một giai đoạn. Chỉ với một lần lan truyền, mô hình dự đoán khung bao và điểm của từng lớp tại 8.400 vị trí (anchor) trên ảnh 640×640. Điểm mỗi lớp là sigmoid độc lập, nên nhiều vật thể cùng xuất hiện không triệt tiêu điểm của nhau.

Mô hình được khởi tạo từ YOLO11s đã huấn luyện trên COCO. Đầu phân loại 80 lớp được **cắt còn 9 hàng** tương ứng 9 lớp cần học, nên trước khi tinh chỉnh mô hình đã cho kết quả đúng bằng YOLO11s gốc trên 9 lớp này. Mô hình phụ đếm người dùng **YOLO11n gốc, không huấn luyện lại**, chỉ giữ lớp "person".

Cấu hình huấn luyện trên Google Colab (GPU T4):
- Ảnh 640×640, tối đa 40 epoch, dừng sớm sau 12 epoch không cải thiện.
- AdamW, tốc độ học 0,0005, khởi động 1 epoch.
- Tăng cường dữ liệu: mosaic (tắt 8 epoch cuối), biến đổi màu HSV, co giãn, lật ngang.
- Lưu checkpoint lên Google Drive để tiếp tục khi bị ngắt.

Tốc độ học nhỏ là bài học từ một lần huấn luyện thất bại: tốc độ học mặc định 0,01 phá huỷ trọng số học từ COCO, làm mAP50 giảm từ 0,44 xuống 0,06 chỉ sau 3 epoch.

## 2.5.5. Quyết định khớp nhiệm vụ

**Điểm cấp ảnh.** Điểm của lớp c là điểm lớn nhất trên mọi anchor:

s_c = max_a p(c | a)

Nhờ vậy, vật thể nhỏ ở góc ảnh vẫn cho điểm cao nếu được phát hiện. Với mô hình đếm người, điểm ảnh là độ tin cậy của **người thứ hai** sau khi loại khung trùng (NMS), nên chỉ ảnh có từ hai người trở lên mới đạt.

**Ngưỡng từng lớp.** Ngưỡng t_c được chọn trên real-calib: **ngưỡng nhỏ nhất sao cho precision ≥ 0,80**, tức tối đa recall mà vẫn giữ độ chính xác chấp nhận được. Ngưỡng là một phần của phiên bản mô hình (`thresholds.json`), không ghi cứng ở máy chủ.

**Nhiệm vụ gộp nhóm.** Với nhóm lớp G, ảnh được chấp nhận nếu bất kỳ lớp nào vượt ngưỡng riêng của nó:

matched = max_{c ∈ G} (s_c / t_c) ≥ 1

Lớp có tỉ số lớn nhất được ghi là lớp đã khớp. Cách gộp giúp nhầm lẫn giữa hai lớp trong cùng nhóm (ví dụ laptop và bàn phím) không làm nhiệm vụ thất bại.

## 2.5.6. Quy trình xác minh và triển khai

Người dùng đăng bài như bình thường, không có màn hình nộp ảnh riêng (Hình 2.27). Nếu hôm nay có nhiệm vụ AI mà người dùng chưa hoàn thành, máy chủ gửi ảnh cho dịch vụ AI. Dịch vụ thêm viền ảnh thành 640×640, chạy mô hình rồi so điểm với ngưỡng.
- Ảnh khớp: nhiệm vụ hoàn thành, người dùng được cộng 30 Astrite (mỗi ngày một lần).
- Ảnh không khớp: bài vẫn được đăng, người dùng có thể thử lại bằng bài khác.

Mọi lần xác minh được ghi vào `aiVerifications` để quản trị viên theo dõi chất lượng mô hình trong thực tế.

*Hình 2.27. Biểu đồ tuần tự xác minh ảnh nhiệm vụ AI*

Mô hình được xuất sang ONNX ở độ chính xác fp32. Kết quả ONNX khớp hoàn toàn với PyTorch (sai lệch 0,00000).

| Mô hình | Dung lượng | Độ trễ CPU (p50) |
|---|---|---|
| Mô hình chính y2 (YOLO11s, 9 lớp) | 38 MB | 124 ms |
| Mô hình phụ đếm người (YOLO11n) | 10,7 MB | 112 ms |

*Bảng 2.26. Kích thước và độ trễ suy luận*

Trên Cloud Run, một lần xác minh mất khoảng 2 giây (chủ yếu là thời gian tải ảnh), nằm trong giới hạn 3 giây.

## 2.5.7. Thực nghiệm và đánh giá

### a. Chỉ số đánh giá

Mô hình được đánh giá ở hai cấp:
- **Cấp ảnh** (đúng với quyết định của sản phẩm): AP; precision, recall, F1 tại ngưỡng; tỉ lệ từ chối nhầm (1 − recall).
- **Cấp khung bao**: mAP50 và mAP50-95.

Mọi mô hình được đánh giá trên cùng tập real-test, với ngưỡng chọn trên real-calib.

### b. Kết quả mô hình y2

| Lớp | Ảnh test | Ngưỡng | AP ảnh | F1 | P | R | Từ chối nhầm | AP50 box |
|---|---|---|---|---|---|---|---|---|
| cup | 81 | 0,171 | 0,799 | 0,707 | 0,699 | 0,716 | 28% | 0,533 |
| bottle | 32 | 0,739 | 0,800 | 0,746 | 0,815 | 0,688 | 31% | 0,531 |
| book | 51 | 0,484 | 0,776 | 0,699 | 0,906 | 0,569 | 43% | 0,430 |
| chair | 40 | 0,660 | 0,804 | 0,740 | 0,818 | 0,675 | 32% | 0,640 |
| laptop | 33 | 0,185 | 0,888 | 0,818 | 0,818 | 0,818 | 18% | 0,867 |
| keyboard | 45 | 0,102 | 0,986 | 0,917 | 0,863 | 0,978 | 2% | 0,740 |
| umbrella | 24 | 0,107 | 0,853 | 0,764 | 0,677 | 0,875 | 12% | 0,531 |
| bicycle | 34 | 0,088 | 0,928 | 0,811 | 0,750 | 0,882 | 12% | 0,777 |
| motorcycle | 56 | 0,463 | 0,928 | 0,855 | 0,870 | 0,839 | 16% | 0,720 |

*Bảng 2.27. Kết quả từng lớp của mô hình y2 trên real-test (431 ảnh)*

Trên toàn bộ tập real-test, y2 đạt **mAP cấp ảnh 0,863 và macro-F1 0,784**; mAP50 khung bao 0,641.

### c. So sánh với các phiên bản

**Phiên bản đầu v0.** v0 giải bài toán theo hướng **phân loại ảnh đa nhãn**. Mô hình dùng MobileNetV3-Small, một mạng tích chập gọn nhẹ huấn luyện trước trên ImageNet. Phần trích xuất đặc trưng được giữ nguyên, chỉ huấn luyện lớp phân loại 12 đầu ra sigmoid trên ảnh COCO, rồi lượng tử hoá int8 còn khoảng 3,9 MB. v0 chỉ đạt mAP 0,647 trên tập COCO, recall từng lớp 15–60%, và thường từ chối ảnh đúng khi chạy thực tế. Có ba nguyên nhân:
- **Sai hình thức bài toán.** Nhãn cấp ảnh bật "có cốc" ngay cả khi chiếc cốc chỉ chiếm vài điểm ảnh, nên mô hình phân loại không nhận ra vật nhỏ, lệch tâm. Phiên bản mới chuyển sang **phát hiện vật thể**.
- **Không thích nghi với ảnh thật.** Mô hình gần như không được tinh chỉnh, ngưỡng chỉ chọn trên ảnh COCO. Phiên bản mới tinh chỉnh toàn mạng và dùng ảnh tự chụp tại Việt Nam để huấn luyện, chọn ngưỡng.
- **Ảnh bị cắt mất vật thể.** Ảnh dọc bị cắt vuông 224×224 trước khi xác minh. Phiên bản mới giữ nguyên tỉ lệ ảnh, kích thước 640.

Ngoài ra, lượng tử hoá int8 làm điểm của MobileNetV3 lệch tới 0,50, nên các phiên bản sau giữ fp32.

| Phiên bản | Mô hình | Số lớp | mAP ảnh | Macro-F1 |
|---|---|---|---|---|
| v0 | MobileNetV3-Small, phân loại | 12 | 0,647 (tập COCO) | – |
| Mốc so sánh | YOLO11s gốc, không tinh chỉnh | 12 | 0,835 | 0,724 |
| y1 | YOLO11s tinh chỉnh | 12 | 0,855 | 0,767 |
| **y2** | **YOLO11s tinh chỉnh** | **9** | **0,863** | **0,784** |

*Bảng 2.28. So sánh các phiên bản mô hình (real-test, trừ v0 đo trên tập COCO)*

Riêng việc chuyển sang phát hiện vật thể, dù chưa tinh chỉnh, đã vượt xa v0. Tinh chỉnh với ảnh Việt Nam tiếp tục cải thiện kết quả trên ảnh thật. Số liệu v0, mốc so sánh và y1 tính trên 12 lớp, còn y2 trên 9 lớp, nên phép so sánh mang tính tham khảo.

### d. Nhận xét

- **Nhầm lẫn chủ yếu nằm trong cùng nhóm.** Laptop bị nhận thành bàn phím 29%, chai thành cốc 12%. Cả hai cặp thuộc cùng một nhiệm vụ nên không làm người dùng bị từ chối, đây là căn cứ cho việc gộp nhóm.
- **Loại nhiệm vụ "quyển sách".** Book là lớp yếu nhất: tỉ lệ từ chối nhầm 43%, AP50 khung bao chỉ 0,43, vì sách thường xếp chồng hoặc chỉ lộ gáy, rất khó khoanh vùng. Với gần một nửa số ảnh đúng bị từ chối, nhóm quyết định **không dùng book để ra đề**. Mô hình vẫn giữ lớp book để không phải huấn luyện lại.
- **Một số lớp có ngưỡng cao** (bottle 0,739, chair 0,660) để giữ precision ≥ 0,80, kéo theo tỉ lệ từ chối nhầm khoảng 30%.

## 2.5.8. Hạn chế và hướng phát triển

Hạn chế:
- Tập ảnh thật còn nhỏ (24–81 ảnh mỗi lớp trên real-test), nên ngưỡng của một số lớp chưa ổn định.
- Chưa chặn hoàn toàn việc chụp lại màn hình hoặc ảnh in. Rủi ro được giảm nhờ phần thưởng nhỏ và việc ứng dụng chỉ cho đăng ảnh chụp trực tiếp từ camera.
- Nhiệm vụ chụp cùng bạn bè chỉ đếm người: ảnh chụp một mình nơi đông người vẫn được chấp nhận. Mô hình không nhận dạng khuôn mặt và không lưu dữ liệu sinh trắc.

Hướng phát triển:
- Bổ sung ảnh thật cho các lớp yếu để đưa book trở lại vòng quay nhiệm vụ.
- Học chủ động từ nhật ký `aiVerifications`: gán nhãn các ảnh có điểm sát ngưỡng rồi bổ sung vào tập huấn luyện.
- Thêm nhiệm vụ kết hợp người và vật (ví dụ chụp bạn đang cầm ô) bằng hai mô hình hiện có, không cần huấn luyện lại.
