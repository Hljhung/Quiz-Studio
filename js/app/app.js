/* ============================================================================
 *  MODULE: js/app/app.js — KHỞI TẠO, TAB, MENU & LƯU TRỮ DỰ ÁN
 *  ---------------------------------------------------------------------------
 *  Vai trò:
 *    - setupTopBarEvents(): nút cờ xanh (chạy quiz), nút dừng, nút quay lại,
 *      nút xem kết quả.
 *    - setupTabs(): đổi tab "Code" / "Câu hỏi" ở cột toolbox.
 *    - setupMenus(): menu File (mới/lưu/mở/xuất/nhập) và menu Setting.
 *    - Lưu trữ: localStorage + xuất/nhập JSON.
 *    - renderQuestionList(): danh sách câu hỏi ở tab "Câu hỏi".
 *    - init(): điểm khởi động DUY NHẤT của ứng dụng.
 *  Ghi chú cho AI:
 *    - Không dùng bundler: các file JS là classic script dùng chung phạm vi
 *      toàn cục, nạp theo đúng thứ tự khai báo trong index.html.
 *    - Dữ liệu lưu xuống localStorage/JSON có chứa data.program (khối lệnh).
 *      deserializeProject() sao chép nguyên vẹn mọi khoá của data, và
 *      QuizCoding.ensureProgram() sẽ nâng cấp dự án cũ khi mở bảng cấu hình.
 * ========================================================================== */


/* ------------------------------------------------------------
 *  8. KHỞI TẠO ỨNG DỤNG
 * ------------------------------------------------------------ */

/**
 * Gắn sự kiện cho các nút trên thanh điều hướng.
 */
function setupTopBarEvents() {
    // Nút bắt đầu: chuyển sang chế độ chơi (nếu đang chơi thì chơi lại từ đầu)
    DOM.startBtn.addEventListener('click', function () {
        if (DOM.playerView.style.display === 'flex') {
            startQuiz();
            return;
        }
        startQuiz();
    });

    const ghostBtn = document.getElementById('ghost-arena-btn');
    if (ghostBtn) {
        ghostBtn.addEventListener('click', function () {
            if (typeof openGhostLobbyModal === 'function') openGhostLobbyModal();
        });
    }

    // Nút quay lại builder trong màn hình chơi
    DOM.backBtn.addEventListener('click', stopQuiz);

    // Nút xem kết quả trong màn hình chơi
    if (DOM.resultBtn) {
        DOM.resultBtn.addEventListener('click', function () {
            const answered = playerResults.filter(function (r) { return r !== undefined; }).length;
            if (answered === 0) {
                showToast('⚠️ Bạn chưa trả lời câu nào. Hãy kiểm tra đáp án trước nhé!');
                return;
            }
            showResultScreen();
        });
    }
}

/**
 * Đưa vùng làm việc về vị trí giữa khi vừa tải trang.
 */
function centerWorkspace() {
    const targetScrollLeft = (DOM.canvas.offsetWidth - DOM.workspace.clientWidth) / 2;
    DOM.workspace.scrollLeft = Math.max(0, targetScrollLeft);
    DOM.workspace.scrollTop = 0;
}

/**
 * Hàm khởi tạo chính, chạy khi trang vừa tải xong.
 */
function init() {
    setupBlockListDrag();
    setupWorkspaceDrop();
    setupPan();
    setupZoom();

    // Bản 2.7: bật thao tác cảm ứng (chạm-đặt, kéo cảm ứng, pan & pinch-zoom).
    // Nhánh này CHỈ hoạt động với con trỏ ngón tay ⇒ không ảnh hưởng chuột.
    if (typeof setupTouchSupport === 'function') {
        setupTouchSupport();
    }

    setupTopBarEvents();
    setupTabs();
    setupMenus();

    // Bản 2.7: nút thu gọn toolbox + nút toàn màn hình
    setupToolboxToggle();
    setupFullscreenToggle();

    // Gắn sự kiện cho modal cấu hình (bản 2.3): Lưu/Huỷ/Đóng + 2 tab.
    if (typeof initEditorModalHooks === 'function') {
        initEditorModalHooks();
    }

    // Đồng bộ kích thước khung cuộn với mức zoom hiện tại (bản 2.0)
    applyWorkspaceScale();

    // Gắn sự kiện nhập dự án từ tệp
    const importInput = document.getElementById('import-file-input');
    if (importInput) {
        importInput.addEventListener('change', function () {
            if (importInput.files && importInput.files[0]) {
                handleImportFile(importInput.files[0]);
            }
        });
    }

    // Vẽ sân khấu và bảng thuộc tính ban đầu
    refreshStageAndProperties();

    // Căn giữa vùng làm việc
    centerWorkspace();
    rememberWorkspaceState();

    if (typeof ghostDbGet === 'function') {
        const initialCheckpoint = workspaceCheckpoint;
        ghostDbGet('ghostSettings', 'default').then(function (savedGhost) {
            if (!savedGhost || workspaceCheckpoint !== initialCheckpoint || hasUnsavedWorkspace()) return;
            settings.bots = savedGhost.enabled !== false;
            settings.botCount = Math.max(1, Math.min(20, parseInt(savedGhost.ghostCount, 10) || 4));
            settings.ghostMode = savedGhost.mode === 'replay' ? 'replay' : 'mix';
            syncSettingsUI();
            rememberWorkspaceState();
        }).catch(function (error) {
            showToast('❌ Không đọc được cài đặt Ghost Arena: ' + error.message);
        });
    }

    /* ------------------------------------------------------------
     *  BẢN 2.8: KHỞI TẠO LỚP GIAO DIỆN ĐIỆN THOẠI
     *  ------------------------------------------------------------
     *  Được gọi SAU CÙNG để chắc chắn mọi thành phần PC đã sẵn sàng.
     *  Lớp mobile:
     *    - Tự ẩn/hiện theo bề rộng màn hình (ngưỡng 1000px).
     *    - Dùng CHUNG `blocks[]`, `BLOCK_TYPES`, form cấu hình, engine khối lệnh
     *      và Player của PC ⇒ không có state riêng, không lệch dữ liệu.
     *  - Các hàm được bảo vệ bằng `typeof ... === 'function'` để nếu tệp
     *    mobile chưa được nạp thì ứng dụng PC vẫn chạy bình thường.
     *  ------------------------------------------------------------ */
    if (typeof initMobileUI === 'function') {
        initMobileUI();
    }
    if (typeof setupMobileResize === 'function') {
        setupMobileResize();
    }
    if (typeof setupMobileSheetEvents === 'function') {
        setupMobileSheetEvents();
    }
}

/* ------------------------------------------------------------
 *  9. TAB, MENU FILE/SETTING & LƯU TRỮ DỰ ÁN
 * ------------------------------------------------------------ */

/** Thu gọn bảng công cụ desktop mà vẫn giữ tab và danh sách đang cuộn. */
function setupToolboxToggle() {
    const btn = document.getElementById('toolbox-toggle-btn');
    const pane = document.getElementById('toolbox-pane');
    if (!btn || !pane) return;

    btn.addEventListener('click', function () {
        const collapsed = pane.classList.toggle('is-collapsed');
        btn.title = collapsed ? 'Mở bảng công cụ' : 'Thu gọn bảng công cụ';
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-expanded', String(!collapsed));

        if (typeof fitStagePlayerPreview === 'function') fitStagePlayerPreview();
    });
}

/**
 * Gắn sự kiện cho nút bật / tắt chế độ toàn màn hình.
 *
 * Trạng thái toàn màn hình được theo dõi bằng sự kiện `fullscreenchange`
 * của trình duyệt ⇒ nút luôn hiển thị đúng trạng thái thực tế.
 */
function setupFullscreenToggle() {
    const btn = document.getElementById('fullscreen-btn');
    if (!btn) return;

    /** Cập nhật biểu tượng + nhãn của nút theo trạng thái toàn màn hình. */
    function syncButton() {
        const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
        btn.textContent = active ? '⤡' : '⛶';
        btn.title = active ? 'Tắt toàn màn hình' : 'Bật toàn màn hình';
        btn.setAttribute('aria-label', btn.title);
        btn.classList.toggle('is-fullscreen', active);
    }

    btn.addEventListener('click', function (e) {
        e.stopPropagation();

        const active = !!(document.fullscreenElement || document.webkitFullscreenElement);

        if (active) {
            // Đang ở toàn màn hình ⇒ thoát ra
            if (document.exitFullscreen) {
                document.exitFullscreen();
            } else if (document.webkitExitFullscreen) {
                document.webkitExitFullscreen();
            }
            return;
        }

        // Chưa ở toàn màn hình ⇒ bật lên
        const target = document.documentElement;
        if (target.requestFullscreen) {
            target.requestFullscreen().catch(function () {
                showToast('⚠️ Trình duyệt không cho phép bật toàn màn hình.');
            });
        } else if (target.webkitRequestFullscreen) {
            target.webkitRequestFullscreen();
        } else {
            showToast('⚠️ Trình duyệt không hỗ trợ toàn màn hình.');
        }
    });

    // Theo dõi trạng thái thực tế (người dùng có thể tắt bằng phím Esc)
    document.addEventListener('fullscreenchange', syncButton);
    document.addEventListener('webkitfullscreenchange', syncButton);
    syncButton();
}

/** Tuỳ chọn của dự án */
const settings = {
    symbolSubject: 'math',
    useTimer: true,       // Có dùng thanh thời gian đếm ngược hay không
    shuffle: false,       // Xáo trộn câu hỏi khi chơi
    instantScore: true,   // Hiện điểm ngay khi trả lời
    fx: true,             // Bản 2.2: hiệu ứng nền (icon rơi) khi chơi
    bots: true,           // Bản 2.9: thi đấu với người chơi giả
    botCount: 4,          // Bản 2.9: số người chơi giả (1–8)
    botLevel: 'mixed',    // Tương thích dự án cũ
    ghostMode: 'mix',     // 'mix' (70/30 theo tính cách) | 'replay' (tái hiện lịch sử)
    ghostSeed: ''         // Seed cố định (rỗng = tự sinh mỗi trận)
};

/** Khoá lưu trữ trong trình duyệt */
const STORAGE_KEY = 'scratch-quiz-builder-project';

/**
 * Gắn sự kiện cho các tab trong cột toolbox.
 */
function setupTabs() {
    const tabs = document.querySelectorAll('.tab-btn');
    const panels = document.querySelectorAll('[data-panel]');

    tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            const name = tab.dataset.tab;

            // Đánh dấu tab đang chọn
            tabs.forEach(function (t) { t.classList.remove('active'); });
            tab.classList.add('active');

            // Hiện panel tương ứng
            panels.forEach(function (p) {
                p.hidden = (p.dataset.panel !== name);
            });
        });
    });
}

/**
 * Gắn sự kiện cho menu File và menu Setting.
 */
function setupMenus() {
    const fileBtn = document.getElementById('file-menu-btn');
    const fileMenu = document.getElementById('file-menu');
    const setBtn = document.getElementById('setting-menu-btn');
    const setMenu = document.getElementById('setting-menu');

    setMenu.prepend(QuizSymbols.setting());
    new MutationObserver(() => fileBtn.setAttribute('aria-expanded', String(!fileMenu.hidden)))
        .observe(fileMenu, { attributes: true, attributeFilter: ['hidden'] });
    document.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        if (!fileMenu.hidden) { fileMenu.hidden = true; fileBtn.focus(); }
        if (!setMenu.hidden) { setMenu.hidden = true; setBtn.focus(); }
        if (typeof MobileDOM !== 'undefined' && MobileDOM.menu && !MobileDOM.menu.hidden) {
            MobileDOM.menu.hidden = true;
            MobileDOM.menuBtn.focus();
        }
    });

    // Mở/đóng menu khi bấm nút
    fileBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const willOpen = fileMenu.hidden;
        fileMenu.hidden = !willOpen;
        setMenu.hidden = true;
    });

    setBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        const willOpen = setMenu.hidden;
        setMenu.hidden = !willOpen;
        fileMenu.hidden = true;
    });

    // Bấm ra ngoài thì đóng tất cả menu
    document.addEventListener('click', function () {
        fileMenu.hidden = true;
        setMenu.hidden = true;
    });

    // Ngăn menu đóng khi bấm bên trong nó
    [fileMenu, setMenu].forEach(function (menu) {
        menu.addEventListener('click', function (e) { e.stopPropagation(); });
    });

    // Các mục trong menu File
    fileMenu.addEventListener('click', function (e) {
        const item = e.target.closest('.menu-item');
        if (!item) return;
        fileMenu.hidden = true;
        handleFileAction(item.dataset.action);
    });

    // Các tuỳ chọn trong menu Setting
    const timerChk = document.getElementById('setting-timer');
    const shuffleChk = document.getElementById('setting-shuffle');
    const instantChk = document.getElementById('setting-instant-score');

    timerChk.addEventListener('change', function () {
        settings.useTimer = timerChk.checked;
    });
    shuffleChk.addEventListener('change', function () {
        settings.shuffle = shuffleChk.checked;
    });
    instantChk.addEventListener('change', function () {
        settings.instantScore = instantChk.checked;
    });

    // Bản 2.2: bật/tắt hiệu ứng nền (icon rơi) khi chơi
    const fxChk = document.getElementById('setting-fx');
    if (fxChk) {
        fxChk.addEventListener('change', function () {
            settings.fx = fxChk.checked;
            if (DOM.playerView.style.display === 'flex') {
                if (settings.fx) startFallingIcons();
                else stopFallingIcons();
            }
        });
    }

    // Bản 2.9: người chơi giả (áp dụng từ ván chơi kế tiếp)
    const botsChk = document.getElementById('setting-bots');
    const botCountSel = document.getElementById('setting-bot-count');
    const botLevelSel = document.getElementById('setting-bot-level');
    if (botsChk) {
        botsChk.addEventListener('change', function () {
            settings.bots = botsChk.checked;
            syncSettingsUI();
        });
    }
    if (botCountSel) {
        botCountSel.addEventListener('change', function () {
            settings.botCount = Math.max(1, Math.min(20, parseInt(botCountSel.value, 10) || 4));
            if (typeof QuizGhostDB !== 'undefined') {
                saveCurrentGhostSettings();
            }
        });
    }
    if (botLevelSel) {
        botLevelSel.addEventListener('change', function () {
            settings.botLevel = botLevelSel.value || 'mixed';
        });
    }
    const ghostModeSel = document.getElementById('setting-ghost-mode');
    if (ghostModeSel) {
        ghostModeSel.addEventListener('change', function () {
            settings.ghostMode = ghostModeSel.value === 'replay' ? 'replay' : 'mix';
            if (typeof QuizGhostDB !== 'undefined') {
                saveCurrentGhostSettings();
            }
        });
    }
    const openLobbyBtn = document.getElementById('setting-ghost-lobby-btn');
    if (openLobbyBtn) openLobbyBtn.addEventListener('click', function () {
        setMenu.hidden = true;
        if (typeof openGhostLobbyModal === 'function') openGhostLobbyModal();
    });
    const openTop20Btn = document.getElementById('setting-ghost-top20-btn');
    if (openTop20Btn) openTop20Btn.addEventListener('click', function () {
        setMenu.hidden = true;
        if (typeof openGhostLeaderboardModal === 'function') openGhostLeaderboardModal();
    });
}

/**
 * Xử lý các thao tác trong menu File.
 * @param {string} action - hành động cần thực hiện
 */
function handleFileAction(action) {
    switch (action) {
        case 'library': return QuizLibrary.open();
        case 'new':    if (confirmWorkspaceReplacement()) newProject(); break;
        case 'save':   saveProjectToStorage(); break;
        case 'load':   loadProjectFromStorage(); break;
        case 'export': exportProjectToFile(); break;
        case 'append-json': openQuizAppendDialog(); break;
        case 'append-history': showAppendHistory(); break;
        case 'import': openImportDialog(); break;
        case 'toggle-bots':
            // Bản 2.9: bật/tắt người chơi giả (dùng cho menu của giao diện điện thoại)
            settings.bots = !settings.bots;
            syncSettingsUI();
            showToast(settings.bots ? '🤖 Đã bật người chơi giả.' : '🤖 Đã tắt người chơi giả.');
            if (typeof scheduleAutoSave === 'function') scheduleAutoSave();
            break;
        case 'ghost-lobby':
            if (typeof openGhostLobbyModal === 'function') openGhostLobbyModal();
            break;
        case 'ghost-top20':
            if (typeof openGhostLeaderboardModal === 'function') openGhostLeaderboardModal();
            break;
        case 'ghost-data':
            if (typeof openGhostDataModal === 'function') openGhostDataModal();
            break;
    }
}

/**
 * Tạo dự án mới: xoá toàn bộ khối trong vùng làm việc.
 */
function newProject() {
    settings.symbolSubject = 'math';
    syncSettingsUI();
    blocks.slice().forEach(function (b) { removeBlock(b); });
    setWorkspaceTitle(DOM.projectTitle.defaultValue);
    if (typeof ensureCurrentQuizId === 'function') { currentQuizId = ''; ensureCurrentQuizId(); }
    if (typeof resetMobileAutoSave === 'function') resetMobileAutoSave();
    if (typeof renderMobileQuestionList === 'function') renderMobileQuestionList();
    rememberWorkspaceState();
    if (typeof QuizAppendHistory !== 'undefined') QuizAppendHistory.opened();
    showToast('🆕 Đã tạo dự án mới.');
}

let workspaceCheckpoint = null;
let workspaceImportSource = null;

function setWorkspaceTitle(title) {
    DOM.projectTitle.value = title;
    if (typeof MobileDOM !== 'undefined' && MobileDOM.title) MobileDOM.title.value = title;
}

function rememberWorkspaceState(project = serializeProject()) {
    workspaceCheckpoint = JSON.stringify(project);
    workspaceImportSource = null;
}

function hasUnsavedWorkspace() {
    if (!workspaceCheckpoint) return blocks.length > 0 || DOM.projectTitle.value !== DOM.projectTitle.defaultValue;
    return JSON.stringify(serializeProject()) !== workspaceCheckpoint;
}

function confirmWorkspaceReplacement() {
    return !hasUnsavedWorkspace()
        || window.confirm('Bộ đề đang mở có thay đổi chưa lưu. Bỏ các thay đổi này để tiếp tục?');
}

/**
 * Chuyển toàn bộ trạng thái dự án thành đối tượng JSON thuần.
 * @returns {Object} dữ liệu dự án
 */
function serializeProject() {
    return {
        quizId: typeof ensureCurrentQuizId === 'function' ? ensureCurrentQuizId() : '',
        title: DOM.projectTitle.value,
        settings: {
            symbolSubject: settings.symbolSubject,
            useTimer: settings.useTimer,
            shuffle: settings.shuffle,
            instantScore: settings.instantScore,
            fx: settings.fx,
            bots: settings.bots,
            botCount: settings.botCount,
            botLevel: settings.botLevel,
            ghostMode: settings.ghostMode,
            ghostSeed: settings.ghostSeed
        },
        blocks: blocks.map(function (b) {
            return {
                id: b.id,
                type: b.type,
                x: Math.round(b.x),
                y: Math.round(b.y),
                data: JSON.parse(JSON.stringify(b.data))
            };
        })
    };
}

// Chỉ hiển thị thông báo cố định; lỗi phân tích JSON có thể chứa một phần nội dung tệp.
class QuizProjectFileError extends Error {}

function quizProjectOpenMessage(info) {
    if (info.kind === 'ghostBackup') {
        const menu = isMobileView() ? '⋯' : 'Tệp';
        return 'Đây là bản sao lưu Ghost Arena. Chọn ' + menu + ' → Sao lưu / Nhập dữ liệu để xem trước.';
    }
    if (info.kind === 'privateBackup') return 'Đây là bản sao lưu riêng của một bộ đề. Chọn Sao lưu / Nhập dữ liệu để khôi phục riêng.';
    if (info.kind === 'question') return 'Tệp chứa một câu hỏi. Để mở bộ đề, hãy chọn tệp dự án.';
    if (info.kind === 'questions') return (info.legacy ? 'Tệp chứa một mảng câu hỏi.' : 'Đây là gói câu hỏi.')
        + ' Để mở bộ đề, hãy chọn tệp dự án.';
    switch (info.error) {
        case 'conflicting-markers': return 'Tệp có dấu hiệu của nhiều loại dữ liệu. Hãy kiểm tra lại tệp nguồn.';
        case 'unsupported-version': return 'Tệp thiếu phiên bản định dạng hợp lệ hoặc dùng phiên bản chưa được hỗ trợ.';
        case 'unknown-app':
        case 'unknown-format':
        case 'missing-format': return 'Không nhận diện được loại tệp Quiz Studio.';
        case 'invalid-backup': return 'Cấu trúc bản sao lưu không hợp lệ.';
        case 'invalid-question':
        case 'invalid-questions':
        case 'invalid-blocks': return 'Cấu trúc câu hỏi hoặc luật chấm trong tệp không được hỗ trợ.';
        default: return 'Tệp dự án không hợp lệ.';
    }
}

/** Kiểm dữ liệu trước khi hỏi thay bộ đích. Trả false nếu người dùng hủy. */
function deserializeProject(project, confirmReplacement, source) {
    const info = classifyQuizImport(project);
    if (info.kind !== 'project' && info.kind !== 'blocks') throw new QuizProjectFileError(quizProjectOpenMessage(info));
    if (confirmReplacement && !confirmReplacement()) return false;
    const items = project.blocks.map(rawItem => {
        const perBlank = rawItem.type === 'dropdown' && !Object.hasOwn(rawItem.data,'options') && !Object.hasOwn(rawItem.data,'optionsText')
            && Array.isArray(rawItem.data.blanks) && rawItem.data.blanks.length && rawItem.data.blanks.every(blank => Array.isArray(blank?.options));
        const item = migrateLegacyBlock(structuredClone(rawItem));
        const defaults = BLOCK_TYPES[item.type].create();
        if (perBlank) {
            delete defaults.options;
            delete item.data.options;
        }
        item.data = { ...defaults, ...item.data };
        QuizCoding.ensureProgram(item.data);
        return item;
    });

    // Giữ các khối cũ cho đến khi đã dựng và kiểm tra toàn bộ dự án mới.
    const previous = blocks.splice(0);
    const seenIds = new Set();
    try {
        items.forEach(function (item) {
            const block = createBlock(item.type, item.x || 0, item.y || 0, true);
            const desiredId = item.id == null ? '' : String(item.id);
            if (desiredId && !seenIds.has(desiredId)) {
                block.id = desiredId;
                block.el.dataset.id = desiredId;
            }
            seenIds.add(block.id);
            const numericId = /^block-(\d+)$/.exec(block.id);
            if (numericId && Number.isSafeInteger(Number(numericId[1]))) {
                blockIdCounter = Math.max(blockIdCounter, Number(numericId[1]));
            }
            block.data = item.data;
            ensureQuestionIdentity(block);
            renderBlock(block);
        });
        if (blocks.length !== items.length || blocks.some(block => block.el.parentNode !== DOM.content)) {
            throw new Error('Không dựng được đầy đủ câu hỏi.');
        }
    } catch (error) {
        blocks.slice().forEach(block => removeBlock(block,true));
        blocks.push(...previous);
        refreshStageAndProperties();
        throw error;
    }
    const restored = blocks.splice(0);
    blocks.push(...previous);
    previous.forEach(block => removeBlock(block,true));
    blocks.push(...restored);

    if (typeof ensureCurrentQuizId === 'function') {
        currentQuizId = '';
        ensureCurrentQuizId(project.quizId);
    }
    setWorkspaceTitle(project.title == null ? DOM.projectTitle.defaultValue : project.title);

    settings.symbolSubject = QuizSymbols.normalize(project.settings?.symbolSubject);
    settings.ghostSeed = String(project.settings?.ghostSeed ?? '');
    if (project.settings) {
        settings.useTimer = project.settings.useTimer !== false;
        settings.shuffle = !!project.settings.shuffle;
        settings.instantScore = project.settings.instantScore !== false;
        settings.fx = project.settings.fx !== false;
        settings.bots = project.settings.bots !== false;
        settings.botCount = Math.max(1, Math.min(20, parseInt(project.settings.botCount, 10) || 4));
        settings.ghostMode = project.settings.ghostMode === 'replay' ? 'replay' : 'mix';
        settings.botLevel = ['easy', 'medium', 'hard', 'mixed'].indexOf(project.settings.botLevel) !== -1
            ? project.settings.botLevel : 'mixed';
    }
    syncSettingsUI();

    sortBlocksByPosition();
    refreshStageAndProperties();
    if (typeof resetMobileAutoSave === 'function') resetMobileAutoSave();
    if (typeof renderMobileQuestionList === 'function') renderMobileQuestionList();
    rememberWorkspaceState();
    if (typeof QuizAppendHistory !== 'undefined') QuizAppendHistory.opened(source);
    return true;
}
/**
 * Lưu dự án vào bộ nhớ của trình duyệt.
 */
async function saveProjectToStorage(showStatus = true, expected = null, preserveExisting = false, appendGuard = null) {
    try {
        if (!preserveExisting) blocks.forEach(ensureQuestionIdentity);
        const project = serializeProject();
        const epoch = ghostWriteEpoch(project.quizId);
        if (typeof QuizAppendHistory !== 'undefined') {
            const guard = QuizAppendHistory.guard(project.quizId);
            if (guard && !appendGuard) appendGuard = guard;
            else if (guard) appendGuard.saved = guard.saved;
        }
        await QuizGhostDB.saveQuizSnapshot(project.quizId, project.title, project.blocks, project.settings, expected, epoch, appendGuard);
        await ghostTransaction({quizLifecycle:project.quizId}, ['quizLifecycle'], rows=>{
            ghostCheckEpoch(rows.quizLifecycle,epoch);
            localStorage.setItem(STORAGE_KEY, JSON.stringify({...project,quizEpoch:epoch}));
        });
        if (currentQuizId === project.quizId) rememberWorkspaceState(project);
        if (showStatus) showToast(isGhostStorageVolatile()
            ? 'Chỉ giữ được bản lưu gần nhất trên trình duyệt. Hãy xuất JSON để giữ riêng bộ đề.'
            : 'Đã lưu vào Thư viện Quiz.');
        return true;
    } catch (e) {
        /* Bản 2.2: ảnh nhúng (data URL) có thể làm đầy bộ nhớ trình duyệt */
        const isQuota = e && (e.name === 'QuotaExceededError' || e.code === 22);
        const message = isQuota
            ? '❌ Bộ nhớ trình duyệt đã đầy — có thể do ảnh nhúng quá lớn. Hãy dùng URL ảnh hoặc xuất JSON.'
            : '❌ Không lưu được dự án: ' + e.message;
        if (!showStatus) throw new Error(message, { cause: e });
        showToast(message);
        return false;
    }
}

/**
 * Mở dự án đã lưu trong trình duyệt.
 */
function loadProjectFromStorage() {
    let raw;
    try { raw = localStorage.getItem(STORAGE_KEY); }
    catch (e) { showToast('Không đọc được bản lưu gần nhất. Hãy thử Thư viện Quiz.'); return; }
    if (!raw) {
        showToast('⚠️ Chưa có dự án nào được lưu trong trình duyệt.');
        return;
    }
    try {
        const project = JSON.parse(raw);
        const openQuick = mark => {
            ghostCheckEpoch(mark,project.quizEpoch || 0);
            const source = typeof QuizAppendHistory !== 'undefined' ? QuizAppendHistory.quickSource(project) : null;
            if (!deserializeProject(project, confirmWorkspaceReplacement, source)) return;
            ghostEditorEpochs.set(project.quizId,project.quizEpoch || 0);
            showToast('📂 Đã mở dự án đã lưu.');
        };
        if (typeof indexedDB === 'undefined') openQuick(ghostMemoryFallback.quizLifecycle[project.quizId]);
        else return ghostDbGet('quizLifecycle',project.quizId || '').then(openQuick).catch(error=>showToast(error.message));
    } catch (e) {
        showToast(e.message || 'Không đọc được bản lưu gần nhất.');
    }
}

/**
 * Xuất dự án ra tệp JSON để người dùng tải về.
 */
function exportProjectToFile() {
    if (downloadQuizProject(serializeProject())) showToast('Đã xuất bộ đề ra JSON.');
}

/** Xuất cả bộ đề đang soạn hoặc một bản đã lưu, không đổi vùng làm việc. */
function downloadQuizProject(project) {
    const {kind} = classifyQuizImport(project);
    if (kind !== 'project' && kind !== 'blocks') {
        showToast('Không thể xuất tệp. Cần một bộ đề có dữ liệu câu hỏi và luật chấm hợp lệ.');
        return false;
    }
    // Chỉ đưa các trường của bộ đề vào tệp. Kho Ghost và snapshot dùng vỏ riêng.
    const {quizId, title, blocks} = project;
    const exportSettings = project.settings == null ? project.settings : Object.fromEntries(
        Object.keys(settings).filter(key => Object.hasOwn(project.settings, key)).map(key => [key, project.settings[key]])
    );
    const data = JSON.stringify({
        format: 'quiz-studio-project', schemaVersion: 1,
        quizId, title, settings: exportSettings,
        blocks: blocks.map(({id, type, x, y, data}) => ({id, type, x, y, data}))
    }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = (project.title || 'quiz').replace(/[\\/:*?"<>|]/g, '_') + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
}

/**
 * Mở hộp thoại chọn tệp để nhập dự án.
 */
function openImportDialog() {
    const input = document.getElementById('import-file-input');
    // Lượt đọc trước hết hiệu lực cả khi người dùng hủy và không có tệp mới.
    ++latestQuizFileSelection;
    input.value = '';
    input.click();
}

/** Mở dự án từ bộ chọn tệp hoặc từ cửa sổ Ghost. */
function importStandaloneQuiz(project, confirmReplacement) {
    if (deserializeProject(project, confirmReplacement)) {
        workspaceImportSource = structuredClone(project);
        showToast('Đã mở tệp. Chọn Lưu vào thư viện để giữ bộ đề trên trình duyệt.');
    }
}

let latestQuizFileSelection = 0;
async function handleImportFile(file) {
    const selection = ++latestQuizFileSelection;
    try {
        if (file.name.toLowerCase().endsWith('.zip')) {
            const menu = isMobileView() ? '⋯' : 'Tệp';
            showToast('Mở dự án cần tệp JSON. Nếu đây là bản sao lưu ZIP, chọn ' + menu + ' → Sao lưu / Nhập dữ liệu.');
            return;
        }
        const text = await file.text();
        if (selection !== latestQuizFileSelection) return;
        let project;
        try {
            project = JSON.parse(text.replace(/^\uFEFF/, ''));
        } catch {
            showToast('Không đọc được JSON. Hãy kiểm tra cú pháp tệp.');
            return;
        }
        importStandaloneQuiz(project, confirmWorkspaceReplacement);
    } catch (e) {
        if (selection === latestQuizFileSelection) {
            showToast(e instanceof QuizProjectFileError ? e.message : 'Không thể mở tệp dự án.');
        }
    }
}

/**
 * Vẽ danh sách câu hỏi ở tab "Câu hỏi".
 */
function renderQuestionList() {
    const list = document.getElementById('question-list');
    if (!list) return;

    if (blocks.length === 0) {
        list.innerHTML = '<div class="question-list-empty">Chưa có câu hỏi nào trong dự án.</div>';
        return;
    }

    list.innerHTML = '';

    blocks.forEach(function (block, i) {
        const meta = BLOCK_TYPES[block.type];
        const item = htmlToElement(
            '<div class="question-item" data-block-id="' + escapeHtml(block.id) + '">'
            // Nút xoá nhanh ở góc trên bên trái (bản 2.7)
            + '<button type="button" class="qi-delete-btn" data-action="delete-question"'
            + ' title="Xoá câu hỏi này" aria-label="Xoá câu hỏi này">×</button>'
            + '<div class="qi-title">' + (i + 1) + '. ' + escapeHtml(block.data.question || 'Chưa có nội dung') + '</div>'
            + '<div class="qi-meta">' + meta.icon + ' ' + escapeHtml(meta.label)
            + ' · ⏱️ ' + block.data.timeLimit + 's · ⭐ ' + block.data.score + 'đ</div>'
            + '</div>'
        );
        item.style.animationDelay = (i * 0.05) + 's';

        // Bấm vào mục => cuộn tới khối tương ứng trong vùng làm việc
        item.addEventListener('click', function (e) {
            // Bấm nút "x" ⇒ xoá câu hỏi, KHÔNG cuộn tới khối
            if (e.target.closest('[data-action="delete-question"]')) return;

            DOM.workspace.scrollTo({
                left: block.x * currentScale - DOM.workspace.clientWidth / 2,
                top: block.y * currentScale - 60,
                behavior: 'smooth'
            });
            block.el.classList.add('anim-pulse');
            setTimeout(function () { block.el.classList.remove('anim-pulse'); }, 1900);
        });

        // Nút "x" => xoá câu hỏi khỏi danh sách và khỏi vùng làm việc
        const delBtn = item.querySelector('[data-action="delete-question"]');
        if (delBtn) {
            delBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                removeBlock(block);
                showToast('🗑️ Đã xoá câu hỏi "' +
                    escapeHtml(block.data.question || 'Chưa có nội dung') + '".');
            });
        }

        list.appendChild(item);
    });
}


/**
 * Đồng bộ giao diện với các tuỳ chọn trong menu Setting.
 */
function syncSettingsUI() {
    document.querySelectorAll('.symbol-default').forEach(select => { select.value = settings.symbolSubject; });
    const timerChk = document.getElementById('setting-timer');
    const shuffleChk = document.getElementById('setting-shuffle');
    const instantChk = document.getElementById('setting-instant-score');
    const fxChk = document.getElementById('setting-fx');
    if (timerChk) timerChk.checked = settings.useTimer;
    if (shuffleChk) shuffleChk.checked = settings.shuffle;
    if (instantChk) instantChk.checked = settings.instantScore;
    if (fxChk) fxChk.checked = settings.fx !== false;

    // Bản 2.9: người chơi giả
    const botsChk = document.getElementById('setting-bots');
    const botCountSel = document.getElementById('setting-bot-count');
    const botLevelSel = document.getElementById('setting-bot-level');
    if (botsChk) botsChk.checked = settings.bots !== false;
    if (botCountSel) {
        botCountSel.value = String(settings.botCount || 4);
        botCountSel.disabled = settings.bots === false;
    }
    if (botLevelSel) {
        botLevelSel.value = settings.botLevel || 'mixed';
        botLevelSel.disabled = settings.bots === false;
    }
    const ghostModeSel = document.getElementById('setting-ghost-mode');
    if (ghostModeSel) {
        ghostModeSel.value = settings.ghostMode === 'replay' ? 'replay' : 'mix';
        ghostModeSel.disabled = settings.bots === false;
    }
    const mobileBots = document.querySelector('.mobile-menu-item[data-action="toggle-bots"]');
    if (mobileBots) {
        mobileBots.textContent = '👻 Ghost Arena: ' + (settings.bots !== false ? 'Đang bật' : 'Đang tắt');
    }
}

// Chạy khởi tạo khi DOM đã sẵn sàng
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

