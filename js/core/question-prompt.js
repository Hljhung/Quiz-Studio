window.QuizPrompt = (() => {
    const choice = 'multiple-choice';
    const models = {
        'multiple-choice': {"question":"Chọn số chẵn","options":[{"text":"2","correct":true},{"text":"3","correct":false}]},
        'ordering': {"question":"Xếp tăng dần","items":["1","2","3"]},
        'matching': {"question":"Ghép số","pairs":[{"concept":"1","explanations":["một"]}]},
        'hotspot': {"question":"Khoanh phần xanh bên trái","regions":[{"label":"Trái","x":0,"y":0,"w":50,"h":100,"correct":true}],"imageUrl":"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22200%22%20height%3D%22100%22%3E%3Crect%20width%3D%22100%22%20height%3D%22100%22%20fill%3D%22skyblue%22%2F%3E%3C%2Fsvg%3E"},
        'cloze': {"question":"Điền số","paragraph":"1 + 1 = {{1}}","blanks":[{"answers":["2","hai"]}]},
        'dropdown': {"question":"Chọn số","paragraph":"2 + 1 = {{1}}","blanks":[{"options":["3","4"],"correct":"3"}]}
    };
    const labels = Object.fromEntries(Object.keys(models).map(type => [type, BLOCK_TYPES[type].label.split(' (')[0]]));
    const rules = {
        [choice]: 'options: mảng ≥2 phương án khác nhau {text:chuỗi,correct:boolean}; gắn true với nội dung đúng, không theo vị trí. Có ít nhất một đúng và một sai; nhiều true để chọn nhiều.',
        ordering: 'items: mảng ≥2 chuỗi phân biệt theo thứ tự đáp án đúng; ứng dụng tự xáo trộn khi hiển thị.',
        matching: 'pairs: mảng ≥1 {concept:chuỗi cột trái,explanations:mảng ≥1 chuỗi cột phải nối đúng}. Nhiều trái được dùng chung chuỗi phải giống hệt. explanationsAll tùy chọn: mảng chuỗi phải duy nhất gồm mọi đích và nhiễu nếu có.',
        cloze: 'Mỗi ô {answers:mảng ≥1 chuỗi đáp án được chấp nhận}.',
        dropdown: 'Mỗi ô {options:mảng ≥2 chuỗi khác nhau,correct:chuỗi trùng khít một lựa chọn}.',
        hotspot: 'imageUrl: chuỗi URL hoặc data URL ảnh thật do giáo viên cung cấp. Nếu thiếu chỉ dùng ảnh mẫu nhúng dưới đây và hỏi đúng ảnh; không bịa URL, đường dẫn hay dữ liệu. regions: mảng ≥1 vùng đích {label:chuỗi,x,y,w,h,correct:true}; chỉ tạo vùng đúng. x,y góc trên trái ≥0 và w,h kích thước ≥1 theo % ảnh, x+w,y+h ≤100. shape tùy chọn rectangle (mặc định) hoặc circle (đường kính theo w, chỉnh h theo tỷ lệ ảnh). Từng vùng theo thứ tự cần giao/diện tích nhỏ hơn ×100 ≥ matchThreshold (số 0–100, mặc định 50).'
    };
    const positive = value => Number.isSafeInteger(value) && value > 0;
    function validate({topic,total,types,counts,levels,increasing,play={},single,multiple}) {
        if (!topic?.trim()) throw Error('Nhập chủ đề cần ra câu hỏi.');
        if (!positive(total)) throw Error('Số câu phải là số nguyên dương.');
        if (!types?.length) throw Error('Chọn ít nhất một dạng câu hỏi.');
        if (types.some(type => !Object.hasOwn(models,type)) || new Set(types).size !== types.length) throw Error('Dạng câu không hợp lệ.');
        if (total < types.length) throw Error('Cần ít nhất một câu cho mỗi dạng đã chọn.');
        if (counts && (Object.keys(counts).length !== types.length || !types.every(type=>positive(counts[type])) || types.reduce((sum,type)=>sum+counts[type],0)!==total)) throw Error('Phân bổ mỗi dạng ít nhất 1 câu và cộng đúng ' + total + ' câu.');
        if (levels && (increasing || levels.length!==3 || !levels.every(value=>Number.isSafeInteger(value) && value>=0) || levels.reduce((sum,value)=>sum+value,0)!==total)) throw Error('Ba mức độ khó cần số nguyên không âm, tổng bằng ' + total + ' và không chọn đồng thời tăng dần.');
        for (const key of Object.keys(play)) {
            if (!['score','timeLimit','maxAttempts','allowPartial','shuffleOptions'].includes(key)) throw Error('Cấu hình chơi không được hỗ trợ.');
            if (['allowPartial','shuffleOptions'].includes(key) && typeof play[key]!=='boolean') throw Error('Tùy chọn chơi phải là bật hoặc tắt.');
        }
        for (const field of ['score','timeLimit']) if (field in play && !(Number.isFinite(play[field]) && play[field]>=0)) throw Error('Thời gian và điểm phải là số không âm.');
        if ('maxAttempts' in play && !positive(play.maxAttempts)) throw Error('Số lượt thử phải là số nguyên từ 1.');
        if ((single || multiple || 'shuffleOptions' in play) && !types.includes(choice)) throw Error('Tùy chọn đáp án chỉ dành cho trắc nghiệm.');
        if (single && multiple) throw Error('Chỉ chọn một kiểu đáp án.');
        if (play.allowPartial && single && types.length===1) throw Error('Điểm phần cần nhiều đáp án đúng hoặc dạng có nhiều mục.');
    }

    function contract() {
        const defaults = baseDefaults();
        return 'Mỗi câu chỉ có type (chuỗi đúng như dưới) và data (đối tượng). Trong data bắt buộc question (chuỗi đề, không lộ đáp án) và các trường theo dạng. Chuỗi nội dung không rỗng. Ứng dụng tự cấp ID và vị trí câu. Bỏ cấu hình chưa yêu cầu: mặc định ' + defaults.timeLimit + ' giây, ' + defaults.score + ' điểm, ' + defaults.maxAttempts + ' lượt, không điểm phần hay lời giải nếu không yêu cầu. Giữ nguyên 0 và false hợp lệ.';
    }

    function requirements(parts,input) {
        const {topic,total,types,counts,levels,increasing,play={}} = input;
        const distribution = counts ? types.map(type=>type+': '+counts[type]).join(', ') : 'Tự phân bổ, đủ mỗi dạng dưới đây';
        parts.set('Đề', 'Soạn đúng ' + total + ' câu cho Quiz Studio về ' + JSON.stringify(topic.trim()) + '. ' + distribution + '.');
        for (const [key,label] of Object.entries({audience:'Đối tượng',language:'Ngôn ngữ',request:'Yêu cầu riêng',constraints:'Ràng buộc'})) {
            if (input[key]?.trim()) parts.set(label,label+': '+JSON.stringify(input[key].trim()));
        }
        if (levels || increasing) parts.set('Độ khó',(levels ? 'Số câu dễ / vừa / khó: '+levels.join(' / ') : 'Sắp câu theo độ khó tăng dần')+'. Không ghi mức độ vào JSON.');
        const fields = [];
        if ('timeLimit' in play) fields.push('timeLimit số giây ≥0, 0 không giới hạn');
        if ('score' in play) fields.push('score số điểm nền ≥0, chấm chuẩn giảm theo tỷ lệ thời gian còn lại khi bật giờ');
        if ('maxAttempts' in play) fields.push('maxAttempts nguyên ≥1 gồm lượt đầu, sai được thử lại nếu còn lượt');
        if ('allowPartial' in play) fields.push('allowPartial boolean, điểm theo phần đúng; chỉ có tác dụng với nhiều mục hoặc nhiều đáp án đúng');
        if ('shuffleOptions' in play) fields.push('shuffleOptions boolean đảo phương án chỉ cho trắc nghiệm, mặc định false');
        if (fields.length) parts.set('Chơi','Áp dụng trong data: '+JSON.stringify(play)+'. '+fields.join('; ')+'.');
    }

    function generation(parts,input) {
        const {answers,types,play={},dynamic,detail,math,dependent} = input;
        if (answers) {
            if (!types.includes(choice) || !['mixed','formula'].includes(answers) || input.multiple) throw Error('Sinh đáp án cần trắc nghiệm một đáp án đúng.');
            if (play.shuffleOptions===false) throw Error('Đáp án tự sinh luôn được đảo. Chọn mặc định hoặc bật đảo.');
            if (play.allowPartial && types.length===1) throw Error('Một đáp án tự sinh không có điểm phần.');
        }
        const variables = input.random || dependent || dynamic || answers || input.program==='linked';
        if (variables) {
            const targets = {[choice]:answers?'':'options[].text',ordering:'items',matching:'concept, explanations và explanationsAll đồng nhất',hotspot:'label',cloze:'paragraph và answers',dropdown:'paragraph, options và correct'};
            const positions = ['question',...types.map(type=>targets[type]),(dynamic || detail) && 'note'].filter(Boolean);
            parts.set('Biến','data.randomVars: mảng biến sinh trước khi hiện đề (tối đa '+QuizRandom.MAX_ATTEMPTS+' lần thử). name duy nhất (dùng chữ Latin, sau có thể thêm số, tránh pi, and, or, not và tên có sẵn). mode="range" dùng min,max,step là số, mặc định 1,10,1: từ min tới ≤max theo bước dương nguyên hoặc thập phân; "list" dùng list là chuỗi như "5;7" (số dùng dấu chấm hoặc văn bản); "formula" dùng expr là chuỗi biểu thức. '+(dependent ? 'Tạo chuỗi biến phụ thuộc nhiều tầng. ' : '')+'Khai báo đầu vào trước đầu ra, không thiếu/trùng/tự gọi/tham chiếu sau hay tạo vòng. data.randomCondition tùy chọn là chuỗi điều kiện có nghiệm, ví dụ "k>0" nếu đã khai báo k. Thay {{tên}} hoặc {{k+1}} (nếu có k) nhất quán cùng một lượt trong '+positions.join(', ')+'.');
            parts.set('Biểu thức','Biểu thức tính: tên biến trần, số dấu chấm, ngoặc (), + - * / % ^, == != > < >= <= && || !; hàm abs, floor, ceil, log (cơ số 10), ln, sqrt, round(x,d), pow(a,b), gcd, lcm, min, max; đối số cách bằng dấu phẩy. Không nhân ngầm, chia 0, vượt miền hay sinh số không hữu hạn.');
        }
        if (answers) {
            const method = answers==='mixed'
                ? '"mixed": tự sinh nhiễu số, bỏ công thức nhiễu, spread tùy chọn là số bước nguyên 1–10000 (mặc định 5) mỗi phía, phải đủ lựa chọn sau lọc hữu hạn.'
                : '"formula": distractors là chuỗi đúng count−1 biểu thức tách bằng ; mô phỏng lỗi tư duy. Không tự đổi chế độ để bù công thức lỗi.';
            parts.set('Nhiễu','Riêng trắc nghiệm bỏ options. data.autoAnswer: đối tượng enabled=true, expr chuỗi tính đáp án số duy nhất, count nguyên 2–8 gồm đáp án đúng (mặc định 4), decimals tùy chọn nguyên 0–6, method='+method+' Đã tự đảo. data.numericTolerance tùy chọn {mode:"absolute" (sai số tuyệt đối), "relative" (%) hoặc "round" (số chữ số thập phân), value:số không âm, nguyên khi round}. Trên toàn miền hợp lệ, cần đủ nhiễu có nghĩa, xác định, phân biệt nhau và khác đúng cả sau làm tròn, ngoài dung sai đáp án; không dựa vào một lần gieo may mắn.');
        }
        if (math) parts.set('Toán','Hiển thị công thức trong chuỗi: TeX giữa dấu như ví dụ JSON '+JSON.stringify('\\(\\frac{1}{2}\\)')+' (nhân đôi gạch chéo ngược), không phải biểu thức tính. Tránh hai ngoặc nhọn liền nhau trong TeX'+(variables?' trừ chỗ thay biến':'')+'.');
        if (dynamic || detail) parts.set('Lời giải','Trong data, note là chuỗi lời giải chi tiết: phương pháp/công thức tổng quát, điều kiện, các bước biến đổi, thay số và kết quả. noteEnabled là boolean, bật khi có note và thiếu cờ; không đặt false.'+(variables?' Dùng cùng biến đề và đáp án, không chép số minh họa cố định.':''));
        return variables;
    }

    function catalog(engine, used) {
        const rows = [], inputs = new Set(), outputs = new Set();
        for (const [type,block] of Object.entries(engine.BLOCKS)) {
            const result = engine.blockOutput(type);
            if (result) outputs.add(result);
            if (used && !used.has(type)) continue;
            const output = result || (block.shape==='reporter' ? 'động' : '—');
            const slots = Object.entries(block.slots).map(([name,slot])=>{
                const input = engine.slotInput(type,name);
                if (input) inputs.add(input);
                return name+':'+slot.kind+'/'+(input || '*')+'='+JSON.stringify(slot.def);
            });
            const branches = (block.body?' body ':'') + (block.body2?' body2 ':'');
            rows.push('• '+type+' '+block.cat+' '+block.shape+' → '+output+'; '+slots.join('; ')+branches+' | '+block.label);
        }
        for (const input of inputs) rows.push('↳ '+input+': '+[...outputs].filter(output=>engine.acceptsValueType(input,output)).join(' | '));
        return rows.join('\n');
    }

    function programming(parts,input,variables,used) {
        const engine = QuizCoding;
        const tasks = {
            score:'Viết luật chấm bằng khối.',
            nested:'Dùng điều kiện lồng, biến, biểu thức và luật điểm.',
            linked:'Tham chiếu biến ngẫu nhiên trong chương trình tính điểm.',
            formula:'Chuyển công thức điểm sau thành các khối trong correct: '+JSON.stringify(input.formula)
        };
        if (input.program==='formula' && !input.formula?.trim()) throw Error('Mô tả cách tính điểm bằng lời.');
        if (!Object.hasOwn(tasks,input.program)) throw Error('Chương trình không được hỗ trợ.');
        parts.set('Chương trình',[
            (used ? 'Chỉ sửa lỗi kết nối/tham chiếu.' : tasks[input.program]+' Thêm')+' data.program là đối tượng gồm vars (mảng tên chuỗi riêng, ban đầu bằng 0) và stacks (đối tượng). Mảng thiếu coi như rỗng. Không lưu trạng thái chơi.',
            'stacks.setup chạy trước hiện đề, correct khi chấm đúng, wrong khi sai. Mỗi mảng lệnh chạy từ trên xuống. Node {t:mã chuỗi,slots:đối tượng tên ổ → node}. Chỉ stack/c/c2 trong mảng, chỉ dùng body và body2 là mảng lệnh ở khối có ghi nhánh tương ứng (đúng/sai, body cho lặp); được lồng. reporter/boolean chỉ nối trong slots.',
            'Literal {t,v}: num với v số hữu hạn, txt với v chuỗi. Ổ chọn chỉ nhận literal tương ứng với v chuỗi: var→varname tên biến, op→op '+engine.MATH_OPS.join(' ') +', cmp→cmp '+engine.CMP_OPS.join(' ')+', logic→logicop '+engine.LOGIC_OPS.join(' ')+'. Đọc biến bằng var_ref, ổ name; phải khai báo trước. Nếu vars rỗng có tên mặc định a. '+engine.SYSTEM_VAR_NAMES.join(', ')+' chỉ đọc.'+(variables?' randomVars đã sinh trước setup, tham chiếu trực tiếp theo tên, không khai báo lại trong vars.':''),
            'Trong correct, set_score đặt hoặc add_score cộng từ quỹ ban đầu 0, thay điểm nền chứ không cộng nền lần nữa. Đặt điểm rõ ở mọi nhánh; không đặt thì dùng score. Không âm, làm tròn 2 chữ số. Không dùng wrong để thưởng. set_option chỉ sửa trắc nghiệm có sẵn, chỉ số từ 1.',
            'Giới hạn 64 tầng, '+engine.MAX_STEPS+' node/câu và từng ấy bước mỗi stack kể cả biểu thức và lượt lặp, join ≤100000 ký tự.',
            'Danh mục: t nhóm hình → kiểu trả (— là lệnh); ổ:kind/kiểu vào=mặc định khi bỏ ổ; nhánh | mô tả. * nhận mọi kiểu trừ ràng buộc ổ chọn. ↳ kiểu vào: các kiểu trả nối được; đầu ra động khi nối (var_ref theo biến, pick và join trả chuỗi) phải đúng kiểu khi chạy. Không ghép ma trận vào điểm. Không đưa metadata vào JSON.',
            catalog(engine,used)
        ].join('\n'));
    }

    function programExample(mode) {
        if (mode==='nested') return {"vars":["x"],"stacks":{"setup":[{"t":"set_var","slots":{"name":{"t":"varname","v":"x"},"value":{"t":"math_op","slots":{"a":{"t":"num","v":2},"op":{"t":"op","v":"+"},"b":{"t":"num","v":3}}}}}],"correct":[{"t":"if_else_block","slots":{"cond":{"t":"compare","slots":{"a":{"t":"var_ref","slots":{"name":{"t":"varname","v":"x"}}},"cmp":{"t":"cmp","v":"≥"},"b":{"t":"num","v":5}}}},"body":[{"t":"if_else_block","slots":{"cond":{"t":"compare","slots":{"a":{"t":"var_ref","slots":{"name":{"t":"varname","v":"x"}}},"cmp":{"t":"cmp","v":"="},"b":{"t":"num","v":5}}}},"body":[{"t":"set_score","slots":{"value":{"t":"num","v":11}}}],"body2":[{"t":"set_score","slots":{"value":{"t":"num","v":13}}}]}],"body2":[{"t":"set_score","slots":{"value":{"t":"num","v":3}}}]}]}};
        if (mode==='linked') return {"vars":["earned"],"stacks":{"setup":[{"t":"set_var","slots":{"name":{"t":"varname","v":"earned"},"value":{"t":"math_op","slots":{"a":{"t":"var_ref","slots":{"name":{"t":"varname","v":"total"}}},"op":{"t":"op","v":"×"},"b":{"t":"var_ref","slots":{"name":{"t":"varname","v":"k"}}}}}}}],"correct":[{"t":"set_score","slots":{"value":{"t":"var_ref","slots":{"name":{"t":"varname","v":"earned"}}}}}]}};
        return {"vars":[],"stacks":{"correct":[{"t":"set_score","slots":{"value":{"t":"num","v":7}}}]}};
    }

    function example(type,input) {
        const data = {...models[type],...input.play};
        if (type !== choice) delete data.shuffleOptions;
        if (type === choice && input.multiple) data.options = [...data.options,{text:'4',correct:true}];
        if (type === choice && input.answers) {
            delete data.options;
            data.question = 'Cho x + y = {{total}}. Tìm min(x² + y²).';
            data.randomVars = [{"name":"k","mode":"list","list":"5;7"},{"name":"total","mode":"formula","expr":"2*k"},{"name":"minimum","mode":"formula","expr":"2*k^2"}];
            data.autoAnswer = {enabled:true,method:input.answers,expr:'minimum',count:4};
            if (input.answers==='formula') data.autoAnswer.distractors = 'minimum-1;minimum+1;k^2';
            if (input.dynamic || input.detail) data.note = 'x²+y² ≥ (x+y)²/2 = {{total}}²/2 = {{minimum}}. Dấu bằng tại x=y={{k}}.';
        }
        if (!data.note && (input.detail || input.dynamic)) {
            const notes = {
                [choice]:input.multiple?'2 và 4 đều chia hết cho 2.':'2 chia hết cho 2, còn 3 thì không.',
                ordering:'1 < 2 < 3.', matching:'1 đọc là một.', hotspot:'Phần xanh chiếm nửa trái.',
                cloze:'Thêm 1 vào 1 được 2.', dropdown:'Đếm thêm một từ 2 được 3.'
            };
            data.note = notes[type];
        }
        if (input.dynamic && !data.randomVars && type===choice && !input.multiple && input.program!=='linked') {
            data.randomVars = [{name:'k',mode:'list',list:'5;7'}];
            data.question = '{{k}} + 1 = ?';
            data.options = [{text:'{{k+1}}',correct:true},{text:'{{k}}',correct:false}];
            data.note = 'Số liền sau {{k}} là {{k+1}}.';
        }
        if (input.program && type===input.types[0]) {
            data.program = programExample(input.program);
            if (input.program==='linked' && !data.randomVars) data.randomVars = [{"name":"k","mode":"list","list":"5;7"},{"name":"total","mode":"formula","expr":"2*k"}];
        }
        return {type,data};
    }

    function build(input) {
        validate(input);
        const {types} = input;
        const parts = new Map();
        requirements(parts,input);
        parts.set('JSON', contract());
        if (types.some(type => ['cloze','dropdown'].includes(type))) parts.set('Ô','Dạng có ô: paragraph là chuỗi đoạn đề có {{1}}, {{2}}, … liên tiếp từ 1, mỗi vị trí một lần, ứng với mảng blanks theo thứ tự.');
        for (const type of types) {
            const rule = type===choice && input.answers ? 'Sinh phương án theo hướng dẫn dưới.' : rules[type];
            parts.set(type,type+' — '+labels[type]+': '+rule);
        }
        if (input.single || input.multiple) parts.set('Đáp án',input.single ? 'Trắc nghiệm chỉ có một đáp án đúng.' : 'Trắc nghiệm cần ít nhất hai đáp án đúng.');
        const variables = generation(parts,input);
        if (input.program) programming(parts,input,variables);
        const blocks = types.map(type => example(type,input));
        parts.set('Ví dụ','Ví dụ cú pháp, không phải số lượng hay chủ đề cần trả:\n' + JSON.stringify({blocks}));
        parts.set('Rà soát','Tự kiểm tra thầm: tổng, phân bổ dạng và độ khó, không trùng câu, đúng đáp án'+(variables?', miền biến, biểu thức và điều kiện':'')+(input.answers?', nhiễu':'')+(input.program?', chương trình, nhánh và liên kết biến/kiểu':'')+(input.math?', công thức và escape':'')+(input.dynamic || input.detail?', lời giải':'')+', trường, kiểu, cấu hình chấm và JSON.');
        parts.set('Đầu ra','Chỉ trả một đối tượng JSON hoàn chỉnh {"blocks":[...]} với mảng câu. Không Markdown, hàng rào code, giải thích, chú thích, dấu phẩy thừa, khóa lạ, backup, dự án, lịch sử, JavaScript, NaN/Infinity/undefined/null, cắt dở hay ghép gói. Escape dấu nháy kép, gạch chéo ngược và xuống dòng theo JSON.');
        return {text:[...parts.values()].join('\n'), sections:[...parts.keys()]};
    }
    function repairRules(blocks) {
        const types = [...new Set(blocks.map(block=>block.type==='multi-answer' ? choice : block.type))];
        const parts = new Map();
        if (types.some(type=>type==='cloze' || type==='dropdown')) parts.set('Ô','paragraph là chuỗi với {{1}}, {{2}}, … tương ứng mảng blanks theo thứ tự.');
        for (const type of types) {
            const rule = type==='hotspot' ? rules[type].replace(/Nếu thiếu.*?dữ liệu\. /,'') : rules[type];
            parts.set(type,type+': '+(type===choice?'Nếu không sinh tự động: ':'')+rule);
        }
        const methods = new Set(), used = new Set();
        let random = false, math = false;
        for (const {type,data} of blocks) {
            const text = JSON.stringify(data);
            random ||= !!(data.randomVars?.length || data.randomCondition || text.split('{{').some((part,index)=>index>0 && /^[a-z]/i.test(part)));
            math ||= text.includes('\\') || text.includes('$');
            if ([choice,'multi-answer'].includes(type) && data.autoAnswer?.enabled) methods.add(data.autoAnswer.method==='mixed'?'mixed':'formula');
            if (data.program) {
                used.add('num');
                JSON.stringify(data.program,(key,value)=>{ if (key==='t') used.add(value); return value; });
            }
        }
        const variables = generation(parts,{types,random,math,answers:methods.values().next().value});
        if (methods.size>1) {
            const extra = new Map();
            generation(extra,{types,answers:[...methods][1]});
            parts.set('Khác',extra.get('Nhiễu'));
        }
        if (used.size) programming(parts,{program:'score'},variables,used);
        return [...parts.values()].join('\n').replaceAll('Riêng trắc nghiệm bỏ options.', 'Chỉ khi tự sinh đáp án trắc nghiệm mới bỏ options.');
    }
    return {build,labels,repairRules};
})();
