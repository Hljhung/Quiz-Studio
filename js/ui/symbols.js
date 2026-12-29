/* Bảng ký hiệu dùng chung cho trình soạn và câu điền từ. */
const QuizSymbols = (() => {
    const subjects = ScientificCatalog.subjects;
    const normalize = value => Object.hasOwn(subjects, value) ? value : 'math';
    let playSubject;

    function subjectSelect(value, label) {
        const select = document.createElement('select');
        select.setAttribute('aria-label', label);
        for (const [key,name] of Object.entries(subjects)) select.add(new Option(name, key));
        select.value = normalize(value);
        return select;
    }

    function setting() {
        const label = document.createElement('label');
        label.className = 'menu-item menu-select';
        label.textContent = 'Môn mặc định của bảng ký hiệu';
        const select = subjectSelect(settings.symbolSubject, label.textContent);
        select.className = 'symbol-default menu-select-input';
        select.onchange = () => {
            settings.symbolSubject = select.value;
            syncSettingsUI();
            if (isMobileView()) scheduleAutoSave();
        };
        label.append(select);
        return label;
    }

    const fields = ['question', 'note', 'imageAlt', 'blanks', 'multipleChoice', 'orderingItems', 'matchConcept', 'matchExplanation', 'ddOptions', 'hsLabel'];
    const editorSelector = fields.map(field => '[data-field="' + field + '"]').join(',');

    function attach(root, play = false) {
        const bar = htmlToElement('<div class="symbol-bar"><button type="button" aria-expanded="false">Ký hiệu</button><div class="symbol-panel" hidden></div></div>');
        const toggle = bar.firstElementChild;
        toggle.title='Trong ô nhập, nhấn Alt + ↓ để tìm ký hiệu';
        toggle.setAttribute('aria-keyshortcuts','Alt+ArrowDown');
        const panel = bar.lastElementChild;
        const preview=document.createElement('div');
        preview.className='symbol-field-preview';
        preview.setAttribute('aria-label','Xem trước ô đang nhập');
        bar.append(preview);
        let previewTimer;
        function previewField() {
            clearTimeout(previewTimer);
            previewTimer=setTimeout(()=>{
                if (!bar.isConnected) return;
                ScientificText.clear(preview);
                const value=resolveTarget()?.value || '';
                preview.textContent=ScientificText.tokenize(value).some(p=>p.type==='math') ? value : '';
                if (preview.textContent) ScientificText.render(preview);
            },180);
        }
        const select = subjectSelect(settings.symbolSubject, 'Môn học');
        const grid = document.createElement('div');
        grid.className = 'symbol-grid';
        const status = document.createElement('span');
        status.setAttribute('role', 'status');
        const category=document.createElement('select');
        category.setAttribute('aria-label','Thư viện ký hiệu');
        for (const [key,label] of Object.entries({subject:'Môn học',all:'Ký hiệu chung',recent:'Gần đây',favorites:'Yêu thích',custom:'Tùy chỉnh'})) category.add(new Option(label,key));
        const search=document.createElement('input');
        category.add(new Option('Bảng tuần hoàn','elements'));
        category.add(new Option('Công thức','formula'));
        search.type='search';search.placeholder='Tìm ký hiệu';search.setAttribute('aria-label',search.placeholder);
        const pin=htmlToElement('<label><input type="checkbox" checked> Ghim bảng</label>');
        const favorite=htmlToElement('<label><input type="checkbox"> Chọn yêu thích</label>');
        const formula=htmlToElement('<button type="button">Dựng / sửa công thức</button>');
        const close=htmlToElement('<button type="button" aria-label="Thu gọn bảng ký hiệu">Thu gọn</button>');
        const custom=document.createElement('div');
        custom.className='symbol-personal';
        panel.append(category, select, search, pin, favorite, formula, close, grid, custom, status);
        let personalMounted=false;
        const audit=document.createElement('button');audit.type='button';audit.textContent='Kiểm tra phông ký hiệu';
        audit.onclick=async()=>{
            audit.disabled=true;
            try{
                await document.fonts.ready;
                const family=getComputedStyle(grid.querySelector('button')||grid).fontFamily;
                const values=new Set([...ScientificCatalog.entries,...ScientificCatalog.elements].map(entry=>entry.symbol));
                const result=probeSymbols(values,family);
                status.textContent=result.missing.length?'Phông có thể thiếu: '+result.missing.join(', ')+'. Bạn vẫn có thể chèn nguyên văn.':'Không phát hiện ký tự thiếu trong '+values.size+' mục đã kiểm tra.';
            }catch{status.textContent='Trình duyệt không cho phép kiểm tra phông.';}
            finally{audit.disabled=false;}
        };
        panel.append(audit);
        const prepareIsotope=ScientificIndices.mount(panel,resolveTarget,insert,status);
        const isotopeMode=htmlToElement('<label hidden><input type="checkbox" data-element-isotope> Dựng đồng vị từ nguyên tố</label>');
        panel.insertBefore(isotopeMode,grid);
        mountUnits(panel,insert,status);
        close.onclick=()=>toggle.click();
        function openFormula(preset){
            const field=resolveTarget();
            if (!field) {status.textContent='Hãy chọn ô cần nhập công thức.';return;}
            FormulaEditor.open(field, insert, preset);
        }
        formula.onclick=()=>openFormula();
        const fold=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d');
        category.onchange=search.oninput=draw;
        function insert(symbol) {
            const field=resolveTarget();
            if (!field) {status.textContent='Hãy chọn ô cần nhập ký hiệu.';return;}
            status.textContent='';
            field.focus({preventScroll:true});
            if (!document.execCommand('insertText',false,symbol)) {
                field.setRangeText(symbol,field.selectionStart,field.selectionEnd,'end');
                field.dispatchEvent(new Event('input',{bubbles:true}));
            }
            try { PersonalSymbols.recent(symbol); } catch {status.textContent='Đã chèn. Không lưu được danh sách gần đây.';}
            if (!pin.firstElementChild.checked && !panel.hidden) toggle.click();
        }
        let target;
        let chosen;
        const selector = play ? '.cloze-blank' : editorSelector;
        function resolveTarget() {
            return target?.isConnected && root.contains(target) && !target.disabled && !target.readOnly ? target : null;
        }
        function draw() {
            grid.replaceChildren();
            isotopeMode.hidden=category.value!=='elements';
            select.hidden=category.value!=='subject';
            custom.hidden=category.value!=='custom';
            if(category.value==='formula'){
                const query=fold(search.value.trim());
                for(const [key,[name,pattern]] of Object.entries(FormulaModel.templates)){
                    if(!fold(name+' '+key+' '+pattern).includes(query))continue;
                    const choice=document.createElement('button');choice.type='button';choice.textContent=name;
                    choice.dataset.formulaPreset=key;choice.onclick=()=>openFormula(key);grid.append(choice);
                }
                if(!grid.childElementCount)grid.textContent='Không tìm thấy mẫu công thức.';
                return;
            }
            if (!custom.hidden) {
                if (!personalMounted) {
                    try {PersonalSymbols.mount(custom,insert,status);personalMounted=true;}
                    catch {custom.replaceChildren();status.textContent='Không đọc được thư viện cá nhân.';}
                }
                return;
            }
            const scope=category.value==='subject' && !search.value ? ScientificCatalog.quick[select.value]||[] : Object.values(ScientificCatalog.quick).flat();
            let entries=scope.map(({entry,label})=>[entry.symbol,label]);
            const visible=ScientificCatalog.entries.filter(entry=>category.value!=='subject' || search.value || entry.subjects.includes(select.value));
            entries=entries.concat(visible.map(entry=>[entry.symbol,entry.vi,[entry.en,entry.latex,...entry.keywords].join(' ')]));
            const bySymbol=new Map();
            for (const [symbol,name,keywords=''] of entries) {
                const existing=bySymbol.get(symbol);
                if (existing) existing[2]+=' '+name+' '+keywords;
                else bySymbol.set(symbol,[symbol,name,keywords]);
            }
            entries=[...bySymbol.values()];
            if (category.value==='favorites' || category.value==='recent') {
                try {entries=PersonalSymbols.read()[category.value].map(value=>bySymbol.get(value)||[value,value]);}
                catch {status.textContent='Không đọc được thư viện cá nhân.';return;}
            }
            if (category.value==='elements') entries=ScientificCatalog.elements.map(({symbol,name,number})=>[symbol,number+' · '+name,'nguyên tố '+number]);
            const query=fold(search.value);
            const texQuery=search.value.trim().startsWith('\\') ? search.value.trim() : '';
            for (const [symbol,name,keywords=''] of entries) {
                const searchable=symbol+' '+name+' '+keywords;
                if (texQuery ? !searchable.includes(texQuery) : !fold(searchable).includes(query)) continue;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.title = name;
                btn.setAttribute('aria-label', symbol + ' — ' + name);
                btn.textContent = /^\p{M}$/u.test(symbol) ? '◌'+symbol : symbol;
                btn.onclick = () => {
                    if (favorite.firstElementChild.checked) {
                        try {PersonalSymbols.favorite(symbol);draw();}
                        catch {status.textContent='Không thể lưu yêu thích.';}
                    } else if(category.value==='elements' && isotopeMode.firstElementChild.checked){
                        if(!resolveTarget()){status.textContent='Hãy chọn ô cần nhập đồng vị.';return;}
                        prepareIsotope(ScientificCatalog.elements.find(element=>element.symbol===symbol));
                    } else insert(symbol);
                };
                grid.append(btn);
            }
        }
        bar.addEventListener('mousedown', e => {
            if (e.target.closest('button') && !custom.contains(e.target)) e.preventDefault();
        });
        select.onchange = () => {
            chosen = select.value;
            if (play) playSubject = chosen;
            draw();
        };
        toggle.onclick = () => {
            if (!panel.hidden && panel.hidePopover && panel.matches(':popover-open')) panel.hidePopover();
            panel.hidden = !panel.hidden;
            if (panel.hidden) panel.removeAttribute('popover');
            if (!panel.hidden && window.matchMedia('(max-width: 1000px)').matches && panel.showPopover) {
                panel.popover = 'manual';
                panel.showPopover();
            }
            toggle.setAttribute('aria-expanded', String(!panel.hidden));
            if (!panel.hidden) {
                select.value = normalize((play ? playSubject : chosen) || settings.symbolSubject);
                draw();
            }
        };
        root.addEventListener('keydown', event => {
            if(event.defaultPrevented || event.isComposing || event.keyCode===229 || !event.altKey || event.ctrlKey || event.shiftKey || event.metaKey || event.key!=='ArrowDown')return;
            if(event.target!==resolveTarget())return;
            event.preventDefault();
            if(panel.hidden)toggle.click();
            search.focus();search.select();
        });
        bar.addEventListener('keydown', e => {
            if(e.isComposing || e.keyCode===229)return;
            if(e.target===search && e.key==='ArrowDown' && !e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey){
                const first=grid.querySelector('button');
                if(first){e.preventDefault();first.focus();}
            }
            if (e.key === 'Escape' && !panel.hidden) {
                toggle.click();
                resolveTarget()?.focus();
                e.stopPropagation();
            }
        });
        root.addEventListener('focusin', e => {
            if (bar.contains(e.target)) return;
            target = e.target.matches(selector) ? e.target : null;
            previewField();
        });
        root.addEventListener('input', e=>{if(e.target===target) previewField();});
        root.append(bar);
    }

    function mountUnits(panel,insert,status){
        const details=document.createElement('details');details.className='unit-builder';
        details.innerHTML='<summary>Dựng đơn vị ghép</summary><label>Hệ số <input data-unit-coefficient placeholder="Ví dụ: 10⁻¹⁹"></label><label>Dấu nhân <select data-unit-join><option>·</option><option>*</option><option value=" ">Khoảng trắng</option></select></label>';
        function section(label){
            const group=document.createElement('fieldset'),legend=document.createElement('legend'),add=document.createElement('button');
            const list=document.createElement('div');legend.textContent=label;add.type='button';add.textContent='Thêm thừa số '+label.toLowerCase();
            function append(){
                if(list.children.length>=12){status.textContent='Tối đa 12 thừa số.';return;}
                const row=document.createElement('div'),symbol=document.createElement('input'),exponent=document.createElement('input'),remove=document.createElement('button');
                symbol.setAttribute('list',units.id);symbol.setAttribute('aria-label','Đơn vị '+label);symbol.value=label==='Tử số'?'m':'s';
                exponent.type='number';exponent.min=-16;exponent.max=16;exponent.value=1;exponent.setAttribute('aria-label','Số mũ '+label);
                remove.type='button';remove.textContent='Xóa';remove.onclick=()=>row.remove();row.append(symbol,exponent,remove);list.append(row);
            }
            add.onclick=append;group.append(legend,list,add);details.append(group);if(label==='Tử số')append();
            return ()=>Array.from(list.children,row=>({symbol:row.children[0].value.trim(),exponent:row.children[1].valueAsNumber}));
        }
        const units=document.createElement('datalist');units.id='unit-symbols-'+(++unitId);
        for(const symbol of ScientificUnits.symbols)units.append(new Option(symbol,symbol));details.append(units);
        const numerator=section('Tử số'),denominator=section('Mẫu số'),commit=document.createElement('button');commit.type='button';commit.textContent='Chèn đơn vị ghép';
        commit.onclick=()=>{try{insert(ScientificUnits.compose(numerator(),denominator(),details.querySelector('[data-unit-coefficient]').value,details.querySelector('[data-unit-join]').value));}catch(error){status.textContent=error.message;}};
        details.append(commit);panel.append(details);
    }
    function probeSymbols(values,family){
        const canvas=document.createElement('canvas');canvas.width=80;canvas.height=56;
        const context=canvas.getContext('2d',{willReadFrequently:true});
        if(!context)throw Error('Không đọc được phông.');
        context.font='28px '+family;
        function raster(text){
            context.clearRect(0,0,80,56);context.fillText(text,4,38);
            const pixels=context.getImageData(0,0,80,56).data;
            let hash=2166136261,ink=0;
            for(let offset=3;offset<pixels.length;offset+=4){ink+=pixels[offset];hash=Math.imul(hash^pixels[offset],16777619);}
            return ink+':'+hash;
        }
        const missing=new Set(),seen=new Set();
        const absent=new Set(['\u0378','\uFFFF','\u{10FFFF}'].map(raster));
        const absentMark=new Set(['\u0378','\uFFFF','\u{10FFFF}'].map(char=>raster('a'+char)));absentMark.add(raster('a'));
        for(const value of values)for(const char of value){
            if(seen.has(char)||/\s/u.test(char))continue;
            seen.add(char);
            const mark=/\p{M}/u.test(char),image=raster(mark?'a'+char:char);
            if(image.startsWith('0:')||(mark?absentMark:absent).has(image))missing.add('U+'+char.codePointAt(0).toString(16).toUpperCase().padStart(4,'0'));
        }
        return {checked:seen.size,missing:[...missing]};
    }
    let unitId=0;
    return { normalize, setting, attach, probeSymbols, startRound() { playSubject = null; } };
})();
