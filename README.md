# TestLab — Penguji Browser Lokal

Alat uji untuk aplikasi web milikmu sendiri. TestLab membuka alamat lokal di beberapa tab sekaligus. Tiap tab memakai profil browser acak: user agent, timezone, locale, dan ukuran layar. TestLab memutar video di halaman, mencatat durasi tonton, lalu menutup profil dan mulai lagi dengan profil baru.

## Yang dilakukan alat ini

- Membuka alamat lokal saja: `localhost`, `127.0.0.1`, `*.local`, atau IP jaringan pribadi (`10.x`, `172.16–31.x`, `192.168.x`).
- Mengacak profil browser tiap tab dan tiap siklus. User agent diusahakan berbeda antar tab.
- Memutar video di halaman dan menunggu sampai durasi acak antara batas minimum dan maksimum tercapai. Jika halaman tidak punya elemen video, alat menunggu selama durasi target.
- Menghapus data browser tiap siklus. Tiap siklus memakai profil browser baru yang langsung ditutup, jadi cookie, cache, dan riwayat tidak terbawa.
- Menampilkan log langsung dan menyediakan laporan JSON.

## Yang tidak dilakukan alat ini

- Tidak memakai VPN dan tidak mengganti alamat IP.
- Tidak membuka situs publik seperti YouTube atau whoer.net.
- Tidak mengejar skor "tidak terdeteksi". Alat ini untuk menguji fungsi aplikasimu, bukan untuk menyamarkan aktivitas.

## Kebutuhan

- Node.js 18 atau lebih baru
- Browser Chromium dari Playwright (diunduh otomatis saat `npm install`)

## Cara memasang

```bash
npm install
npm start
```

Buka `http://localhost:3004` di browser.

Di Linux, jika Chromium gagal jalan karena pustaka sistem belum ada, jalankan:

```bash
npx playwright install --with-deps chromium
```

## Cara memakai

1. Isi **URL aplikasi** dengan alamat lokal aplikasimu, misalnya `http://localhost:3000`.
2. Isi **Jumlah tab** (1–20).
3. Isi **Siklus per tab**. Nilai `0` berarti terus berulang sampai kamu tekan **Hentikan**.
4. Isi **Durasi tonton minimum** dan **maksimum** dalam detik. Tiap siklus memilih durasi acak di rentang itu.
5. Tekan **Mulai uji**.

Tiap tab menampilkan profil yang dipakai, timezone, locale, ukuran layar, progres tonton, dan jumlah siklus. Tombol **Ekspor laporan JSON** menyimpan keadaan terakhir pengujian.

## Ekstensi (opsional)

Kolom **Folder ekstensi** menerima folder ekstensi Chrome yang sudah diekstrak dan berisi `manifest.json`, misalnya ekstensi AdGuard. Ekstensi dimuat dengan `--load-extension` di tiap siklus. Jika browser gagal memuat ekstensi, galat akan muncul di log.

Ekstensi bawaan Chromium Web Store tidak bisa dipakai langsung. Unduh paket ekstensi yang terbuka, ekstrak, lalu tunjuk foldernya.

## Variabel lingkungan

| Nama | Arti | Bawaan |
| --- | --- | --- |
| `PORT` | Port panel TestLab | `3004` |
| `HEADED` | Isi `1` untuk menampilkan jendela browser | tidak aktif |

## Struktur proyek

| Berkas | Isi |
| --- | --- |
| `server.js` | Server Express, validasi masukan, dan aturan alamat lokal |
| `runner.js` | Pengatur siklus Playwright: profil, pemutaran video, pembersihan |
| `profiles.js` | Pembuat profil acak: user agent, timezone, locale, viewport |
| `public/` | Panel web (HTML, CSS, JS) |
| `package.json` | Dependensi dan skrip |

## Lisensi

MIT
