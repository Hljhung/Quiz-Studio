function prepareAppendQuestion(block, defaults) {
    const type = block.type === 'multi-answer' ? 'multiple-choice' : block.type;
    const data = block.data;
    const has = key => Object.hasOwn(data, key);
    const text = value => typeof value === 'string' && value.trim().length > 0;
    const list = (values, min, valid) => Array.isArray(values) && values.length >= min && values.every(valid);
    const strings = values => list(values, 1, text);
    const errors = [];
    const requireField = (ok, field, reason) => { if (!ok) errors.push('data.' + field + ': ' + reason); };
    const base = baseDefaults();
    requireField(!has('randomVars') || Array.isArray(data.randomVars), 'randomVars','cần danh sách biến');
    for (const field of ['randomEnabled','randomCondition']) requireField(!has(field) || typeof data[field] === (field === 'randomEnabled' ? 'boolean' : 'string'),field,'sai kiểu dữ liệu');
    if (has('autoAnswer')) {
        const cfg = data.autoAnswer;
        requireField(cfg && typeof cfg === 'object' && !Array.isArray(cfg) && typeof cfg.enabled === 'boolean','autoAnswer.enabled','cần true hoặc false');
        if (cfg?.enabled) {
            requireField(!Object.hasOwn(cfg,'method') || ['formula','mixed'].includes(cfg.method),'autoAnswer.method','phương pháp chưa hỗ trợ');
            requireField(cfg.distractors === undefined || typeof cfg.distractors === 'string','autoAnswer.distractors','cần chuỗi công thức');
        }
    }
    for (const [key, value] of Object.entries(base)) {
        if (has(key)) requireField(data[key] !== null && typeof data[key] === typeof value && !Array.isArray(data[key]), key, 'sai kiểu dữ liệu');
    }
    for (const key of ['score', 'timeLimit']) requireField(!has(key) || Number.isFinite(data[key]) && data[key] >= 0, key, 'phải là số không âm');
    requireField(!has('maxAttempts') || Number.isSafeInteger(data.maxAttempts) && data.maxAttempts >= 1, 'maxAttempts', 'phải là số nguyên dương');
    requireField(text(data.question), 'question', 'thiếu nội dung câu hỏi');
    for (const key of ['imageScale','imageOffsetX','imageOffsetY','version']) {
        requireField(!has(key) || Number.isFinite(data[key]),key,'giá trị không hữu hạn');
    }
    const children = {matching:'pairs',hotspot:'regions',cloze:'blanks',dropdown:'blanks','multiple-choice':'options'}[type];
    if (children && Array.isArray(data[children])) {
        const ids = new Set();
        data[children].forEach((item,index) => {
            if (!item || !Object.hasOwn(item,'id')) return;
            requireField(text(item.id) && !ids.has(item.id),children+'['+index+'].id','ID bên trong câu bị trùng hoặc không hợp lệ');
            ids.add(item.id);
        });
    }
    for (const key of ['timeLimit','score','noteEnabled']) {
        if (!has(key)) {
            if (key === 'noteEnabled') base.noteEnabled = !!data.note;
            defaults.push(key + ' = ' + base[key]);
        }
    }
    if (type === 'multiple-choice') {
        requireField(!has('shuffleOptions') || typeof data.shuffleOptions === 'boolean', 'shuffleOptions', 'phải là true hoặc false');
        let options = data.options;
        if (data.autoAnswer?.enabled && data.randomEnabled !== false || data.program?.stacks?.setup?.length) {
            if (!has('options')) data.options = [];
        } else {
            requireField(list(options, 2, option => text(option?.text) && (!Object.hasOwn(option,'correct') || typeof option.correct === 'boolean')), 'options', 'cần ít nhất hai phương án có nội dung và khóa đúng hợp lệ');
            requireField(options?.some(option => option?.correct === true), 'options.correct', 'thiếu đáp án đúng');
        }
    } else if (type === 'ordering') {
        requireField(list(data.items, 2, text), 'items', 'cần ít nhất hai mục theo thứ tự đúng');
    } else if (type === 'matching') {
        requireField(list(data.pairs, 1, pair => text(pair.concept ?? pair.left) && (Object.hasOwn(pair,'explanations') ? strings(pair.explanations) : text(pair.right))), 'pairs', 'mỗi khái niệm cần ít nhất một giải thích');
        requireField(!has('explanationsAll') || list(data.explanationsAll,0,text), 'explanationsAll', 'cột phải phải chứa văn bản');
    } else if (type === 'cloze' || type === 'dropdown') {
        const paragraph = type === 'dropdown' && !has('paragraph') ? data.question : data.paragraph;
        requireField(text(paragraph), 'paragraph', 'thiếu đoạn văn');
        const slots = Array.from((text(paragraph) ? paragraph : '').matchAll(/\{\{(\d+)\}\}/g), match => Number(match[1]));
        const count = data.blanks?.length || (type === 'dropdown' && data.answers?.length);
        requireField(count && slots.length && slots.every(index => index >= 1 && index <= count) && new Set(slots).size === count, 'paragraph', 'vị trí {{n}} không khớp danh sách ô');
        if (type === 'cloze') data.blanks?.forEach((blank,index) => requireField(Object.hasOwn(blank,'answers') ? strings(blank.answers) : text(blank.answer), 'blanks['+index+'].answers', 'mỗi ô cần đáp án được chấp nhận'));
        if (type === 'dropdown') {
            const blanks = data.blanks?.length ? data.blanks : (Array.isArray(data.answers) ? data.answers : []).map(correct => ({correct}));
            blanks.forEach((blank,index) => {
                const options = Object.hasOwn(blank,'options') ? blank.options : data.options;
                requireField(list(options,2,text) && options.includes(blank.correct), 'blanks[' + index + '].correct', 'đáp án phải thuộc danh sách lựa chọn');
            });
        }
    } else if (type === 'hotspot') {
        requireField(text(data.imageUrl), 'imageUrl', 'thiếu ảnh nền');
        requireField(!has('matchThreshold') || Number.isFinite(data.matchThreshold) && data.matchThreshold >= 0 && data.matchThreshold <= 100, 'matchThreshold', 'ngưỡng phải từ 0 đến 100');
        requireField(list(data.regions,1,region => ['x','y','w','h'].every(key => Number.isFinite(region[key])) && region.x >= 0 && region.y >= 0 && region.w >= 1 && region.h >= 1 && region.x + region.w <= 100 && region.y + region.h <= 100 && (!Object.hasOwn(region,'shape') || ['rectangle','circle'].includes(region.shape)) && typeof region.correct === 'boolean'), 'regions', 'vùng, kích thước hoặc khóa đúng không hợp lệ');
        requireField(data.regions?.some(region => region.correct), 'regions.correct', 'thiếu vùng đúng');
    }
    if (errors.length) throw Object.assign(Error(errors.join(' · ')),{errors});
    const result = {type, data:{...base, ...data}};
    const perBlankOptions = type === 'dropdown' && !has('options') && !has('optionsText')
        && Array.isArray(data.blanks) && data.blanks.every(blank => Array.isArray(blank.options));
    normalizeBlockData(result.data, type);
    if (perBlankOptions) delete result.data.options;
    return result;
}

function appendStable(value) {
    return JSON.stringify(value, (_, part) => part && typeof part === 'object' && !Array.isArray(part)
        ? Object.fromEntries(Object.keys(part).sort().map(key => [key, part[key]])) : part);
}

function appendMemberContent(block) {
    const data = {randomVars:[], randomCondition:'', randomEnabled:true, randomConstraints:[], randomSeed:'',
        ...BLOCK_TYPES[block.type].create(), ...structuredClone(block.data)};
    delete data.version;
    delete data.contentHash;
    delete data.itemIds;
    if (block.type === 'multiple-choice') {
        data.autoAnswer = {enabled:false,expr:'',count:4,spread:5,distractors:'',...data.autoAnswer};
    }
    delete data.userAnswers;
    if (block.type === 'matching' && Array.isArray(data.answers)) {
        const positions = new Map(data.pairs.map((pair,index) => [pair.id,index]));
        data.answers = data.answers.map(([id,text]) => [positions.get(id) ?? id,text]);
    }
    for (const key of ['options','pairs','regions','blanks','items']) {
        if (Array.isArray(data[key])) for (const item of data[key]) {
            if (item && typeof item === 'object') {
                delete item.id;
                if (key === 'blanks') delete item.user;
            }
        }
    }
    QuizCoding.ensureProgram(data);
    data.program = JSON.parse(JSON.stringify(data.program,function(key,value) {
        return key === 'id' && this.t ? undefined : value;
    }));
    return appendStable([block.type,data]);
}

function createAppendRecord(group) {
    const originals = new Map(group.map(block => [block.id,appendMemberContent(block)]));
    if (!group.length || originals.size !== group.length) throw Error('Nhóm trống hoặc có mã câu bị trùng.');
    return {originals, owners:new WeakSet(group)};
}

function inspectAppendRecord(record, workspace) {
    const byId = new Map(workspace.map(block => [block.id,block]));
    if (byId.size !== workspace.length) throw Error('Bộ đề có mã câu bị trùng.');
    const members = [], contents = [];
    let edited = 0;
    for (const [id,original] of record.originals) {
        const block = byId.get(id);
        if (!block) continue;
        if (!record.owners.has(block)) throw Error('Câu hỏi đã bị thay thế. Không thể hoàn tác an toàn.');
        const content = appendMemberContent(block);
        if (content !== original) edited++;
        members.push(block);
        contents.push(content);
    }
    return {members, contents, edited};
}

function* inspectAppendDomain(block) {
    const data = block.data, defs = data.randomEnabled === false ? [] : data.randomVars || [];
    const active = QuizRandom.hasRandomSetup(data) || data.autoAnswer?.enabled && data.randomEnabled !== false || QuizCoding.hasCodingProgram(data) || data.numericTolerance || data.scientificMode || data.blanks?.some(blank=>blank.scientificMode) || /\{\{(?!\d+\}\})/.test(JSON.stringify(data));
    if (!active) return null;
    const report = {status:'Đã qua các lượt kiểm tra', runs:0, attempts:0, rejected:0, scored:0, distractors:0, seeds:[], scope:'', error:''};
    const path = [], limits = [];
    let exhaustive = !QuizRandom.usesRandomExpression(JSON.stringify(data)) && !data.program?.stacks?.setup?.length;
    function run(seed,domainProbe) {
        report.runs++; report.seeds.push(seed);
        const state = {seed,timeLeft:data.timeLimit,totalScore:0,domainProbe};
        const runtime = QuizCoding.prepareRuntimeBlock(block,state), gen = runtime.ctx.generation;
        report.attempts += gen.attempts; report.rejected += gen.rejected || 0;
        if (gen.exhausted) return;
        let error = runtime.randomError || runtime.programError;
        if (!error && block.type==='cloze') {
            runtime.data.blanks.some((blank,index)=>{
                if (blank.answers.every(answer=>QuizRandom.matchesBlank(answer,blank,runtime.data))) return false;
                error='data.blanks['+index+'].answers: không chấm được đáp án theo cấu hình'; return true;
            });
        }
        if (!error) {
            const correct = QuizCoding.copyRuntimeContext(runtime), points = QuizCoding.award(correct,state);
            error = correct.programError || (!Number.isFinite(points) ? 'Điểm không hữu hạn' : '');
            if (!error) { const wrong = QuizCoding.copyRuntimeContext(runtime); QuizCoding.penalize(wrong,state); error = wrong.programError; }
            if (!error) report.scored++;
        }
        report.distractors += runtime.ctx.distractors.valid;
        if (error) {
            const vars = gen.witness || runtime.randomValues || runtime.ctx.vars;
            const witness = defs.filter(def=>def && Object.hasOwn(vars,def.name)).map(def=>def.name+'='+vars[def.name]).join(', ');
            report.error = [error,witness,'seed='+seed,'Kiểm tra lại biểu thức, miền và cấu hình của câu.'].filter(Boolean).join(' · ');
        }
    }
    let more = true;
    while (more && exhaustive && report.runs < 64 && !report.error) {
        limits.length = 0;
        run('qs015-domain',count=>{const index=limits.length; limits.push(count); return path[index] || 0;});
        yield;
        let index=limits.length-1;
        while (index>=0 && (path[index] || 0)+1 >= limits[index]) index--;
        more=index>=0;
        if (more) { path[index]=(path[index] || 0)+1; path.length=index+1; }
    }
    exhaustive = exhaustive && !more;
    report.scope = exhaustive ? 'Đã duyệt hết miền khai báo' : 'Kiểm tra theo mẫu';
    if (!exhaustive && !report.error) {
        for (const edge of ['min','max','zero']) {
            run('qs015-'+edge,(count,zero)=>edge==='max' ? count-1 : edge==='zero' && zero>=0 && zero<count ? zero : 0);
            yield;
            if (report.error) break;
        }
        for (let seed=1; seed<=12 && !report.error; seed++) { run('qs015-'+seed); yield; }
    }
    if (!report.scored && !report.error) {
        if (exhaustive) report.error='data.randomCondition: không có bộ số thỏa miền và điều kiện '+(data.randomCondition || '');
        else report.status='Cần kiểm tra thủ công';
    }
    if (report.error) report.status='Phát hiện lỗi';
    return report;
}

function appendSignature(block) {
    const type = block.type === 'multi-answer' ? 'multiple-choice' : block.type;
    const data = {...baseDefaults(), ...block.data};
    const sorted = values => values.slice().sort((left,right) => {
        const first = appendStable(left), second = appendStable(right);
        return first < second ? -1 : first > second ? 1 : 0;
    });
    const unique = values => sorted([...new Set(values)]);
    const program = JSON.parse(JSON.stringify(data.program, function(key,value) {
        return key === 'id' && this.t ? undefined : value;
    }));
    const content = [type, data.question, data.imageUrl, data.randomVars || [], data.randomCondition || '',
        data.randomConstraints || [], data.randomEnabled !== false, data.autoAnswer?.enabled ? data.autoAnswer : null,
        program.vars, program.stacks?.setup];
    const config = {'Điểm':data.score,'Thời gian':data.timeLimit,'Số lượt thử':data.maxAttempts,
        'Chấm một phần':data.allowPartial,'Hiện lời giải':data.noteEnabled,'Lời giải':data.note,
        'Chương trình khi đúng':program.stacks?.correct,'Chương trình khi sai':program.stacks?.wrong,
        'Sai số':data.numericTolerance,'Chế độ khoa học':data.scientificMode,'Seed':data.randomSeed};
    if (data.imageUrl) Object.assign(config, {'Kiểu hiển thị ảnh':data.imageFit,'Mô tả ảnh':data.imageAlt,
        'Tỉ lệ ảnh':data.imageScale,'Lệch ngang':data.imageOffsetX,'Lệch dọc':data.imageOffsetY});
    let answer, label;
    if (type === 'multiple-choice') {
        const options = data.options || [];
        content.push(sorted(options.map(option => option.text)));
        answer = sorted(options.filter(option => option.correct).map(option => option.text)); label = 'Phương án đúng';
        config['Xáo phương án'] = !!data.shuffleOptions;
    } else if (type === 'ordering') {
        content.push(sorted(data.items)); answer = data.items; label = 'Thứ tự đúng';
    } else if (type === 'matching') {
        const links = data.pairs.map(pair => [pair.concept ?? pair.left, unique(pair.explanations || [pair.right])]);
        content.push(sorted(links.map(([concept]) => concept)),unique([...(data.explanationsAll || []),...links.flatMap(link => link[1])]));
        answer = sorted(links); label = 'Quan hệ nối đúng';
    } else if (type === 'hotspot') {
        const shape = region => [region.shape || 'rectangle',region.x,region.y,region.w,region.h];
        content.push(sorted(data.regions.map(shape))); answer = sorted(data.regions.filter(region => region.correct).map(shape));
        config['Tên vùng'] = sorted(data.regions.map((region,index) => [shape(region),region.label ?? ('Vùng '+(index+1))]));
        config['Ngưỡng khớp vùng (%)'] = data.matchThreshold ?? 50; label = 'Vùng đúng';
    } else if (type === 'cloze' || type === 'dropdown') {
        const blanks = data.blanks?.length ? data.blanks : (data.answers || []).map(correct => ({correct}));
        content.push(data.paragraph ?? data.question);
        if (type === 'dropdown') content.push(blanks.map(blank => sorted(blank.options || data.options)));
        if (type === 'cloze') config['Chế độ chấm từng ô'] = blanks.map(blank => blank.scientificMode || data.scientificMode || 'legacy');
        answer = blanks.map(blank => type === 'dropdown' ? blank.correct : unique(blank.answers || [blank.answer])); label = 'Đáp án từng ô';
    } else return null;
    return {key:appendStable(content), answer, config, label};
}

function createAppendIndex(previous) {
    const index = new Map();
    function remember(signature, source, number) {
        if (!index.has(signature.key)) index.set(signature.key, []);
        index.get(signature.key).push({signature,source,number});
    }
    function addTarget(block,offset) {
        try { const signature = appendSignature(block); if (signature) remember(signature,'target',offset+1); }
        catch { /* Khối đang soạn dở có thể chưa có khóa đối chiếu. */ }
    }
    function compare(row,offset) {
        row.matches = []; row.state = 'invalid';
        if (row.block) {
            const current = appendSignature(row.block);
            for (const {signature,source,number} of index.get(current.key) || []) {
                const differences = [];
                const diff = (label,before,after) => { if (appendStable(before) !== appendStable(after)) differences.push({label,before,after}); };
                diff(current.label,signature.answer,current.answer);
                const conflict = differences.length > 0;
                for (const label of Object.keys(current.config)) diff(label,signature.config[label],current.config[label]);
                row.matches.push({source,number,conflict,differences});
            }
            row.state = row.matches.some(match => match.conflict) ? 'conflict' : row.matches.length ? 'duplicate' : 'new';
            remember(current,'input',offset+1);
        }
        const old = previous?.[offset];
        row.selected = row.state !== 'invalid' && (old?.state === row.state ? old.selected : row.state === 'new');
        row.changed = !!old && (old.state !== row.state || appendStable(old.matches) !== appendStable(row.matches) || old.error !== row.error);
    }
    return {addTarget,compare};
}

function readAppendSource(raw,result) {
    let payload;
    try { payload = JSON.parse(raw.trim()); }
    catch { result.error = 'Lỗi cú pháp JSON. Kiểm tra dấu ngoặc và bảo đảm đã dán toàn bộ nội dung.'; return []; }
    let extracted = extractQuizAppend(payload);
    const group = Array.isArray(payload) ? payload : payload?.blocks;
    if (!extracted.accepted && Array.isArray(group) && ['invalid-questions','invalid-blocks'].includes(extracted.error)) {
        const readable = group.filter(isQuizImportQuestion);
        if (readable.length) {
            const envelope = extractQuizAppend(Array.isArray(payload) ? readable : {...payload,blocks:readable});
            if (envelope.accepted) extracted = {...envelope,blocks:group};
        }
    }
    if (!extracted.accepted) {
        const messages = {'private-backup':'Bản sao lưu riêng. Hãy dùng chức năng Khôi phục.', 'full-backup':'Bản sao lưu thư viện. Hãy dùng chức năng Khôi phục.', 'conflicting-markers':'Tệp có dấu nhận diện mâu thuẫn.', 'unknown-format':'Định dạng chưa hỗ trợ.', 'unsupported-version':'Phiên bản chưa hỗ trợ.'};
        result.repairable = ['invalid-question','invalid-questions','invalid-blocks'].includes(extracted.error)
            && (Array.isArray(group) ? group.length > 0 : extracted.error==='invalid-question');
        result.error = messages[extracted.error] || 'Cấu trúc JSON không hợp lệ.';
        if (['invalid-blocks','invalid-questions','invalid-question','invalid-project','invalid-structure'].includes(extracted.error)) {
            const source = Array.isArray(payload) ? payload : Array.isArray(payload?.blocks) ? payload.blocks : [payload];
            source.forEach(block => result.rows.push({label:block?.type || 'Không rõ dạng', error:isQuizImportQuestion(block) ? '' : quizProgramError(block?.data || {}) || 'Cấu trúc type, data hoặc trường câu hỏi không hợp lệ.'}));
        }
        return [];
    }
    if (extracted.warnings.includes('ignore-project-metadata')) result.warnings.push('Chỉ lấy câu hỏi; bỏ qua thông tin, cấu hình và lịch sử của dự án nguồn.');
    if (!extracted.blocks.length) result.error = 'Không có câu hỏi để thêm.';
    return extracted.blocks;
}

function createAppendCheck(raw, destination = [], previous) {
    const result = {blocks:[], rows:[], warnings:[], error:''};
    const source = readAppendSource(raw,result);
    function* check() {
        if (result.error) return;
        const index = createAppendIndex(previous);
        for (const [offset,block] of destination.entries()) {
            index.addTarget(block,offset);
            yield;
        }
        for (const block of source) {
            let row;
            if (!isQuizImportQuestion(block)) {
                row = {label:'Câu không hợp lệ',error:quizProgramError(block?.data || {}) || 'Cấu trúc hoặc trường câu hỏi không hợp lệ.'};
            } else {
                row = {label:BLOCK_TYPES[block.type].label, question:typeof block.data.question === 'string' ? block.data.question : '', defaults:[]};
                try {
                    const template = prepareAppendQuestion(block,row.defaults);
                    row.audit = yield* inspectAppendDomain(template);
                    if (row.audit?.error) throw Error(row.audit.error);
                    row.block = template; result.blocks.push(template);
                }
                catch (error) { row.errors = error.errors || [error.message]; row.error = 'Không thể chơi/chấm — ' + error.message; }
            }
            index.compare(row,result.rows.length);
            result.rows.push(row);
            yield;
        }
    }
    return {total:source.length, result, steps:check()};
}

function previewQuizAppend(raw, destination = [], previous) {
    const job = createAppendCheck(raw,destination,previous);
    while (!job.steps.next().done) continue;
    return job.result;
}
