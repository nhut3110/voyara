# Categories và icon catalog

Version 0.1.0: **44 categories**, dùng Lucide, label tiếng Việt/Anh và stable slug. Icon names đã kiểm tra tồn tại trên repository chính thức; dùng tên trong JSON để map sang named import của lucide-react khi code. Không tải SVG tùy ý do user/model cung cấp.

| Group | Slug | Category | Lucide icon |
|---|---|---|---|
| food | `restaurants` | Nhà hàng / quán ăn | `utensils` |
| food | `street-food` | Ăn vặt / đường phố | `sandwich` |
| food | `cafes` | Cà phê / trà | `coffee` |
| food | `drinks` | Đồ uống | `cup-soda` |
| food | `nightlife` | Bar / giải trí đêm | `beer` |
| food | `groceries` | Siêu thị / thực phẩm | `shopping-basket` |
| stay | `hotels` | Khách sạn | `hotel` |
| stay | `hostels` | Hostel / homestay | `bed-double` |
| stay | `rentals` | Căn hộ / thuê chỗ ở | `house` |
| transport | `flights` | Máy bay | `plane` |
| transport | `trains` | Tàu hỏa / cao tốc | `train-front` |
| transport | `metro` | Metro / tàu điện | `tram-front` |
| transport | `buses` | Xe buýt / xe khách | `bus-front` |
| transport | `taxis` | Taxi / xe công nghệ | `car-taxi-front` |
| transport | `vehicle-rental` | Thuê xe | `car-front` |
| transport | `bikes` | Xe đạp / xe máy | `bike` |
| transport | `fuel` | Nhiên liệu / sạc xe | `fuel` |
| transport | `parking-tolls` | Đỗ xe / cầu đường | `car-front` |
| transport | `boats` | Tàu thuyền / phà | `sailboat` |
| transport | `cable-cars` | Cáp treo | `cable-car` |
| activities | `attractions` | Vé tham quan | `ticket` |
| activities | `museums` | Bảo tàng / di tích | `landmark` |
| activities | `theme-parks` | Công viên / trò chơi | `ferris-wheel` |
| activities | `tours` | Tour / hướng dẫn viên | `map` |
| activities | `outdoors` | Thiên nhiên / dã ngoại | `mountain` |
| activities | `shows` | Biểu diễn / sự kiện | `drama` |
| activities | `wellness` | Spa / thư giãn | `sparkles` |
| shopping | `shopping` | Mua sắm | `shopping-bag` |
| shopping | `souvenirs` | Quà lưu niệm | `gift` |
| shopping | `clothing` | Quần áo / phụ kiện | `shirt` |
| shopping | `equipment` | Đồ dùng du lịch | `luggage` |
| connectivity | `sim-data` | SIM / eSIM / data | `smartphone` |
| connectivity | `internet` | Wi-Fi / internet | `wifi` |
| health | `healthcare` | Y tế / khám bệnh | `heart-pulse` |
| health | `pharmacy` | Thuốc / hiệu thuốc | `pill` |
| health | `insurance` | Bảo hiểm du lịch | `shield-check` |
| admin | `visa-documents` | Visa / giấy tờ | `stamp` |
| admin | `bank-fees` | Phí ngân hàng / đổi tiền | `banknote` |
| admin | `tips` | Tiền tip | `hand-coins` |
| daily | `laundry` | Giặt ủi | `washing-machine` |
| daily | `personal-care` | Đồ cá nhân | `soap-dispenser-droplet` |
| daily | `kids-pets` | Trẻ nhỏ / thú cưng | `baby` |
| activities | `photography` | Chụp ảnh / kỷ niệm | `camera` |
| other | `other` | Khác | `circle-ellipsis` |

Danh sách đầy đủ gồm aliases và color token ở [categories.json](contracts/categories.json). Bản đầu cho chọn category mặc định, tìm theo tên/alias và nhóm; chưa có custom category. Slug không đổi khi dịch label hoặc đổi icon. Icon picker/model chỉ được chọn trong allowlist này.

Ưu tiên sáu mục dùng nhiều: restaurants, cafes, taxis, metro, hotels, attractions; sắp theo gần đây của user trong space khi có dữ liệu, không thay sort order canonical. Other là fallback có review, không gán mọi câu không hiểu thành Other rồi tự lưu. Alias “vé”, “tiền” quá rộng không được đưa vào một category cụ thể. Category màu là token hỗ trợ, phải có icon+label và contrast kiểm chứng.

Lucide dùng ISC; icon kế thừa Feather có phần MIT tương ứng. Giữ các thông báo license khi cài/distribute dependency; xem [license chính thức](https://lucide.dev/license). JSON là mapping của Voyara, không copy toàn bộ SVG vào tài liệu.
