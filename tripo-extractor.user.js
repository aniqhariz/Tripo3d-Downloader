
// ==UserScript==
// @name         Tripo 3D Extractor + Viewer ID
// @namespace    http://tampermonkey.net/
// @version      4.2
// @description  Extractor model GLB Tripo dengan UI monochrome glassmorphism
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
    let nameInput = null;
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

    function getDisplayName(model) {
        if (!model) return 'model_tripo';

        return model.customName?.trim() || getFilename(model.url);
    }

    function getDownloadFilename(model) {
        let name = getDisplayName(model);

        // Hilangkan ekstensi GLB jika user sudah menambahkannya
        name = name.replace(/\.glb$/i, '');

        // Hilangkan karakter yang tidak valid untuk nama file
        name = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();

        return `${name || 'model_tripo'}.glb`;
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
            normal: '#E7E7E7',
            success: '#E7E7E7',
            error: '#E7E7E7',
            loading: '#E7E7E7'
        };

        statusEl.style.color = colors[type] || colors.normal;
    }

    // ==========================================
    // PENAMAAN MODEL
    // ==========================================

    function saveModelName() {
        const model = getCurrentModel();

        if (!model || !nameInput) return;

        const name = nameInput.value.trim();

        if (!name) {
            setStatus('Nama model tidak boleh kosong.', 'error');
            nameInput.focus();
            return;
        }

        model.customName = name;

        refreshUI();

        // Pastikan model yang sedang diedit tetap terpilih
        listEl.value = model.url;

        updateDetails();

        setStatus(`Nama model berhasil disimpan: ${name}`, 'success');
    }

    function syncNameInput() {
        const model = getCurrentModel();

        if (!nameInput) return;

        nameInput.value = model?.customName || '';
        nameInput.placeholder = model
            ? 'Masukkan nama model...'
            : 'Belum ada model';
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
            time: Date.now(),
            customName: ''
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

        detailsEl.querySelector('.te-detail-custom-name').textContent =
            model.customName || 'Belum diberi nama';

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
                `${index + 1}. ${getDisplayName(model)}`;

            listEl.appendChild(option);
        });

        if (models.has(previous)) {
            listEl.value = previous;
        }

        const hasModels = all.length > 0;

        listEl.disabled = !hasModels;
        btnViewer.disabled = !hasModels;
        btnDownload.disabled = !hasModels;

        panel.querySelector('.te-count').textContent = all.length;

        panel.querySelector('.te-empty').style.display =
            hasModels ? 'none' : 'block';

        listEl.style.display = hasModels ? 'block' : 'none';

        panel.querySelector('.te-name-section').style.display =
            hasModels ? 'block' : 'none';

        btnViewer.style.display = hasModels ? 'block' : 'none';
        btnDownload.style.display = hasModels ? 'block' : 'none';

        syncNameInput();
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
            anchor.download = getDownloadFilename(model);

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

            const maxLeft = Math.max(
                0,
                window.innerWidth - panel.offsetWidth
            );

            const maxTop = Math.max(
                0,
                window.innerHeight - panel.offsetHeight
            );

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
                Math.max(0, Math.min(
                    rect.left,
                    window.innerWidth - panel.offsetWidth
                ))
            }px`;

            panel.style.top = `${
                Math.max(0, Math.min(
                    rect.top,
                    window.innerHeight - panel.offsetHeight
                ))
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
                    <span class="te-version">V4.2</span>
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

                <div class="te-name-section" style="display:none">
                    <label class="te-name-label">NAMA MODEL</label>

                    <div class="te-name-row">
                        <input
                            class="te-name-input"
                            type="text"
                            maxlength="100"
                            placeholder="Masukkan nama model..."
                        />

                        <button class="te-name-save">Simpan</button>
                    </div>
                </div>

                <details class="te-details" style="display:none">
                    <summary>
                        <span>Detail Model</span>
                        <span class="te-chevron">⌄</span>
                    </summary>

                    <div class="te-detail-content">

                        <div class="te-field">
                            <span>Nama Custom</span>
                            <strong class="te-detail-custom-name"></strong>
                        </div>

                        <div class="te-field">
                            <span>Nama File Asli</span>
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
        // STYLE MONOCHROME GLASS
        // ======================================

        const style = document.createElement('style');

        style.textContent = `
            #${CONFIG.panelId} {
                --te-bg: #1E1E1E;
                --te-fg: #E7E7E7;
                --te-muted: rgba(231,231,231,.55);
                --te-border: rgba(231,231,231,.15);

                position: fixed;
                right: 24px;
                bottom: 24px;
                width: 340px;
                max-width: calc(100vw - 28px);
                z-index: 2147483647;

                color: var(--te-fg);
                background: rgba(30,30,30,.78);

                border: 1px solid var(--te-border);
                border-radius: 16px;

                box-shadow:
                    0 18px 55px rgba(0,0,0,.30),
                    inset 0 1px 0 rgba(231,231,231,.07);

                backdrop-filter: blur(24px) saturate(120%);
                -webkit-backdrop-filter: blur(24px) saturate(120%);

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
                border-bottom: 1px solid rgba(231,231,231,.09);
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
                border-radius: 10px;
                display: grid;
                place-items: center;
                font-size: 17px;
                font-weight: 800;
                color: #1E1E1E;
                background: #E7E7E7;
            }

            #${CONFIG.panelId} .te-title {
                font-size: 13px;
                font-weight: 700;
                letter-spacing: .1px;
                color: #E7E7E7;
            }

            #${CONFIG.panelId} .te-subtitle {
                margin-top: 3px;
                font-size: 9px;
                letter-spacing: 1.4px;
                color: rgba(231,231,231,.48);
            }

            #${CONFIG.panelId} .te-header-actions {
                display: flex;
                align-items: center;
                gap: 9px;
            }

            #${CONFIG.panelId} .te-version {
                font-size: 9px;
                color: #E7E7E7;
                background: rgba(231,231,231,.09);
                border: 1px solid rgba(231,231,231,.1);
                padding: 5px 7px;
                border-radius: 6px;
            }

            #${CONFIG.panelId} button {
                font-family: inherit;
                cursor: pointer;
                transition: background .2s ease,
                    transform .2s ease,
                    opacity .2s ease;
            }

            #${CONFIG.panelId} button:disabled {
                opacity: .35;
                cursor: not-allowed;
                transform: none;
            }

            #${CONFIG.panelId} .te-minimize {
                width: 27px;
                height: 27px;
                border-radius: 7px;
                color: #E7E7E7;
                background: rgba(231,231,231,.07);
                border: 1px solid var(--te-border);
                font-size: 17px;
            }

            #${CONFIG.panelId} .te-minimize:hover {
                background: rgba(231,231,231,.16);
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
                color: rgba(231,231,231,.57);
            }

            #${CONFIG.panelId} .te-count {
                padding: 4px 8px;
                border-radius: 20px;
                color: #1E1E1E;
                background: #E7E7E7;
                font-size: 10px;
                font-weight: 700;
            }

            #${CONFIG.panelId} .te-empty {
                padding: 20px 10px;
                text-align: center;
                border: 1px dashed rgba(231,231,231,.18);
                border-radius: 11px;
                color: #E7E7E7;
                font-size: 11px;
                margin-bottom: 12px;
                background: rgba(231,231,231,.025);
            }

            #${CONFIG.panelId} .te-empty-icon {
                font-size: 25px;
                color: rgba(231,231,231,.75);
                margin-bottom: 7px;
            }

            #${CONFIG.panelId} .te-empty small {
                display: block;
                color: rgba(231,231,231,.45);
                margin-top: 6px;
                font-size: 10px;
            }

            #${CONFIG.panelId} .te-button {
                width: 100%;
                border: 1px solid var(--te-border);
                border-radius: 9px;
                padding: 11px;
                font-size: 11px;
                font-weight: 650;
                color: #E7E7E7;
                background: rgba(231,231,231,.07);
            }

            #${CONFIG.panelId} .te-button:hover:not(:disabled) {
                background: rgba(231,231,231,.14);
                transform: translateY(-1px);
            }

            #${CONFIG.panelId} .te-scan {
                color: #1E1E1E;
                background: #E7E7E7;
                border-color: #E7E7E7;
                margin-bottom: 12px;
            }

            #${CONFIG.panelId} .te-scan:hover:not(:disabled) {
                background: #FFFFFF;
            }

            #${CONFIG.panelId} .te-scan span {
                margin-right: 6px;
                font-size: 15px;
            }

            #${CONFIG.panelId} .te-select {
                width: 100%;
                padding: 11px;
                margin-bottom: 10px;
                border: 1px solid var(--te-border);
                border-radius: 9px;
                outline: none;
                color: #E7E7E7;
                background: rgba(30,30,30,.85);
                font-size: 11px;
                cursor: pointer;
            }

            #${CONFIG.panelId} .te-select:focus {
                border-color: rgba(231,231,231,.45);
            }

            #${CONFIG.panelId} .te-select option {
                color: #E7E7E7;
                background: #1E1E1E;
            }

            /* CUSTOM NAME */

            #${CONFIG.panelId} .te-name-section {
                margin-bottom: 12px;
            }

            #${CONFIG.panelId} .te-name-label {
                display: block;
                margin-bottom: 7px;
                color: rgba(231,231,231,.55);
                font-size: 9px;
                font-weight: 700;
                letter-spacing: 1.2px;
            }

            #${CONFIG.panelId} .te-name-row {
                display: flex;
                gap: 7px;
            }

            #${CONFIG.panelId} .te-name-input {
                flex: 1;
                min-width: 0;
                padding: 10px;
                border-radius: 8px;
                border: 1px solid rgba(231,231,231,.15);
                outline: none;
                background: rgba(231,231,231,.06);
                color: #E7E7E7;
                font-family: inherit;
                font-size: 10px;
                user-select: text;
            }

            #${CONFIG.panelId} .te-name-input:focus {
                border-color: rgba(231,231,231,.5);
            }

            #${CONFIG.panelId} .te-name-input::placeholder {
                color: rgba(231,231,231,.35);
            }

            #${CONFIG.panelId} .te-name-save {
                padding: 0 12px;
                border: 1px solid #E7E7E7;
                border-radius: 8px;
                background: #E7E7E7;
                color: #1E1E1E;
                font-size: 10px;
                font-weight: 700;
            }

            #${CONFIG.panelId} .te-name-save:hover {
                background: #FFFFFF;
            }

            /* MODEL DETAILS */

            #${CONFIG.panelId} .te-details {
                margin-bottom: 12px;
                border: 1px solid var(--te-border);
                border-radius: 9px;
                background: rgba(231,231,231,.035);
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
                color: #E7E7E7;
                list-style: none;
            }

            #${CONFIG.panelId} .te-details summary::-webkit-details-marker {
                display: none;
            }

            #${CONFIG.panelId} .te-chevron {
                color: rgba(231,231,231,.65);
                transition: transform .2s ease;
            }

            #${CONFIG.panelId} .te-details[open] .te-chevron {
                transform: rotate(180deg);
            }

            #${CONFIG.panelId} .te-detail-content {
                padding: 0 12px 12px;
                border-top: 1px solid rgba(231,231,231,.09);
            }

            #${CONFIG.panelId} .te-field {
                padding-top: 10px;
            }

            #${CONFIG.panelId} .te-field > span {
                display: block;
                color: rgba(231,231,231,.48);
                font-size: 9px;
                margin-bottom: 5px;
            }

            #${CONFIG.panelId} .te-field strong {
                display: block;
                color: #E7E7E7;
                font-size: 10px;
                font-weight: 550;
                overflow-wrap: anywhere;
            }

            #${CONFIG.panelId} .te-detail-url {
                padding: 8px;
                border-radius: 7px;
                border: 1px solid rgba(231,231,231,.08);
                background: rgba(0,0,0,.2);
                color: rgba(231,231,231,.75);
                font-size: 9px;
                line-height: 1.5;
                overflow-wrap: anywhere;
                user-select: text;
                max-height: 90px;
                overflow-y: auto;
            }

            /* ACTIONS */

            #${CONFIG.panelId} .te-actions {
                display: flex;
                gap: 8px;
            }

            #${CONFIG.panelId} .te-viewer {
                color: #1E1E1E;
                background: #E7E7E7;
                border-color: #E7E7E7;
            }

            #${CONFIG.panelId} .te-viewer:hover:not(:disabled) {
                background: #FFFFFF;
            }

            #${CONFIG.panelId} .te-download {
                color: #E7E7E7;
                background: rgba(231,231,231,.07);
                border-color: rgba(231,231,231,.2);
            }

            #${CONFIG.panelId} .te-download:hover:not(:disabled) {
                background: rgba(231,231,231,.15);
            }

            /* STATUS */

            #${CONFIG.panelId} .te-status {
                display: flex;
                align-items: flex-start;
                gap: 8px;
                margin-top: 13px;
                padding: 10px;
                border-radius: 8px;
                background: rgba(231,231,231,.045);
                border: 1px solid rgba(231,231,231,.07);
                color: #E7E7E7;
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
                background: #E7E7E7;
                box-shadow: 0 0 7px rgba(231,231,231,.45);
            }

            #${CONFIG.panelId} .te-footer {
                margin-top: 13px;
                text-align: center;
                color: rgba(231,231,231,.35);
                font-size: 8px;
                letter-spacing: 1.1px;
            }

            #${CONFIG.panelId} .te-footer span {
                margin: 0 4px;
                color: #E7E7E7;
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
        nameInput = panel.querySelector('.te-name-input');

        // ======================================
        // EVENT
        // ======================================

        panel.querySelector('.te-scan').addEventListener(
            'click',
            scanPage
        );

        listEl.addEventListener('change', () => {
            syncNameInput();
            updateDetails();
        });

        panel.querySelector('.te-name-save').addEventListener(
            'click',
            saveModelName
        );

        nameInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                saveModelName();
            }
        });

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
