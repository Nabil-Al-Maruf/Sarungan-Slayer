# ⚔️ AREK SARUNGAN SLAYER

> **Game Aksi Beat 'em Up, Warkop Defense & Tawuran Smash Bros Khas Suroboyoan**  
> *Zero Install • HTML5 Canvas 2D Engine (60 FPS) • Cross-Platform (Mobile, PC, Tablet, Smart TV) • Local Node.js + Socket.IO LAN Server & PeerJS P2P.*

[![GitHub Pages](https://img.shields.io/badge/PLAY%20ONLINE-GitHub%20Pages-24292e?style=for-the-badge&logo=github)](https://nabil-al-maruf.github.io/Sarungan-Slayer/)
[![Version](https://img.shields.io/badge/version-2.4.0%20Epic%20Combo%20Ult%20%26%20Free%20Mixed%20Mabar-orange?style=for-the-badge)](https://nabil-al-maruf.github.io/Sarungan-Slayer/)
[![Tech Stack](https://img.shields.io/badge/tech-Node.js%20%7C%20Socket.IO%20%7C%20TypeScript%20%7C%20Canvas2D-blue?style=for-the-badge)](https://github.com/Nabil-Al-Maruf/Sarungan-Slayer)

---

## 📖 Latar Belakang & Kisah (Story Lore)

Di tengah hiruk pikuk Kota Pahlawan, kedamaian Kampung Tambak dan Warkop Kopi Giras terusik! Sekelompok geng preman dan wabah Zombie Suroboyo yang dipimpin oleh **Raja Sarung Baja Suramadu** mencuri Kendi Kopi Pusaka dan Sarung Sakti Leluhur.

Sebagai **Cak Bima** bersama 5 pendekar arek Suroboyo lainnya, kamu bangkit berbekal sarung sakti, 6 elemen unik, dan jurus pamungkas untuk membasmi gerombolan lawan dari Gang Tambak, Jalan Tunjungan, hingga jembatan ikonik Suramadu!

---

## 🦸‍♂️ 6 Hero Arek Suroboyo — 6 Elemen & 6 Jurus Ultimate Unik

Setiap pendekar punya **siluet sarung, gaya tebasan, elemen khas, animasi ulti, dan dampak musuh yang 100% berbeda** (bisa dilihat live lengkap dengan animasi & matchup zombie di menu **🥋 Info Hero**):

| Hero | Archetype | Elemen Khas | Jurus Ultimate & Dampak Musuh |
|---|---|---|---|
| **🧣 Cak Bima** | *Balanced* | 🌀 **Badai Topan** *(Jangkauan lebar & knockback angin)* | **🌀 Badai Gasing Suroboyo** — Menyedot musuh ke pusat pusaran lalu meledakkan mentalan besar |
| **🗡️ Mat Clurit** | *Assassin* | ⚡ **Petir Halilintar** *(Kilat listrik & stun lumpuh)* | **⚡ Tebasan Petir Halilintar** — Stun listrik 1.8 detik + Eksekusi +40% DMG ke musuh sekarat |
| **🥊 Bang Bambang** | *Juggernaut* | ❄️ **Es Gletser** *(Kristal es & beku stun)* | **❄️ Hantam Gletser Es** — Pilar es beku 1.8 detik + Pemecah Perisai (+50% DMG ke Boss/Tank) |
| **🎋 Gus Dimas** | *Zoner (3× Jump)* | ✨ **Cahaya Suci** *(Karomah lifesteal & cas ulti)* | **🐉 Naga Barong & Bambu Suci** — Naga menembus barisan musuh + heal 25% HP tim |
| **🧨 Pak RT Karbit** | *Trapper* | 🔥 **Api Kobaran** *(Lidah api & bonus bakar)* | **💥 Meriam Bazooka Karbit** — 3 roket artileri + kawah api membara 3.5 detik di tanah |
| **💃 Mbak Sri** | *Acrobat* | 🍃 **Daun Rimba** *(Daun silet & angkat ke udara)* | **🍃 Badai Daun Sutra** — Pusaran daun tajam 360° menjuggle musuh di udara + lemparan spiral |

---

## ⚡ Resonansi Jurus Gabungan Mabar (Cut-In ala *Wuthering Waves*)

Khusus mode **Mabar Co-op Survival (1–5 Pemain)**, ketika **2, 3, 4, atau 5 pemain menekan tombol Ultimate secara bersamaan** (jendela sinkronisasi `0.65 detik`), akan muncul **Scene Cut-In Diagonal Sinematik** diikuti animasi jurus gabungan berskala besar:
- **⚡ 2× Duo Resonance:** **15 kombinasi pasangan Hero unik** dengan **5 animasi arena finisher berbeda sesuai elemen** (*Storm Lightning*, *Frost Shatter*, *Inferno Vortex*, *Sacred Dragon*, *Emerald Cyclone*) + motif latar elemen di tiap panel cut-in!
- **🔥 3× Trio Trinity:** *Trinitas Resonansi Suroboyo* — animasi *Prisma Segitiga 3 Pilar*.
- **💥 4× Quartet Cataclysm:** *Kuartet Bencana Elemen* — animasi *Silang 4 Penjuru Layar*.
- **👑 5× Penta Ultimate:** *Kebangkitan 5 Pendekar Suroboyo* — animasi *Pentagram 5 Elemen + Retakan Kaca Dimensi + Full Heal 100% Tim!*

*(Di mode **Brawl PvP**, ulti kombinasi dinonaktifkan agar duel antar pemain tetap murni & kompetitif.)*

---

## 🎮 Mode Permainan & 4 BGM Berbeda

Setiap mode memiliki **BGM (musik latar) tersendiri**: **Menu Utama** (`menu_theme.mp3`), **Story Mode** (`battle_theme.mp3`), **Mabar / Survival** (`mabar_theme.mp3`), dan **Smash Brawl** (`brawl_theme.mp3`).

### 1. 🥊 Super Smash Bros Tawuran (Snappy Balanced PvP — Max 6 Pemain / Bot AI)
- **Ring-Out Blast Zone & 3 Stocks:** Lontarkan lawan keluar arena (kiri, kanan, atas, bawah) untuk K.O.!
- **Mekanisme Pertarungan Snappy (v1.9.1):**
  - **Coyote Time & Jump Buffer** untuk kontrol lompat super responsif di tepi platform.
  - **Up-Diagonal Recovery Dash (`Atas + Dash` di udara)** untuk penyelamatan darurat kembali ke panggung.
  - **Serangan Berarah:** `Bawah + Melee` di udara memicu **⬇️ Meteor Spike**, `Atas + Melee` memicu **Up-Launcher** untuk combo udara, dan kombo darat maju dengan micro-lunge.
  - **Jejak Asap Smash Launch & Comeback Meter** (+4% cas Ult saat menerima serangan).
- **Seimbang di Semua Hero:** Stat 6 Hero, durasi Ulti (`2.2s`), knockback, dan hitstun diseimbangkan khusus PvP.
- **3 Peta Arena:** Alun-Alun, Atap Warga (jurang tengah), dan Jembatan Kali, plus *Soft Platform Drop* (`Bawah + Lompat`) dan **Kendi Emas (Smash Ball)**.

### 2. ⚔️ Story Mode (Petualangan 3 Babak)
- **Babak 1 • Gang Tambak & Kenjeran** vs *Cak Koordinator*
- **Babak 2 • Kawasan Jalan Tunjungan** vs *Jagoan Tunjungan*
- **Babak 3 • Jembatan Suramadu (Malam)** vs *Raja Sarung Baja*

### 3. 🛡️ Survival Mode (Warkop Defense 1–100 Wave — Solo & Mabar Co-op)
- **Dikunci Sampai Wave 100/100:** Tuntaskan seluruh 100 Wave & kalahkan **👑 Final Boss Raja Sarung Baja Suramadu** di Wave 100 untuk meraih gelar **Pendekar Abadi Suroboyo**!
- **Sistem Event Gelombang Anti-Bosan:** Agar pertarungan terus segar hingga Wave 100, gelombang bergantian memicu event spesial:
  - **💨 Serbuan Kilat:** Musuh cepat membanjiri arena (75% HP, +35% cas Ulti).
  - **👻 Malam Jumat Mistis:** Pocong, Kuntilanak & Dukun mendominasi (+35% Uang Receh).
  - **🪙 Hujan Kendi Emas:** Peti/Kendi jatuh lebih sering (+50% Uang Receh).
  - **⚡ Badai Petir Suroboyo:** Sambaran kilat menyambar zombie di arena tiap 3.2 detik!
  - **🔥 Overdrive Ulti 2×:** Bar Ultimate terisi 2× lebih cepat untuk pesta Resonansi Gabungan!
- **Rotasi 4 Peta & Milestone:** Peta berotasi tiap 10 Wave sepanjang 1–100 + bonus +150 Receh & +150 HP Pos Warkop tiap kelipatan 10 Wave.
- **Warung Warkop (`[B]`):** Upgrade Barikade Lv.1–4, Core HP, Tameng Gaib, Menara Mercon, dan **Upgrade Elemen khas Hero pilihanmu (Lv.1–3)**.
- **Buff Atribut Tiap 2 Wave:** Pilih 1 dari 3 kartu buff secara independen untuk setiap pemain.

### 4. 🥋 Pelatihan Dojo (Sandbox)
- Bebas gonta-ganti 6 Hero, 6 Elemen (Lv.1–3), 6 Jurus Ultimate, serta isi 100% bar Ulti instan.

---

## 👥 Mode Mabar Local (Wi-Fi LAN, Bluetooth & PeerJS P2P)

1. **Mode 1 — Keroyokan Layar Dewe (Layar Masing-Masing):** Setiap HP/Laptop melihat arena penuh 60 FPS tersinkronisasi penuh (map, zombie, slash elemen, peti/Kendi Emas, hazard, hingga cut-in Resonansi Gabungan).
2. **Mode 2 — 1 Monitor (Laptop/TV) + HP Jadi Stick Controller:** 1 layar besar jadi Monitor utama, HP teman jadi Gamepad konsol 360° lengkap dengan tombol Warung, Elemen, dan Haptic Rumble.
3. **Bebas Campur Stick & Layar Sendiri (Live Switch):** Dalam 1 room Mabar yang sama, sebagian teman boleh pakai **🎮 Stick Gamepad** dan sebagian lagi pakai **📱 Layar Dewe** sekaligus — bahkan bisa pindah peran kapan saja lewat Lobi atau menu **Pause**!
4. **Mode Mabar Bluetooth (0 Kuota, Tanpa Wi-Fi):** Pilih tab **🔵 BLUETOOTH (0 KUOTA)** di lobi untuk main lewat **Bluetooth Tethering / PAN**, **Direct Offline P2P** (tukar kode `BT1`/`BT2`), atau **Bluetooth Controller / Gamepad**!

---

## 🕹️ Panduan Kontrol

### Keyboard (PC / Laptop)
| Tombol | Fungsi |
|---|---|
| `W`, `A`, `S`, `D` / `Panah` | Bergerak 8-Arah |
| `Space` | Lompat (Multi-Jump khusus Smash Brawl) |
| `S + Space` | Turun Tembus Platform (Brawl) |
| `Shift` / `L` | Dash Ngeles Cepat |
| `J` / `Z` | Serangan Melee / Kombo Hero |
| `K` / `X` | Proyektil / Skill Jarak Jauh |
| `U` / `C` | Jurus Ultimate (100% Bar) |
| `Q` / `E` | Ganti / Upgrade Elemen (Khusus Pelatihan Dojo) |
| `B` | Buka Warung Warkop (Survival) |
| `Esc` | Menu Pause / Jeda |

### Layar Sentuh / Smartphone (Wajib Landscape)
- **360° Virtual Analog** dengan native TouchEvent anti-freeze & getaran *haptic*.
- **Action Arc Pad:** Tombol `KIBAS`, `LOMPAT`, `DASH`, `PECUT`, `ULT`, `WARUNG`, dan `ELEMEN`.

---

## 🚀 Cara Menjalankan Server Lokal (0 Kuota Internet)

```bash
# 1. Install dependencies
npm install

# 2. Build frontend
npm run build

# 3. Jalankan server lokal (Socket.IO LAN port 3000)
npm start
```

Buka `http://localhost:3000` di Laptop, dan buka alamat IP LAN (misal `http://192.168.x.x:3000`) di HP yang terhubung ke Wi-Fi/Hotspot yang sama.

---

## 📝 Riwayat Versi Terbaru

- **v2.4.0:** **Overhaul Animasi Ulti Bareng (Resonansi Gabungan)** dengan *slam micro-shake*, panel elastis berantai, inti cakra Resonansi + konduit energi, tebasan kilau silang kembar, serta efek arena finisher lebih megah (*forked lightning*, kristal es + berlian salju, kepala naga berkemilau, pita sutra bercahaya, & pecahan kaca dimensi); plus **Bebas Campur Stick & Layar Sendiri dalam 1 Room Mabar** (sinkronisasi peran `set_role` langsung di Lobi & menu Pause, slot penuh `p1..p6` untuk Host Monitor, serta auto-enter & layar hasil untuk Stick Controller).
- **v2.3.1:** Mengunci render game **maksimal 60 FPS** (`MAX_FPS = 60` + `shouldRenderFrame`) agar stabil dan hemat baterai di layar 90Hz/120Hz/144Hz serta tampilan label `BT` saat memakai Bluetooth Direct P2P.
- **v2.3.0:** Memperjelas **Efek Beku Es** (balok es kristal bening + duri es + `BEKU!`) & **Stun Petir/Pusing** pada zombie maupun petarung Brawl; **Buff Cak Bima** (damage dasar, elemen *Badai*, Pecut Kilat, serta pusaran tarik & ledakan akhir *Badai Gasing*); **Penyeimbangan Pak RT & Sedot Darah** (cooldown internal `0.65s` & batas stack lifesteal serta perbaikan double-hit/ult *Mercon Banting*); **Sinkronisasi jalur api Naga Barong Gus Dimas** tepat di sepanjang lintasan naga; serta **Mode Mabar Bluetooth (0 Kuota)** (Bluetooth PAN, Direct Offline P2P, & Gamepad Bluetooth).
- **v2.2.2:** Perbaikan sistem pembelian **Warung Warkop (Survival)**: menjaga progres level elemen saat gonta-ganti dengan tombol `Q`, mencegah pemborosan *Es Teh Jumbo* / *Kopi Pekat* saat bar penuh atau sedang tumbang, menyinkronkan *Tiket Revive*, level barikade Lv.1–4, dan Barikade Bawah Wave 31+ ke klien Mabar & Stick Controller secara instan, serta pengaman *double-click* transaksi Mabar.
- **v2.2.1:** Menambahkan sistem **Hitstop ala Super Smash Bros di Mode Brawl** (jeda beku bertingkat untuk Jab, Up-Launcher, Finisher/Lethal Spark, Meteor Spike, Proyektil, Ultimate, Kendi Emas, & Ring-Out KO) lengkap dengan efek visual *Hitlag Shiver* + cincin kejut tumbukan dan sinkronisasi Mabar.
- **v2.2.0:** Overhaul **Texture HD Prosedural & Pencahayaan** (`textures.ts` + `backgrounds.ts` + `characterRig.ts` + `renderer.ts`): rumput tropis mulus tanpa kotak catur, paving blok bata kampung, aspal berbintik halus, genteng tanah liat *wuwungan*, kolam teratai berbatu kali, *Pos Warkop* anyaman *gedek* + lampu hangat, gerobak beroda kayu, barikade Lv.1–4 bertekstur, *cel-shading* karakter & peti berpaku, plus cahaya atmosfer & kunang-kunang lembut di 60 FPS!
- **v2.1.0:** **Overhaul Grafik, Animasi & Gerakan** (vignet atmosfer, detail lampu/reflektor peta, lengan ganda & ekspresi karakter, kombo 3-hit + micro-lunge, animasi lengan zombie + anti-numpuk *flocking* + *Boss telegraph ring*), **6 Serangan Jarak Jauh ("Pecut") Unik & Di-Buff Tiap Hero** (Pecut Kembar, Celurit Boomerang, Bakiak Stun, Kipas Tasbih + Heal, Mercon Cluster AoE, Piring Ricochet), serta **penghapusan Lompat 2× di Story & Survival** (tetap aktif di Brawl).
- **v2.0.3:** Menambah **10 Buff Pemain Baru (total 16 Variasi Buff)** di mode Survival (*Lifesteal*, *Critical 2×*, *Jangkauan Kibas*, *Knockback*, *Armor -15% DMG*, *Regen Akhir Wave*, *DMG Proyektil*, *DMG Ulti*, *Perbaikan Barikade Instan*, dan *+1 Lompatan Udara*) agar kombinasi build tiap permainan jauh lebih beragam.
- **v2.0.2:** Penyeimbangan **High-Difficulty Survival**: zombie mendapat scaling damage, attack speed, HP Wave 10+, dan kecepatan kejaran; event **Malam Jumat Mistis** memperkuat zombie (+20% HP & +15% speed) dan **Badai Petir Suroboyo** menyambar adil kedua pihak; serta penyeimbangan Tower & bonus milestone.
- **v2.0.1:** Penyeimbangan & nerf hero: **Mat Clurit (Petir • Assassin)** mempertahankan burst & kelincahannya dengan **Max HP dikurangi drastis (98 → 72)** (*glass-cannon*), disertai nerf ringan pada **Pak RT**, **Bang Bambang**, **Gus Dimas**, **Mbak Sri**, dan **Cak Bima** agar pertarungan lebih adil.
- **v2.0.0:** Mengunci mode Survival hingga **Wave 100/100** lengkap dengan **Final Boss & Kemenangan Agung**, menambahkan **6 Event Gelombang Anti-Bosan** (*Serbuan Kilat*, *Malam Jumat Mistis*, *Hujan Kendi Emas*, *Badai Petir Suroboyo*, *Overdrive Ulti 2×*), rotasi 4 peta tiap 10 Wave sepanjang 1–100, serta bonus milestone tiap kelipatan 10 Wave.
- **v1.9.3:** Menyesuaikan Resonansi Jurus Gabungan Mabar ke batas maksimal 5 pemain Survival Co-op (tier puncak **👑 5× Penta Ultimate** dengan Pentagram + Retakan Kaca Dimensi + Full Heal) serta pembatasan slot room akurat (Survival max 5, Brawl max 6).
- **v1.9.2:** Variasi animasi arena finisher Resonansi Jurus Gabungan Mabar sesuai elemen & motif latar elemen dinamis di tiap panel cut-in ala *Wuthering Waves*.
- **v1.9.1:** Overhaul mekanisme Brawl (Coyote Time, Jump Buffer, Up-Diagonal Recovery Dash, Down-Air Meteor Spike, Up-Launcher, gravitasi jatuh lebih mantap, Smash Launch smoke trail, dan Comeback Ult meter).
- **v1.9.0:** 6 Hero dengan 6 Elemen unik (*Es Gletser* & *Daun Rimba*), Resonansi Jurus Gabungan Mabar (2–6 pemain ala *Wuthering Waves*), Balanced Brawl PvP (tanpa ulti kombinasi), 4 BGM berbeda (Menu, Story, Mabar, Brawl), Ensiklopedia Info Hero + matchup Zombie, fix Android Chrome 60 FPS repaint, fix 404 audio GitHub Pages, dan fix Buff Picker Mabar.
- **v1.8.0:** Mode Super Smash Bros Tawuran (Max 6 Pemain/Bot AI), 6 Hero Suroboyo, Server Local Node.js + Socket.IO.
- **v1.7.0:** 4 Jurus Ultimate, Haptic Controller, Zero-GC 60–90 FPS Engine.
