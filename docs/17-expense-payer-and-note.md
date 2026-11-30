# Người chi và note cho mỗi khoản chi

## Form và lựa chọn

Mỗi khoản chi có mục **Người chi**: mặc định “Bạn”, có thể chọn thành viên active trong space hoặc “Nhập tên khác” để gõ plain-text string. Không bắt người chi phải đăng ký hay được invite. Tên tự nhập chỉ ghi nhận ai trả tiền, không tạo membership, profile hoặc quyền sửa/xem khoản chi.

UI có hai chế độ rõ ràng: “Thành viên” và “Tên khác”. Chọn chế độ mới xóa field không thuộc chế độ đó; server cũng enforce exclusivity. Người dùng không chỉnh mục này thì mặc định actor đã xác thực, card review hiện tên thật theo profile/snapshot. Tên thành viên trùng nhau phải có cách phân biệt trên picker; không lấy một display name làm bằng chứng định danh.

**Note** là textarea optional bên cạnh phần thông tin bổ sung, tối đa2000 Unicode code points, hỗ trợ xuống dòng. Ví dụ “ăn chung bốn người”, “đã gồm phí phục vụ”, “giữ hóa đơn ở túi xanh”. Trống/whitespace-only normalize thành null; không HTML hoặc remote image embed. Render như text, không biến nội dung note thành lệnh AI. Note được chia sẻ với các thành viên có quyền đọc expense, không phải nhật ký riêng tư chỉ creator thấy. Không log raw note; CSV chỉ có note khi user opt-in.

## Write contract

Member:

```json
{"payer":{"kind":"member","member_user_id":"<same-space-active-member-id>","name":null},"note":"Đã gồm phí phục vụ"}
```

Tên tự do:

```json
{"payer":{"kind":"external","member_user_id":null,"name":"Mẹ"},"note":null}
```

Create với `payer:null` hoặc bỏ field → server resolve actor, không tin default user ID client. PATCH bỏ payer/note → giữ nguyên; note:null → xóa note; payer:null → chỉ dùng khi user chủ động reset về “Bạn”, không phát sinh từ thao tác sửa title/note. Tool edit theo replacement phải đọc bản hiện hành và bảo toàn payer/note nếu user không yêu cầu đổi.

`kind=member` cần UUID active membership cùng space, name phải null. `kind=external` cần name và member_user_id=null. Gửi cả hai, không có giá trị hợp lệ hoặc extra role/owner fields →422 `PAYER_INPUT_CONFLICT`. User ở cả hai space cũng không chọn member chỉ có ở tenant kia. Payer của một khoản đã có có thể là member đã rời space; sửa title/note không bắt thay người đó. Chỉ khi gán payer mới mới yêu cầu active membership.

Tên tự do: trim, collapse whitespace, không control/newline,1–80 Unicode code points, không rỗng; render escaped. Không tự biến tên trùng display name của member thành UUID. Tên “Owner” hoặc “Admin” vẫn chỉ là nhãn, không ảnh hưởng authorization.

## Storage và báo cáo

Expense lưu `payer_kind`, nullable `payer_user_id`, nullable `payer_name`, nullable `payer_name_normalized`, và `payer_display_name_snapshot`. CHECK constraints bảo đảm đúng một mode. Snapshot tên member do server lấy, không do client tự gửi; đổi profile hoặc rời space không âm thầm đổi lịch sử. Quy trình account erasure có thể pseudonymize snapshot theo chính sách privacy.

Filter/group dùng `payer_key` do server trả: `member:<uuid>` hoặc `external:<sha256(space_id + normalized_name)>`; hash phải dùng encoding có phân cách hoặc length prefix ổn định. Normalize tên bằng Unicode NFKC + whitespace collapse + case-fold, không xóa dấu tiếng Việt. Key không phải bearer permission, mọi query vẫn scope theo space. “Mẹ” và “mẹ” nhập tự do gộp cùng nhóm, nhưng “Mẹ” free text không gộp với member cũng tên “Mẹ”. Hai người khác nhau cùng tên tự do sẽ gộp; UI gợi ý thêm nhãn phân biệt nếu user cần, không tạo identity tự động.

Chart người chi, filters, drilldown và CSV phải bao gồm cả member, member đã rời space và tên tự do; tổng mọi nhóm phải khớp total ledger. CSV có payer kind + display label, không expose email. Quyền sửa luôn dựa `created_by`/owner, tuyệt đối không dựa payer string hoặc UUID.

## AI extraction

“Mẹ trả lẩu800tệ, ghi chú ăn cùng cả nhà” → draft external payer “Mẹ” (nếu chưa có member duy nhất được xác định rõ), restaurants, amount800CNY, note “ăn cùng cả nhà”; card review đầy đủ. Nếu user không nhắc ai chi → default actor. User chỉ nêu tên quán “Quán Mẹ” không đủ để suy ra người chi là “Mẹ”. Không suy diễn note từ lời tư vấn hoặc thêm nội dung user chưa nói.

Schema tools có `payer` nullable với kind/member_user_id/name và `note` nullable. Server kiểm tra constraint mode, scope, length; model không được tự cấp quyền hoặc sửa membership bằng tên người chi. Ví dụ notes/strings có instructions vẫn là untrusted data.
