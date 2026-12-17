# V2 Director's FX Cut — Chess Short (13.65 MB, xem trực tiếp)

Phiên bản nâng cấp toàn diện với **cách edit mở đầu hoàn toàn mới** và **hệ thống hiệu ứng bàn cờ + chữ + âm thanh đậm chất điện ảnh**, đã qua vòng lặp kiểm chứng preview 16 khung hình và tinh chỉnh bố cục trước khi xuất bản cuối.

![Xem trực tiếp V2 Director's FX Cut (13.65 MB)](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_v2_fx.mp4)

## Bảng kiểm chứng 12 mốc cảnh chính (Final QA Contact Sheet)

![V2 Final QA Contact Sheet](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_v2_fx_qa_sheet.png)

## So sánh nâng cấp từ V1 → V2 Director's FX Cut

| Hạng mục | Bản V1 (Clone gốc) | Bản V2 Director's FX Cut |
| :--- | :--- | :--- |
| **Mở đầu (0s – 6s)** | 2 poster đơn nối tiếp nhau | **Cold-Open Glitch Hook** (`48 NƯỚC CỜ / 0 SAI LẦM`) → **Diagonal Split-Screen VS Clash** có vệt sáng chéo + huy hiệu `VS` nảy sóng xung kích → **2 nửa tách như cửa thép hé lộ bàn cờ 3D** bay lên |
| **Hiệu ứng bàn cờ** | Trượt quân + highlight ô + mũi tên | Thêm **vệt đuôi sao chổi (comet trail)** theo quân di chuyển, **sóng xung kích 2 tầng + 20–34 mảnh tia lửa vỡ (Canvas FX)** khi ăn quân/chiếu/thí quân, **huy hiệu Chess.com (`!!`, `!`, `!?`)** nảy góc ô, **Spotlight dimming** làm tối viền tập trung vào nước quyết định, **nghiêng 3D đa trục (`rotateX + rotateY`)** và **rung camera tắt dần (impact shake)** |
| **HUD & Chữ động** | Tiêu đề tĩnh màu đơn + đồng hồ | **RGB Chromatic Glitch** khi tung đòn, **thanh highlight quét ngang** dưới phụ đề, **thanh đốt thời gian (clock burn bar)** dưới tên 2 kỳ thủ, **chỉ số Stockfish trượt theo thanh Eval**, **thanh lịch sử 4 nước gần nhất (move ticker)**, **thanh tiến độ trên đỉnh** và **vòng radar đếm ngược 360°** cho màn `3 – 2 – 1` |
| **Âm thanh (48kHz `-14 LUFS`)** | Nhạc nền + tiếng cờ + boom | Bổ sung **glitch zap**, **tiếng rút kiếm kim loại (`sword shing`)** cho `27... Rd5!!` và `37. Nf6+!`, **tiếng vỡ pha lê (`shatter`)** khi thí Tượng `42. Bxf2!`, **whoosh riser** chuyển cảnh và nhịp **hi-hat 124 BPM** |
| **Dung lượng thành phẩm** | `24.34 MB` (quá 20 MB) | **`13.65 MB`** (xem trực tiếp mượt mà, vẫn giữ nguyên `1080×1920 @ 30fps`) |

## Các file nguồn V2
* Video thành phẩm: [game7_v2_fx.mp4](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_v2_fx.mp4) (`13.65 MB`)
* Kịch bản V2 tiếng Việt: [game7_v2_fx.json](file:///home/antigravity/chess-shorts-pipeline/specs/game7_v2_fx.json)
* Engine HTML5 Canvas FX: [template_v2.html](file:///home/antigravity/chess-shorts-pipeline/src/template_v2.html)
* Engine âm thanh V2: [audio_synth_v2.py](file:///home/antigravity/chess-shorts-pipeline/src/audio_synth_v2.py)
* Công cụ chụp preview nhanh 16 khung hình: [preview_v2.mjs](file:///home/antigravity/chess-shorts-pipeline/src/preview_v2.mjs)
