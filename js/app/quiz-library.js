/* Thư viện bộ đề và lịch sử riêng theo mã bộ. */
const QuizLibrary = (() => {
    const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });
    const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

    function fold(text) {
        return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
    }

    function selectRows(rows, query, sort) {
        const term = fold(query);
        return rows.filter(row => fold(row.title).includes(term)).sort((a, b) => {
            if (sort === 'size' && a.count !== b.count) return b.count - a.count;
            if (sort === 'date' && a.updated !== b.updated) return b.updated - a.updated;
            return collator.compare(a.title, b.title);
        });
    }

    async function readRows() {
        return ghostTransaction({...GHOST_READ_ALL,quizLifecycle:null},[],rows=>{
            const quizzes = new Map(rows.quizzes.map(quiz=>[quiz.quizId,quiz]));
            for (const name of ['quizRevisions','sessions','answerEvents','leaderboards','statistics']) for (const record of rows[name]) {
                const id = name === 'statistics' ? record.key : record.quizId;
                if (id !== '__global__' && !quizzes.has(id)) quizzes.set(id,{quizId:id,title:'Dữ liệu còn lưu'});
            }
            const epochs = new Map(rows.quizLifecycle.map(mark=>[mark.quizId,mark.epoch]));
            return Array.from(quizzes.values(),quiz=>{
                const project = ghostRestoreProject(quiz,rows.quizRevisions);
                return {id:quiz.quizId,title:quiz.title?.trim() || 'Bộ chưa đặt tên',epoch:epochs.get(quiz.quizId) || 0,
                    updated:Number(quiz.updatedAt) || 0,count:project?.blocks.length || 0,project,quiz};
            });
        });
    }

    async function duplicate(source, name) {
        if (!name.trim()) throw new Error('Hãy nhập tên bộ đề.');
        if (!source || identifyQuizImport(source) !== 'standaloneQuiz') throw new Error('Thiếu nội dung bộ đề.');
        const copy = structuredClone(source);
        copy.quizId = ghostGenId('quiz');
        copy.title = name.trim();
        await QuizGhostDB.saveQuizSnapshot(copy.quizId, copy.title, copy.blocks, copy.settings);
        return copy;
    }

    const markup = [
        '<dialog class="ql" aria-labelledby="ql-title">',
        '<header><div class="ql-brand"></div><div><h2 id="ql-title">Thư viện Quiz</h2>',
        '<p>Các bộ đề đã lưu trên trình duyệt này</p></div>',
        '<button type="button" class="ql-close" aria-label="Đóng thư viện">×</button></header>',
        '<div class="ql-tools"><label><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>',
        '<input type="search" aria-label="Tìm theo tên bộ đề" placeholder="Tìm theo tên bộ đề…" autocomplete="off"></label>',
        '<select aria-label="Sắp xếp bộ đề"><option value="date">Mới cập nhật</option>',
        '<option value="name">Tên A–Z</option><option value="size">Nhiều câu nhất</option></select></div>',
        '<p class="ql-status" role="status">Đang đọc thư viện…</p>',
        '<p class="ql-message" role="alert" hidden></p>',
        '<div class="ql-list" role="list" aria-label="Bộ đề đã lưu"></div>',
        '<footer><button class="ql-backup">Sao lưu / Nhập dữ liệu</button>',
        '<button class="ql-import">Nhập JSON</button><button class="ql-new ql-primary">＋ Tạo mới</button></footer>',
        '</dialog>'
    ].join('');

    function copyForm(row, onSaved) {
        const dialog = htmlToElement(
            '<dialog class="ql ql-copy" aria-labelledby="ql-copy-title"><form>' +
            '<h2 id="ql-copy-title">Nhân bản bộ đề</h2>' +
            '<label>Tên bản sao<input required maxlength="180" autocomplete="off"></label>' +
            '<p>Bản sao chỉ gồm các câu hỏi và cài đặt đã lưu. Lịch sử chơi và Top 20 sẽ bắt đầu lại.</p>' +
            '<p class="ql-message" role="alert" hidden></p>' +
            '<footer><button type="button">Hủy</button><button class="ql-primary" type="submit">Tạo bản sao</button></footer>' +
            '</form></dialog>');
        const input = dialog.querySelector('input');
        const error = dialog.querySelector('[role=alert]');
        const submit = dialog.querySelector('[type=submit]');
        const cancel = dialog.querySelector('[type=button]');
        input.value = row.title.slice(0, 165) + ' (bản sao)';
        cancel.onclick = () => dialog.close();
        dialog.oncancel = e => { if (submit.disabled) e.preventDefault(); };
        dialog.onclose = () => dialog.remove();
        dialog.querySelector('form').onsubmit = async event => {
            event.preventDefault();
            if (submit.disabled) return;
            submit.disabled = cancel.disabled = input.disabled = true;
            try {
                const copy = await duplicate(row.project, input.value);
                dialog.close();
                onSaved(copy);
            } catch (e) {
                submit.disabled = cancel.disabled = input.disabled = false;
                error.hidden = false;
                error.textContent = e.message;
                input.focus();
            }
        };
        document.body.appendChild(dialog);
        dialog.showModal();
        input.select();
    }

    function confirmDelete(id, report, backToEditor) {
        if (document.querySelector('#qd-dialog')) return;
        const box = htmlToElement('<dialog id="qd-dialog" class="ql ql-copy" aria-labelledby="qd-title"><h2 id="qd-title">Xóa bộ khỏi thư viện?</h2><p id="qd-summary"></p><p>Câu hỏi, phiên bản và toàn bộ lịch sử riêng của bộ sẽ mất. Không thể hoàn tác. Thống kê chung cũ không thể tách vẫn được giữ.</p><p role="status" id="qd-status"></p><div id="qd-picker" hidden><label>Chọn lại tệp đã tải để đối chiếu toàn bộ dữ liệu<input type="file" accept=".json,application/json"></label></div><footer><button id="qd-cancel" autofocus>Hủy</button><button id="qd-alternate"></button><button id="qd-delete"></button></footer></dialog>');
        document.body.append(box); box.showModal();
        const get = selector=>box.querySelector(selector), status = get('#qd-status'), cancel = get('#qd-cancel'), alternate = get('#qd-alternate'), remove = get('#qd-delete'), picker = get('#qd-picker'), file = get('input');
        const release = holdMobileSave(id);
        let info, editor, dirty, mode, verified, comparison, busy = false, serial = 0;
        const state = () => currentQuizId === id ? JSON.stringify(serializeProject()) : null;
        const valid = token => box.open && serial === token;
        function lock(value) { busy = value; alternate.disabled = remove.disabled = value; }
        function close() { serial++; box.close(); release(); box.remove(); }
        cancel.onclick = () => { close(); if (dirty) backToEditor(); };
        box.oncancel = event => { event.preventDefault(); cancel.click(); };
        box.onclick = event => {
            if (event.target !== box) return;
            const rect = box.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) cancel.click();
        };
        function workspaceDiff() {
            const saved = comparison || {}, live = JSON.parse(editor);
            const names = [];
            if (saved.title !== live.title) names.push('tên bộ');
            if (ghostStableStringify(saved.settings) !== ghostStableStringify(live.settings)) names.push('cấu hình');
            if (ghostStableStringify(saved.blocks) !== ghostStableStringify(live.blocks)) {
                const changed = live.blocks.filter((block,index)=>ghostStableStringify(block) !== ghostStableStringify(saved.blocks?.[index] || null));
                names.push('câu hỏi'+(changed.length ? ' ('+changed.slice(0,4).map(block=>block.id).join(', ')+')' : ' đã bỏ'));
            }
            return names.join(', ');
        }
        async function refresh(reason = '') {
            const token = ++serial; lock(true); verified = null; file.value = ''; picker.hidden = true;
            try {
                const latest = await QuizBackup.inspectDelete(id);
                if (!valid(token)) return;
                info = latest; editor = state(); comparison = JSON.parse(workspaceCheckpoint || '{}');
                const persisted = QuizBackup.savedEditorProject(info);
                const importedDiffers = editor !== null && workspaceImportSource && ['title','settings','blocks'].some(key=>ghostStableStringify(workspaceImportSource[key] ?? null) !== ghostStableStringify(persisted?.[key] ?? null));
                if (importedDiffers) comparison = persisted;
                dirty = editor !== null && (hasUnsavedWorkspace() || importedDiffers); mode = dirty ? 'draft' : 'confirm';
                get('#qd-summary').textContent = info.title+' · '+id+' — '+(info.questions === null ? 'Chỉ có lịch sử' : info.questions+' câu')+', '+info.plays+' lượt chơi. Cập nhật: '+(info.updated ? dateFormat.format(info.updated) : 'không rõ')+'.';
                cancel.textContent = dirty ? 'Quay lại chỉnh sửa' : 'Hủy';
                alternate.textContent = dirty ? 'Lưu thay đổi và tiếp tục' : 'Sao lưu rồi xóa';
                remove.textContent = 'Xóa không sao lưu';
                status.textContent = [reason,dirty ? 'Chưa lưu: '+workspaceDiff()+'.' : ''].filter(Boolean).join(' ');
                lock(false); cancel.focus();
            } catch (error) { if (valid(token)) { status.textContent = error.message; cancel.focus(); } }
        }
        alternate.onclick = async () => {
            if (busy) return;
            const token = ++serial; lock(true);
            try {
                if (state() !== editor) return refresh('Vùng soạn đã đổi.');
                if (dirty) {
                    await saveProjectToStorage(false,info);
                    if (valid(token)) await refresh('Đã lưu. Kiểm tra lại trước khi xóa.');
                } else {
                    const bundle = await QuizBackup.exportQuiz(id);
                    if (!valid(token)) return;
                    downloadPrivateQuiz(bundle); mode = 'verify'; verified = null; picker.hidden = false; file.value = '';
                    status.textContent = 'Đã yêu cầu tải. Chọn lại tệp; chưa xóa dữ liệu.';
                    remove.disabled = true; alternate.disabled = busy = false; file.focus();
                }
            } catch (error) { if (valid(token)) await refresh('Chưa xóa: '+error.message); }
        };
        file.oncancel = () => refresh('Đã hủy chọn tệp. Chưa xóa dữ liệu.');
        file.onchange = async () => {
            const token = ++serial; lock(true); verified = null;
            try {
                const selected = file.files[0];
                if (!selected) throw new Error('Chưa chọn tệp.');
                const bundle = JSON.parse((await selected.text()).replace(/^﻿/,''));
                await QuizBackup.verify(id,bundle);
                if (!valid(token)) return;
                verified = bundle; mode = 'verified'; remove.textContent = 'Xóa bộ đã xác minh'; status.textContent = 'Bản sao khớp. Chọn Xóa để xác nhận.'; lock(false); cancel.focus();
            } catch (error) { if (valid(token)) await refresh('Bản sao chưa được xác minh: '+error.message+' Hãy tải lại.'); }
        };
        remove.onclick = async () => {
            if (busy || mode === 'verify') return;
            if (state() !== editor) return refresh('Vùng soạn đã đổi.');
            if (mode === 'draft') { mode = 'discard'; status.textContent = 'Bạn sẽ mất cả dữ liệu đã lưu và thay đổi chưa lưu: '+workspaceDiff()+'. Không thể hoàn tác.'; remove.textContent = 'Xác nhận mất cả thay đổi chưa lưu'; cancel.focus(); return; }
            const token = ++serial; lock(true); status.textContent = 'Đang xóa…';
            let epoch;
            try { epoch = await QuizBackup.deleteQuiz(info,()=>valid(token) && state() === editor, verified); }
            catch (error) { if (valid(token)) await refresh('Chưa xóa: '+error.message); return; }
            let notice = 'Đã xóa '+info.title+' · '+id+'.';
            if (currentQuizId === id) newProject();
            close();
            try {
                await ghostTransaction({quizLifecycle:id},['quizLifecycle'], rows=>{
                    if (rows.quizLifecycle?.epoch !== epoch || !rows.quizLifecycle.deleted) return;
                    const raw = localStorage.getItem(STORAGE_KEY);
                    if (raw && JSON.parse(raw).quizId === id) localStorage.removeItem(STORAGE_KEY);
                });
            } catch (error) { notice += ' Chưa dọn được bản lưu nhanh: '+error.message+' Bản cũ bị chặn khi mở.'; }
            await report(notice);
        };
        refresh();
    }

    async function open() {
        if (document.querySelector('dialog.ql[open]')) return;
        const dialog = htmlToElement(markup);
        const get = key => dialog.querySelector(key);
        const list = get('.ql-list');
        const status = get('.ql-status');
        const search = get('input');
        const sort = get('select');
        const message = get('.ql-message');
        const trigger = isMobileView() ? MobileDOM.menuBtn : document.getElementById('file-menu-btn');
        get('.ql-brand').append(document.querySelector('#file-menu [data-action=library] svg').cloneNode(true));
        let rows = [];

        function draw() {
            const shown = selectRows(rows, search.value, sort.value);
            list.replaceChildren();
            list.scrollTop = 0;
            status.textContent = (fold(search.value) ? shown.length + ' / ' : '') + rows.length + ' bộ đề';
            if (!shown.length) {
                const empty = htmlToElement('<div class="ql-empty"><strong></strong><p></p></div>');
                empty.querySelector('strong').textContent = rows.length ? 'Không có kết quả' : 'Thư viện còn trống';
                empty.querySelector('p').textContent = rows.length
                    ? 'Thử từ khóa ngắn hơn hoặc bỏ dấu tiếng Việt.'
                    : 'Tạo hoặc nhập một bộ đề rồi chọn “Lưu vào thư viện” trong menu Tệp hoặc ⋯.';
                list.append(empty);
                return;
            }
            for (const row of shown) {
                const item = htmlToElement(
                    '<div role="listitem" class="ql-row"><div class="ql-tile" aria-hidden="true"></div>' +
                    '<div class="ql-info"><strong></strong><p></p></div><div class="ql-actions">' +
                    '<button class="ql-delete">Xóa</button><button class="ql-private">Sao lưu riêng</button><button class="ql-duplicate">Nhân bản</button><button class="ql-export">Xuất JSON</button>' +
                    '<button class="ql-open ql-primary">Mở</button></div></div>');
                item.dataset.quizId = row.id;
                const find = key => item.querySelector(key);
                const title = find('strong');
                title.textContent = row.title;
                const tile = find('.ql-tile');
                tile.textContent = Array.from(row.title)[0].toUpperCase();
                tile.dataset.tone = parseInt(ghostHashString(row.id), 16) % 4;
                const current = row.id === currentQuizId;
                if (current) title.append(htmlToElement('<small>Đang mở</small>'));
                find('p').textContent = row.project
                    ? row.count + ' câu' + (row.updated ? '  ·  ' + dateFormat.format(row.updated) : '')
                    : 'Chỉ có lịch sử, không có câu hỏi để mở.';
                find('.ql-delete').setAttribute('aria-label','Xóa · '+row.title+' · '+row.id);
                find('.ql-delete').onclick = () => confirmDelete(row.id, async notice=>{
                    const scroll = list.scrollTop;
                    try { rows = await readRows(); draw(); list.scrollTop = scroll; }
                    catch (error) { notice += ' Không cập nhật được danh sách: '+error.message; }
                    message.hidden = false; message.textContent = notice;
                },()=>dialog.close());
                const backup = find('.ql-private');
                backup.setAttribute('aria-label', 'Sao lưu riêng · '+row.title);
                backup.onclick = () => { dialog.close(); openGhostDataModal(null,row.id); };
                if (!row.project) item.querySelectorAll('.ql-duplicate,.ql-export,.ql-open').forEach(button => button.remove());
                else {
                    if (current) find('.ql-open').textContent = 'Mở lại';
                    find('.ql-open').onclick = () => {
                        try {
                            if (!deserializeProject(row.project, confirmWorkspaceReplacement, row)) return;
                            ghostEditorEpochs.set(row.id,row.epoch || 0);
                            dialog.close();
                            showToast('Đã mở bộ đề “' + row.title + '”.');
                        } catch (e) {
                            message.hidden = false;
                            message.textContent = e instanceof QuizProjectFileError ? e.message : 'Không mở được bộ đề.';
                        }
                    };
                    find('.ql-export').onclick = () => downloadQuizProject(row.project);
                    find('.ql-duplicate').onclick = () => copyForm(row, copy => {
                        search.value = '';
                        sort.value = 'date';
                        rows.unshift({ id: copy.quizId, title: copy.title, updated: Date.now(),
                            count: copy.blocks.length, project: copy });
                        draw();
                        status.textContent += '  ·  Đã tạo “' + copy.title + '”';
                        list.querySelector('.ql-open')?.focus();
                    });
                    for (const button of item.querySelectorAll('button:not(.ql-delete)')) {
                        button.setAttribute('aria-label', button.textContent + ' · ' + row.title);
                    }
                }
                list.append(item);
            }
        }

        get('.ql-close').onclick = () => dialog.close();
        dialog.onclose = () => {
            dialog.remove();
            if (!document.querySelector('#ghost-arena-modal-overlay')) trigger?.focus();
        };
        dialog.onclick = e => {
            if (e.target !== dialog) return;
            const box = dialog.getBoundingClientRect();
            if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
        };
        get('.ql-new').onclick = () => {
            if (!confirmWorkspaceReplacement()) return;
            dialog.close();
            newProject();
        };
        get('.ql-import').onclick = () => { dialog.close(); openImportDialog(); };
        get('.ql-backup').onclick = () => { dialog.close(); openGhostDataModal(); };
        search.disabled = sort.disabled = true;
        document.body.append(dialog);
        dialog.showModal();
        try {
            rows = await readRows();
            if (!dialog.open) return;
            search.disabled = sort.disabled = false;
            search.oninput = sort.onchange = draw;
            if (isGhostStorageVolatile()) {
                message.textContent = 'Thư viện chỉ lưu tạm trong phiên này. Hãy xuất JSON hoặc ZIP trước khi đóng trang.';
                message.hidden = false;
            }
            draw();
            if (!isMobileView()) search.focus();
        } catch (e) {
            status.textContent = 'Không đọc được thư viện.';
            message.hidden = false;
            message.textContent = e.message + ' Bạn có thể thử “Mở bản lưu gần nhất” trong menu Tệp hoặc ⋯.';
        }
    }

    return { open, readRows, selectRows, duplicate };
})();
