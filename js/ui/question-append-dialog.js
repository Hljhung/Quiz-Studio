function openQuizAppendDialog() {
    if (document.getElementById('quiz-append')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'quiz-append';
    dialog.setAttribute('aria-labelledby','append-title');
    dialog.innerHTML = '<header><h2 id="append-title">Thêm câu hỏi bằng JSON</h2><button data-close aria-label="Đóng">×</button></header>'
        + '<p data-target></p><button data-create-prompt>Sao chép yêu cầu cho AI</button><label for="append-input">Nội dung JSON</label><textarea id="append-input" autocomplete="off" spellcheck="false" placeholder="Dán câu hỏi hoặc chọn tệp JSON"></textarea>'
        + '<div class="append-actions"><button data-paste>Dán JSON</button><button data-file>Chọn tệp JSON</button><input type="file" accept=".json,application/json" hidden><button data-check>Kiểm tra</button></div>'
        + '<section data-format aria-label="Kiểm tra định dạng" hidden></section>'
        + '<section data-progress hidden><progress aria-label="Tiến độ kiểm tra"></progress><button data-stop>Hủy kiểm tra</button></section>'
        + '<label data-filters hidden>Lọc <select data-filter><option value="all">Tất cả</option><option value="valid">Hợp lệ</option><option value="duplicate">Nghi trùng</option><option value="conflict">Xung đột đáp án</option><option value="invalid">Có lỗi</option><option value="manual">Cần kiểm tra thủ công</option><option value="selected">Đang chọn</option></select></label>'
        + '<p role="status" aria-live="polite"></p><section data-repairs aria-label="Sửa câu lỗi" hidden></section><button data-retarget hidden>Chọn bộ đang mở và kiểm tra lại</button><button data-reload-target hidden>Tải bản từ tab khác và kiểm tra lại</button><button data-select hidden>Chọn tất cả câu không trùng</button><ol></ol><div class="append-actions"><button data-confirm disabled>Xác nhận thêm</button><button data-export hidden>Xuất JSON để giữ bộ đề</button><button data-cancel>Đóng</button></div>';
    const find = selector => dialog.querySelector(selector);
    const input = find('textarea'), file = find('[type=file]'), confirm = find('[data-confirm]');
    let promptPanel;
    find('[data-create-prompt]').onclick = () => {
        if (!promptPanel) promptPanel = createQuestionPromptDialog();
        document.body.append(promptPanel);
        promptPanel.showModal();
        promptPanel.querySelector('[name=topic]').focus();
    };
    const status = find('[role=status]'), rows = find('ol');
    let revision = 0, readVersion = 0, preview = null, target = null, checkedText = '', busy = false, committed = false;
    let targetId = currentQuizId, offeredId = null, notice = '';
    const selectNew = find('[data-select]'), retarget = find('[data-retarget]');
    const targetKey = () => JSON.stringify([currentQuizId, DOM.projectTitle.value, settings, blocks.map(({id,type,x,y,data}) => [id,type,x,y,data])]);
    const reload = find('[data-reload-target]');
    function storedTarget() {
        if (!currentQuizId) return Promise.resolve({snapshot:'null'});
        return ghostDbGet('quizzes',currentQuizId).then(row => ({snapshot:JSON.stringify(row)}),error => ({error}));
    }
    let stored = storedTarget();
    function controls(disabled) {
        for (const control of dialog.querySelectorAll('button, textarea, input, select')) {
            if (disabled && !control.disabled) { control.dataset.appendLocked = ''; control.disabled = true; }
            if (!disabled && control.hasAttribute('data-append-locked')) {
                control.disabled = false; delete control.dataset.appendLocked;
            }
        }
    }
    reload.onclick = async () => {
        if (busy || targetSwitched()) return;
        if (hasUnsavedWorkspace()) {
            status.textContent = 'Bộ này có sửa đổi chưa lưu. Hãy giữ bản đang soạn trước khi mở bản ở tab khác.';
            find('[data-export]').hidden = false;
            find('[data-export]').onclick = exportProjectToFile;
            return;
        }
        busy = true; controls(true);
        try {
            const latest = await ghostDbGet('quizzes',targetId);
            if (targetSwitched() || hasUnsavedWorkspace()) return;
            if (!latest?.blocks) throw Error('Không tìm thấy bộ trong thư viện.');
            deserializeProject(latest);
            stored = Promise.resolve({snapshot:JSON.stringify(latest)});
            checkInput('Đã tải bản từ tab khác và kiểm tra lại toàn bộ. Hãy xác nhận lại.',checkedText);
        } catch (error) { status.textContent = error.message; }
        finally { controls(false); busy = false; if (preview && !job) updateCounts(); }
    };
    function labelTarget() { find('[data-target]').textContent = 'Bộ đích: ' + (DOM.projectTitle.value || 'Chưa đặt tên') + ' · ' + blocks.length + ' câu hiện tại'; }
    const progress = find('[data-progress]'), meter = find('progress'), filter = find('[data-filter]');
    let job = null, frame = 0;
    function stopCheck() {
        cancelAnimationFrame(frame);
        job?.steps.return();
        job = null;
        progress.hidden = true;
        dialog.removeAttribute('aria-busy');
    }
    function invalidate(keepRepair = false) {
        stopCheck();
        if (keepRepair) { repairs.clear(); find('[data-repairs]').hidden = true; }
        else repairs.reset();
        revision++; readVersion++;
        reload.hidden = true;
        panel.replaceChildren(); panel.hidden = true; notice = '';
        selectNew.hidden = retarget.hidden = find('[data-filters]').hidden = true;
        filter.value = 'all'; preview = null; confirm.disabled = true;
        rows.replaceChildren(); rows.scrollTop = 0; status.textContent = '';
    }
    function dispose() { stopCheck(); revision++; readVersion++; dialog.close(); dialog.remove(); }
    find('[data-stop]').onclick = () => {
        if (progress.hidden || busy) return;
        const done = preview?.rows.length || 0;
        invalidate(); showNavigation();
        status.textContent = 'Đã hủy kiểm tra sau '+done+' câu. JSON vẫn còn, chưa thêm câu nào.';
        find('[data-check]').focus({preventScroll:true});
    };
    function guard(replacing, proceed) {
        if ((!input.value && (selected === null || !original)) || committed) { proceed(); return; }
        if (document.getElementById('append-guard')) return;
        const prompt = document.createElement('dialog');
        prompt.id = 'append-guard'; prompt.setAttribute('aria-labelledby','append-guard-title');
        prompt.innerHTML = '<h2 id="append-guard-title">Bạn có nội dung chưa được thêm</h2><p>' + (replacing ? 'Thay nội dung đang nhập bằng dữ liệu mới?' : 'Bỏ nội dung sẽ không thể lấy lại từ hộp này.') + '</p><div class="append-actions"><button data-keep autofocus>Tiếp tục chỉnh sửa</button><button data-discard>' + (replacing ? 'Thay nội dung' : 'Bỏ nội dung') + '</button></div>';
        function finish(discard) { prompt.close(); prompt.remove(); if (discard) proceed(); }
        prompt.querySelector('[data-keep]').onclick = () => finish(false);
        prompt.querySelector('[data-discard]').onclick = () => finish(true);
        prompt.oncancel = event => { event.preventDefault(); finish(false); };
        document.body.append(prompt); prompt.showModal(); prompt.querySelector('[data-keep]').focus();
    }
    const close = () => { if (!busy) guard(false,dispose); };
    find('[data-close]').onclick = find('[data-cancel]').onclick = close;
    dialog.onkeydown = event => {
        if (event.key !== 'Escape') return;
        event.preventDefault(); event.stopPropagation(); close();
    };
    dialog.oncancel = event => { event.preventDefault(); close(); };
    dialog.onclick = event => { if (event.target !== dialog) return; const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close(); };
    const panel = find('[data-format]');
    let original = '', choices = null, selected = null;
    function replaceInput(text) {
        invalidate(); original = text; choices = null; selected = null;
        input.value = text;
        input.focus();
    }
    input.oninput = () => {
        const stale = repairs.active();
        invalidate();
        if (stale) status.textContent = 'Bản gốc đã thay đổi. Mã sửa cũ không còn hiệu lực. Hãy kiểm tra và tạo yêu cầu mới.';
        if (selected === null) { original = ''; choices = null; }
        showNavigation();
    };
    input.onpaste = event => {
        if (!event.clipboardData) return;
        event.preventDefault(); ++readVersion;
        const value = event.clipboardData.getData('text/plain');
        guard(true, () => replaceInput(value));
    };
    async function readInput(reader, failure) {
        invalidate();
        const version = ++readVersion;
        confirm.disabled = true;
        try {
            const value = await reader();
            if (version !== readVersion || !dialog.open) return;
            replaceInput(value);
        } catch {
            if (version === readVersion) { invalidate(); showNavigation(); status.textContent = failure; input.focus(); }
        }
    }
    find('[data-paste]').onclick = () => {
        ++readVersion;
        guard(true, () => readInput(() => navigator.clipboard.readText(), 'Không đọc được clipboard. Hãy dán thủ công vào vùng JSON.'));
    };
    find('[data-file]').onclick = () => file.click();
    file.onchange = () => {
        const picked = file.files[0]; file.value = ''; if (!picked) return;
        ++readVersion;
        guard(true, () => readInput(() => picked.text(), 'Không đọc được tệp. Nội dung đang nhập vẫn còn.'));
    };
    const stateLabels = {new:'Không trùng', duplicate:'Nghi trùng', conflict:'Có khả năng xung đột đáp án', invalid:'Lỗi — không thể chọn'};
    const manual = row => row.audit?.status === 'Cần kiểm tra thủ công';
    function visible(row) {
        switch (filter.value) {
            case 'valid': return !!row.block;
            case 'duplicate': return !!row.matches?.length;
            case 'manual': return manual(row);
            case 'selected': return !!row.selected;
            case 'invalid': return !row.block;
            case 'conflict': return row.state === 'conflict';
            default: return true;
        }
    }
    filter.onchange = () => {
        if (!preview) return;
        preview.rows.forEach((row,index) => { rows.children[index].hidden = !visible(row); });
    };
    function updateCounts() {
        const all = preview.rows, valid = all.filter(row => row.block).length;
        const suspects = all.filter(row => row.matches?.length).length, conflicts = all.filter(row => row.state === 'conflict').length;
        const count = all.filter(row => row.selected).length;
        const total = job?.total || all.length;
        const prefix = job ? 'Đang kiểm tra '+all.length+'/'+total+' câu · '+(100*all.length/total).toFixed(1).replace('.',',')+'% · Chờ: '+(total-all.length) : notice;
        if (job) { meter.max = total; meter.value = all.length; }
        status.textContent = [prefix,preview.error,...preview.warnings,
            'Tổng nhập: '+total+' · Hợp lệ: '+valid+' · Lỗi: '+(all.length-valid),
            'Trong câu hợp lệ: '+suspects+' nghi trùng (gồm '+conflicts+' xung đột đáp án). Cần kiểm tra thủ công: '+all.filter(manual).length+'. Đang chọn: '+count+'.',
            blocks.length+' câu hiện tại + '+count+' câu mới = '+(blocks.length+count)+' câu.'
        ].filter(Boolean).join('\n');
        confirm.disabled = !reload.hidden || !!job || busy || !count || !!preview.error;
    }
    function showValue(value) {
        if (value === undefined) return 'mặc định';
        if (value === true || value === false) return value ? 'bật' : 'tắt';
        return typeof value === 'string' ? value || '(trống)' : JSON.stringify(value);
    }
    function renderRows() {
        const fragment = document.createDocumentFragment();
        const all = preview.rows;
        for (let index = rows.children.length; index < all.length; index++) {
            const row = all[index];
            const item = document.createElement('li'), label = document.createElement('label'), box = document.createElement('input');
            box.type = 'checkbox'; box.checked = !!row.selected; box.disabled = !row.block;
            item.value = index+1;
            item.dataset.state = row.state || 'invalid';
            item.hidden = !visible(row);
            box.onchange = () => {
                if (!preview || preview.rows[index] !== row) return;
                row.selected = box.checked; item.hidden = !visible(row); updateCounts();
            };
            label.append(box,' '+[row.label,row.question,stateLabels[row.state || 'invalid'],row.error,
                row.defaults?.length ? 'Bổ sung: '+row.defaults.join(', ') : ''].filter(Boolean).join(' — '));
            item.append(label);
            if (row.audit || row.error) {
                const audit = row.audit, details = document.createElement('details'), summary = document.createElement('summary');
                summary.textContent = audit?.status || 'Phát hiện lỗi'; details.append(summary);
                const fill = () => {
                    if (details.childElementCount > 1) return;
                    if (audit) {
                        const text = document.createElement('p');
                        text.textContent = `${audit.scope}. ${audit.runs} lượt chạy; ${audit.attempts} lần sinh, loại ${audit.rejected}. Seed: ${[...new Set(audit.seeds)].join(', ')}. Nhiễu hợp lệ: ${audit.distractors}. Chạy thử chấm đúng/sai thành công: ${audit.scored}. Chưa xác minh tính đúng đắn học thuật của lời giải.`;
                        details.append(text);
                    }
                    if (row.error) {
                        const copy = document.createElement('button'); copy.type='button'; copy.textContent='Sao chép lỗi';
                        copy.onclick=async()=>{const message='Câu '+(index+1)+': '+row.error;try {await navigator.clipboard.writeText(message);copy.textContent='Đã sao chép lỗi';} catch {const field=document.createElement('textarea');field.readOnly=true;field.value=message;details.append(field);field.select();}};
                        details.append(copy);
                    }
                };
                if (all.length <= 20 && !job) fill();
                else details.ontoggle = () => { if (details.open) fill(); };
                item.append(details);
            }
            if (row.changed) { item.classList.add('append-changed'); item.prepend('Đã thay đổi sau khi kiểm tra lại'); }
            if (row.matches?.length) {
                const details = document.createElement('details'), summary = document.createElement('summary');
                const location = match => 'câu '+match.number+(match.source === 'target' ? ' trong bộ hiện tại' : ' trong lần nhập này');
                summary.textContent = 'Đối chiếu với '+location(row.matches[0])+(row.matches.length>1 ? ' và '+(row.matches.length-1)+' câu khác' : '');
                details.append(summary);
                details.ontoggle = () => {
                    if (!details.open || details.childElementCount > 1) return;
                    for (const match of row.matches) {
                        const detail = document.createElement('p'); detail.textContent = (match.conflict ? stateLabels.conflict : 'Nghi trùng')+' với '+location(match)+'. '+
                            (match.differences.map(diff => diff.label+': '+showValue(diff.before)+' → '+showValue(diff.after)).join('; ') || 'Không có thuộc tính khác biệt.');
                        details.append(detail);
                    }
                };
                item.append(details);
            }
            fragment.append(item);
        }
        rows.append(fragment);
        find('[data-filters]').hidden = !all.length;
        selectNew.hidden = !preview.blocks.length;
        if (!job) repairs.available(preview);
        updateCounts();
    }
    function content(parent, tag, text) {
        const element = document.createElement(tag);
        element.textContent = text;
        parent.append(element);
        panel.hidden = false;
        return element;
    }
    function action(parent, key, label, handler) {
        const button = content(parent,'button',label);
        button.dataset[key] = '';
        const version = revision;
        button.onclick = () => {
            if (version !== revision || committed || !dialog.open) return;
            handler(button);
        };
        return button;
    }
    function showNavigation() {
        if (selected === null) return;
        content(panel,'strong',selected < 0 ? 'Đang xem JSON' : 'Đang dùng khối JSON '+(selected+1));
        if (choices) action(panel,'switch','Đổi khối',() => {
            invalidate(); selected = null; input.value = original; showChoices();
        });
        action(panel,'original','Quay về JSON gốc',() => replaceInput(original));
    }
    function showChoices() {
        content(panel,'strong','Có văn bản bên ngoài hoặc nhiều khối. Hãy chọn một khối JSON.');
        choices.forEach((choice,index) => {
            const entry = content(panel,'div','');
            let count = choice.invalid ? 'Có lỗi cú pháp' : 'Chưa xác định số câu';
            if (!choice.invalid) {
                const source = extractQuizAppend(JSON.parse(choice.text));
                if (source.accepted) count = source.blocks.length+' câu';
            }
            const details = content(entry,'details','');
            content(details,'summary','Khối JSON '+(index+1)+' — '+count+' · Xem trước');
            content(details,'pre',choice.text);
            action(entry,'use','Dùng riêng khối JSON này',() => {
                if (targetSwitched()) return;
                selected = index;
                input.value = choice.text;
                checkInput();
            }).dataset.use = index;
        });
    }
    const reasons = {
        comma:'Dấu phẩy thừa ngay trước dấu đóng.',
        math:'Có thể công thức Toán bị thiếu dấu gạch chéo trong JSON.',
        slash:'Dấu gạch chéo ngược không hợp lệ. Chỉ sửa nếu muốn giữ nguyên dấu này.',
        review:'Có thể là ký tự điều khiển hoặc công thức. Hãy rà soát thủ công.'
    };
    function showProblems(report, remaining = report.issues, proposed = null) {
        invalidate();
        showNavigation();
        const list = proposed || remaining;
        const groups = new Map();
        for (const issue of list) {
            if (!groups.has(issue.kind)) groups.set(issue.kind,[]);
            groups.get(issue.kind).push(issue);
        }
        const caption = content(panel,'strong',proposed ? 'Xem lại '+list.length+' vị trí trước khi sửa' : 'Phát hiện '+list.length+' vấn đề định dạng');
        for (const issue of list) {
            const {line,column,kind,offset} = issue;
            const entry = content(panel,'div','');
            const description = 'Dòng '+line+', cột '+column+' · '+reasons[kind];
            content(entry,'span',description);
            const prefix = report.text.slice(Math.max(0,offset-22),offset);
            const suffix = report.text.slice(offset+1,offset+30);
            const current = prefix + report.text[offset] + suffix;
            const replacement = prefix + (kind === 'comma' ? '' : '\\\\') + suffix;
            content(entry,'pre',kind === 'review' ? current : 'Trước: '+current+'\nSau:   '+replacement);
            if (proposed) continue;
            if (kind !== 'review') {
                action(entry,'fix','Sửa riêng vị trí này',() => showProblems(report,remaining,[issue]));
                const similar = groups.get(kind);
                if (similar.length > 1 && similar[0] === issue) {
                    action(entry,'fixGroup','Xem trước '+similar.length+' lỗi tương tự',() => showProblems(report,remaining,similar));
                }
            }
            action(entry,'ignore','Bỏ qua',() => {
                if (targetSwitched()) return;
                const rest = remaining.filter(item => item !== issue);
                if (rest.length) showProblems(report,rest);
                else checkInput('Đã bỏ qua đề xuất, không sửa nội dung.', report.text);
            });
            action(entry,'copyIssue','Sao chép lỗi',async button => {
                try { await navigator.clipboard.writeText(description); button.textContent = 'Đã sao chép lỗi'; }
                catch {
                    if (!button.isConnected) return;
                    const field = content(entry,'textarea','');
                    field.readOnly = true; field.value = description; field.select();
                }
            });
        }
        if (proposed) {
            action(panel,'apply','Xác nhận sửa '+list.length+' vị trí',() => {
                if (targetSwitched()) return;
                if (input.value !== report.text) { input.oninput(); return; }
                input.value = QuizQuestionFormat.apply(input.value,report,list);
                checkInput('Đã sửa '+list.length+' vị trí và kiểm tra lại. Chưa thêm câu.');
            });
            action(panel,'back','Quay lại',() => showProblems(report,remaining));
        }
        caption.scrollIntoView({block:'nearest'});
    }
    function checkInput(message = '', ignored = null, keepRepair = false) {
        const old = checkedText === input.value && !job ? preview?.rows : null;
        invalidate(keepRepair); labelTarget(); target = targetKey(); notice = message;
        if (selected === null) {
            if (!original || input.value !== original.replace(/\r\n?/g,'\n')) original = input.value;
            const source = QuizQuestionFormat.detect(original);
            if (source.error) { status.textContent = source.error; return; }
            choices = source.choices;
            if (choices) { showChoices(); return; }
            if (source.wrapped) { selected = -1; input.value = source.text; }
        }
        checkedText = input.value;
        showNavigation();
        const report = QuizQuestionFormat.inspect(checkedText);
        if (report.issues.length && ignored !== checkedText) {
            if (selected === null) selected = -1;
            showProblems(report); return;
        }
        if (report.error) { status.textContent = report.error; return; }
        const version = revision;
        function fail(error) {
            if (revision !== version) return;
            invalidate(); showNavigation(); status.textContent = 'Không kiểm tra được: '+error.message;
        }
        function step() {
            if (version !== revision || !dialog.open) return;
            try {
                const limit = performance.now()+7, before = preview.rows.length;
                while (true) {
                    if (job.steps.next().done) { stopCheck(); break; }
                    if (job.total < 40) continue;
                    const count = preview.rows.length;
                    if (count >= job.total) continue;
                    if (count === job.total-1 || count-before >= 40 || performance.now() >= limit) break;
                }
                renderRows();
                if (job) frame = requestAnimationFrame(step);
            } catch (error) { fail(error); }
        }
        function begin() {
            if (version !== revision || !dialog.open) return;
            try {
                job = createAppendCheck(checkedText,blocks.slice(),old);
                preview = job.result;
                if (job.total >= 40) {
                    progress.hidden = false; dialog.setAttribute('aria-busy','true');
                    updateCounts(); frame = requestAnimationFrame(step);
                } else step();
            } catch (error) { fail(error); }
        }
        if (checkedText.length > 12000) {
            progress.hidden = false; meter.removeAttribute('value');
            status.textContent = 'Đang đọc dữ liệu JSON…';
            frame = requestAnimationFrame(begin);
        } else begin();
    }
    selectNew.onclick = () => {
        preview.rows.forEach((row,index) => { if (row.state === 'new') { row.selected = true; rows.children[index].querySelector('input').checked = true; } });
        filter.onchange();
        updateCounts();
    };
    const repairs = createQuestionRepairPanel(find('[data-repairs]'),{
        raw:()=>input.value,preview:()=>preview,value:showValue,
        warn:message=>{ status.textContent = message; },
        ready() {
            if (busy || job || committed || !preview || !dialog.open || targetSwitched()) return false;
            if (checkedText!==input.value) { input.oninput(); return false; }
            if (target===targetKey()) return true;
            checkInput('Bộ đích đã thay đổi. Đã kiểm tra lại toàn bộ; hãy đối chiếu và xác nhận lại.',checkedText,true);
            return false;
        },
        finish(result) {
            invalidate();
            if (selected===null) selected = -1;
            input.value = checkedText = result.text;
            preview = result.preview;
            notice = 'Đã sửa '+result.count+' câu trong bản xem trước. Chưa thêm vào bộ đích.';
            showNavigation(); renderRows(); status.scrollIntoView({block:'start'});
        }
    });
    function targetSwitched() {
        if (currentQuizId === targetId) return false;
        invalidate(); labelTarget(); offeredId = currentQuizId; retarget.hidden = false;
        status.textContent = 'Đã chuyển sang bộ khác. JSON vẫn còn; hãy chọn bộ đang mở và kiểm tra lại trước khi thêm.';
        return true;
    }
    retarget.onclick = () => {
        if (currentQuizId !== offeredId && targetSwitched()) return;
        targetId = currentQuizId; stored = storedTarget(); checkInput('Đã chọn bộ đích. Hãy xác nhận các câu muốn thêm.');
    };
    find('[data-check]').onclick = () => { if (!targetSwitched()) checkInput(); };
    confirm.onclick = async () => {
        if (busy || committed || !preview || confirm.disabled) return;
        if (targetSwitched()) return;
        if (checkedText !== input.value) { invalidate(); status.textContent = 'Nội dung đã đổi. Hãy kiểm tra lại.'; return; }
        if (target !== targetKey()) {
            checkInput('Bộ đích đã thay đổi. Đã kiểm tra lại toàn bộ; chưa thêm câu. Hãy xác nhận lại số câu.'); return;
        }
        busy = true; controls(true);
        const [baseline,latest] = await Promise.all([stored,storedTarget()]);
        busy = false; controls(false);
        if (targetSwitched()) return;
        if (checkedText !== input.value || !preview) { invalidate(); return; }
        if (target !== targetKey()) { checkInput('Bộ đích đã thay đổi. Đã kiểm tra lại toàn bộ. Hãy xác nhận lại.',checkedText); return; }
        if (baseline.error || latest.error || baseline.snapshot !== latest.snapshot) {
            status.textContent = 'Không thể thêm: bộ đích đã thay đổi ở tab khác hoặc không đọc được kho. JSON vẫn còn.';
            reload.hidden = false; confirm.disabled = true;
            return;
        }
        busy = true; confirm.disabled = true;
        const group = preview.rows.filter(row => row.selected && row.block).map(row => row.block);
        if (!group.length) { busy = false; return; }
        let record;
        const generation = QuizAppendHistory.generation;
        try { record = appendWorkspaceGroup(group,baseline); }
        catch (error) { busy = false; status.textContent = 'Không thêm được nhóm: ' + error.message; confirm.disabled = false; return; }
        committed = true; ++readVersion;
        controls(true);
        let saved = false;
        try { saved = await saveNow(true,baseline); } catch { saved = false; } finally {
            busy = false;
            if (generation !== QuizAppendHistory.generation || record !== QuizAppendHistory.latest()) dispose();
            else if (saved && !isGhostStorageVolatile()) { dispose(); showAppendHistory(true); }
            else {
                status.textContent = 'Đã thêm câu vào bộ đang soạn nhưng chưa lưu được vào thư viện. Hãy xuất JSON để giữ công việc. '+getSaveState().error;
                for (const key of ['close','cancel','export']) find('[data-' + key + ']').disabled = false;
                find('[data-export]').hidden = false; find('[data-export]').onclick = exportProjectToFile;
            }
        }
    };
    labelTarget(); document.body.append(dialog); dialog.showModal(); input.focus();
}

function visitAppendMember(block) {
    if (!isMobileView()) {
        renderStage(block);
        scrollToWorkspaceQuestion(block);
        return;
    }
    mobileSelectedBlockId = block.id;
    if (mobileMode !== 'design') setMobileMode('design');
    const pane = MobileDOM.designPane;
    const card = Array.from(pane.querySelectorAll('.mobile-q-card')).find(item => item.dataset.blockId === block.id);
    if (!card) return;
    pane.querySelector('.mobile-q-card.is-selected')?.classList.remove('is-selected');
    card.classList.add('is-selected');
    card.scrollIntoView({block:'center'});
}

function showAppendHistory(notice = false, confirm = false) {
    const history = QuizAppendHistory, record = history.latest(), generation = history.generation;
    if (!record) { showToast(history.reason || 'Chưa có lần nhập nào để hoàn tác trong bộ này.'); return; }
    if (document.getElementById('append-history')) return;
    document.getElementById('append-notice')?.remove();
    const panel = document.createElement(notice ? 'section' : 'dialog');
    panel.id = notice ? 'append-notice' : 'append-history';
    panel.className = 'append-history';
    panel.setAttribute('aria-labelledby','append-heading');
    panel.innerHTML = '<strong id="append-heading"></strong><p role="status"></p><div>'
        + '<button data-dismiss>Đóng</button><button data-first>Đến câu đầu</button>'
        + '<button data-undo>Hoàn tác</button><button data-rescue hidden>Xuất JSON</button></div>';
    const title = panel.querySelector('strong'), status = panel.querySelector('p');
    const [cancel,first,undo,keep] = panel.querySelectorAll('button');
    const count = record.originals.size;
    const current = () => panel.isConnected && generation === history.generation && history.latest() === record;
    let busy = false, plan;
    function close() {
        if (panel.open) panel.close();
        panel.remove();
    }
    function describe(changed = false) {
        plan = inspectAppendRecord(record,blocks);
        const remaining = plan.members.length;
        title.textContent = (confirm ? 'Hoàn tác lần nhập ' : 'Lần nhập gần nhất · ') + '#' + record.number + (confirm ? '?' : '');
        first.hidden = confirm || !remaining;
        undo.hidden = !remaining;
        cancel.textContent = confirm && remaining ? 'Hủy' : 'Đóng';
        if (!remaining) {
            status.textContent = 'Cả ' + count + ' câu đã bị xóa. Không có câu nào để gỡ hoặc điều hướng.';
            history.pop(record);
            return;
        }
        if (confirm) undo.textContent = 'Xác nhận hoàn tác';
        status.textContent = (changed ? 'Nhóm đã thay đổi. Hãy kiểm tra lại trước khi xác nhận.\n' : '')
            + 'Đã nhập ' + count + ' câu · Đã xóa ' + (count - remaining) + ' câu.\n'
            + (confirm ? 'Bạn sẽ gỡ ' : 'Còn ') + remaining + ' câu, trong đó ' + plan.edited + ' câu đã được chỉnh sửa.'
            + (confirm ? (plan.edited ? '\nChỉnh sửa trên các câu bị gỡ sẽ bị mất.' : '') + '\nCác câu ngoài nhóm vẫn được giữ nguyên.' : '');
        cancel.focus();
    }
    function errorMessage(error) {
        status.textContent = error.message;
        first.hidden = undo.hidden = true;
        keep.hidden = false;
        cancel.textContent = 'Đóng';
        cancel.focus();
    }
    cancel.onclick = close;
    keep.onclick = exportProjectToFile;
    panel.oncancel = event => { event.preventDefault(); if (!busy) close(); };
    first.onclick = async () => {
        if (busy || !current()) return;
        busy = first.disabled = undo.disabled = true;
        try {
            await history.verify(record,generation);
            if (!current()) return;
            const target = inspectAppendRecord(record,blocks).members[0];
            if (!target) { describe(); return; }
            close();
            visitAppendMember(target);
        } catch (error) { errorMessage(error); }
        finally { busy = first.disabled = undo.disabled = false; }
    };
    undo.onclick = async () => {
        if (busy || !current()) return;
        if (!confirm) { close(); showAppendHistory(false,true); return; }
        busy = cancel.disabled = undo.disabled = true;
        try {
            const baseline = await history.verify(record,generation);
            if (!current()) return;
            const actual = inspectAppendRecord(record,blocks);
            if (actual.members.length !== plan.members.length || actual.members.some((block,index) =>
                block !== plan.members[index] || actual.contents[index] !== plan.contents[index])) {
                describe(true);
                return;
            }
            if (state.editingBlock || mobileEditingBlock) throw Error('Hãy lưu hoặc đóng cửa sổ sửa câu trước khi hoàn tác.');
            detachWorkspaceGroup(actual.members);
            history.pop(record);
            let saved = false;
            try { saved = await saveNow(true,baseline); } catch { saved = false; }
            if (!panel.isConnected || generation !== history.generation) return;
            const message = 'Đã gỡ ' + actual.members.length + ' câu. Bộ đề còn ' + blocks.length + ' câu.';
            if (saved && !isGhostStorageVolatile()) { close(); showToast(message); }
            else {
                title.textContent = message;
                errorMessage(Error('Chưa lưu được vào thư viện. Hãy xuất JSON để giữ công việc. ' + getSaveState().error));
            }
        } catch (error) { errorMessage(error); }
        finally {
            busy = cancel.disabled = undo.disabled = false;
            if (panel.isConnected) cancel.focus();
        }
    };
    document.body.append(panel);
    if (notice) {
        title.textContent = 'Đã thêm ' + count + ' câu hỏi. Bộ đề hiện có ' + blocks.length + ' câu.';
        status.textContent = 'Mở lại: ' + (isMobileView() ? '⋯' : 'Tệp') + ' → Lần nhập JSON gần nhất';
        setTimeout(() => { if (!panel.matches(':focus-within, :hover')) close(); },10000);
    } else {
        panel.showModal();
        try { describe(); } catch (error) { errorMessage(error); }
    }
}
