# Tripo 3D Extractor

Userscript sederhana buat membantu mendeteksi model 3D berformat
**`.glb`** yang dimuat di Tripo Studio. Kalau modelnya berhasil
ditemukan, kamu bisa langsung membuka model lewat PlayCanvas Viewer atau
mengunduh file GLB-nya.

Project ini dibuat supaya proses mencari file model dari browser jadi
lebih praktis. Jadi, nggak perlu bongkar Network tab secara manual
setiap kali mau mencari URL model.

## Fitur

-   Mencari URL model `.glb` dari beberapa sumber:
    -   Fetch API
    -   XMLHttpRequest (XHR)
    -   Performance API
    -   Data Nuxt dan script inline di halaman
-   Menampilkan model yang berhasil ditemukan.
-   Mengelompokkan model berdasarkan pola URL, seperti PBR, Texture,
    Input, dan Other.
-   Mengutamakan model PBR saat mengurutkan hasil.
-   Membuka model di PlayCanvas Viewer.
-   Mengunduh file GLB langsung dari panel.
-   Tampilan panel dan pesan menggunakan Bahasa Indonesia.

## Yang dibutuhkan

-   Browser yang mendukung ekstensi Tampermonkey.
-   Ekstensi [Tampermonkey](https://www.tampermonkey.net/).
-   Akun dan akses ke [Tripo Studio](https://studio.tripo3d.ai/).

## Cara install

1.  Install Tampermonkey di browser.
2.  Buka Dashboard Tampermonkey.
3.  Klik **Create a new script**.
4.  Hapus kode bawaan editor, lalu tempel kode userscript dari
    repository ini.
5.  Simpan dengan `Ctrl + S`.
6.  Buka atau refresh halaman Tripo Studio.

## Cara pakai

1.  Buka model atau project 3D di Tripo Studio.
2.  Tunggu sampai model selesai atau mulai dimuat.
3.  Klik tombol **Pindai Model 3D** di panel extractor.
4.  Kalau URL model berhasil ditemukan, hasilnya akan muncul di daftar.
5.  Pilih model yang ingin digunakan.
6.  Klik salah satu tombol:
    -   **Buka di PlayCanvas** untuk melihat model lewat PlayCanvas
        Viewer.
    -   **Unduh Model GLB** untuk menyimpan file ke komputer.

## Sedikit penjelasan cara kerjanya

Script ini memantau beberapa aktivitas pemuatan resource di halaman
Tripo. Saat menemukan URL yang mengarah ke file `.glb`, URL tersebut
akan disimpan sementara dan ditampilkan di panel.

Hasilnya diurutkan berdasarkan pola nama URL. Misalnya, URL yang
mengandung `tripo_pbr_model` akan diprioritaskan sebagai model PBR.

Perlu diingat, pengelompokan ini berdasarkan pola URL saja. Script tidak
membongkar atau memeriksa isi file GLB untuk menentukan jenis modelnya.

## Batasan yang perlu diketahui

-   Script hanya bisa menangkap URL yang bisa diamati dari halaman utama
    browser.
-   Model yang dimuat lewat Worker, mekanisme terenkripsi, atau proses
    internal tertentu mungkin tidak terdeteksi.
-   Download bisa gagal kalau server membatasi CORS, membutuhkan
    autentikasi khusus, atau URL model sudah kedaluwarsa.
-   Sistem Tripo bisa berubah sewaktu-waktu. Kalau cara mereka memuat
    model berubah, script mungkin perlu diperbarui.
-   PlayCanvas Viewer membutuhkan URL model yang bisa diakses dari
    layanannya.

## Keamanan dan privasi

Beberapa hal yang perlu diketahui sebelum menggunakan script ini:

-   Script tidak meminta permission tambahan dari Tampermonkey melalui
    `GM_*`.
-   Tidak ada kode yang secara sengaja mengirim cookie, password, atau
    data pribadi ke server pembuat script.
-   Script membaca URL resource dan respons JSON dari halaman Tripo
    untuk mencari URL model.
-   URL model disimpan sementara di memori halaman selama tab masih
    aktif.
-   Saat tombol PlayCanvas digunakan, URL model akan dikirim ke layanan
    PlayCanvas.

**Catatan:** URL model terkadang bisa memiliki token atau parameter
akses. Sebaiknya jangan sembarangan membagikan URL tersebut. Penjelasan
keamanan ini berdasarkan source code yang ada di repository, bukan
jaminan bahwa semua layanan atau file yang digunakan pasti aman.

## Catatan penggunaan

Gunakan script ini hanya untuk model yang memang boleh kamu akses dan
unduh. Tetap perhatikan ketentuan layanan Tripo, hak cipta, dan lisensi
aset yang digunakan.

## Menemukan bug atau punya ide?

Kalau menemukan bug atau punya saran pengembangan, kamu bisa membuat
Issue atau Pull Request di repository ini.

Saat melaporkan masalah, sertakan: - Browser dan versinya. - Versi
Tampermonkey. - Langkah untuk memunculkan masalah. - Pesan error dari
Console browser jika ada.

Jangan ikut menyertakan cookie, token akses, URL privat, atau informasi
akun.

## Lisensi

Saat ini project ini belum memiliki lisensi open-source. Lisensi akan
ditentukan kemudian.
