
// ==UserScript==
// @name         Tripo 3D Extractor + Viewer ID
// @namespace    http://tampermonkey.net/
// @version      4.0
// @description  Extractor model GLB Tripo dengan UI glassmorphism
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
        panelId: 'tripo-extractor-v4',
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

    const models = new Map();

    let panel = null;
    let statusEl = null;
    let listEl = null;
    let detailsEl = null;
    let btnViewer = null;
    let btnDownload = null;
    let contentEl = null;
    let minimized = false;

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

            if (parsed.protocol !== 'https:') return null;

            const path = parsed.pathname.toLowerCase();

            if (!path.endsWith('.glb')) return null;
            if (path.includes('point_cloud')) return null;

            if (path.includes('tripo_pbr_model')) return 'pbr';

            if (
                path.includes('tripo_texture') ||
                path.includes('tripo_model')
            ) return 'texture';

            if (path.includes('tripo_input')) return 'input';

            return 'other';

        } catch {
            return null;
        }
    }

    function getFilename(url) {
        try {
            const filename = new URL(url).pathname.split('/').pop();
            return decodeURIComponent(filename) || 'model_tripo.glb';
        } catch {
            return 'model_tripo.glb';
        }
    }

    function getTypeName(type) {
        const names = {
            pbr: 'PBR MODEL',
            texture: 'TEXTURE MODEL',
            input: 'INPUT MODEL',
            other: 'OTHER MODEL'
        };

        return names[type] || 'UNKNOWN';
    }

    function getSortedModels() {
        return [...models.values()].sort((a, b) =>
            RANK[b.kind] - RANK[a.kind] || b.time - a.time
        );
    }

    function getCurrentModel() {
        return models.get(listEl?.value) || getSortedModels()[0] || null;
    }

    function setStatus(message, type = 'normal') {
        if (!statusEl) return;

        statusEl.textContent = message;

        const colors = {
            normal: '#b9c3d4',
            success: '#86efac',
            error: '#fca5a5',
            loading: '#c4b5fd'
        };

        statusEl.style.color = colors[type] || colors.normal;
    }

    // ==========================================
    // PENANGKAPAN MODEL
    // ==========================================

    function addModel(rawUrl, source) {
        if (!rawUrl) return;

        let url;

        try {
            url = new URL(cleanUrl(rawUrl), location.href).href;
        } catch {
            return;
        }

        const kind = classifyUrl(url);

        if (!kind || models.has(url)) return;

        models.set(url, {
            url,
            kind,
            source,
            time: Date.now()
        });

        refreshUI();

        setStatus(
            `Model baru ditemukan: ${getFilename(url)}`,
            'success'
        );
    }

    function scanText(text, source) {
        if (!text || typeof text !== 'string') return;

        const matches = text.match(MODEL_PATTERN);

        if (matches) {
            matches.forEach(url => addModel(url, source));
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
        console.warn('[Tripo Extractor]', error);
    }

    // ==========================================
    // 2. FETCH
    // ==========================================

    window.fetch = function (input, init) {
        let requestUrl = '';

        try {
            requestUrl = typeof input === 'string'
                ? input
                : input?.url || String(input);

            addModel(requestUrl, 'Fetch');
        } catch {}

        const responsePromise = originalFetch.apply(this, arguments);

        if (requestUrl.includes('tripo3d.ai')) {
            responsePromise.then(response => {
                try {
                    const contentType =
                        response.headers.get('content-type') || '';

                    if (contentType.includes('json')) {
                        response.clone().text().then(text => {
                            scanText(text, 'API Tripo');
                        }).catch(() => {});
                    }
                } catch {}
            }).catch(() => {});
        }

        return responsePromise;
    };

    // ==========================================
    // 3. XMLHTTPREQUEST
    // ==========================================

    XMLHttpRequest.prototype.open = function (method, url) {
        try {
            const requestUrl = String(url);

            addModel(requestUrl, 'XMLHttpRequest');

            this.addEventListener('load', () => {
                try {
                    if (!requestUrl.includes('tripo3d.ai')) return;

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

                } catch {}
            });

        } catch {}

        return originalXHROpen.apply(this, arguments);
    };

    // ==========================================
    // 4. PEMINDAIAN HALAMAN
    // ==========================================

    function scanPage() {
        const before = models.size;

        const nuxt = document.getElementById('__NUXT_DATA__');

        if (nuxt) {
            scanText(nuxt.textContent, 'Nuxt');
        }

        try {
            performance.getEntriesByType('resource').forEach(entry => {
                addModel(entry.name, 'Performance Scan');
            });
        } catch {}

        document.querySelectorAll('script:not([src])').forEach(script => {
            const content = script.textContent;

            if (
                content &&
                content.length < CONFIG.maxScriptSize &&
                content.includes('.glb')
            ) {
                scanText(content, 'Script Inline');
            }
        });

        const found = models.size - before;

        if (found > 0) {
            setStatus(`${found} model baru berhasil ditemukan.`, 'success');
        } else if (models.size === 0) {
            setStatus(
                'Belum ada model ditemukan. Buka model 3D lalu pindai kembali.'
            );
        } else {
            setStatus(
                `Pemindaian selesai. Total ${models.size} model ditemukan.`,
                'success'
            );
        }

        refreshUI();
    }

    // ==========================================
    // 5. DETAIL MODEL
    // ==========================================

    function updateDetails() {
        const model = getCurrentModel();

        if (!model) {
            detailsEl.open = false;
            detailsEl.style.display = 'none';
            return;
        }

        detailsEl.style.display = 'block';

        detailsEl.querySelector('.te-detail-name').textContent =
            getFilename(model.url);

        detailsEl.querySelector('.te-detail-type').textContent =
            getTypeName(model.kind);

        detailsEl.querySelector('.te-detail-source').textContent =
            model.source;

        detailsEl.querySelector('.te-detail-time').textContent =
            new Date(model.time).toLocaleString('id-ID');

        detailsEl.querySelector('.te-detail-url').textContent =
            model.url;
    }

    // ==========================================
    // 6. UPDATE DAFTAR MODEL
    // ==========================================

    function refreshUI() {
        if (!panel || !listEl) return;

        const all = getSortedModels();
        const previous = listEl.value;

        listEl.replaceChildren();

        all.forEach((model, index) => {
            const option = document.createElement('option');

            option.value = model.url;
            option.textContent =
                `${index + 1}. ${getFilename(model.url)}`;

            listEl.appendChild(option);
        });

        if (models.has(previous)) {
            listEl.value = previous;
        }

        const hasModels = all.length > 0;

        listEl.disabled = !hasModels;
        btnViewer.disabled = !hasModels;
        btnDownload.disabled = !hasModels;

        const countEl = panel.querySelector('.te-count');
        countEl.textContent = all.length;

        const emptyEl = panel.querySelector('.te-empty');
        emptyEl.style.display = hasModels ? 'none' : 'block';

        listEl.style.display = hasModels ? 'block' : 'none';

        btnViewer.style.display = hasModels ? 'block' : 'none';
        btnDownload.style.display = hasModels ? 'block' : 'none';

        updateDetails();
    }

    // ==========================================
    // 7. PLAYCANVAS
    // ==========================================

    function openViewer() {
        const model = getCurrentModel();

        if (!model) return;

        const viewerUrl =
            CONFIG.playCanvasUrl + encodeURIComponent(model.url);

        const opened = window.open(
            viewerUrl,
            '_blank',
            'noopener,noreferrer'
        );

        setStatus(
            opened
                ? 'Membuka PlayCanvas. URL model dikirim ke layanan tersebut.'
                : 'Browser memblokir pop-up. Izinkan pop-up untuk menggunakan Viewer.',
            opened ? 'success' : 'error'
        );
    }

    // ==========================================
    // 8. DOWNLOAD MODEL
    // ==========================================

    async function downloadModel() {
        const model = getCurrentModel();

        if (!model) return;

        btnDownload.disabled = true;
        btnDownload.textContent = 'Mengunduh...';

        setStatus('Sedang mengunduh model GLB...', 'loading');

        try {
            const response = await originalFetch(model.url);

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
            anchor.download = getFilename(model.url);

            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();

            setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);

            setStatus(
                `Download berhasil! ${(blob.size / 1048576).toFixed(2)} MB`,
                'success'
            );

        } catch (error) {
            setStatus(
                `Download gagal: ${error.message}. Mencoba membuka URL langsung.`,
                'error'
            );

            window.open(
                model.url,
                '_blank',
                'noopener,noreferrer'
            );

        } finally {
            btnDownload.disabled = false;
            btnDownload.textContent = 'Unduh GLB';
        }
    }

    // ==========================================
    // 9. DRAGGABLE PANEL
    // ==========================================

    function enableDragging() {
        const header = panel.querySelector('.te-header');

        let dragging = false;
        let startX = 0;
        let startY = 0;
        let startLeft = 0;
        let startTop = 0;

        header.addEventListener('pointerdown', event => {
            if (event.target.closest('button')) return;
            if (event.button !== 0) return;

            const rect = panel.getBoundingClientRect();

            dragging = true;

            startX = event.clientX;
            startY = event.clientY;
            startLeft = rect.left;
            startTop = rect.top;

            panel.style.left = `${rect.left}px`;
            panel.style.top = `${rect.top}px`;
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';

            header.setPointerCapture(event.pointerId);

            event.preventDefault();
        });

        header.addEventListener('pointermove', event => {
            if (!dragging) return;

            const maxLeft = window.innerWidth - panel.offsetWidth;
            const maxTop = window.innerHeight - panel.offsetHeight;

            const left = Math.max(
                0,
                Math.min(maxLeft, startLeft + event.clientX - startX)
            );

            const top = Math.max(
                0,
                Math.min(maxTop, startTop + event.clientY - startY)
            );

            panel.style.left = `${left}px`;
            panel.style.top = `${top}px`;
        });

        function stopDragging() {
            dragging = false;
        }

        header.addEventListener('pointerup', stopDragging);
        header.addEventListener('pointercancel', stopDragging);

        window.addEventListener('resize', () => {
            const rect = panel.getBoundingClientRect();

            panel.style.left = `${
                Math.max(0, Math.min(rect.left,
                    window.innerWidth - panel.offsetWidth))
            }px`;

            panel.style.top = `${
                Math.max(0, Math.min(rect.top,
                    window.innerHeight - panel.offsetHeight))
            }px`;
        });
    }

    // ==========================================
    // 10. MEMBANGUN UI
    // ==========================================

    function buildUI() {
        if (!document.body) return;

        if (document.getElementById(CONFIG.panelId)) return;

        panel = document.createElement('div');
        panel.id = CONFIG.panelId;

        panel.innerHTML = `
            <div class="te-header">
                <div class="te-brand">
                    <div class="te-logo">T</div>

                    <div>
                        <div class="te-title">Tripo Extractor</div>
                        <div class="te-subtitle">3D MODEL TOOLKIT</div>
                    </div>
                </div>

                <div class="te-header-actions">
                    <span class="te-version">V4.0</span>
                    <button class="te-minimize" title="Minimalkan">−</button>
                </div>
            </div>

            <div class="te-content">

                <div class="te-section-label">
                    MODEL LIBRARY
                    <span class="te-count">0</span>
                </div>

                <div class="te-empty">
                    <div class="te-empty-icon">◇</div>
                    <div>Belum ada model ditemukan</div>
                    <small>Buka model 3D dan mulai pemindaian.</small>
                </div>

                <button class="te-button te-scan">
                    <span>⌕</span> Pindai Model 3D
                </button>

                <select class="te-select" style="display:none"></select>

                <details class="te-details" style="display:none">
                    <summary>
                        <span>Detail Model</span>
                        <span class="te-chevron">⌄</span>
                    </summary>

                    <div class="te-detail-content">

                        <div class="te-field">
                            <span>Nama File</span>
                            <strong class="te-detail-name"></strong>
                        </div>

                        <div class="te-field">
                            <span>Jenis Model</span>
                            <strong class="te-detail-type"></strong>
                        </div>

                        <div class="te-field">
                            <span>Sumber</span>
                            <strong class="te-detail-source"></strong>
                        </div>

                        <div class="te-field">
                            <span>Waktu Ditemukan</span>
                            <strong class="te-detail-time"></strong>
                        </div>

                        <div class="te-field te-url-field">
                            <span>URL Model</span>
                            <div class="te-detail-url"></div>
                        </div>

                    </div>
                </details>

                <div class="te-actions">
                    <button class="te-button te-viewer">
                        Buka Viewer
                    </button>

                    <button class="te-button te-download">
                        Unduh GLB
                    </button>
                </div>

                <div class="te-status">
                    <span class="te-status-dot"></span>
                    <span class="te-status-text">
                        Menunggu pemindaian...
                    </span>
                </div>

                <div class="te-footer">
                    TRIPO 3D EXTRACTOR <span>•</span> LOCAL TOOL
                </div>

            </div>
        `;

        // ======================================
        // STYLE
        // ======================================

        const style = document.createElement('style');

        style.textContent = `
            #${CONFIG.panelId} {
                position: fixed;
                right: 24px;
                bottom: 24px;
                width: 340px;
                max-width: calc(100vw - 28px);
                z-index: 2147483647;

                color: #f4f4f8;
                background: rgba(20, 21, 29, 0.78);

                border: 1px solid rgba(255,255,255,0.13);
                border-radius: 18px;

                box-shadow:
                    0 20px 60px rgba(0,0,0,0.35),
                    inset 0 1px 0 rgba(255,255,255,0.07);

                backdrop-filter: blur(24px) saturate(150%);
                -webkit-backdrop-filter: blur(24px) saturate(150%);

                font-family: Inter, -apple-system, BlinkMacSystemFont,
                    "Segoe UI", sans-serif;

                overflow: hidden;
                user-select: none;
                box-sizing: border-box;
            }

            #${CONFIG.panelId} *,
            #${CONFIG.panelId} *::before,
            #${CONFIG.panelId} *::after {
                box-sizing: border-box;
            }

            #${CONFIG.panelId} .te-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 15px 16px;
                cursor: grab;
                border-bottom: 1px solid rgba(255,255,255,0.08);
                touch-action: none;
            }

            #${CONFIG.panelId} .te-header:active {
                cursor: grabbing;
            }

            #${CONFIG.panelId} .te-brand {
                display: flex;
                align-items: center;
                gap: 11px;
            }

            #${CONFIG.panelId} .te-logo {
                width: 36px;
                height: 36px;
                border-radius: 11px;

                display: grid;
                place-items: center;

                font-size: 18px;
                font-weight: 800;
                color: white;

                background: linear-gradient(135deg,#8b7cff,#6252dc);
                box-shadow: 0 4px 15px rgba(110,90,255,.3);
            }

            #${CONFIG.panelId} .te-title {
                font-size: 13px;
                font-weight: 700;
                letter-spacing: .1px;
            }

            #${CONFIG.panelId} .te-subtitle {
                margin-top: 3px;
                font-size: 9px;
                letter-spacing: 1.4px;
                color: #888da4;
            }

            #${CONFIG.panelId} .te-header-actions {
                display: flex;
                align-items: center;
                gap: 9px;
            }

            #${CONFIG.panelId} .te-version {
                font-size: 9px;
                color: #aaa2ff;
                background: rgba(139,124,255,.13);
                padding: 5px 7px;
                border-radius: 6px;
            }

            #${CONFIG.panelId} button {
                font-family: inherit;
                cursor: pointer;
                transition: .2s ease;
            }

            #${CONFIG.panelId} button:disabled {
                opacity: .4;
                cursor: not-allowed;
            }

            #${CONFIG.panelId} .te-minimize {
                width: 27px;
                height: 27px;
                border-radius: 8px;
                color: #ddd;
                background: rgba(255,255,255,.08);
                border: 1px solid rgba(255,255,255,.08);
                font-size: 17px;
            }

            #${CONFIG.panelId} .te-minimize:hover {
                background: rgba(255,255,255,.17);
            }

            #${CONFIG.panelId} .te-content {
                padding: 16px;
            }

            #${CONFIG.panelId} .te-section-label {
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 12px;

                font-size: 9px;
                letter-spacing: 1.4px;
                font-weight: 700;
                color: #9295aa;
            }

            #${CONFIG.panelId} .te-count {
                padding: 4px 8px;
                border-radius: 20px;
                color: #c4b5fd;
                background: rgba(139,124,255,.15);
                font-size: 10px;
            }

            #${CONFIG.panelId} .te-empty {
                padding: 20px 10px;
                text-align: center;
                border: 1px dashed rgba(255,255,255,.13);
                border-radius: 12px;
                color: #c2c3d0;
                font-size: 11px;
                margin-bottom: 12px;
            }

            #${CONFIG.panelId} .te-empty-icon {
                font-size: 25px;
                color: #9183ff;
                margin-bottom: 7px;
            }

            #${CONFIG.panelId} .te-empty small {
                display: block;
                color: #777c91;
                margin-top: 6px;
                font-size: 10px;
            }

            #${CONFIG.panelId} .te-button {
                width: 100%;
                border: 1px solid rgba(255,255,255,.09);
                border-radius: 10px;
                padding: 11px;
                font-size: 11px;
                font-weight: 650;
                color: white;
                background: rgba(255,255,255,.07);
            }

            #${CONFIG.panelId} .te-button:hover:not(:disabled) {
                filter: brightness(1.2);
                transform: translateY(-1px);
            }

            #${CONFIG.panelId} .te-scan {
                background: linear-gradient(110deg,#7463ee,#6554d5);
                border-color: rgba(255,255,255,.13);
                box-shadow: 0 5px 17px rgba(105,84,220,.2);
                margin-bottom: 12px;
            }

            #${CONFIG.panelId} .te-scan span {
                margin-right: 6px;
                font-size: 15px;
            }

            #${CONFIG.panelId} .te-select {
                width: 100%;
                padding: 11px;
                margin-bottom: 10px;
                border: 1px solid rgba(255,255,255,.12);
                border-radius: 9px;
                outline: none;
                color: #f3f2ff;
                background: rgba(255,255,255,.07);
                font-size: 11px;
                cursor: pointer;
            }

            #${CONFIG.panelId} .te-select option {
                color: white;
                background: #242430;
            }

            #${CONFIG.panelId} .te-details {
                margin-bottom: 12px;
                border: 1px solid rgba(255,255,255,.09);
                border-radius: 10px;
                background: rgba(255,255,255,.035);
                overflow: hidden;
            }

            #${CONFIG.panelId} .te-details summary {
                padding: 11px 12px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: pointer;
                font-size: 10px;
                font-weight: 650;
                color: #d5d2ee;
                list-style: none;
            }

            #${CONFIG.panelId} .te-details summary::-webkit-details-marker {
                display: none;
            }

            #${CONFIG.panelId} .te-chevron {
                color: #9991dc;
                transition: transform .2s ease;
            }

            #${CONFIG.panelId} .te-details[open] .te-chevron {
                transform: rotate(180deg);
            }

            #${CONFIG.panelId} .te-detail-content {
                padding: 0 12px 12px;
                border-top: 1px solid rgba(255,255,255,.07);
            }

            #${CONFIG.panelId} .te-field {
                padding-top: 10px;
            }

            #${CONFIG.panelId} .te-field > span {
                display: block;
                color: #777e96;
                font-size: 9px;
                margin-bottom: 5px;
            }

            #${CONFIG.panelId} .te-field strong {
                display: block;
                color: #e5e4f1;
                font-size: 10px;
                font-weight: 550;
                overflow-wrap: anywhere;
            }

            #${CONFIG.panelId} .te-detail-type {
                color: #b6aaff !important;
            }

            #${CONFIG.panelId} .te-detail-url {
                padding: 8px;
                border-radius: 7px;
                background: rgba(0,0,0,.2);
                color: #a6a5c5;
                font-size: 9px;
                line-height: 1.5;
                overflow-wrap: anywhere;
                user-select: text;
                max-height: 90px;
                overflow-y: auto;
            }

            #${CONFIG.panelId} .te-actions {
                display: flex;
                gap: 8px;
            }

            #${CONFIG.panelId} .te-viewer {
                background: rgba(5,150,105,.17);
                border-color: rgba(16,185,129,.2);
                color: #86efac;
            }

            #${CONFIG.panelId} .te-download {
                background: rgba(217,119,6,.15);
                border-color: rgba(245,158,11,.2);
                color: #fcd38d;
            }

            #${CONFIG.panelId} .te-status {
                display: flex;
                align-items: flex-start;
                gap: 8px;
                margin-top: 13px;
                padding: 10px;
                border-radius: 8px;
                background: rgba(255,255,255,.045);
                color: #b9c3d4;
                font-size: 10px;
                line-height: 1.5;
                overflow-wrap: anywhere;
                user-select: text;
            }

            #${CONFIG.panelId} .te-status-dot {
                width: 6px;
                height: 6px;
                flex-shrink: 0;
                margin-top: 4px;
                border-radius: 50%;
                background: #9183ff;
                box-shadow: 0 0 8px rgba(145,131,255,.6);
            }

            #${CONFIG.panelId} .te-footer {
                margin-top: 13px;
                text-align: center;
                color: #656a7e;
                font-size: 8px;
                letter-spacing: 1.1px;
            }

            #${CONFIG.panelId} .te-footer span {
                margin: 0 4px;
                color: #9183ff;
            }

            #${CONFIG.panelId}.te-minimized .te-content {
                display: none;
            }

            #${CONFIG.panelId}.te-minimized .te-header {
                border-bottom: 0;
            }

            @media (prefers-reduced-motion: reduce) {
                #${CONFIG.panelId} button,
                #${CONFIG.panelId} .te-chevron {
                    transition: none;
                }
            }
        `;

        document.head?.appendChild(style);
        document.body.appendChild(panel);

        // ======================================
        // REFERENSI ELEMEN
        // ======================================

        statusEl = panel.querySelector('.te-status-text');
        listEl = panel.querySelector('.te-select');
        detailsEl = panel.querySelector('.te-details');

        btnViewer = panel.querySelector('.te-viewer');
        btnDownload = panel.querySelector('.te-download');
        contentEl = panel.querySelector('.te-content');

        // ======================================
        // EVENT
        // ======================================

        panel.querySelector('.te-scan').addEventListener(
            'click',
            scanPage
        );

        listEl.addEventListener('change', updateDetails);

        btnViewer.addEventListener('click', openViewer);
        btnDownload.addEventListener('click', downloadModel);

        panel.querySelector('.te-minimize').addEventListener(
            'click',
            () => {
                minimized = !minimized;

                panel.classList.toggle('te-minimized', minimized);

                panel.querySelector('.te-minimize').textContent =
                    minimized ? '+' : '−';

                panel.querySelector('.te-minimize').title =
                    minimized ? 'Buka panel' : 'Minimalkan';
            }
        );

        enableDragging();
        refreshUI();
    }

    // ==========================================
    // 11. INISIALISASI
    // ==========================================

    function initializeUI() {
        if (!document.body) return;

        buildUI();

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
