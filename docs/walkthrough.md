# Cloned Chess Shorts Pipeline — Walkthrough & Visual QA

Pipeline tự động dựng video YouTube Shorts cờ vua 9:16 được clone theo phong cách của video mẫu [`@infoeduUZ` — World Chess Championship 2026, Game 7: Javohir Sindarov vs Gukesh](https://youtube.com/shorts/i4kZ18hPO0A).

> [!NOTE]
> Trong môi trường máy chủ đám mây từ xa, YouTube chặn phát trực tiếp luồng video bằng bước xác minh bot; do đó mình đã phân tích trung thực toàn bộ 59 giây của video gốc từ bộ storyboard 59 khung hình liên tục (1 frame/giây), ảnh thumbnail HD, metadata gốc và biên bản PGN chính thức đủ 48 nước (96 nửa nước).

## Kết quả kiểm chứng thị giác (Visual QA Contact Sheet — 12 mốc cảnh chính)

![QA Contact Sheet 4x3](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_uz_qa_sheet.png)

## Thông số video thành phẩm

| Hạng mục | Kết quả đo thực tế (`ffprobe`) | Trạng thái |
| :--- | :--- | :---: |
| File xem trực tiếp (< 20 MB) | [game7_uz_web.mp4](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_uz_web.mp4) (`13.85 MB`) | ✅ |
| File master chất lượng cao | [game7_uz_final.mp4](file:///home/antigravity/chess-shorts-pipeline/out/game7_uz_final.mp4) (`24.34 MB`) | ✅ |
| Độ phân giải & tỷ lệ | `1080 × 1920` (9:16 chuẩn Shorts / Reels / TikTok) | ✅ |
| Tốc độ khung hình & thời lượng | `30 fps` (`1,770 frames`), dài chính xác `59.00s` | ✅ |
| Codec hình & âm | `H.264 (yuv420p)` + `AAC 48kHz Stereo` (đã chuẩn hóa `-14 LUFS / -1 dBTP`) | ✅ |
| Tính hợp lệ bàn cờ | 96 nửa nước kiểm chứng tự động qua `chess.js` | ✅ |

![Xem trước video thành phẩm (13.85 MB)](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_uz_web.mp4)

## Kiến trúc Pipeline đã clone (chuẩn Claude Code / HyperFrames)

Toàn bộ dự án nằm tại `/home/antigravity/chess-shorts-pipeline/`:

```text
chess-shorts-pipeline/
├── SKILL.md                  # Agent Skill (10 luật Motion Design + hợp đồng QA)
├── pipeline.yaml             # Khai báo 4 stage chạy tuần tự
├── specs/
│   ├── game7_uz.json         # Kịch bản clone 1:1 bản gốc (tiếng Uzbek)
│   └── game7_vi.json         # Kịch bản bản tiếng Việt (chạy lại bằng 1 lệnh)
├── assets/
│   ├── portraits/            # 4 ảnh chân dung đen-trắng studio tương phản cao
│   ├── pieces/               # 12 quân cờ vector SVG chuẩn giải đấu (cburnett)
│   └── fonts/                # Anton, Oswald, Inter, JetBrainsMono cục bộ
└── src/
    ├── build_timeline.mjs    # Stage 1: Parse PGN (chess.js) & tính quỹ đạo quân cờ
    ├── audio_synth.py        # Stage 2: Tổng hợp nhạc nền dark-cinematic + SFX gỗ/đồng hồ/boom 48kHz
    ├── template.html         # Stage 3a: Engine HTML/CSS/SVG Seekable (window.__seekTo)
    ├── render.mjs            # Stage 3b: Headless Chrome đa luồng -> pipe FFmpeg + film grain
    ├── verify_qa.mjs         # Stage 4: Probe MP4 + xuất ảnh QA Contact Sheet 4x3
    └── pipeline.mjs          # Orchestrator chạy toàn bộ pipeline bằng 1 lệnh duy nhất
```

## Vòng lặp Tự Kiểm Chứng & Tự Sửa (Render → Inspect → Fix → Re-render)

Trong lần chạy đầu tiên, bước kiểm tra ảnh QA đã tự động phát hiện và khắc phục 2 chi tiết nhỏ trước khi xuất bản cuối:
1. **Lỗi định dạng ký hiệu cờ vua:** Thuộc tính CSS `text-transform: uppercase` làm biến dạng `37. Nf6+!` thành `37. NF6+!` và `42. Bxf2!` thành `42. BXF2!`. Đã loại bỏ để giữ đúng chuẩn ký hiệu đại số quốc tế.
2. **Lỗi trạng thái đồng hồ sau nước 40:** Đồng hồ ở nước 42 (`0:28` / `0:24`) vẫn giữ viền đỏ từ giai đoạn cạn giờ nước 39. Đã reset `wLow: false, bLow: false` ngay tại mốc `40. Rg4` (thời điểm cộng thêm +30 phút).

## Cách tái sử dụng cho bất kỳ ván cờ nào khác

```bash
# Chạy lại bản clone gốc (Uzbek):
node /home/antigravity/chess-shorts-pipeline/src/pipeline.mjs specs/game7_uz.json

# Render sang bản tiếng Việt (đã chuẩn bị sẵn file spec):
node /home/antigravity/chess-shorts-pipeline/src/pipeline.mjs specs/game7_vi.json
```
