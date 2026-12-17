# World Chess Championship 2026 — Game 7 (V3.1 Authentic FIDE + Pure Stockfish 16 Edition)

## Xem trực tiếp Video (< 20 MB)

- **Video hoàn chỉnh (`14.26 MB`, `1080×1920 @ 30fps`, `59.0s`, AAC 48kHz Stereo `-14 LUFS`)**:
  [game7_v3_en.mp4](file:///home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_v3_en.mp4)

![V3.1 Final QA Contact Sheet](/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/a2ac221a-955b-4967-a699-925242092efc/game7_v3_en_qa_sheet.png)

---

## Minh bạch 100% về 2 phần đã sửa triệt để

### 1. Nguồn Eval & Phân loại nước đi (Đã gỡ sạch toàn bộ hardcode `!!`)
- **Sai sót ở bản V3 cũ**: [stockfish_analyze.py](file:///home/antigravity/chess-shorts-pipeline/src/stockfish_analyze.py) trước đây có mấy dòng viết cứng (`if san in ("Bxf2", "Nf6+"): cls = "brilliant"`) khiến video báo sai 3 nước `!!` và bảng Outro ghi cứng `3 !!`.
- **Cách tính mới — 100% khách quan & minh bạch**:
  - **Engine**: Chạy **Stockfish 16 cục bộ (MultiPV=3, depth=16)** trên toàn bộ 96 nước đi hợp lệ của biên bản FIDE Game 7, **0 dòng override theo tên nước đi**.
  - **Lý do không kéo trực tiếp JSON Game Review từ Chess.com**: API Game Review riêng của Chess.com (`chess.com/analysis/game/...`) yêu cầu tài khoản đăng nhập. Thay vào đó, ta dùng bộ icon 11 cấp của Chess.com để hiển thị trực quan nhưng **tính điểm hoàn toàn từ xác suất thắng (expected points) và khoảng cách MultiPV của Stockfish 16**, đồng thời đối chiếu chéo với bài tường thuật chính thức của Chess.com (*"Gukesh Presses With Black, Sindarov Holds With No Mistakes"*) và phân tích Stockfish 19 của Chessage:

| Nguồn đối chiếu | Sindarov Acc | Gukesh Acc | Brilliant (`!!`) | Great / Critical (`!`) | Mistakes (`?`) | Blunders (`??`) |
| --- | --- | --- | --- | --- | --- | --- |
| **Stockfish 16 d16 (video này, thuần 100%)** | **96.7%** | **96.9%** | **0** | **3** (`19... Nxe5`, `24... hxg3`, `42. Bxf2`) | **0** | **0** |
| **Chessage (Stockfish 19 độc lập)** | 97.6% | 98.2% | **0** | **3** (`19... Nxe5`, `24... hxg3`, `42. Bxf2`) | **0** | **0** |
| **MentoChess (Stockfish 19 d12)** | 95.6% | 95.7% | — | — | **0** | **0** |

> [!NOTE]
> Cả Stockfish 16 d16 thuần (không hardcode) lẫn Chessage Stockfish 19 đều ra **trùng khớp 100% cả 3 nước Great (`!`)** (`19... Nxe5!`, `24... hxg3!`, `42. Bxf2!` với `gap = 475 cp`), **0 Brilliant (`!!`)**, **0 Mistake**, **0 Blunder**.

---

### 2. 100% Ảnh Gốc Chính Thức từ Web Salesforce FIDE WCC 2026 (0 ảnh AI)
Toàn bộ ảnh kỳ thủ AI ở bản cũ đã bị loại bỏ hoàn toàn. Bản V3.1 chỉ dùng ảnh nhiếp ảnh gốc tải trực tiếp từ hệ thống chính thức của giải **Salesforce FIDE World Championship 2026**:

| Phân cảnh trong video | File nội bộ | Nguồn gốc chính thức (FIDE / Salesforce) |
| --- | --- | --- |
| **Split-Screen VS (Sindarov)** | `assets/salesforce_fide/sindarov-p2.jpg` (`1200×1600`) | `https://worldchampionship.fide.com/javokhir-sindarov` (Salesforce LWC org-asset) |
| **Split-Screen VS (Gukesh)** | `assets/salesforce_fide/gukesh-p2.jpg` (`1200×1600`) | `https://worldchampionship.fide.com/gukesh-d` (Salesforce LWC org-asset) |
| **Time Trouble (Sindarov)** | `assets/salesforce_fide/sindarov-p1.jpg` (`1200×1600`) | `https://worldchampionship.fide.com/javokhir-sindarov` (Salesforce LWC org-asset) |
| **Cold Open (Bàn cờ Ván 7)** | `assets/fide_official/WCM-2026-D07.jpg` (`1200×784`) | `https://www.fide.com/...game-7-gukesh-recovers-with-a-confident-draw/` (FIDE / M. Walusza) |
| **Outro Duel (Bàn cờ Ván 7 + logo Salesforce)** | `assets/fide_official/WCM-2026-D07-Sindarov-Gukesh.jpg` (`1200×764`) | `https://www.fide.com/...game-7-gukesh-recovers-with-a-confident-draw/` (FIDE / M. Walusza) |

---

## Kiểm định Kỹ thuật (QA)
- **Kích thước**: `14.26 MB` (< 20 MB, xem mượt ngay trên giao diện)
- **Độ phân giải / FPS / Thời lượng**: `1080×1920`, `30fps`, `59.00s`, `H.264`
- **Âm thanh**: `AAC 48kHz Stereo`, `-14 LUFS`, nhạc giao hưởng kịch tính *Black Vortex* (CC BY 4.0) đồng bộ nhịp lắng xuống ở đếm ngược `3-2-1` (41–44.5s) và bùng nổ kèn đồng ở chuỗi `37. Nf6+` → `42. Bxf2!`
- **Hiệu ứng 2.5D**: Bàn cờ nổi khối góc nghiêng `perspective(1100px)`, quân cờ bay parabol kèm bóng tách mặt bàn + đập xuống nén lò xo (`squash & stretch`), ống ngắm target reticle, sóng xung kích, thanh Eval Stockfish 16 chạy mượt theo từng nửa nước đi.
