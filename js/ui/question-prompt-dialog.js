function createQuestionPromptDialog() {
    const dialog = document.createElement('dialog');
    dialog.id = 'quiz-prompt';
    dialog.setAttribute('aria-labelledby','prompt-heading');
    const kinds = Object.entries(QuizPrompt.labels);
    const choices = kinds.map(([type,label])=>'<div><label class="qp-check"><input type="checkbox" name="type" value="'+type+'" '+(type==='multiple-choice'?'checked':'')+'>'+label+'</label><input hidden name="count-'+type+'" aria-label="Số câu '+label+'" type="number" min="1" placeholder="Số câu"></div>');
    dialog.innerHTML = '<header><h2 id="prompt-heading">Tạo yêu cầu cho AI</h2><button type="button" data-return aria-label="Đóng và quay lại JSON">×</button></header>'
        + '<div class="qp-scroll"><form autocomplete="off" novalidate>'
        + '<div class="qp-mode"><button type="button" aria-pressed="true" data-mode="quick">Nhanh</button><button type="button" aria-pressed="false" data-mode="advanced">Nâng cao</button></div>'
        + '<p>Tạo trên thiết bị, không tự gửi dữ liệu. Chế độ Nhanh không dùng thiết lập Nâng cao.</p>'
        + '<div class="qp-intro"><label>Chủ đề<textarea rows="2" name="topic" placeholder="Ví dụ: Phương trình bậc hai một ẩn – Toán lớp 9"></textarea></label><label>Số câu<input name="total" type="number" min="1" value="10"></label></div>'
        + '<fieldset><legend>Dạng câu hỏi</legend><label data-allocation hidden>Phân bổ<select name="allocation"><option value="auto">AI tự phân bổ</option><option value="manual">Nhập số câu từng dạng</option></select></label>'
        + '<div class="qp-grid qp-types">'+choices.join('')+'</div><p data-image hidden>Cần ảnh thật hoặc dùng hình minh họa có sẵn trong yêu cầu. Kiểm tra các vùng trước khi thêm.</p></fieldset>'
        + '<div data-advanced hidden>'
        + '<details open><summary>Nội dung và độ khó</summary><div class="qp-grid"><label>Đối tượng<input name="audience" placeholder="Học sinh lớp 9"></label><label>Ngôn ngữ<input name="language" placeholder="Theo chủ đề"></label></div>'
        + '<label>Yêu cầu riêng<textarea name="request" rows="2"></textarea></label><label>Ràng buộc nội dung<input name="constraints"></label>'
        + '<label>Độ khó<select name="difficulty"><option value="auto">AI tự chọn</option><option value="up">Tăng dần</option><option value="manual">Theo số câu mỗi mức</option></select></label>'
        + '<div data-levels class="qp-grid" hidden><label>Dễ<input type="number" min="0" name="easy"></label><label>Vừa<input type="number" min="0" name="medium"></label><label>Khó<input type="number" min="0" name="hard"></label></div></details>'
        + '<details><summary>Chơi và chấm điểm</summary><p>Để trống để dùng mặc định. Thời gian 0 là không giới hạn; từ 2 lượt có thể thử lại.</p>'
        + '<div class="qp-grid"><label>Giây<input name="timeLimit" type="number" min="0" step="any" placeholder="30"></label><label>Điểm nền<input name="score" type="number" min="0" step="any" placeholder="1000"></label><label>Lượt thử<input name="maxAttempts" type="number" min="1" placeholder="1"></label></div>'
        + '<label class="qp-check"><input type="checkbox" name="partial">Điểm phần cho câu có nhiều mục đúng</label>'
        + '<div data-choice><label>Trắc nghiệm<select name="correct"><option value="">AI chọn số đáp án đúng</option><option value="single">Một đáp án đúng</option><option value="multiple">Nhiều đáp án đúng</option></select></label>'
        + '<label>Đảo phương án trắc nghiệm<select name="shuffle"><option value="">Mặc định</option><option value="true">Bật</option><option value="false">Tắt</option></select></label></div></details>'
        + '<details><summary>Biến, đáp án và lời giải</summary>'
        + '<label class="qp-check"><input name="random" type="checkbox">Biến ngẫu nhiên</label><label class="qp-check"><input name="dependent" type="checkbox">Biến phụ thuộc nhiều tầng</label>'
        + '<label data-choice>Đáp án và nhiễu trắc nghiệm<select name="answers"><option value="">Viết sẵn phương án</option><option value="mixed">Sinh đáp án và nhiễu số tự động</option><option value="formula">Sinh đáp án và nhiễu theo công thức</option></select></label>'
        + '<label class="qp-check"><input name="math" type="checkbox">Công thức toán và khoa học</label><label>Lời giải<select name="solution"><option value="">Không yêu cầu</option><option value="detail">Chi tiết</option><option value="dynamic">Động theo biến</option></select></label>'
        + '<p>Biến phụ thuộc, sinh đáp án và lời giải động tự kèm biến ngẫu nhiên. Đáp án tự sinh có một đáp án đúng và luôn đảo.</p></details>'
        + '<details><summary>Công thức điểm và lập trình khối</summary><label>Chương trình khối<select name="program"><option value="">Không dùng</option><option value="formula">Tính điểm theo mô tả</option><option value="score">Luật chấm tùy chỉnh</option><option value="nested">Điều kiện lồng và biến</option><option value="linked">Chấm theo biến ngẫu nhiên</option></select></label>'
        + '<label data-formula hidden>Cách tính điểm<textarea rows="2" name="formula" placeholder="Ví dụ: Trả lời đúng được 7 điểm"></textarea></label><p>Khi bật, yêu cầu sẽ dài hơn vì cần kèm danh mục khối và luật nối. Nêu yêu cầu cụ thể ở phần Nội dung.</p></details></div></form>'
        + '<section><label for="prompt-preview">Xem trước yêu cầu</label><textarea id="prompt-preview" readonly spellcheck="false" placeholder="Nhập chủ đề để xem yêu cầu…"></textarea><p>Dán yêu cầu vào AI bạn chọn. Sau đó quay lại, dán JSON và nhấn Kiểm tra.</p></section></div>'
        + '<footer><span role="status" aria-live="polite"></span><button data-return>Quay lại JSON</button><button data-copy-prompt>Sao chép yêu cầu</button></footer>';
    const find = selector => dialog.querySelector(selector);
    const form = find('form'), fields = form.elements;
    const preview = find('#prompt-preview'), status = find('[role=status]'), copy = find('[data-copy-prompt]');
    let advanced = false, revision = 0;
    const number = key => fields[key].valueAsNumber;
    function configuration() {
        const types = [...form.querySelectorAll('[name=type]:checked')].map(box=>box.value);
        const choice = types.includes('multiple-choice');
        const manual = advanced && fields.allocation.value==='manual';
        find('[data-advanced]').hidden = find('[data-allocation]').hidden = !advanced;
        find('[data-image]').hidden = !types.includes('hotspot');
        for (const [type] of kinds) fields['count-'+type].hidden = !manual || !types.includes(type);
        const config = {types,topic:fields.topic.value,total:number('total')};
        if (!advanced) return config;
        if (manual) config.counts = Object.fromEntries(types.map(type=>[type,number('count-'+type)]));
        find('[data-levels]').hidden = fields.difficulty.value!=='manual';
        if (!find('[data-levels]').hidden) config.levels = ['easy','medium','hard'].map(number);
        config.increasing = fields.difficulty.value==='up';
        for (const name of ['audience','language','request','constraints','program']) config[name] = fields[name].value;
        find('[data-formula]').hidden = config.program!=='formula';
        if (config.program==='formula') config.formula = fields.formula.value;
        const play = config.play = {};
        for (const key of ['score','timeLimit','maxAttempts']) if (fields[key].value!=='' || fields[key].validity.badInput) play[key] = number(key);
        if (fields.partial.checked) play.allowPartial = true;
        for (const group of dialog.querySelectorAll('[data-choice]')) group.hidden = !choice;
        if (choice) {
            config.answers = fields.answers.value;
            config.single = fields.correct.value==='single';
            config.multiple = fields.correct.value==='multiple';
            if (fields.shuffle.value) play.shuffleOptions = fields.shuffle.value==='true';
        }
        for (const name of ['random','dependent','math']) config[name] = fields[name].checked;
        config.dynamic = fields.solution.value==='dynamic';
        config.detail = fields.solution.value==='detail';
        return config;
    }
    function refresh() {
        revision++;
        try {
            const {text} = QuizPrompt.build(configuration());
            preview.value = text;
            status.textContent = Array.from(text).length.toLocaleString('vi-VN')+' ký tự';
            copy.disabled = false;
        } catch (error) {
            preview.value = '';
            status.textContent = error.message;
            copy.disabled = true;
        }
    }
    form.oninput = refresh;
    form.onsubmit = event=>event.preventDefault();
    for (const mode of dialog.querySelectorAll('[data-mode]')) mode.onclick = ()=>{
        advanced = mode.dataset.mode==='advanced';
        for (const item of dialog.querySelectorAll('[data-mode]')) item.setAttribute('aria-pressed',String(item===mode));
        refresh();
    };
    copy.onclick = async ()=>{
        refresh();
        if (copy.disabled) return;
        const version = revision;
        copy.disabled = true;
        try {
            await navigator.clipboard.writeText(preview.value);
            if (version===revision) status.textContent = 'Đã sao chép yêu cầu.';
        } catch {
            if (version===revision) {
                preview.focus(); preview.select();
                status.textContent = 'Không thể tự sao chép. Nhấn Ctrl+C hoặc chạm giữ và chọn Sao chép.';
            }
        } finally {
            if (version===revision) copy.disabled = false;
        }
    };
    for (const back of dialog.querySelectorAll('[data-return]')) back.onclick = ()=>dialog.close();
    dialog.onclose = ()=>{ if (!dialog.open) { dialog.remove(); refresh(); } };
    refresh();
    return dialog;
}
