# Tripo 3D Extractor

Userscript Tampermonkey untuk mendeteksi URL model **`.glb`** yang
dimuat oleh halaman Tripo Studio, lalu membuka model melalui PlayCanvas
Viewer atau mengunduhnya ke komputer.

> **Catatan:** Proyek ini merupakan alat bantu lokal di browser. Script
> tidak mengunggah file model ke server milik pembuatnya. Namun, fitur
> PlayCanvas mengirim URL model ke layanan PlayCanvas saat digunakan.

## Fitur

-   Mendeteksi URL `.glb` melalui:
    -   Fetch API
    -   XMLHttpRequest (XHR)
    -   Performance API
    -   Data Nuxt dan script inline pada halaman
-   Mengelompokkan model berdasarkan jenis URL:
    -   `PBR`
    -   `TEXTURE`
    -   `INPUT`
    -   `OTHER`
-   Mengurutkan model dengan prioritas PBR.
-   Menampilkan daftar model yang berhasil ditemukan.
-   Membuka model melalui PlayCanvas Viewer.
-   Mengunduh file GLB.
-   Panel kontrol berbahasa Indonesia.

## Persyaratan

-   Browser berbasis Chromium atau Firefox yang mendukung Tampermonkey.
-   Ekstensi [Tampermonkey](https://www.tampermonkey.net/).
-   Akses ke [Tripo Studio](https://studio.tripo3d.ai/).

## Instalasi

1.  Pasang ekstensi Tampermonkey pada browser.
2.  Buka Dashboard Tampermonkey.
3.  Pilih **Create a new script**.
4.  Salin kode userscript dari repositori ini ke editor.
5.  Simpan dengan `Ctrl + S`.
6.  Buka atau muat ulang [Tripo Studio](https://studio.tripo3d.ai/).

## Cara menggunakan

1.  Buka proyek atau model 3D di Tripo Studio.
2.  Tunggu sampai model mulai dimuat.
3.  Klik **Pindai Model 3D** pada panel Tripo 3D Extractor.
4.  Jika model ditemukan, pilih model dari daftar yang tersedia.
5.  Pilih tindakan:
    -   **Buka di PlayCanvas** untuk membuka URL model melalui
        PlayCanvas Viewer.
    -   **Unduh Model GLB** untuk mengunduh file ke komputer.

## Cara kerja singkat

Script memantau URL resource yang dimuat oleh halaman Tripo. URL yang
cocok dengan ekstensi `.glb` disimpan sementara di memori halaman,
kemudian ditampilkan pada panel extractor.

Model diurutkan berdasarkan pola nama URL yang dikenali. Klasifikasi ini
hanya perkiraan berdasarkan nama/path URL, bukan pemeriksaan isi file
GLB.

## Batasan

-   Script hanya mendeteksi URL GLB yang dapat diamati dari konteks
    halaman utama.
-   Resource yang dimuat sepenuhnya melalui Web Worker, mekanisme
    terenkripsi, atau alur internal lain mungkin tidak terdeteksi.
-   Download dapat gagal jika server membatasi akses lintas-origin
    (CORS), membutuhkan autentikasi tertentu, atau URL sudah
    kedaluwarsa.
-   Membuka model melalui PlayCanvas mengirim URL model ke layanan pihak
    ketiga. URL tersebut mungkin berisi token akses atau parameter
    sementara. Periksa URL sebelum menggunakannya.
-   Perubahan sistem internal Tripo dapat membuat sebagian metode
    deteksi tidak lagi berfungsi.

## Keamanan dan privasi

-   Script tidak memiliki izin `GM_*` Tampermonkey dan tidak meminta
    akses tambahan melalui metadata userscript.
-   Tidak ada kode yang secara sengaja mengirim cookie, password, atau
    data pribadi ke server pembuat script.
-   Script membaca URL resource dan respons JSON dari halaman Tripo
    untuk mencari tautan model.
-   URL model disimpan sementara di memori halaman selama tab aktif.
-   Saat menggunakan PlayCanvas Viewer, URL model diteruskan ke
    PlayCanvas.
-   Tetap tinjau source code sebelum memasang atau menjalankan
    userscript dari sumber mana pun.

**Penting:** Pemeriksaan keamanan di atas menjelaskan perilaku source
code proyek ini, bukan jaminan bahwa situs Tripo, PlayCanvas, browser,
atau file GLB yang diunduh bebas risiko.

## Hak penggunaan

Gunakan alat ini hanya untuk model yang memang boleh Anda akses dan
unduh. Patuhi ketentuan layanan Tripo, hak cipta, lisensi aset, dan hak
pemilik model. Jangan gunakan untuk mengambil atau menyebarkan aset
tanpa izin.

## Kontribusi

Issue dan pull request dipersilakan. Sertakan informasi berikut saat
melaporkan masalah:

-   Browser dan versinya.
-   Versi Tampermonkey.
-   Langkah untuk mereproduksi masalah.
-   Pesan error dari Console browser, jika ada.

Jangan sertakan cookie, token akses, URL privat, atau informasi akun
dalam laporan.

## Lisensi

Belum ada lisensi yang ditetapkan. Semua hak atas kode dan kontribusi
tetap berada pada pemiliknya sampai lisensi ditambahkan ke repositori.
