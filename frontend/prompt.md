# Prompt untuk Membuat HTML Animasi yang Siap Diekspor ke MP4

Salin prompt ini ke Claude atau AI pembuat kode, lalu tambahkan brief/topik animasi Anda di bagian **Brief animasi**.

---

Buat satu file HTML mandiri (single-file HTML) untuk animasi motion graphic yang akan saya masukkan ke HTML Animation Studio dan ekspor sebagai video MP4. Ikuti persyaratan teknis berikut dengan ketat.

## Durasi dan timeline (wajib)
- Total durasi animasi harus ditentukan di kode, bukan meminta pengguna memasukkan durasi di aplikasi.
- Nyatakan durasi secara eksplisit di `<head>` dengan `<meta name="animation-duration" content="52">` (ganti `52` dengan durasi brief dalam detik), dan di JavaScript sebagai `window.ANIMATION_DURATION = 52;`.
- Gunakan satu timeline utama dalam detik, mulai tepat di `t = 0` dan berakhir tepat pada durasi yang dinyatakan. Jangan hanya mengandalkan durasi CSS.
- Untuk scene, gunakan atribut `data-s` dan `data-e` pada setiap elemen scene; nilai `data-e` scene terakhir harus sama dengan durasi total. Contoh: `<section class="scene" data-s="42" data-e="52">`.
- Jika menjalankan timeline dengan `requestAnimationFrame`, gunakan waktu animasi yang berasal dari `timestamp` callback (atau delta waktu yang konsisten), bukan jam yang dimulai sebelum aset selesai dimuat. Hindari timer/rAF yang menentukan akhir keseluruhan tanpa deklarasi durasi eksplisit.
- Buat semua perubahan scene berdasarkan waktu timeline absolut, sehingga tampilan dapat diputar dari awal dan tidak bergantung pada interaksi pengguna.

## Ekspor dan kompatibilitas
- Hasilkan HTML lengkap dengan CSS dan JavaScript inline. Hindari dependensi wajib pada server, bundler, modul, API, atau interaksi pengguna.
- Tetapkan ukuran desain yang jelas (umumnya 1920×1080) dan skalakan responsif ke viewport tanpa mengubah rasio/aspek desain.
- Pastikan scene pertama terlihat pada detik 0 dan scene terakhir tetap terlihat hingga durasi berakhir.
- Jangan gunakan video/audio eksternal. Animasi harus tanpa suara kecuali diminta secara khusus.
- Hindari menunggu klik, hover, keyboard, atau input pengguna untuk memulai/menyelesaikan animasi.
- Font dan gambar eksternal dapat gagal dimuat saat ekspor; utamakan font fallback dan aset inline/data URI. Jika memakai aset eksternal, animasi harus tetap layak ketika aset tidak tersedia.
- CSS `infinite` boleh dipakai hanya untuk ornamen (misalnya partikel, glow, atau floating), bukan sebagai indikator durasi keseluruhan. Ornamen tidak boleh menutupi atau mengendalikan timeline scene.
- Hindari efek yang memerlukan audio, WebGL/GPU khusus, atau sumber daya besar. Jaga performa agar playback dan capture stabil.

## Pemeriksaan sebelum memberikan hasil
- Pastikan `ANIMATION_DURATION`, metadata durasi, dan nilai `data-e` scene terakhir sama.
- Pastikan semua timestamp berada dalam rentang `0` sampai durasi total dan tidak ada jeda kosong yang tidak disengaja.
- Berikan hanya HTML final lengkap yang dapat disimpan sebagai `.html`, lalu ringkasan singkat durasi dan jumlah scene.

## Brief animasi
[Tempelkan brief/topik, gaya visual, teks yang harus tampil, warna, dan durasi yang diinginkan di sini.]
