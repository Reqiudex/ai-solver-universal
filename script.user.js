// ==UserScript==
// @name         AI Solver Universal - PRO+ Extreme
// @namespace    http://tampermonkey.net/
// @version      13.0
// @description  Universal AI Solver con UI flotante, Drag & Drop y extracción multicanal.
// @author       Jorge Luciano & Antigravity AI
// @match        *://*/*
// @include      /^https?:\/\/localhost(:\d+)?\/.*$/
// @include      /^file:///.*$/
// @grant        GM_xmlhttpRequest
// @grant        GM_notification
// @grant        GM_setValue
// @grant        GM_getValue
// @connect      TU-TUNEL.ngrok-free.dev
// @connect      localhost
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';

    const CONFIG = {
        API_URL: 'https://TU-TUNEL.ngrok-free.dev/v1/procesar',
        TIMEOUT: 60000,
        HEADERS: {
            "Content-Type": "application/json",
            "ngrok-skip-browser-warning": "true"
        },
        THEMES: {
            dark: { primary: '#00ffa3', bg: 'rgba(18, 18, 18, 0.9)', text: '#ffffff', border: 'rgba(0, 255, 163, 0.4)' },
            light: { primary: '#ff4757', bg: 'rgba(255, 255, 255, 0.95)', text: '#2f3542', border: 'rgba(0, 0, 0, 0.1)' }
        }
    };

    const STYLES = `
        @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;600&display=swap');

        #alt-ai-solver {
            position: fixed;
            z-index: 2147483647;
            font-family: 'Outfit', sans-serif;
            user-select: none;
            right: 30px; bottom: 30px; /* Posición inicial */
        }

        .ai-panel {
            background: var(--ai-bg);
            backdrop-filter: blur(16px);
            border: 1px solid var(--ai-border);
            border-radius: 20px;
            padding: 18px;
            width: 280px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.5);
            margin-bottom: 15px;
            display: none;
            color: var(--ai-text);
            cursor: default;
        }

        .ai-panel.active { display: block; animation: slideIn 0.3s ease; }

        .ai-header {
            display: flex; justify-content: space-between; align-items: center;
            margin-bottom: 12px; cursor: move; /* Indicador de arrastre */
            padding-bottom: 8px; border-bottom: 1px solid var(--ai-border);
        }

        .ai-orb {
            width: 60px; height: 60px;
            background: var(--ai-primary);
            border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            cursor: pointer; box-shadow: 0 5px 20px rgba(0,0,0,0.3);
            transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
            float: right;
        }

        .ai-orb:hover { transform: scale(1.1); }
        .ai-orb svg { width: 28px; height: 28px; fill: #000; }

        .ai-content {
            font-size: 14px; max-height: 250px; overflow-y: auto;
            scrollbar-width: none; line-height: 1.5;
        }

        .ai-status-dot {
            width: 10px; height: 10px; border-radius: 50%;
            display: inline-block; margin-right: 8px;
        }
        .dot-idle { background: var(--ai-primary); }
        .dot-loading { background: #f1c40f; animation: pulse 1s infinite; }
        .dot-error { background: #ff4757; }

        .ai-highlight {
            background: rgba(0, 255, 163, 0.2) !important;
            border: 2px solid var(--ai-primary) !important;
            transition: all 0.3s ease;
        }

        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
        @keyframes slideIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
    `;

    const UI = {
        elements: {},
        isDarkMode: GM_getValue('ia_theme', 'dark') === 'dark',

        init() {
            const style = document.createElement('style');
            style.textContent = STYLES;
            document.head.appendChild(style);

            const container = document.createElement('div');
            container.id = 'alt-ai-solver';
            container.innerHTML = `
                <div class="ai-panel" id="ai-panel">
                    <div class="ai-header" id="ai-drag">
                        <span style="font-weight:600;"><span class="ai-status-dot dot-idle" id="ai-status"></span> AI SOLVER PRO+</span>
                        <span id="ai-close" style="cursor:pointer; font-size:20px;">&times;</span>
                    </div>
                    <div class="ai-content" id="ai-display">Listo para extraer...</div>
                </div>
                <div class="ai-orb" id="ai-solve-btn">
                    <svg viewBox="0 0 24 24"><path d="M12,2A10,10,0,1,0,22,12,10,10,0,0,0,12,2Zm0,18a8,8,0,1,1,8-8A8,8,0,0,1,12,20ZM13,7H11v6l5.25,3.15.75-1.23-4.5-2.67Z"/></svg>
                </div>
            `;
            document.body.appendChild(container);

            this.elements = {
                container,
                panel: document.getElementById('ai-panel'),
                display: document.getElementById('ai-display'),
                status: document.getElementById('ai-status'),
                btn: document.getElementById('ai-solve-btn'),
                drag: document.getElementById('ai-drag')
            };

            this.setupDragging();
            this.updateTheme();
            this.elements.btn.onclick = () => Actions.solve();
            document.getElementById('ai-close').onclick = () => this.togglePanel();

            if (GM_getValue('ai_open', true)) this.elements.panel.classList.add('active');
        },

        setupDragging() {
            let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
            this.elements.drag.onmousedown = (e) => {
                e.preventDefault();
                pos3 = e.clientX; pos4 = e.clientY;
                document.onmouseup = () => { document.onmouseup = null; document.onmousemove = null; };
                document.onmousemove = (e) => {
                    pos1 = pos3 - e.clientX; pos2 = pos4 - e.clientY;
                    pos3 = e.clientX; pos4 = e.clientY;
                    this.elements.container.style.bottom = "auto";
                    this.elements.container.style.right = "auto";
                    this.elements.container.style.top = (this.elements.container.offsetTop - pos2) + "px";
                    this.elements.container.style.left = (this.elements.container.offsetLeft - pos1) + "px";
                };
            };
        },

        updateTheme() {
            const theme = CONFIG.THEMES[this.isDarkMode ? 'dark' : 'light'];
            Object.keys(theme).forEach(key => {
                this.elements.container.style.setProperty(`--ai-${key}`, theme[key]);
            });
        },

        togglePanel() {
            const active = this.elements.panel.classList.toggle('active');
            GM_setValue('ai_open', active);
        },

        setOpacity(val) {
            this.elements.container.style.opacity = val;
            GM_setValue('ia_opacity', val);
        },

        updateDisplay(msg, type = 'idle') {
            this.elements.display.innerHTML = msg;
            this.elements.status.className = `ai-status-dot dot-${type}`;
        }
    };

    const Actions = {
        async solve() {
            UI.updateDisplay('⚡ Extrayendo datos...', 'loading');

            const question = this.extractQuestion();
            const options = this.extractOptions();

            if (!question || question.length < 5) {
                UI.updateDisplay('❌ No detecté una pregunta clara.', 'error');
                return;
            }

            GM_xmlhttpRequest({
                method: "POST",
                url: CONFIG.API_URL,
                headers: CONFIG.HEADERS,
                data: JSON.stringify({ pregunta: question, contexto: options }),
                onload: (res) => {
                    try {
                        const data = JSON.parse(res.responseText);
                        if (data.success) {
                            UI.updateDisplay(`<b>Sugerencia:</b><br>${data.respuesta}`, 'idle');
                            this.highlightAnswer(data.respuesta, data.texto_clave);
                        } else {
                            UI.updateDisplay(`ERR: ${data.error}`, 'error');
                        }
                    } catch (e) { UI.updateDisplay('ERR: Fallo de parsing', 'error'); }
                },
                onerror: () => UI.updateDisplay('OFFLINE: Revisa Ngrok', 'error')
            });
        },

        extractQuestion() {
            // Estrategia de búsqueda profunda
            const selectors = ['.qtext', '.question-text', 'h2', 'p b', '.enunciado', 'div[class*="question"]'];
            for (let s of selectors) {
                const el = document.querySelector(s);
                if (el && el.innerText.trim().length > 10) return el.innerText.trim();
            }
            // Fallback: texto más largo que termine en "?"
            const allP = Array.from(document.querySelectorAll('p, span, div'));
            const found = allP.find(el => el.innerText.includes('?') && el.innerText.length > 15);
            return found ? found.innerText : null;
        },

        extractOptions() {
            const optSelectors = ['label', '.answer div', '.option', 'li', 'td'];
            const found = Array.from(document.querySelectorAll(optSelectors.join(',')))
                .map(el => el.innerText.trim())
                .filter(t => t.length > 0 && t.length < 200);
            return [...new Set(found)].slice(0, 6).join(' | '); // Máximo 6 opciones para no saturar
        },

        highlightAnswer(ans, key) {
            const clean = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
            const target = clean(ans);

            document.querySelectorAll('.ai-highlight').forEach(e => e.classList.remove('ai-highlight'));

            const elements = document.querySelectorAll('label, div, span, li');
            for (let el of elements) {
                const txt = clean(el.innerText);
                if (txt && (txt === target || (key && el.innerText.toLowerCase().includes(key.toLowerCase())))) {
                    el.classList.add('ai-highlight');
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    break;
                }
            }
        }
    };

    // Hotkeys mejorados
    window.addEventListener('keydown', (e) => {
        if (!e.altKey) return;
        const keys = {
            'KeyZ': () => Actions.solve(),
            'KeyC': () => UI.togglePanel(),
            'KeyX': () => { UI.isDarkMode = !UI.isDarkMode; GM_setValue('ia_theme', UI.isDarkMode ? 'dark' : 'light'); UI.updateTheme(); },
            'KeyV': () => {
                let op = GM_getValue('ia_opacity', 0.9);
                op = op <= 0.3 ? 1 : op - 0.2;
                UI.setOpacity(op);
            }
        };
        if (keys[e.code]) { e.preventDefault(); keys[e.code](); }
    });

    UI.init();
})();