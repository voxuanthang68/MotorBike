# BÁO CÁO ĐỒ ÁN TỐT NGHIỆP
## XÂY DỰNG HỆ THỐNG QUẢN LÝ CHO THUÊ XE MÔ TÔ

**Đơn vị áp dụng:** XTBike, quận Hải Châu, thành phố Đà Nẵng  
**Sinh viên:** [Họ tên] — **Mã sinh viên:** [MSSV] — **Lớp:** [Lớp]  
**Giảng viên hướng dẫn:** [Họ tên]  
**Đà Nẵng, [năm bảo vệ]**

> Bản thảo này được đối chiếu với mã nguồn hiện có trong workspace. Các mục trong ngoặc vuông và ghi chú “cần bổ sung” phải được thay bằng thông tin đã xác minh. Không coi dữ liệu seed, chức năng mới có giao diện, hay giả định nghiệp vụ là kết quả triển khai thực tế.

# CHƯƠNG 1. TỔNG QUAN ĐỀ TÀI VÀ CƠ SỞ LÝ THUYẾT

## 1.1. Lý do chọn đề tài và tổng quan tình hình nghiên cứu

### 1.1.1. Bối cảnh và bài toán thực tiễn

Đà Nẵng là thành phố du lịch, nơi khách thường cần phương tiện linh hoạt để di chuyển giữa sân bay, khu vực trung tâm, bãi biển và các điểm tham quan. Xe mô tô, xe máy đáp ứng nhu cầu đi lại cá nhân với tính cơ động cao. Đối với cửa hàng cho thuê, một lượt thuê bao gồm nhiều nghiệp vụ liên kết: quản lý xe và lịch sẵn sàng; tiếp nhận yêu cầu; xác minh thông tin khách; lập hợp đồng; thu tiền cọc/tiền thuê; bàn giao; theo dõi thời hạn; nhận lại xe; xử lý phụ phí; bảo dưỡng và hỗ trợ khách.

Khi thông tin nằm rải rác trên sổ sách, bảng tính, điện thoại và tin nhắn, nhân viên khó tra cứu trạng thái xe nhất quán. Nguy cơ đặt trùng lịch, thiếu hồ sơ giao nhận, thất lạc hình ảnh hiện trạng và sai lệch khi tổng hợp tiền có thể tăng lên. Chủ cửa hàng cũng khó theo dõi nhanh số xe đang sẵn sàng, đang thuê hoặc cần bảo dưỡng.

Đề tài xây dựng ứng dụng web quản lý cho thuê xe cho cửa hàng XTBike tại quận Hải Châu, thành phố Đà Nẵng. Hệ thống hướng tới số hóa chu trình từ tra cứu, đặt xe, hợp đồng và thanh toán đến giao nhận, kiểm tra xe trả, bảo dưỡng và hỗ trợ. Khách hàng thao tác qua giao diện công khai/portal; nhân viên dùng các màn hình nghiệp vụ phù hợp vai trò. Đây là sản phẩm phần mềm trong phạm vi đồ án; hiệu quả thực tế cần được đo sau khi triển khai và không được suy diễn chỉ từ việc hoàn thành giao diện.

### 1.1.2. Tổng quan và tình hình nghiên cứu trong và ngoài nước

Các giải pháp quản lý cho thuê phương tiện thường bao gồm danh mục tài sản, lịch thuê, hồ sơ khách hàng, hợp đồng, thanh toán và báo cáo. Nền tảng hướng khách hàng chú trọng tra cứu, lựa chọn thời gian/địa điểm và gửi yêu cầu; phần mềm nội bộ chú trọng trạng thái tài sản, điều phối đơn, bảo trì và dòng tiền. Ứng dụng web cho phép các nhóm người dùng truy cập dữ liệu tập trung qua trình duyệt, trong khi API giúp tách giao diện khỏi nghiệp vụ máy chủ.

Trong bối cảnh cửa hàng quy mô vừa và nhỏ, giải pháp cần phù hợp quy trình địa phương, dễ sử dụng và có thể mở rộng theo nhu cầu. Đề tài tập trung kết hợp cổng đặt xe với các phân hệ cửa hàng, đồng thời theo dõi lịch sử xe sau mỗi lượt thuê. Cơ sở lý thuyết sử dụng gồm phân tích yêu cầu, mô hình tác nhân/use-case, kiến trúc client–server, cơ sở dữ liệu tài liệu và kiểm soát truy cập theo vai trò (RBAC).

Do workspace không có biên bản khảo cứu các sản phẩm tương tự hoặc khảo sát học thuật, phần này mới là tổng quan khái quát. Khi nộp, cần bổ sung tài liệu/sản phẩm có thể kiểm chứng, trích dẫn theo quy định trường và nêu tiêu chí so sánh với đề tài; không ghi tên giải pháp hoặc kết quả nghiên cứu chưa được xác minh.

### 1.1.3. Vai trò, lợi ích và các đối tượng sử dụng hệ thống

Hệ thống tạo nguồn dữ liệu tập trung cho xe, khách hàng, đặt thuê, hợp đồng, giao dịch, bảo dưỡng và hỗ trợ. Các hồ sơ được liên kết bằng mã định danh để nhân viên có thể tra cứu một lượt thuê cùng thông tin liên quan. Lợi ích kỳ vọng là giảm ghi chép trùng lặp, giúp cập nhật trạng thái nhanh, lưu dấu giao nhận bằng ảnh/chỉ số/chữ ký, hỗ trợ tổng hợp khoản thu và nhắc việc bảo dưỡng. Đây là lợi ích kỳ vọng; cần đánh giá bằng số liệu vận hành sau triển khai.

- **Khách hàng:** xem xe, kiểm tra khả năng thuê, gửi yêu cầu đặt xe, theo dõi thông tin lượt thuê và gửi yêu cầu hỗ trợ.
- **Lễ tân:** tiếp nhận đơn, lập hợp đồng, ghi nhận giao và nhận xe.
- **Kỹ thuật viên:** cập nhật tình trạng, kiểm tra, bảo dưỡng và sửa chữa xe.
- **Kế toán:** theo dõi giao dịch, tiền cọc, phí thuê, phụ phí và báo cáo.
- **Nhân viên hỗ trợ:** tiếp nhận, trao đổi và cập nhật xử lý ticket.
- **Chủ cửa hàng:** theo dõi hoạt động, xe, nhân sự, doanh thu và cấu hình được giao.
- **Quản trị viên:** quản lý tài khoản, dữ liệu và quyền hệ thống.

Mã nguồn còn có vai trò `driver` trong User; vai trò này không được coi là phân hệ chính trong báo cáo nếu chưa có giao diện và quyền nghiệp vụ hoàn chỉnh.

## 1.2. Mục tiêu, đối tượng, phạm vi nghiên cứu

### 1.2.1. Mục tiêu đề tài

Mục tiêu tổng quát là phân tích, thiết kế và xây dựng ứng dụng web hỗ trợ nghiệp vụ cho thuê xe mô tô. Mục tiêu cụ thể: (1) cung cấp danh mục xe và luồng gửi yêu cầu thuê; (2) quản lý người dùng, xe, khách hàng, booking và hợp đồng; (3) ghi nhận bàn giao/thu hồi với thời điểm, công-tơ-mét, ảnh, ghi chú và chữ ký; (4) lưu khoản thanh toán và phụ phí; (5) hỗ trợ kiểm tra, bảo dưỡng, báo cáo hư hỏng và sửa chữa; (6) quản lý ticket và thông báo; (7) cung cấp dashboard/báo cáo và phân quyền vai trò.

### 1.2.2. Đối tượng nghiên cứu

Đối tượng gồm quy trình cho thuê xe mô tô; quản lý phương tiện, khách hàng, đặt xe, hợp đồng, giao nhận, thanh toán, bảo dưỡng và hỗ trợ; nhu cầu thông tin của từng nhóm người dùng; và kỹ thuật phát triển ứng dụng web với Next.js, React, Node.js, Express và MongoDB. Tài khoản/dữ liệu seed chỉ là dữ liệu minh họa, không đại diện cho khách hàng thật.

### 1.2.3. Phạm vi nghiên cứu và giới hạn đề tài

Phạm vi chức năng gồm danh mục xe, người dùng/khách hàng, đặt xe, hợp đồng, giao nhận, thanh toán, lịch bảo dưỡng, kiểm tra xe trả, hư hỏng/sửa chữa, ticket hỗ trợ, thông báo, dashboard và quyền truy cập. Người dùng chính là khách hàng, lễ tân, kỹ thuật viên, kế toán, nhân viên hỗ trợ, chủ cửa hàng và admin.

Giới hạn: hệ thống là ứng dụng web, chưa phải ứng dụng di động độc lập. Tạo QR không đồng nghĩa với đối soát tự động tiền vào tài khoản; chỉ mô tả xác nhận tự động nếu có tích hợp ngân hàng thực sự. Chữ ký canvas là dữ liệu chữ ký hình ảnh; giá trị pháp lý phụ thuộc quy trình định danh, chấp thuận, lưu trữ và quy định áp dụng. Chưa có số liệu kiểm thử hiệu năng, an toàn hoặc vận hành quy mô lớn trong workspace. Cần khảo sát cửa hàng để xác nhận chính sách thuê, cọc, hủy, hoàn tiền và phụ phí.

## 1.3. Công cụ, kiến trúc và công nghệ xây dựng hệ thống

### 1.3.1. Kiến trúc tổng thể và luồng dữ liệu hệ thống

Ứng dụng theo kiến trúc client–server. Trình duyệt chạy giao diện Next.js; frontend gọi REST API dưới `/api` bằng Axios. Express tiếp nhận yêu cầu, thực hiện middleware xác thực/phân quyền, định tuyến nghiệp vụ và gọi model Mongoose để truy vấn MongoDB. Backend trả JSON để giao diện cập nhật. Tệp tải lên được tiếp nhận qua Multer và phục vụ ở `/uploads` theo cấu hình.

**Luồng tổng quát:** Người dùng → Trình duyệt/Next.js → Axios → Express API (middleware, route, controller) → Mongoose → MongoDB → JSON response → Giao diện.  
**Hình 1.1:** Chèn sơ đồ kiến trúc; thể hiện riêng vùng lưu ảnh và dịch vụ email/QR nếu môi trường thực tế đã cấu hình.

### 1.3.2. Công nghệ Backend

Backend sử dụng Node.js và Express.js 4.18.2. Cấu trúc chia thành `routes`, `controllers`, `models`, `middleware` và `utils`. Mongoose 8.2.0 định nghĩa schema và kết nối MongoDB. `jsonwebtoken` xử lý JWT; `bcryptjs` băm/so sánh mật khẩu; `Multer` tiếp nhận tệp; `cors` cấu hình nguồn truy cập; `dotenv` nạp biến môi trường; `express-validator` hỗ trợ kiểm tra dữ liệu ở một số tuyến. Các gói `qrcode`, `nodemailer`, `uuid` có trong dependencies; cần kiểm tra cấu hình trước khi khẳng định dịch vụ QR/email đã chạy đầy đủ.

Middleware `protect` xác minh Bearer token và trạng thái tài khoản; `authorize` giới hạn một số tuyến theo vai trò. Model User băm mật khẩu trước khi lưu và loại bỏ một số trường nhạy cảm khi tuần tự hóa.

### 1.3.3. Công nghệ Frontend

Frontend dùng Next.js 16.4.0, React 19.3.0 và TypeScript. Tailwind CSS 4 tạo kiểu; Axios gọi API và gắn token; Zustand lưu trạng thái xác thực; TanStack React Query quản lý truy vấn; React Hook Form và Zod hỗ trợ biểu mẫu; Recharts hiển thị biểu đồ; `react-signature-canvas` thu chữ ký; `date-fns` xử lý ngày tháng và `lucide-react` cung cấp biểu tượng.

Các trang hiện có gồm trang chủ, đăng nhập/đăng ký, portal, dashboard, booking, hợp đồng, xe, khách hàng, lịch, thanh toán, bảo dưỡng, báo cáo, thông báo, nhân viên, hỗ trợ và các workspace kỹ thuật viên.

### 1.3.4. Hệ quản trị CSDL và môi trường triển khai

MongoDB là CSDL hướng tài liệu; Mongoose cung cấp schema và tham chiếu. Model chính gồm User, Vehicle, Booking, Contract, Payment, QrPaymentSession, Maintenance, ReturnInspection, DamageReport, RepairOrder, SparePart, Ticket, Notification và Permission. Các hồ sơ hợp đồng lưu thêm thông tin khách/xe tại thời điểm lập để giữ nội dung lịch sử.

Môi trường phát triển cần Node.js, npm, MongoDB và trình duyệt. Backend đọc `MONGODB_URI`, `PORT`, `FRONTEND_URL` cùng khóa xác thực từ biến môi trường; frontend đọc `NEXT_PUBLIC_API_URL`. Không đưa bí mật vào báo cáo. Seed script xóa một số collection trước khi tạo dữ liệu mẫu, do đó chỉ chạy trên cơ sở dữ liệu thử nghiệm.

# CHƯƠNG 2. PHÂN TÍCH VÀ THIẾT KẾ HỆ THỐNG

## 2.1. Khảo sát và lấy yêu cầu

Phân tích nghiệp vụ bắt đầu từ chu trình: khách tra cứu → gửi yêu cầu → nhân viên xác nhận → lập hợp đồng/ghi nhận thanh toán → giao xe → sử dụng và yêu cầu hỗ trợ nếu cần → nhận xe → kiểm tra/phụ phí → hoàn tất giao dịch → bảo dưỡng để xe sẵn sàng cho lượt tiếp theo. Các trạng thái và hồ sơ được đối chiếu với model, route và màn hình trong dự án.

Workspace không có biên bản phỏng vấn hoặc kết quả khảo sát định lượng. Vì vậy, mục này mô tả phân tích từ phạm vi sản phẩm và mã nguồn, không tự nhận là khảo sát thực địa. Khi hoàn thiện cần bổ sung ngày khảo sát, người tham gia, câu hỏi và kết quả thực tế. Nội dung nên xác minh với cửa hàng: cách nhận yêu cầu; giấy tờ khách; chính sách giá/cọc/hủy; biểu mẫu hợp đồng và giao nhận; quy tắc phụ phí; cách bảo dưỡng; xử lý cứu hộ; báo cáo cần xem; vai trò nhân viên và thiết bị sử dụng.

## 2.2. Đặc tả và lấy yêu cầu hệ thống

### 2.2.1. Yêu cầu chức năng

| Mã | Chức năng | Mô tả | Tác nhân |
|---|---|---|---|
| F01 | Tài khoản | Đăng ký, đăng nhập, đăng xuất, đổi/khôi phục mật khẩu, làm mới phiên | Khách, nhân viên |
| F02 | Người dùng và quyền | Tạo/sửa/khóa tài khoản, gán quyền module | Owner, admin |
| F03 | Quản lý xe | Hồ sơ, giá, ảnh, loại xe, tình trạng, trạng thái khai thác | Owner, admin, lễ tân, kỹ thuật |
| F04 | Tra cứu/đặt xe | Danh mục công khai, kiểm tra khả dụng, gửi yêu cầu thuê | Khách, lễ tân |
| F05 | Xử lý booking | Tìm kiếm, xem chi tiết, cập nhật trạng thái và ghi chú | Lễ tân, nhân viên được cấp quyền |
| F06 | Hợp đồng | Tạo/liên kết hồ sơ, điều khoản, giá và chữ ký | Lễ tân, khách |
| F07 | Giao/nhận xe | Thời gian, công-tơ-mét, ghi chú, ảnh và xác nhận | Lễ tân, kỹ thuật, khách |
| F08 | Thanh toán | Ghi nhận cọc, phí thuê, hoàn tiền, phụ phí và phương thức | Kế toán, lễ tân |
| F09 | Bảo dưỡng | Lịch, chi phí, phụ tùng, kỹ thuật viên và ảnh | Kỹ thuật |
| F10 | Kiểm tra/sửa chữa | Phiếu kiểm tra trả, báo cáo hư hỏng, lệnh sửa chữa | Kỹ thuật |
| F11 | Hỗ trợ | Tạo ticket, phân công, trao đổi và cập nhật trạng thái | Khách, support |
| F12 | Thông báo | Tạo và hiển thị thông báo gắn nghiệp vụ | Người dùng |
| F13 | Dashboard/báo cáo | Tổng hợp chỉ số và biểu đồ theo dữ liệu hiện có | Owner, kế toán, admin |
| F14 | Cấu hình | Quản lý thiết lập cửa hàng được giao diện hỗ trợ | Owner, admin |

Đối chiếu từng dòng với chức năng thực sự chạy được; nếu mới có model hoặc giao diện thì ghi rõ mức hoàn thành.

### 2.2.2. Yêu cầu phi chức năng

- **Dễ sử dụng:** tiếng Việt, nhãn và thông báo rõ ràng, bố cục phù hợp thiết bị được hỗ trợ.
- **Bảo mật:** xác thực cho API riêng tư, giới hạn quyền theo vai trò, băm mật khẩu, loại trường nhạy cảm khỏi phản hồi.
- **Toàn vẹn dữ liệu:** ràng buộc schema, kiểm tra dữ liệu và trạng thái nghiệp vụ trước khi cập nhật.
- **Bảo trì:** tách module giao diện, route/controller/model; cấu hình qua biến môi trường.
- **Mở rộng:** có thể bổ sung vai trò/nghiệp vụ nhưng phải rà soát lại schema, quyền và chuyển trạng thái.
- **Tương thích:** dùng trình duyệt hiện đại có JavaScript; phạm vi trình duyệt cần xác nhận kiểm thử.
- **Hiệu năng/sẵn sàng:** cần đo tải và giám sát trên cấu hình triển khai; chưa có cam kết định lượng nếu chưa đo.
- **Sao lưu:** cần cấu hình và thử phục hồi MongoDB cùng tệp tải lên trước khi lưu dữ liệu thật.

## 2.3. Phân tích tác nhân và mô hình phân quyền

### 2.3.1. Các tác nhân ngoài và người dùng hệ thống

| Tác nhân | Tương tác chính |
|---|---|
| Khách hàng | Tra cứu/đặt xe, xem lượt thuê, ký xác nhận và gửi hỗ trợ |
| Lễ tân | Đơn thuê, hợp đồng, giao nhận, hồ sơ khách |
| Kế toán | Giao dịch, phụ phí và báo cáo |
| Kỹ thuật viên | Tình trạng, kiểm tra, bảo dưỡng, sửa chữa |
| Nhân viên hỗ trợ | Ticket và trao đổi với khách |
| Chủ cửa hàng | Tổng quan, xe, nhân sự, doanh thu, cấu hình |
| Admin | Tài khoản và dữ liệu/quyền hệ thống |
| Dịch vụ ngoài | MongoDB; email/QR/lưu trữ nếu đã cấu hình thực tế |

### 2.3.2. Mô hình phân quyền theo vai trò (RBAC)

Backend dùng `protect` để xác thực và `authorize` để kiểm tra vai trò trên một số tuyến. Model Permission lưu role, module và cờ `view/create/update/delete`; giao diện sidebar tải quyền để ẩn/hiện module. Ẩn mục giao diện không thay thế kiểm tra quyền ở máy chủ.

| Vai trò | Quyền nghiệp vụ dự kiến |
|---|---|
| owner | Tổng quan, xe, nhân sự, doanh thu, báo cáo và cấu hình được giao |
| admin | Quản trị người dùng/dữ liệu và module theo quyền |
| receptionist | Booking, khách hàng, hợp đồng, lịch, giao nhận và khoản thu được phép |
| accountant | Thanh toán, giao dịch và báo cáo tài chính |
| technician | Xe, kiểm tra, bảo dưỡng và sửa chữa |
| support | Ticket và thông tin cần thiết để hỗ trợ |
| customer | Hồ sơ và nghiệp vụ đặt thuê/hỗ trợ của bản thân |

Đây là ma trận nghiệp vụ dự kiến. Cần rà từng route vì một số tuyến dùng role trực tiếp, một số tuyến chỉ yêu cầu đăng nhập hoặc middleware riêng. `driver` tồn tại trong enum User nhưng không nằm trong enum Permission; chưa đưa vào ma trận chính.

## 2.4. Sơ đồ Use-case tổng quan và phân hệ

Ranh giới hệ thống là “Hệ thống quản lý cho thuê xe mô tô”. Nhóm use-case chính: khách xem xe/kiểm tra khả dụng/đặt xe/xem lượt thuê/gửi hỗ trợ; lễ tân xử lý đơn/lập hợp đồng/giao nhận; kế toán ghi nhận giao dịch/xem báo cáo; kỹ thuật viên quản lý xe/bảo dưỡng/kiểm tra/sửa chữa; support xử lý ticket; owner/admin quản trị nhân sự, quyền, cấu hình và dashboard.

**Hình 2.1:** Sơ đồ Use-case tổng quan với các tác nhân trên.  
**Hình 2.2–2.5:** Tách sơ đồ khách hàng & đặt xe; vận hành & hợp đồng; kỹ thuật; quản trị & tài chính. Dùng `include` chỉ khi quan hệ bắt buộc đúng với luồng thực tế.

### 2.4.1. Danh sách Use-case phân hệ

1. Khách hàng: xem danh mục xe, kiểm tra khả dụng, tạo booking, tra cứu lượt thuê, tạo ticket.
2. Vận hành: tiếp nhận booking, cập nhật trạng thái, lập hợp đồng, ghi nhận giao/nhận, chốt phụ phí.
3. Kỹ thuật: cập nhật tình trạng xe, lập bảo dưỡng, kiểm tra sau thuê, báo cáo hư hỏng, xử lý lệnh sửa.
4. Quản trị/tài chính: quản lý user/quyền, ghi nhận payment, xem dashboard/báo cáo, cấu hình cửa hàng.

## 2.5. Sơ đồ hoạt động và tuần tự các luồng cốt lõi

**Đặt xe:** khách nhập thời gian/điều kiện → frontend gọi API kiểm tra khả dụng → backend kiểm tra khoảng thời gian và dữ liệu xe/booking → nếu không khả dụng thì báo và cho chọn lại → nếu phù hợp, khách gửi yêu cầu → backend kiểm tra lại và lưu booking → trả mã/trạng thái.

**Bàn giao:** nhân viên mở hồ sơ đủ điều kiện → ghi thời gian, số km, ghi chú, ảnh → hai bên xác nhận/ký → lưu biên bản → cập nhật booking, hợp đồng và trạng thái xe theo nghiệp vụ.

**Nhận xe:** ghi thời gian trả, số km, ảnh, ghi chú → đối chiếu với bàn giao → ghi nhận phụ phí nếu có → kỹ thuật viên kiểm tra khi cần → tạo phiếu hư hỏng/sửa chữa → cập nhật kết quả và trạng thái xe.

**Hình 2.6:** Activity diagram đặt xe, có nhánh còn/không còn xe.  
**Hình 2.7:** Sequence diagram tạo booking với lifeline Khách hàng, Next.js, Express API, MongoDB; thể hiện nhánh lỗi dữ liệu và xe không khả dụng.  
**Hình 2.8:** Sequence diagram bàn giao/thu hồi với Nhân viên, Giao diện, API Booking/Contract, MongoDB và Kỹ thuật viên (nếu kiểm tra sau thuê).

## 2.6. Thiết kế cơ sở dữ liệu

| Model/collection | Vai trò và dữ liệu tiêu biểu |
|---|---|
| User | Tài khoản, liên hệ, role, trạng thái, hồ sơ khách/nhân viên |
| Vehicle | Biển số, loại, giá, cọc, tình trạng, ảnh, số km |
| Booking | Khách, xe, thời hạn, giá, trạng thái, giao nhận, ảnh/chữ ký, phụ phí |
| Contract | Điều khoản, bản chụp thông tin khách/xe, tiền, trạng thái, chữ ký |
| Payment / QrPaymentSession | Giao dịch và phiên QR, số tiền, phương thức/trạng thái/hạn dùng |
| Maintenance | Lịch, công việc, chi phí, phụ tùng, kỹ thuật viên |
| ReturnInspection | Số km, nhiên liệu, checklist và kết quả kiểm tra xe trả |
| DamageReport / RepairOrder | Hư hỏng, đề xuất, chi phí, ảnh và tiến độ sửa |
| SparePart | Danh mục phụ tùng, giá, công và tồn kho |
| Ticket | Yêu cầu hỗ trợ, messages, assignee và trạng thái |
| Notification | Người nhận, nội dung, loại và trạng thái đã đọc |
| Permission | Vai trò, module, quyền xem/tạo/sửa/xóa |

Quan hệ logic: User có nhiều Booking; Vehicle xuất hiện trong nhiều Booking theo thời gian; Booking liên kết Contract và Payment; Vehicle có nhiều Maintenance; Booking có thể liên kết ReturnInspection, DamageReport và RepairOrder; Ticket có thể tham chiếu khách, booking, hợp đồng và xe. Mã nguồn dùng ObjectId/ref cho nhiều quan hệ; Contract lưu thêm snapshot khách/xe.  
**Hình 2.9:** Vẽ ERD logic, ghi rõ đây là khái quát quan hệ MongoDB, không khẳng định cơ chế khóa ngoại SQL.

Trạng thái tiêu biểu: Booking `pending/confirmed/active/completed/cancelled/overdue`; Vehicle `available/rented/maintenance/broken/retired`; Payment `pending/completed/failed/refunded`. Sơ đồ chuyển trạng thái cần đối chiếu với controller trước khi hoàn thiện.

## 2.7. Đặc tả cho từng Use-case

### UC01 – Tra cứu và kiểm tra khả năng thuê
**Tác nhân:** khách (có thể chưa đăng nhập). **Tiền điều kiện:** thời gian hợp lệ. **Luồng chính:** nhập khoảng thuê → gửi kiểm tra → hệ thống truy vấn xe và booking → hiển thị kết quả. **Ngoại lệ:** dữ liệu ngày sai/xe không phù hợp → thông báo và cho nhập lại. **Hậu điều kiện:** chưa tạo booking nếu chỉ tra cứu.

### UC02 – Tạo yêu cầu đặt xe
**Tác nhân:** khách/lễ tân. **Tiền điều kiện:** xe phù hợp, đủ thông tin bắt buộc. **Luồng chính:** chọn xe → nhập thông tin thuê/liên hệ → gửi → backend kiểm tra → tạo booking và mã → trả kết quả. **Ngoại lệ:** dữ liệu thiếu, ngày sai hoặc xe vừa được đặt → từ chối và thông báo. **Hậu điều kiện:** booking lưu với trạng thái khởi tạo phù hợp.

### UC03 – Xử lý booking
**Tác nhân:** lễ tân/nhân viên có quyền. **Tiền điều kiện:** đăng nhập, booking tồn tại. **Luồng chính:** tìm đơn → xem khách/xe/thời hạn → cập nhật trạng thái và ghi chú → lưu. **Ngoại lệ:** không tồn tại hoặc thiếu quyền. **Hậu điều kiện:** hồ sơ phản ánh quyết định xử lý.

### UC04 – Lập hợp đồng và ghi nhận chữ ký
**Tác nhân:** lễ tân, khách. **Tiền điều kiện:** có thông tin khách, xe, điều khoản. **Luồng chính:** tạo từ booking hoặc nhập → kiểm tra chi phí/nội dung → ký theo giao diện → lưu chữ ký, thời gian, trạng thái. **Ngoại lệ:** thiếu dữ liệu hoặc sai định dạng. **Hậu điều kiện:** hợp đồng được lưu; giá trị pháp lý của chữ ký điện tử cần đánh giá riêng.

### UC05 – Bàn giao xe
**Tác nhân:** lễ tân, khách. **Tiền điều kiện:** hồ sơ đủ điều kiện giao. **Luồng chính:** mở hồ sơ → ghi km, thời gian, ghi chú, ảnh → hai bên xác nhận → lưu biên bản và cập nhật trạng thái. **Ngoại lệ:** thiếu dữ liệu/trạng thái không hợp lệ. **Hậu điều kiện:** có hồ sơ bàn giao gắn với lượt thuê.

### UC06 – Nhận xe và kiểm tra sau thuê
**Tác nhân:** lễ tân, kỹ thuật viên, khách. **Tiền điều kiện:** lượt thuê đang hoạt động. **Luồng chính:** ghi giờ/km/ảnh → đối chiếu bàn giao → ghi phụ phí nếu có → kiểm tra kỹ thuật → lập báo cáo/lệnh sửa khi cần → cập nhật kết quả. **Ngoại lệ:** hư hỏng cần xác minh thì chuyển sang kiểm tra/báo cáo. **Hậu điều kiện:** lượt thuê và trạng thái xe được cập nhật.

### UC07 – Ghi nhận thanh toán
**Tác nhân:** kế toán/lễ tân/khách. **Tiền điều kiện:** có khoản thu/hoàn hợp lệ. **Luồng chính:** chọn booking, loại và số tiền → chọn phương thức/tạo phiên QR → xác nhận theo cơ chế tích hợp → lưu giao dịch. **Ngoại lệ:** số tiền sai, phiên hết hạn hoặc giao dịch lỗi. **Hậu điều kiện:** lưu payment; chỉ ghi “xác nhận tự động” nếu có đối soát thực tế.

### UC08 – Quản lý bảo dưỡng
**Tác nhân:** kỹ thuật viên. **Tiền điều kiện:** xe tồn tại. **Luồng chính:** chọn xe → lập phiếu, loại và lịch → nhập km/chi phí/phụ tùng → cập nhật tiến độ → hoàn thành/lên lịch tiếp. **Ngoại lệ:** dữ liệu thiếu hoặc xe không tồn tại. **Hậu điều kiện:** lịch sử bảo dưỡng cập nhật.

### UC09 – Tiếp nhận yêu cầu hỗ trợ
**Tác nhân:** khách, support. **Tiền điều kiện:** nội dung ticket hợp lệ. **Luồng chính:** khách gửi mô tả/vị trí/tệp → tạo ticket → nhân viên phân công/phản hồi → cập nhật trạng thái → thông báo kết quả. **Ngoại lệ:** thiếu nội dung hoặc tệp không hợp lệ. **Hậu điều kiện:** ticket và trao đổi được lưu.

### UC10 – Xem dashboard/báo cáo
**Tác nhân:** owner/kế toán/admin có quyền. **Tiền điều kiện:** đăng nhập và có quyền. **Luồng chính:** chọn thời gian/chỉ tiêu → gọi API tổng hợp → truy vấn dữ liệu → trả KPI/chuỗi thời gian → hiển thị biểu đồ. **Ngoại lệ:** không có dữ liệu/API lỗi. **Hậu điều kiện:** hiển thị số liệu trong phạm vi hệ thống; cần đối chiếu sổ sách khi vận hành.

# CHƯƠNG 3. XÂY DỰNG HỆ THỐNG CHO THUÊ XE MOTO

## 3.1. Công cụ, môi trường phát triển và cấu trúc mã nguồn

### 3.1.1. Công cụ, thư viện và môi trường triển khai

| Thành phần | Công nghệ khai báo trong dự án | Vai trò |
|---|---|---|
| Frontend | Next.js 16.4.0, React 19.3.0, TypeScript | Trang và logic giao diện |
| UI/state/API | Tailwind CSS 4, Zustand 5, TanStack Query 5, Axios | Tạo kiểu, trạng thái, truy vấn, HTTP |
| Form/biểu đồ | React Hook Form, Zod, Recharts | Biểu mẫu, validation, trực quan hóa |
| Backend | Node.js, Express 4.18.2 | REST API |
| Dữ liệu | MongoDB, Mongoose 8.2.0 | Lưu trữ và ODM |
| Xác thực/tệp | jsonwebtoken 9, bcryptjs 2.4.3, Multer | Token, băm mật khẩu, upload |
| Công cụ | npm, nodemon, ESLint | Cài đặt, phát triển, kiểm tra mã tĩnh |

Phiên bản Node.js, MongoDB server, hệ điều hành và dịch vụ hosting cần ghi theo môi trường chạy thực tế; package.json không xác định các thông tin này.

### 3.1.2. Tổ chức cấu trúc mã nguồn dự án

- `backend/src/server.js`: khởi tạo Express, middleware, route, xử lý lỗi và kết nối MongoDB.
- `backend/src/routes`: route theo nghiệp vụ auth, users, vehicles, bookings, contracts, payments, maintenance, technician, tickets, dashboard, notifications.
- `backend/src/controllers`: xử lý nghiệp vụ; `models`: schema MongoDB; `middleware`: auth/upload; `utils`: seed và tiện ích dữ liệu.
- `frontend/src/app`: trang theo App Router, gồm dashboard và các tuyến khách hàng/nhân viên.
- `frontend/src/components`: component dùng chung và component nghiệp vụ booking, contract, payment, support, layout.
- `frontend/src/lib`: API client/tiện ích; `frontend/src/store`: trạng thái xác thực bằng Zustand.

**Hình 3.1:** Chèn cây thư mục rút gọn, không đưa `node_modules` vào hình.

## 3.2. Kết quả xây dựng phân hệ Máy chủ (Backend)

Server nạp cấu hình, cấu hình CORS/body parser, phục vụ `/uploads`, gắn API và endpoint health `/api/health`; kết nối MongoDB trước khi mở cổng. API được chia theo miền nghiệp vụ. Model Booking lưu khách, xe, thời hạn, giá, trạng thái, thanh toán, giao nhận, ảnh, chữ ký và phụ phí. Vehicle lưu biển số, giá, trạng thái và tình trạng kỹ thuật. Payment lưu loại giao dịch, số tiền, phương thức, trạng thái và người thu. Các model khác quản lý hợp đồng, kiểm tra sau thuê, bảo dưỡng, sửa chữa, ticket, thông báo và quyền.

JWT được gửi dạng Bearer token; frontend có cơ chế thử refresh khi nhận 401. Mật khẩu được băm bằng bcryptjs. Một số tuyến có kiểm tra role trực tiếp; quyền module cũng được lưu trong Permission. Multer tiếp nhận ảnh và backend phục vụ tệp dưới `/uploads`; triển khai thực tế cần lưu trữ bền vững. QR/email chỉ nên mô tả là tích hợp hoàn chỉnh nếu cấu hình và giao dịch đã được xác minh.

**Ảnh cần chèn:** phản hồi endpoint health; một API đã chạy trên Postman; dữ liệu mẫu trong MongoDB Compass. Ẩn token, email, số điện thoại, giấy tờ và thông tin bí mật.

## 3.3. Kết quả xây dựng phân hệ Giao diện Khách hàng

Phân hệ khách gồm trang công khai, danh mục xe, đăng nhập/đăng ký, portal và component đặt xe, hợp đồng/chữ ký, QR. `RentalWizard` hỗ trợ luồng đặt xe; `VietQrPaymentBox` hiển thị phần thanh toán QR; `ContractPreviewModal` và `StandardRentalContractDocument` phục vụ xem hợp đồng; component chữ ký canvas thu chữ ký trên trình duyệt. Portal là điểm truy cập thông tin thuê và yêu cầu hỗ trợ theo tài khoản.

Mô tả này cần được giới hạn đúng với các thao tác đã kiểm thử. Hiển thị QR không tự xác nhận giao dịch nếu chưa có tích hợp đối soát.  
**Ảnh cần chèn:** trang chủ/danh mục; biểu mẫu đặt; trang trạng thái lượt thuê; hợp đồng/chữ ký; màn hình hỗ trợ. Dùng dữ liệu giả và ẩn thông tin cá nhân.

## 3.4. Kết quả xây dựng phân hệ Giao diện Cửa hàng (admin)

Khu vực quản trị có dashboard và sidebar điều hướng theo vai trò/quyền. Các trang trong mã nguồn gồm tổng quan, công việc hôm nay, lịch, xe, khách hàng, booking, hợp đồng, thanh toán, bảo dưỡng, báo cáo, thông báo, nhân viên, cài đặt và hỗ trợ. Khu vực kỹ thuật viên có workspace kiểm tra xe trả, sửa chữa, quản lý và biểu đồ.

Chủ cửa hàng có nhóm truy cập tập trung vào tổng quan, xe, nhân viên, thanh toán và báo cáo. Các vai trò khác thấy module theo vai trò và Permission trả về; backend vẫn phải kiểm soát quyền cho mọi thao tác dữ liệu.  
**Ảnh cần chèn:** dashboard; booking; giao nhận/hợp đồng; thanh toán; bảo dưỡng/kiểm tra; ticket; nhân viên/phân quyền.

# KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

Đề tài phân tích và xây dựng ứng dụng web phục vụ các nghiệp vụ chính của cửa hàng cho thuê xe mô tô: quản lý xe, khách hàng, booking, hợp đồng, giao nhận, giao dịch, kỹ thuật, hỗ trợ và báo cáo. Hệ thống tách frontend và backend, cung cấp REST API, lưu dữ liệu MongoDB và sử dụng xác thực/phân quyền theo vai trò.

Mức độ hoàn thiện cần được đánh giá bằng các luồng chạy được và minh chứng kiểm thử. Hướng phát triển gồm chuẩn hóa phân quyền giữa API/giao diện; xử lý tranh chấp khi nhiều khách đặt cùng xe; tăng cường lưu trữ ảnh, sao lưu/khôi phục và nhật ký kiểm toán; tích hợp đối soát thanh toán khi có nhà cung cấp; kiểm thử bảo mật, hiệu năng và khả năng dùng trên điện thoại; rà soát quy trình hợp đồng trước vận hành thật.

# TÀI LIỆU THAM KHẢO GỢI Ý

1. Ian Sommerville, *Software Engineering*, 10th Edition, Pearson, 2016.
2. Roger S. Pressman, Bruce R. Maxim, *Software Engineering: A Practitioner's Approach*, 9th Edition, McGraw-Hill Education, 2019.
3. Tài liệu chính thức Next.js, React, Express.js, MongoDB và Mongoose theo phiên bản dùng trong dự án (bổ sung URL/ngày truy cập theo quy định trường).
4. Tài liệu nghiệp vụ do cửa hàng cung cấp: [tên tài liệu, đơn vị, năm nếu có].

# DANH SÁCH CẦN HOÀN THIỆN TRƯỚC KHI NỘP

- Điền bìa, thông tin sinh viên, giảng viên, trường/khoa và năm bảo vệ.
- Bổ sung khảo sát thực tế có minh chứng; không đưa số liệu giả định thành kết quả khảo sát.
- Vẽ/chèn Hình 1.1, 2.1–2.9, 3.1; cập nhật mục lục tự động, danh mục hình và bảng trong Word.
- Chụp các màn hình đang chạy; kiểm tra từng use-case và cập nhật phần chưa hoàn thiện.
- Ghi phiên bản môi trường thực tế; không đưa `.env`, mật khẩu hoặc token vào tài liệu/ảnh.
- Bổ sung trích dẫn học thuật và định dạng theo hướng dẫn của khoa.
