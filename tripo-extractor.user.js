// ==UserScript==
// @name         Tripo 3D Extractor + Viewer ID
// @namespace    http://tampermonkey.net/
// @version      3.0
// @description  Mendeteksi, membuka, dan mengunduh model GLB dari Tripo 3D
// @match        https://studio.tripo3d.ai/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // ==========================================
    // KONFIGURASI
    // ==========================================

    const CONFIG = {
        panelId: 'tripo-extractor-v3',
        maxTimingEntries: 20000,
        maxScriptSize: 5 * 1024 * 1024,
        playCanvasUrl: 'https://playcanvas.com/viewer?load='
    };

    const MODEL_PATTERN =
        /https?:\/\/[^"'\s\\<>]+?\.glb(?:\?[^"'\s\\<>]*)?/gi;

    const RANK = {
        pbr: 4,
        texture: 3,
        other: 2,
        input: 1
    };

    // ==========================================
    // PENYIMPANAN MODEL
    // ==========================================

    const models = new Map();

    let panel = null;
    let statusEl = null;
    let listEl = null;
    let btnViewer = null;
    let btnDownload = null;

    const originalFetch = window.fetch;
    const originalXHROpen = XMLHttpRequest.prototype.open;

    // ==========================================
    // UTILITAS
    // ==========================================

    function cleanUrl(value) {
        return String(value)
            .replace(/\\u002F/gi, '/')
            .replace(/\\u0026/gi, '&')
            .replace(/&amp;/g, '&')
            .replace(/\\\//g, '/');
    }

    function classifyUrl(rawUrl) {
        try {
            const parsed = new URL(rawUrl, location.href);

            // Hanya izinkan URL HTTPS
            if (parsed.protocol !== 'https:') return null;

            const path = parsed.pathname.toLowerCase();

            // Harus berupa file GLB
            if (!path.endsWith('.glb')) return null;

            // Abaikan point cloud
            if (path.includes('point_cloud')) return null;

            if (path.includes('tripo_pbr_model')) {
                return 'pbr';
            }

            if (
                path.includes('tripo_texture') ||
                path.includes('tripo_model')
            ) {
                return 'texture';
            }

            if (path.includes('tripo_input')) {
                return 'input';
            }

            return 'other';

        } catch {
            return null;
        }
    }

    function addModel(rawUrl, source) {
        if (!rawUrl) return;

        const cleaned = cleanUrl(rawUrl);

        let parsed;

        try {
            parsed = new URL(cleaned, location.href);
        } catch {
            return;
        }

        const url = parsed.href;
        const kind = classifyUrl(url);

        if (!kind || models.has(url)) return;

        models.set(url, {
            url,
            kind,
            source,
            time: Date.now()
        });

        refreshUI();
    }

    function scanText(text, source) {
        if (!text || typeof text !== 'string') return;

        const matches = text.match(MODEL_PATTERN);

        if (!matches) return;

        matches.forEach(url => {
            addModel(url, source);
        });
    }

    function getSortedModels() {
        return [...models.values()].sort((a, b) => {
            return (
                RANK[b.kind] - RANK[a.kind] ||
                b.time - a.time
            );
        });
    }

    function getBestModel() {
        return getSortedModels()[0] || null;
    }

    function getCurrentUrl() {
        if (listEl && listEl.value) {
            return listEl.value;
        }

        const best = getBestModel();

        return best ? best.url : null;
    }

    function getFilename(url) {
        try {
            const pathname = new URL(url).pathname;
            const filename = pathname.split('/').pop();

            return decodeURIComponent(filename) || 'model_tripo.glb';

        } catch {
            return 'model_tripo.glb';
        }
    }

    function setStatus(message) {
        if (statusEl) {
            // textContent mencegah URL atau teks asing
            // diproses sebagai HTML.
            statusEl.textContent = message;
        }
    }

    // ==========================================
    // 1. PERFORMANCE API
    // ==========================================

    try {
        performance.setResourceTimingBufferSize(
            CONFIG.maxTimingEntries
        );

        new PerformanceObserver(list => {
            list.getEntries().forEach(entry => {
                addModel(entry.name, 'Performance API');
            });

        }).observe({
            type: 'resource',
            buffered: true
        });

    } catch (error) {
        console.warn('[Tripo Extractor] Performance API:', error);
    }

    // ==========================================
    // 2. FETCH INTERCEPTOR
    // ==========================================

    window.fetch = function (input, init) {
        let requestUrl = '';

        try {
            requestUrl =
                typeof input === 'string'
                    ? input
                    : input.url;

            addModel(requestUrl, 'Fetch');

        } catch (error) {
            // Abaikan request yang tidak bisa dibaca.
        }

        const responsePromise = originalFetch.apply(this, arguments);

        // Periksa respons JSON dari API Tripo.
        if (requestUrl.includes('tripo3d.ai')) {

            responsePromise.then(response => {
                try {
                    const contentType =
                        response.headers.get('content-type') || '';

                    if (contentType.includes('json')) {

                        response.clone()
                            .text()
                            .then(text => {
                                scanText(text, 'API Tripo');
                            })
                            .catch(() => {});
                    }

                } catch (error) {
                    // Tidak mengganggu request utama.
                }

            }).catch(() => {});
        }

        return responsePromise;
    };

    // ==========================================
    // 3. XMLHTTPREQUEST INTERCEPTOR
    // ==========================================

    XMLHttpRequest.prototype.open = function (method, url) {

        try {
            addModel(String(url), 'XMLHttpRequest');

            this.addEventListener('load', () => {
                try {
                    if (!String(url).includes('tripo3d.ai')) {
                        return;
                    }

                    let responseText = '';

                    if (
                        this.responseType === '' ||
                        this.responseType === 'text'
                    ) {
                        responseText = this.responseText;

                    } else if (this.responseType === 'json') {
                        responseText = JSON.stringify(this.response);
                    }

                    scanText(responseText, 'API XHR');

                } catch (error) {
                    // Abaikan respons yang tidak bisa dibaca.
                }
            });

        } catch (error) {
            // Jangan mengganggu XHR utama.
        }

        return originalXHROpen.apply(this, arguments);
    };

    // ==========================================
    // 4. PEMINDAIAN HALAMAN
    // ==========================================

    function scanPage() {
        let totalBefore = models.size;

        // Data SSR Nuxt
        const nuxt = document.getElementById('__NUXT_DATA__');

        if (nuxt) {
            scanText(nuxt.textContent, 'Nuxt');
        }

        // Resource Timing
        try {
            performance.getEntriesByType('resource')
                .forEach(entry => {
                    addModel(entry.name, 'Performance Scan');
                });
        } catch (error) {}

        // Script inline
        document.querySelectorAll('script:not([src])')
            .forEach(script => {

                const content = script.textContent;

                if (
                    content &&
                    content.length < CONFIG.maxScriptSize &&
                    content.includes('.glb')
                ) {
                    scanText(content, 'Script Inline');
                }
            });

        const totalFound = models.size - totalBefore;

        if (totalFound > 0) {
            setStatus(
                `Berhasil menemukan ${totalFound} model GLB baru.`
            );

        } else if (models.size === 0) {
            setStatus(
                'Belum ada model GLB ditemukan. Buka model di Tripo, lalu coba pindai kembali.'
            );

        } else {
            setStatus(
                `Pemindaian selesai. Total ${models.size} model ditemukan.`
            );
        }

        refreshUI();
    }

    // ==========================================
    // 5. MEMBUKA PLAYCANVAS
    // ==========================================

    function openViewer() {
        const url = getCurrentUrl();

        if (!url) return;

        const viewerUrl =
            CONFIG.playCanvasUrl + encodeURIComponent(url);

        window.open(
            viewerUrl,
            '_blank',
            'noopener,noreferrer'
        );

        setStatus(
            'Membuka PlayCanvas. URL model dikirim ke layanan PlayCanvas.'
        );
    }

    // ==========================================
    // 6. MENGUNDUH MODEL GLB
    // ==========================================

    async function downloadModel() {
        const url = getCurrentUrl();

        if (!url) {
            setStatus('Tidak ada model yang dipilih.');
            return;
        }

        btnDownload.disabled = true;
        btnDownload.textContent = 'Mengunduh...';

        setStatus('Sedang mengunduh model GLB...');

        try {
            // Menggunakan fetch asli agar tidak terkena interceptor.
            const response = await originalFetch(url);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const blob = await response.blob();

            if (!blob.size) {
                throw new Error('File kosong.');
            }

            const objectUrl = URL.createObjectURL(blob);

            const anchor = document.createElement('a');

            anchor.href = objectUrl;
            anchor.download = getFilename(url);

            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();

            setTimeout(() => {
                URL.revokeObjectURL(objectUrl);
            }, 5000);

            const sizeMB = (blob.size / 1048576).toFixed(2);

            setStatus(
                `Download berhasil! Ukuran file: ${sizeMB} MB.`
            );

        } catch (error) {

            setStatus(
                `Download gagal: ${error.message}. Mencoba membuka URL langsung.`
            );

            // Fallback jika server tidak mengizinkan CORS.
            window.open(
                url,
                '_blank',
                'noopener,noreferrer'
            );

        } finally {
            btnDownload.disabled = false;
            btnDownload.textContent = 'Unduh Model GLB';
        }
    }

    // ==========================================
    // 7. MEMPERBARUI DAFTAR MODEL
    // ==========================================

    function refreshUI() {
        if (!panel || !statusEl) return;

        const allModels = getSortedModels();

        if (!allModels.length) {
            listEl.style.display = 'none';
            btnViewer.style.display = 'none';
            btnDownload.style.display = 'none';

            return;
        }

        const previousValue = listEl.value;

        listEl.replaceChildren();

        allModels.forEach(model => {
            const option = document.createElement('option');

            const filename = getFilename(model.url);

            option.value = model.url;
            option.textContent =
                `[${model.kind.toUpperCase()}] ${filename}`;

            listEl.appendChild(option);
        });

        if (models.has(previousValue)) {
            listEl.value = previousValue;
        }

        listEl.style.display =
            allModels.length > 1 ? 'block' : 'none';

        btnViewer.style.display = 'block';
        btnDownload.style.display = 'block';

        const current =
            models.get(listEl.value) || allModels[0];

        setStatus(
            `${allModels.length} model ditemukan.\n` +
            `Jenis: ${current.kind.toUpperCase()}\n` +
            `Sumber: ${current.source}\n` +
            `URL: ${current.url}`
        );
    }

    // ==========================================
    // 8. MEMBANGUN PANEL
    // ==========================================

    function buildUI() {
        if (!document.body) return;

        if (document.getElementById(CONFIG.panelId)) return;

        panel = document.createElement('div');
        panel.id = CONFIG.panelId;

        panel.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            z-index: 2147483647;
            width: 300px;
            padding: 15px;
            box-sizing: border-box;
            background: #141418;
            color: #ffffff;
            border: 1px solid #34343e;
            border-radius: 12px;
            box-shadow: 0 6px 24px rgba(0,0,0,.55);
            font: 13px Arial, sans-serif;
        `;

        // HTML di bawah hanya berisi markup statis.
        panel.innerHTML = `
            <div style="
                font-size:15px;
                font-weight:bold;
                margin-bottom:12px;
            ">
                Tripo 3D Extractor
                <span style="color:#818cf8">v3</span>
            </div>

            <button id="t-scan" style="
                width:100%;
                padding:10px;
                margin-bottom:8px;
                background:#4f46e5;
                color:white;
                border:0;
                border-radius:7px;
                cursor:pointer;
                font-weight:bold;
            ">
                Pindai Model 3D
            </button>

            <select id="t-list" style="
                width:100%;
                padding:8px;
                margin-bottom:8px;
                background:#22222c;
                color:white;
                border:1px solid #444;
                border-radius:6px;
                display:none;
            "></select>

            <button id="t-viewer" style="
                width:100%;
                padding:10px;
                margin-bottom:8px;
                background:#059669;
                color:white;
                border:0;
                border-radius:7px;
                cursor:pointer;
                font-weight:bold;
                display:none;
            ">
                Buka di PlayCanvas
            </button>

            <button id="t-download" style="
                width:100%;
                padding:10px;
                background:#d97706;
                color:white;
                border:0;
                border-radius:7px;
                cursor:pointer;
                font-weight:bold;
                display:none;
            ">
                Unduh Model GLB
            </button>

            <div id="t-status" style="
                margin-top:12px;
                padding:9px;
                background:#20202a;
                border-radius:6px;
                color:#cbd5e1;
                font-size:11px;
                line-height:1.6;
                overflow-wrap:anywhere;
                white-space:pre-wrap;
            ">
                Buka model 3D di Tripo, lalu tekan tombol pindai.
            </div>

            <div style="
                margin-top:9px;
                color:#777;
                font-size:10px;
                text-align:center;
            ">
                Tripo 3D Extractor · Lokal
            </div>
        `;

        document.body.appendChild(panel);

        statusEl = panel.querySelector('#t-status');
        listEl = panel.querySelector('#t-list');

        btnViewer = panel.querySelector('#t-viewer');
        btnDownload = panel.querySelector('#t-download');

        panel.querySelector('#t-scan').addEventListener(
            'click',
            scanPage
        );

        btnViewer.addEventListener(
            'click',
            openViewer
        );

        btnDownload.addEventListener(
            'click',
            downloadModel
        );

        refreshUI();
    }

    // ==========================================
    // 9. MENJAGA PANEL TETAP ADA
    // ==========================================

    function initializeUI() {
        if (!document.body) return;

        buildUI();

        // Amati perubahan elemen langsung di body.
        // Tidak perlu menjalankan setInterval terus-menerus.
        const observer = new MutationObserver(() => {
            if (!document.getElementById(CONFIG.panelId)) {
                buildUI();
            }
        });

        observer.observe(document.body, {
            childList: true
        });

        scanPage();
    }

    // ==========================================
    // 10. INISIALISASI
    // ==========================================

    if (document.readyState === 'loading') {
        document.addEventListener(
            'DOMContentLoaded',
            initializeUI,
            { once: true }
        );

    } else {
        initializeUI();
    }

    window.addEventListener('load', scanPage, {
        once: true
    });

})();
