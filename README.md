# ILTI Lucky Draw — Undian Natal & Tahun Baru

Website lucky draw bertema Natal dan Tahun Baru dengan nuansa merah dan emas untuk dibagikan kepada 3 peserta melalui tautan pribadi. Admin menentukan hadiah masing-masing peserta terlebih dahulu di server, sedangkan peserta memutar roda undian satu kali tanpa mengetahui bahwa hadiahnya telah ditetapkan.

## Fitur Utama

- **Halaman Admin (`/admin`)**
  - Login aman menggunakan environment variable `ADMIN_PASSWORD`.
  - Kelola daftar hadiah (tambah, edit, hapus).
  - Tambah maksimal 3 peserta dengan hadiah unik (satu hadiah hanya bisa dipilih untuk satu peserta).
  - Tautan pribadi unik berformat `/play/<slug-nama>-<token-acak-panjang>` menggunakan `crypto.randomBytes`.
  - Tombol **Salin Link**, pantau status **Belum memutar** / **Sudah memutar**, serta tombol **Reset Status Spin** dengan konfirmasi.
- **Halaman Peserta (`/play/<token>`)**
  - Tanpa login, akses langsung melalui link pribadi.
  - Menampilkan sapaan *"Selamat Natal, [Nama]!"* dan tombol **Putar Undian** tanpa membocorkan daftar hadiah maupun hasil sebelum peserta memutar.
  - Hasil undian diambil dari server (`POST /api/play/<token>/spin`) sebelum roda berhenti, lalu animasi roda Natal berhenti tepat di hadiah tersebut dengan efek confetti merah-emas.
  - Aman dari klik ganda / spin berulang berkat penguncian atomik (`SET ... NX`) di Redis; membuka ulang link setelah memutar akan menampilkan hasil yang sama.

## Struktur Folder

```text
├── api/
│   ├── admin/
│   │   ├── login.js
│   │   ├── state.js
│   │   ├── reset.js
│   │   ├── participants/
│   │   │   ├── index.js
│   │   │   └── [id].js
│   │   └── prizes/
│   │       ├── index.js
│   │       └── [id].js
│   └── play/
│       └── [token]/
│           ├── index.js
│           └── spin.js
├── lib/
│   ├── auth.js
│   ├── http.js
│   ├── redis.js
│   └── store.js
├── public/
│   ├── index.html
│   ├── admin.html
│   ├── play.html
│   ├── css/
│   │   └── style.css
│   └── js/
│       ├── admin.js
│       ├── play.js
│       ├── snow.js
│       └── wheel.js
├── tests/
│   └── api.test.js
├── .env.example
├── .gitignore
├── package.json
├── vercel.json
└── README.md
```

---

## 1. Menjalankan secara Lokal dengan `vercel dev`

1. Pastikan Node.js (v18 atau lebih baru, disarankan v20/v22) sudah terpasang, lalu install dependency:
   ```bash
   npm install
   ```
2. Install Vercel CLI secara global jika belum ada:
   ```bash
   npm i -g vercel
   ```
3. Hubungkan folder lokal ke project Vercel (atau salin `.env.example` menjadi `.env.local`):
   - Jika sudah terhubung dengan project di Vercel yang memiliki Upstash Redis:
     ```bash
     vercel link
     vercel env pull .env.local
     ```
   - Atau buat file `.env.local` secara manual berdasarkan `.env.example`:
     ```env
     ADMIN_PASSWORD=kata-sandi-admin-rahasia
     KV_REST_API_URL=https://xxxx.upstash.io
     KV_REST_API_TOKEN=xxxx
     ```
4. Jalankan server pengembangan lokal Vercel:
   ```bash
   vercel dev
   ```
   Buka `http://localhost:3000/admin` untuk masuk sebagai admin.

### Menjalankan Tes Otomatis
Untuk menguji logika API, keamanan anti-bocor hadiah, atomicity spin ganda, dan matematika roda undian tanpa memerlukan koneksi Redis eksternal:
```bash
npm test
```

---

## 2. Cara Push Project ke GitHub

1. Inisialisasi atau pastikan berada di branch `main`, lalu tambahkan dan commit seluruh file:
   ```bash
   git add .
   git commit -m "Implementasi ILTI Lucky Draw Natal & Tahun Baru"
   ```
2. Hubungkan ke repository GitHub Anda (lewati jika remote `origin` sudah ada):
   ```bash
   git remote add origin https://github.com/<username-github>/ILTI_luckydraw.git
   ```
3. Push ke GitHub:
   ```bash
   git branch -M main
   git push -u origin main
   ```

---

## 3. Cara Import Repository ke Vercel

1. Masuk ke dashboard [Vercel](https://vercel.com) menggunakan akun Anda.
2. Klik **Add New...** > **Project**.
3. Pilih **Import Git Repository**, lalu cari dan klik **Import** pada repository `ILTI_luckydraw`.
4. Pada pengaturan build:
   - **Framework Preset**: pilih **Other** (karena menggunakan file statis `public/` + Serverless Functions `api/`).
   - **Root Directory**: biarkan `./`.
   - **Output Directory**: biarkan kosong / default (`public` sudah dilayani otomatis oleh Vercel dan diarahkan lewat `vercel.json`).
5. Klik **Deploy** untuk membuat project di Vercel (Anda akan menambahkan database Redis dan `ADMIN_PASSWORD` di langkah berikutnya, lalu melakukan redeploy).

---

## 4. Cara Menambahkan Upstash Redis dari Vercel Marketplace

1. Buka project **ILTI_luckydraw** di dashboard Vercel.
2. Masuk ke tab **Storage** (atau **Integrations** > **Browse Marketplace**).
3. Klik **Create Database** / **Marketplace Database Providers** dan pilih **Upstash** (**Upstash for Redis**).
4. Ikuti langkah pembuatan database gratis (**Free Tier**), pilih region terdekat (misalnya **Singapore / ap-southeast-1** agar respons cepat dari Indonesia), lalu hubungkan (**Connect**) ke project `ILTI_luckydraw`.
5. Pastikan prefix environment variable tetap default atau menghasilkan variabel berikut di Vercel:
   - `KV_REST_API_URL`
   - `KV_REST_API_TOKEN`
   *(Jika Upstash menggunakan prefix berbeda, pastikan kedua nama variabel `KV_REST_API_URL` dan `KV_REST_API_TOKEN` tersedia di **Settings > Environment Variables**).*

---

## 5. Cara Mengisi `ADMIN_PASSWORD` dan Redeploy

1. Masih di dashboard project Vercel Anda, buka tab **Settings** > **Environment Variables**.
2. Tambahkan variabel baru:
   - **Key**: `ADMIN_PASSWORD`
   - **Value**: kata sandi rahasia pilihan Anda untuk login admin (jangan pernah menaruh kata sandi di kode sumber).
   - **Environments**: centang **Production**, **Preview**, dan **Development**.
3. Klik **Save**.
4. Buka tab **Deployments**, klik ikon titik tiga (`...`) pada deployment terbaru, lalu pilih **Redeploy** agar seluruh environment variable (`ADMIN_PASSWORD`, `KV_REST_API_URL`, dan `KV_REST_API_TOKEN`) aktif.
5. Setelah deployment selesai (`Ready`), buka `https://<domain-anda>.vercel.app/admin` dan login menggunakan kata sandi yang baru saja diatur.
