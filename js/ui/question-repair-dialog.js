function createQuestionRepairPanel(panel,context) {
    panel.innerHTML = '<button data-repair>Nhờ AI sửa câu lỗi</button><div data-round hidden>'
        + '<h3>1. Gửi câu lỗi cho AI</h3><p data-info></p>'
        + '<div class="append-actions"><button data-copy-repair>Sao chép yêu cầu</button><button data-manual>Chọn văn bản</button></div>'
        + '<details data-request><summary>Xem yêu cầu trước khi chia sẻ</summary><textarea id="repair-request" readonly aria-label="Yêu cầu sửa"></textarea></details>'
        + '<p data-copy-status aria-live="polite"></p><h3><label for="repair-reply">2. Dán bản sửa</label></h3>'
        + '<textarea id="repair-reply" placeholder="Dán JSON có mảng repairs" autocomplete="off" spellcheck="false"></textarea>'
        + '<div class="append-actions"><button data-paste-repair>Dán từ clipboard</button><button data-review>Đối chiếu</button></div>'
        + '<p data-feedback aria-live="polite"></p><div data-diff></div>'
        + '<div data-decision hidden><p>Chỉ thay trong bản xem trước. Chưa thêm vào bộ đề.</p><div class="append-actions"><button data-accept-repair></button><button data-cancel-repair>Hủy áp dụng</button></div></div></div>';
    const find = selector=>panel.querySelector(selector);
    const launch = find('[data-repair]'), body = find('[data-round]');
    const output = find('#repair-request'), reply = find('#repair-reply');
    const feedback = find('[data-feedback]'), diff = find('[data-diff]');
    const decision = find('[data-decision]'), accept = find('[data-accept-repair]');
    const copyStatus = find('[data-copy-status]');
    let flow, draft, reviewed, version = 0;
    const picked = new Set();
    const labels = {valid:'Hợp lệ',missing:'Chưa có phản hồi',invalid:'Vẫn còn lỗi',conflict:'Trùng mã, nội dung mâu thuẫn',unsafe:'Sai hợp đồng, đổi dạng hoặc dữ liệu không an toàn'};
    function clear(message='') {
        version++; draft = null; picked.clear(); diff.replaceChildren();
        decision.hidden = true; feedback.textContent = message;
    }
    function reset() {
        clear(); flow = null; body.hidden = panel.hidden = true;
        launch.hidden = false; output.value = reply.value = copyStatus.textContent = '';
        find('[data-request]').open = false;
    }
    function available(preview) {
        panel.hidden = !!(preview.error && !preview.repairable) || !preview.rows.some(row=>row.error);
    }
    launch.onclick = () => {
        if (!context.ready()) return;
        try {
            flow = QuizRepair.session();
            const request = flow.request(context.raw(),context.preview());
            if (!request) { context.warn('Không tách được câu lỗi có type và data. Hãy kiểm tra cấu trúc JSON trước.'); return; }
            output.value = request.text;
            find('[data-info]').textContent = request.count+' câu · '+[...request.text].length.toLocaleString('vi-VN')+' ký tự. Kiểm tra thông tin riêng tư trước khi tự gửi. Quiz Studio không gửi dữ liệu.';
            launch.hidden = true; body.hidden = false;
            panel.scrollIntoView({block:'start'}); find('[data-copy-repair]').focus({preventScroll:true});
        } catch (error) { context.warn(error.message); }
    };
    function manual() {
        find('[data-request]').open = true; output.focus(); output.select();
        copyStatus.textContent = 'Đã chọn văn bản. Hãy nhấn Ctrl+C hoặc chọn Sao chép trên thiết bị.';
    }
    find('[data-manual]').onclick = manual;
    find('[data-copy-repair]').onclick = async () => {
        if (!context.ready()) return;
        const current = flow;
        try {
            await navigator.clipboard.writeText(output.value);
            if (flow===current) copyStatus.textContent = 'Đã sao chép yêu cầu.';
        } catch {
            if (flow!==current) return;
            manual(); copyStatus.textContent = 'Không sao chép được. '+copyStatus.textContent;
        }
    };
    reply.oninput = () => clear();
    find('[data-paste-repair]').onclick = async () => {
        clear(); const current = version;
        try {
            const text = await navigator.clipboard.readText();
            if (current!==version || !panel.isConnected) return;
            reply.value = text;
        } catch {
            if (current!==version) return;
            feedback.textContent = 'Không đọc được clipboard. Hãy dán thủ công.';
        }
        reply.focus();
    };
    function line(parent,tag,text) {
        const element = document.createElement(tag);
        element.textContent = text; parent.append(element); return element;
    }
    function count() {
        accept.disabled = !picked.size; accept.textContent = 'Xác nhận sửa '+picked.size+' câu';
    }
    function showRow(row) {
        const card = line(diff,'article','');
        card.dataset.result = row.status;
        const label = line(card,'label','Câu '+(row.index+1)+' · '+QuizPrompt.labels[row.before.type==='multi-answer'?'multiple-choice':row.before.type]+' — '+labels[row.status]);
        if (row.status==='valid') {
            const box = document.createElement('input');box.type = 'checkbox';box.checked = true;
            label.prepend(box);picked.add(row.index);
            box.onchange = () => { if (box.checked) picked.add(row.index); else picked.delete(row.index); count(); };
        }
        line(card,'p',row.errors.join(' · '));
        if (row.repeated) line(card,'p','Trùng hệt — chỉ tính một lần.');
        if (!row.after) return;
        for (const change of row.changes) {
            const names = {'data.question':'Nội dung câu hỏi','data.autoAnswer.expr':'Công thức đáp án','data.autoAnswer.distractors':'Công thức nhiễu','data.score':'Điểm','data.timeLimit':'Thời gian'};
            const field = names[change.path] || change.path
                .replace(/^data\.options\[(\d+)\]\.correct$/,(path,index)=>'Phương án '+(Number(index)+1)+' là đáp án đúng')
                .replace(/^data\.blanks\[(\d+)\]\.answers\[(\d+)\]$/,(path,index,answer)=>'Ô '+(Number(index)+1)+' · đáp án '+(Number(answer)+1))
                .replace(/^data\.blanks\[(\d+)\]\.answers$/,(path,index)=>'Đáp án ô '+(Number(index)+1));
            line(card,'strong',field);
            line(card,'div','Trước: '+context.value(change.before));
            line(card,'div','Sau: '+context.value(change.after));
        }
        if (row.error) line(card,'p','Còn lỗi: '+row.error);
        if (row.audit==='Cần kiểm tra thủ công') line(card,'p',row.audit);
        for (const match of row.matches) line(card,'p',(match.conflict?'Xung đột đáp án':'Nghi trùng')+' với câu '+match.number+(match.source==='target'?' trong bộ đích':' trong nhóm nhập'));
        const details = line(card,'details','');line(details,'summary','JSON trước và sau');
        line(details,'pre',JSON.stringify(row.before,null,2)+'\n→\n'+JSON.stringify(row.after,null,2));
    }
    find('[data-review]').onclick = () => {
        if (!context.ready()) return;
        clear();
        try {
            reviewed = reply.value; draft = flow.review(context.raw(),reviewed,blocks);
            feedback.textContent = ['3. Đối chiếu · '+draft.valid+'/'+draft.rows.length+' bản sửa hợp lệ.',...draft.warnings].join('\n');
            draft.rows.forEach(showRow); count(); decision.hidden = !picked.size;
        } catch (error) { clear(error.message); }
        feedback.scrollIntoView({block:'start'});
    };
    find('[data-cancel-repair]').onclick = () => clear('Đã hủy. Chưa thay câu nào.');
    accept.onclick = () => {
        if (!draft || accept.disabled || !context.ready()) return;
        if (reviewed!==reply.value) { clear('Bản sửa đã thay đổi. Hãy đối chiếu lại.'); return; }
        accept.disabled = true;
        try { context.finish(flow.apply(context.raw(),draft,blocks,context.preview().rows,picked)); }
        catch (error) { clear(error.message); }
    };
    return {reset,available,clear,active:()=>!!flow};
}
