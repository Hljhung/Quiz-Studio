function downloadPrivateQuiz(bundle) {
    triggerGhostDownload(new Blob([JSON.stringify(bundle)],{type:'application/json'}),'quiz-backup-'+bundle.quizId.replace(/[^a-zA-Z0-9_-]/g,'_')+'.json');
}

function bindPrivateBackupExport(body, rows, initialId) {
    const section = document.createElement('section');
    section.className = 'ghost-data-section';
    section.innerHTML = '<h4>Sao lưu riêng một bộ</h4><p>Tệp chứa dữ liệu đã lưu của bộ, kể cả lịch sử cá nhân. Để chia sẻ không kèm lịch sử, dùng Xuất JSON.</p>'
        + '<label>Bộ đã lưu <select id="qb-target"></select></label><div class="ghost-btn-row"><button class="btn btn-primary" id="qb-export">Tải bản sao riêng</button></div>'
        + '<label>Đối chiếu với dữ liệu hiện tại: chọn lại tệp đã tải <input type="file" id="qb-verify" accept=".json,application/json"></label><p role="status" id="qb-status"></p>';
    body.querySelector('#gd-import-file').closest('.ghost-data-section').before(section);
    const select = section.querySelector('select'), input = section.querySelector('input'), button = section.querySelector('button'), status = section.querySelector('[role=status]');
    const titles = new Map(rows.quizzes.map(row => [row.quizId,row.title || 'Bộ chưa đặt tên']));
    for (const name of ['quizRevisions','sessions','answerEvents','leaderboards','statistics']) for (const row of rows[name]) {
        const id = name === 'statistics' ? row.key : row.quizId;
        if (id !== '__global__' && !titles.has(id)) titles.set(id,'Dữ liệu còn lưu');
    }
    for (const [id,title] of titles) select.add(new Option(title+' · '+id,id));
    if (initialId) select.value = initialId;
    button.disabled = input.disabled = !select.value;
    let request = 0;
    const current = token => section.isConnected && token === request;
    function clear() { request++; input.value = ''; status.textContent = ''; }
    select.onchange = () => { clear(); button.disabled = input.disabled = !select.value; };
    input.oncancel = () => { clear(); status.textContent = 'Đã hủy; chưa xác minh bản sao.'; };
    button.onclick = async () => {
        clear(); const token = request, id = select.value;
        try {
            const bundle = await QuizBackup.exportQuiz(id);
            if (!current(token)) return;
            downloadPrivateQuiz(bundle);
            status.textContent = 'Đã yêu cầu tải xuống. Chọn lại tệp để xác minh.';
        } catch (error) { if (current(token)) status.textContent = 'Không thể sao lưu: '+error.message; }
    };
    input.onchange = async () => {
        const token = ++request, id = select.value, file = input.files[0];
        status.textContent = 'Chưa xác minh bản sao.';
        if (!file) return;
        try {
            await QuizBackup.verify(id,JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
            if (current(token)) status.textContent = 'Đã đối chiếu: toàn bộ dữ liệu khớp tại thời điểm kiểm tra.';
        } catch { if (current(token)) status.textContent = 'Không khớp hoặc không đọc được tệp. Bản sao chưa được xác minh.'; }
    };
}

async function showPrivateRestorePreview(bundle,box,stillSelected) {
    let info;
    try { info = await QuizBackup.preview(bundle); }
    catch (error) { if (stillSelected()) box.textContent = 'Không thể khôi phục riêng: '+error.message; return; }
    if (!stillSelected()) return;
    box.textContent = '';
    const summary = document.createElement('p');
    summary.textContent = info.title+' · '+info.quizId+' — '+(info.questions === null ? 'Chỉ có lịch sử' : info.questions+' câu')
        +', '+info.revisions+' phiên bản, '+info.sessions+' ván, '+info.events+' sự kiện. '+(info.exists ? 'Mã bộ đã tồn tại.' : 'Mã bộ chưa tồn tại.');
    box.append(summary);
    const status = document.createElement('p'); status.setAttribute('role','status'); box.append(status);
    let busy = false;
    for (const [mode,label] of (info.exists ? [['copy','Tạo bản sao (mã mới)'],['overwrite','Ghi đè bộ đích…']] : [['restore','Khôi phục đúng mã']])) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn-ghost'; button.id = 'qb-'+mode; button.textContent = label; box.append(button);
        button.onclick = async () => {
            if (!stillSelected() || busy) return;
            if (mode === 'overwrite' && !window.confirm('Ghi đè toàn bộ dữ liệu đã lưu của “'+info.title+'” ('+info.quizId+') bằng tệp này? Các bộ khác được giữ nguyên.')) { status.textContent = 'Đã hủy ghi đè.'; return; }
            busy = true;
            try {
                const id = await QuizBackup.restore(info,mode,stillSelected);
                if (stillSelected()) {
                    box.textContent = 'Đã khôi phục: '+info.title+' · '+id+'. Mở từ Thư viện Quiz.';
                    box.closest('.ghost-data-section').querySelector('#gd-import-file').value = '';
                }
            } catch (error) {
                if (stillSelected()) status.textContent = error.name === 'QuotaExceededError' ? 'Kho không đủ dung lượng. Không ghi thay đổi.' : 'Không thể khôi phục: '+error.message;
            } finally { busy = false; }
        };
    }
}
