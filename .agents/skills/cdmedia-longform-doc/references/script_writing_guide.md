# Hướng Dẫn Viết Kịch Bản Phong Cách CD Media - Why? (`@CDMediaWhy`)

## 1. Cấu trúc chuẩn 6 hồi (cho video 10–35 phút)

| Hồi | Tỷ trọng | Mục tiêu giữ chân khán giả | Câu chuyển mẫu |
|---|---|---|---|
| **1. Cold Open Hook** | 0:00–0:45 | Kéo người xem vào nghịch lý/tình huống cụ thể ngay lập tức | *"Hãy tưởng tượng..."*, *"Mấy ai biết rằng..."*, *"Tưởng chừng hai thứ không liên quan..."* |
| **2. Paradox & Core "Why?"** | 0:45–1:45 | Lật ngược nhận định phổ biến, chốt câu hỏi lớn của tập | *"Nhưng thực tế ngày nay lại cho thấy một bức tranh hoàn toàn khác..."* |
| **3. Historical Origin** | 20–25% | Giải thích nguyên nhân gốc rễ qua dòng thời gian | *"Để hiểu vì sao chuyện này xảy ra, chúng ta phải quay ngược về..."* |
| **4. Mechanism Deep-Dive** | 35–40% | Mổ xẻ cơ chế kinh tế, địa chính trị, dòng tiền, hạ tầng | *"Nếu bóc tách từng lớp vấn đề, bạn sẽ thấy ba mắt xích..."* |
| **5. Complication & Twist** | 15–20% | Đưa ra mặt trái, rủi ro, chi phí, góc nhìn phản biện | *"Nhưng mọi đồng xu đều có hai mặt..."*, *"Và đó chính là cái bẫy..."* |
| **6. Modern Relevance & Outro** | 10–15% | Liên hệ Việt Nam/tương lai + câu chốt đọng lại + câu hỏi thảo luận | *"Sau tất cả, câu hỏi lớn nhất vẫn là... Bạn nghĩ sao về điều này?"* |

## 2. Quy tắc viết câu cho TTS (`vi-VN-NamMinhNeural`)
- **Viết số theo cách đọc tự nhiên** trong `narration` (ví dụ: `"năm mươi phần trăm"` hoặc `"2,5 tỷ đô la"` — luôn nghe thử những đoạn có viết tắt tiếng Anh như `GDP`, `NATO`, `LNG`).
- **Tạo nhịp dài – ngắn xen kẽ**: Sau một câu phân tích 20–25 từ, đặt một câu chốt 4–7 từ để tạo lực (*"Không có đường, thì không có thương mại."*).
- **Tránh mở đầu nhàm chán**: KHÔNG dùng *"Chào mừng các bạn đã quay trở lại với kênh, hôm nay chúng ta sẽ cùng tìm hiểu về..."*. Hãy vào thẳng câu chuyện trước, rồi mới nêu câu hỏi chủ đề ở cuối Hook.
- **Mỗi beat chỉ 1 ý chính (8–22 giây)**: Với video 12 phút, chia thành 35–55 beat giúp hình ảnh đổi liên tục và không bao giờ gây chán.
- **Dẫn chứng rõ ràng**: Mọi con số, biểu đồ, trích dẫn đều phải đi kèm trường `source` (ví dụ: `World Bank (2025)`, `Tổng cục Thống kê`, `Dữ liệu minh họa`).

## 3. Schema chuẩn của `script.json`

```json
{
  "meta": {
    "slug": "ten_tap_phim",
    "title": "Vì Sao ...?",
    "channel": "CD MEDIA - WHY?",
    "palette": "cdmedia_editorial_dark",
    "width": 1920,
    "height": 1080,
    "fps": 30,
    "voice": "vi-VN-NamMinhNeural",
    "voiceRate": "-4%",
    "voicePitch": "-2Hz",
    "musicTrack": "assets/music/black_vortex.mp3",
    "musicStartSec": 10.0,
    "musicBedGain": 0.16,
    "musicSwellGain": 0.42,
    "defaultGapSec": 0.35,
    "chapterGapSec": 1.1
  },
  "beats": [
    {
      "id": "b01",
      "act": "cold_open_hook",
      "chapter": null,
      "narration": "Lời dẫn tiếng Việt tự nhiên...",
      "sfx": "sub_hit",
      "scene": {
        "type": "cold_open_card",
        "eyebrow": "ĐỊA CHÍNH TRỊ // HỒ SƠ",
        "headline": "CÂU HỎI LỚN?",
        "subline": "Phụ đề ngắn gọn",
        "accent": "#F2B705",
        "source": "Nguồn dẫn chứng"
      }
    }
  ]
}
```

## 4. Gợi ý ghép nhạc nền sẵn có trong repo
- **Địa chính trị / điều tra / quyền lực**: `assets/music/black_vortex.mp3` hoặc `assets/music/scott_buckley_ignis.mp3`
- **Kinh tế vĩ mô / phân tích trầm lắng**: `assets/music/classical/mozart_requiem_lacrimosa_pd.flac` (đoạn nhẹ) hoặc `assets/music/studio/dark_phonk_pulse.wav` (lọc nhẹ)
- **Lịch sử / chiến lược / kịch tính**: `assets/music/scott_buckley_legionnaire.mp3` hoặc `assets/music/clash_defiant.mp3`
