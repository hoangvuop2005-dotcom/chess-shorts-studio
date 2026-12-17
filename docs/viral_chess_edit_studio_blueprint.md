# Chess Edit Studio — Phân Tích 3 Viral Reels & Bộ Công Cụ Dựng Video 2.5D/3D Chuyên Nghiệp

> [!NOTE]
> Toàn bộ bộ công cụ mới được tổ chức độc lập trong [`studio/`](file:///home/antigravity/chess-shorts-pipeline/studio) và [`assets/`](file:///home/antigravity/chess-shorts-pipeline/assets), giữ nguyên vẹn các file pipeline V10/V11 cũ trong `src/`.

---

## Phần 1: Phân Tích Chi Tiết 3 Video Tham Chiếu Trên Facebook

Qua kiểm tra trực quan từng khung hình của cả 3 Reels, mỗi video đại diện cho một **"ngữ pháp hình ảnh + nhịp dựng" (Visual & Pacing Archetype)** khác nhau rất rõ rệt:

| Tiêu chí | Reel 1 — **Knut Ravn** (`1 ROOK Hunts 5 Pawns`) | Reel 2 — **Heeramani** (`Mate in 8`) | Reel 3 — **Beats of Chess** (`Torre vs Lasker, Moscow 1925`) |
| :--- | :--- | :--- | :--- |
| **Archetype** | **Arcade Boss-Hunt Hybrid** (2.5D + Game HUD + 3D Cutaway) | **3D Cosmic Space Sacrifice** (Full Three.js Void) | **Classical Music-Synced 2.5D Virtual Camera** |
| **Thời lượng** | ~55–58 giây (vòng lặp mượt) | ~42–46 giây | ~33–34 giây |
| **Hook mở đầu (0–2s)** | Tranh Manga trắng đen với radial speedlines: 1 Xe Trắng đối đầu 4 bóng Tốt Đen | Bàn cờ 3D tối trong vũ trụ + chữ đỏ cảnh báo + tia laser đỏ dọc từ Hậu Đen xuống Vua Trắng | Crop sát 2 hàng đầu bàn cờ Trắng (`1. d4` tia sáng cyan dọc) rồi zoom-out lộ toàn cảnh `MOSCOW 1925` |
| **Camera & Không gian** | Bàn cờ 2.5D nghiêng (`tiltX: 14–18°`) xen kẽ các góc 3D đèn rọi từ trên xuống | 100% camera 3D quỹ đạo linh hoạt, đẩy sát quân (push-in), **64 ô cờ tan rã vào nền sao** | Camera ảo 2.5D mượt (`pan`, `zoom`, `whip-pan blur`, rung chấn khi ăn quân / chiếu) |
| **Hệ thống màu (Palette)** | Đổi màu bàn cờ theo từng phase kịch tính: xám slate → xanh lục → đỏ thẫm → cyan → tối spotlight → vàng kim kết màn | Nền đen sao vũ trụ, wash màu mỗi nước lớn (ngọc lục bảo, hồng neon, tím xanh, vàng kim, cam rực) | Bảng màu chuẩn Chess.com / gỗ cổ điển / cyan tối, chỉ tô đỏ rực ô quân bị treo (`h5`) hoặc tia cam ghim quân |
| **VFX & HUD đặc trưng** | Kính vỡ toàn màn hình (`Glass Shatter`), thanh **5 mục tiêu Tốt + dấu `✕` đỏ + đồng hồ tròn**, nhát chém **Katana** vào icon HUD, biến hình thành **Thanh máu Boss Vua Đen 6 nấc**, **Vua Đen đổ gục vật lý 3D** | Tia sét đa nhánh (`Lightning Bolt`), quân bị ăn ngã đổ trên không gian, badge Chess.com (`!!`, `!`, `★`), cặp tia sét đôi vàng-cam khi chiếu hết, kết màn **tri ân danh thủ đen trắng/sepia** | Tia laser **Pin cam + Ổ khóa 🔒 (`PINNED.`)**, tia **Starburst trắng-cyan** sau nước thí Hậu `25. Bf6!!` + dấu **`?` hoạt hình**, bộ đếm **`CHECK x6` / `COMBO x12`**, mặt Vua Đen chóng mặt băng bó (`dizzy`), nút `LIKE & SUBSCRIBE` tự nhiên ở ~27s, **cờ trắng đầu hàng** (`ok. enough ;(`) |
| **Nhịp âm thanh** | Chase dồn dập (140 BPM kiểu Vivaldi Winter / string staccato) + tiếng vỡ kính, katana, tụt máu boss, đổ Vua | Sub bass nặng kiểu Phonk/Trap (134 BPM) + riser + sấm sét + tĩnh lặng trước nước `!!` | Nhạc cổ điển tự phối (*Beethoven — Für Elise*, ~132 BPM) khóa chặt từng nốt nhạc vào từng nước chiếu windmill (`26. Rxg7+`..`31. Rg5+`) |

### Nguyên tắc "Học Hỏi Ngữ Pháp — Không Đạo Nhái"
1. **Không sao chép câu chữ hay audio gốc**: Hệ thống tự sinh **24 file SFX 48kHz tổng hợp vật lý** và **3 bản nhạc tự phối từ tác phẩm Public Domain** (Beethoven *Für Elise*, Vivaldi *Winter*, Dark Sub Pulse) kèm JSON beat map (`downbeats`, `drops`).
2. **Tái sử dụng kỹ thuật dựng phim trên bất kỳ ván cờ mới nào**: Bạn chỉ cần đưa vào file PGN mới (ví dụ ván đấu giải FIDE, puzzle cờ tàn, hoặc ván cờ chớp), `analyze_game.mjs` chạy **Stockfish 19** để tự tìm điểm `brilliant` (`!!`), quân treo, đòn ghim, chuỗi `CHECK xN` và tự động ghép hiệu ứng phù hợp thay vì vẽ tay cố định.
3. **Giữ chuẩn ký hiệu đại số**: Tuyệt đối không ép chữ hoa toàn bộ nước đi (`25. Bf6!!` luôn viết đúng `Bf6`, không thành `BF6`).

---

## Phần 2: Kiến Trúc `Chess Edit Studio` Đã Xây Dựng

```mermaid
flowchart LR
  PGN["File PGN bat ky"] --> SF19["analyze_game.mjs (Stockfish 19 + Ray-Cast)"]
  MUSIC["music_studio.py (3 track + *_beats.json)"] --> MIX["mix_edit.py (LUFS -14 + Pockets + Risers)"]
  SFX["sfx_bank.py (24 WAV 48kHz)"] --> MIX
  SF19 --> SCRIPT["edit_script.json (Timeline + Keyframes 2.5D/3D)"]
  SCRIPT --> MIX
  SCRIPT --> HTML["unified_chess_edit.html (Three.js + 2.5D + Canvas 2D VFX + HUD)"]
  HTML --> PREVIEW["preview_edit.mjs (Anh 6x2 QA)"]
  HTML --> RENDER["render_edit.mjs (2 Workers -> H.264 MP4 <20MB)"]
  MIX --> RENDER
```

---

## Phần 3: Kiểm Kê Đầy Đủ Các Công Cụ, Hiệu Ứng & Tài Nguyên Đã Tạo

### 1. Bộ Engine Thị Giác & Rendering
* **Unified Stage Template**: [unified_chess_edit.html](file:///home/antigravity/chess-shorts-pipeline/studio/templates/unified_chess_edit.html) — kết hợp đồng thời 4 chế độ cảnh (`manga_intro`, `25d`, `3d`, `tribute_outro`) trong cùng 1 timeline, nạp font cục bộ (`Anton`, `Oswald`, `Inter`, `JetBrainsMono`) và SVG quân cờ sắc nét.
* **Camera Ảo 2.5D**: [camera25d.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/engine/camera25d.mjs) — hỗ trợ keyframe `zoom`, `focusFile/focusRank`, nghiêng bàn cờ `tiltX`, góc nghiêng kịch tính `dutchDeg`, tự động tính **`whipBlur`** theo vận tốc chuyển máy và rung chấn **`shakeEvents`** giảm dần theo hàm mũ.
* **Sân Khấu 3D WebGL2**: [scene3d.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/engine/scene3d.mjs) — dựng hình học Staunton 3D (kể cả Mã 3D tạc khối hoàn chỉnh), 64 ô bàn cờ độc lập hỗ trợ **10 bảng màu**, hiệu ứng **`boardDissolve`** hòa tan vào bầu trời **850 ngôi sao 3D**, nón đèn spotlight trên cao, **tia laser đe dọa 3D** (`threatBeam`) và **ngã đổ Vua vật lý** (`toppleProgress`).
* **9 Hiệu Ứng VFX Procedural Canvas 2D**: [vfx2d.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/engine/vfx2d.mjs) — gồm `drawMangaSpeedLines` (nền truyện tranh), `drawGlassShatter` (vỡ kính & mảnh văng), `drawKatanaSlash` (nhát chém thanh target), `drawLightningBolt` (tia sét phân nhánh), `drawStarburstRays` (tia bùng nổ nước thí), `drawMotionTrail` (vệt sao băng theo quân di chuyển), `drawRippleRing` (sóng xung kích), `drawPinLaser` (tia laser ghim quân) và `drawElectricAura` (hào quang điện).
* **HUD, Huy Hiệu & Biểu Cảm Truyện Tranh**: [hud_overlays.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/engine/hud_overlays.mjs) — chứa 10 bảng màu (`BOARD_THEMES`), bộ 12+ badge vector Chess.com (`!!`, `!`, `★`, `?!`, `?`, `??`, `#`, ổ khóa 🔒, dấu `?` treo quân, cờ trắng đầu hàng), **`TargetHuntHud`**, **`BossHpHud`**, **`ComboHud`** (`CHECK xN` / `COMBO xN` + `MATERIAL`), **`ComicPieceOverlay`** (`dizzy`, `sweat`, `crown`) và **`OrganicCta`**.
* **QA & Render Song Song**: [preview_edit.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/preview_edit.mjs), [render_edit.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/render_edit.mjs) và [browser_launch.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/engine/browser_launch.mjs) — tự động mở HTTP tĩnh nội bộ (tránh lỗi CORS ES module), chạy Chrome headless SwiftShader WebGL2, render ảnh lưới kiểm tra `6×2` và xuất MP4 `1080×1920 @ 30fps` dưới 20MB.

### 2. Bộ Phân Tích Chiến Thuật Stockfish 19
* **Script phân tích**: [analyze_game.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/tools/analyze_game.mjs)
* **Dữ liệu mẫu chuẩn hóa**: [torre_lasker_1925.pgn](file:///home/antigravity/chess-shorts-pipeline/studio/demos/torre_lasker_1925.pgn) (43 nước hoàn chỉnh, 85 plies) và kết quả [torre_lasker_analyzed.json](file:///home/antigravity/chess-shorts-pipeline/out/torre_lasker_analyzed.json).
* **Kết quả kiểm thử thực tế trên Torre vs Lasker 1925 (depth=14, MultiPV=3)**:
  * Tự động phát hiện đòn ghim mở màn `3. Bg5` (`PINS g5->f6->d8`).
  * Tự động gắn nhãn **`BRILLIANT`** cho `25. Bf6!!` (`SAC` + phát hiện chính xác **Hậu Trắng `wQ@h5` và Hậu Đen `bQ@b5` đang bị treo**).
  * Tự động đếm trọn chuỗi cối xay gió từ `26. Rxg7+` (`CHECKx1 / COMBOx2`) đến `31. Rg5+` (`CHECKx6 / COMBOx7`) và `32. Rxh5` (`COMBOx8`).

### 3. Âm Thanh, Nhạc Nền Tự Phối & Mixer
* **24 SFX 48kHz (`assets/sfx_studio/`)**: sinh bởi [sfx_bank.py](file:///home/antigravity/chess-shorts-pipeline/studio/audio/sfx_bank.py) — `wood_move`, `wood_capture`, `check_sting`, `glass_shatter`, `katana_slash`, `lightning_strike`, `boss_hp_tick`, `pin_lock`, `king_topple`, `sub_drop`, `whip_whoosh`, `riser_850ms` và thang âm tăng cao độ **`combo_01`..`combo_12`**.
* **3 Nhạc Nền + Beat Maps (`assets/music/studio/`)**: sinh bởi [music_studio.py](file:///home/antigravity/chess-shorts-pipeline/studio/audio/music_studio.py):
  * `fur_elise_edit.wav` (`38.0s @ 132 BPM`)
  * `vivaldi_winter_boss.wav` (`58.0s @ 140 BPM`)
  * `dark_phonk_pulse.wav` (`46.0s @ 134 BPM`)
* **Mixer tự động**: [mix_edit.py](file:///home/antigravity/chess-shorts-pipeline/studio/audio/mix_edit.py) — tự chèn riser 850ms trước nước xuất sắc/hiệu ứng, tạo hố im lặng (`pocket`), xếp tiếng quân cờ + thang `combo_01..12` theo đúng nhịp `tLand`, và master chuẩn **EBU R128 (~ -14 LUFS)**.

### 4. Skill Đóng Gói Tái Sử Dụng
* Đã lưu skill hệ thống **`chess-edit-studio`** và đồng bộ tại [`SKILL.md`](file:///home/antigravity/chess-shorts-pipeline/.agents/skills/chess-edit-studio/SKILL.md) để bất kỳ phiên làm việc nào sau này chỉ cần kích hoạt skill là nắm đủ ngữ pháp và lệnh dựng video.

---

## Phần 4: Kết Quả Kiểm Chứng 12 Tính Năng (`studio_showcase_sheet.jpg`)

Bộ sinh demo [build_demo_showcase.mjs](file:///home/antigravity/chess-shorts-pipeline/studio/tools/build_demo_showcase.mjs) đã dựng 12 phân cảnh liên hoàn (mỗi hàng 6 ô từ trái sang phải = 4 ô Archetype A → 4 ô Archetype B → 4 ô Archetype C):

![12-Capability Studio Showcase Sheet](./studio_showcase_sheet.jpg)

---

## Phần 5: Quy Trình 5 Bước Tạo Video Mới Từ Bộ Công Cụ Này

1. **Phân tích ván cờ**: `node studio/tools/analyze_game.mjs --pgn <duong_dan.pgn> --depth 14 --out out/game_analyzed.json`
2. **Chọn âm nhạc & beat**: Chọn 1 trong 3 stem trong `assets/music/studio/` và ánh xạ mốc nhịp từ `*_beats.json`.
3. **Sinh kịch bản `edit_script.json`**: Chọn Archetype A (`arcade_hunt`), B (`cosmic_3d`), C (`classical_combo`) hoặc kết hợp cả 3 qua `timeline[]`.
4. **Kiểm tra nhanh 12 khung hình & trộn tiếng**:
   ```bash
   node studio/preview_edit.mjs out/edit_script.json out/preview.jpg
   python3 studio/audio/mix_edit.py out/edit_script.json out/audio.wav
   ```
5. **Xuất video MP4 chuẩn Shorts/Reels**:
   ```bash
   node studio/render_edit.mjs out/edit_script.json out/final_short.mp4 out/audio.wav
   ```
