/* Trình dựng độc lập với dữ liệu quiz. Chỉ ghi nguồn khi người dùng chọn Chèn. */
const FormulaEditor = (() => {
    const mathBase=new URL('../../vendor/mathlive-0.109.2/',document.currentScript.src);
    let library;
    function loadMathfield() {
        if (!library) library=new Promise((resolve,reject)=>{
            const script=document.createElement('script');
            script.src=new URL('mathlive.min.js',mathBase).href;
            script.onload=()=>{
                const ctor=customElements.get('math-field');
                if (!ctor) {reject(Error());return;}
                ctor.fontsDirectory=new URL('fonts/',mathBase).href;
                ctor.soundsDirectory=null;resolve();
            };
            script.onerror=()=>{script.remove();reject(Error());}; document.head.append(script);
        }).catch(error=>{library=null;throw error;});
        return library;
    }
    function open(field, insert, preset) {
        if (!field?.isConnected || field.disabled || field.readOnly) return;
        const original=field.value;
        let start=field.selectionStart, end=field.selectionEnd;
        let initial=original.slice(start,end), display=false, offset=0;
        for (const part of ScientificText.tokenize(original)) {
            const next=offset+part.value.length;
            if (part.type==='math' && start>=offset && end<=next) {
                start=offset; end=next; initial=part.value.slice(2,-2);
                display=part.value.startsWith('\\[');
                break;
            }
            offset=next;
        }
        let tree=preset ? FormulaModel.form(preset) : FormulaModel.parse(initial);
        if(preset && initial && !original.slice(start,end).startsWith('\\') && /^[\p{L}\p{N}+*/().\s^-]+$/u.test(initial)) tree.args[0]=FormulaModel.raw(initial);
        let active=null, timer, nextSlot;
        const undo=[], redo=[];
        const dialog=document.createElement('dialog');
        dialog.className='formula-dialog';
        dialog.setAttribute('aria-label','Trình dựng công thức');
        const form=document.createElement('div');
        dialog.append(form);
        function element(tag,parent,text) {
            const el=document.createElement(tag);
            if (text!=null) el.textContent=text;
            parent.append(el);
            return el;
        }
        function button(parent,text,fn) {
            const b=element('button',parent,text);
            b.type='button'; b.onclick=fn; return b;
        }
        function select(parent,label,entries) {
            const wrapper=element('label',parent,label);
            const el=element('select',wrapper);
            for (const [key,name] of entries) el.add(new Option(name,key));
            return el;
        }
        const head=element('header',form);
        element('h2',head,'Dựng công thức');
        button(head,'Đóng',closeEditor);
        const tools=element('div',form);
        tools.className='formula-tools';
        const choices=Object.entries(FormulaModel.templates).map(([k,v])=>[k,v[0]]);
        choices.push(['matrix','Ma trận'],['cases','Hệ phương trình / hàm từng đoạn'],['aligned','Chuỗi biến đổi']);
        const kind=select(tools,'Cấu trúc',choices);
        button(tools,'Thêm vào ô đang chọn',add);
        const directButton=button(tools,'Sửa trực tiếp (Equation)',toggleDirect);
        const equation=element('section',form);equation.hidden=true;
        const math=element('math-field',equation);
        math.setAttribute('aria-label','Soạn công thức trực tiếp');
        math.setAttribute('math-virtual-keyboard-policy','manual');
        const mathTools=element('div',equation);mathTools.className='formula-tools';
        const symbols=select(mathTools,'Ký hiệu',[['','Chọn ký hiệu'],...ScientificCatalog.entries.map(entry=>[entry.symbol,entry.symbol+' '+entry.vi])]);
        symbols.onchange=()=>{if(symbols.value){math.focus();math.insert(symbols.value);symbols.value='';}};
        const variable=element('input',mathTools);variable.placeholder='Tên biến hoặc số ô Cloze';variable.setAttribute('aria-label',variable.placeholder);
        button(mathTools,'Chèn biến',()=>{
            const name=variable.value.trim();
            if (!/^\w+$/.test(name)) {status.textContent='Nhập tên biến hoặc số ô Cloze.';return;}
            math.focus();math.insert(encode('{{'+name+'}}'),{format:'latex'});
        });
        for (const [caption,command] of [['Thêm hàng','addRowAfter'],['Xóa hàng','removeRow'],['Thêm cột','addColumnAfter'],['Xóa cột','removeColumn']]) {
            button(mathTools,caption,()=>{math.focus();math.executeCommand(command);});
        }
        button(mathTools,'Bàn phím toán',()=>{math.focus();window.mathVirtualKeyboard.visible=!window.mathVirtualKeyboard.visible;});
        let previousKeyboardHost,keyboardOwned=false,initialMath='';
        const tokens=new Map();
        function encode(value) {
            if (/QzVar/.test(value)) throw Error();
            const encoded=value.replace(/\{\{([\w]+)\}\}/g,token=>{
                let key=[...tokens].find(entry=>entry[1]===token)?.[0];
                if (!key) { key='\\operatorname{QzVar'+tokens.size+'}'; tokens.set(key,token); }
                return key;
            });
            if (/\{\{[^{}]*[+*/][^{}]*\}\}/.test(encoded)) throw Error();
            return encoded;
        }
        function decode(value) {
            for(const [key,token] of tokens) value=value.split(key).join(token);
            if(value.includes('QzVar')) throw Error();
            return value;
        }
        async function toggleDirect() {
            if (!equation.hidden) {leaveDirect();draw();return;}
            directButton.disabled=true;
            try {
                await loadMathfield(); if (!dialog.open) return;
                const value=encode(code.value);
                if ((value && !ScientificText.supported('\\('+value+'\\)')) || /\\(?:ce|pu)\b/.test(value)) throw Error();
                math.setValue(value,{silenceNotifications:true});
                if (math.errors?.length) throw Error();
                decode(math.value);initialMath=math.value;invalidDraft=false;
                equation.hidden=false; visual.hidden=true; code.readOnly=true;
                previousKeyboardHost=window.mathVirtualKeyboard.container;
                window.mathVirtualKeyboard.container=dialog;keyboardOwned=true;
                window.mathVirtualKeyboard.addEventListener('geometrychange',sizeKeyboard);
                directButton.textContent='Trở về ô tham số / mã';status.textContent='';math.focus();
            } catch {status.textContent='Không thể sửa trực tiếp công thức này. Mã LaTeX gốc vẫn được giữ nguyên.';}
            finally {directButton.disabled=false;}
        }
        function sizeKeyboard() {
            form.style.paddingBottom=window.mathVirtualKeyboard.boundingRect.height+'px';
        }
        function leaveDirect() {
            if(keyboardOwned) {
                window.mathVirtualKeyboard.removeEventListener('geometrychange',sizeKeyboard);
                window.mathVirtualKeyboard.hide();window.mathVirtualKeyboard.container=previousKeyboardHost;keyboardOwned=false;form.style.paddingBottom='';
            }
            equation.hidden=true;visual.hidden=false;code.readOnly=false;directButton.textContent='Sửa trực tiếp (Equation)';
        }
        const visual=element('div',form);
        visual.className='formula-visual';
        const label=element('label',form,'Mã LaTeX');
        const code=element('textarea',label);
        code.className='formula-source'; code.maxLength=4096; code.spellcheck=false;
        const mode=select(form,'Hiển thị',[['inline','Cùng dòng'],['display','Riêng dòng']]);
        mode.value=display ? 'display' : 'inline';
        const preview=element('div',form);
        preview.className='formula-preview';
        preview.setAttribute('aria-label','Xem trước công thức');
        const status=element('p',form);
        status.setAttribute('role','status');
        const actions=element('footer',form);
        button(actions,'Hoàn tác',()=>history(undo,redo));
        button(actions,'Làm lại',()=>history(redo,undo));
        button(actions,'Chèn công thức',commit);
        function remember() {
            if (undo.length>=64) undo.shift();
            undo.push(structuredClone(tree)); redo.length=0;
        }
        function history(from,to) {
            if (!equation.hidden) {math.executeCommand(from===undo?'undo':'redo');math.focus();return;}
            if (!from.length) return;
            const focused=document.activeElement;
            const index=[...visual.querySelectorAll('input')].indexOf(focused);
            const position=index>=0 || focused===code ? focused.selectionStart : null;
            to.push(tree); tree=from.pop(); draw();
            const slots=visual.querySelectorAll('input');
            const target=focused===code ? code : index>=0 ? slots[Math.min(index,slots.length-1)] : null;
            if(target){
                target.focus();
                const caret=Math.min(position,target.value.length);
                target.setSelectionRange(caret,caret);
            }
        }
        dialog.addEventListener('keydown',event=>{
            if (!equation.hidden && event.composedPath().includes(math)) return;
            if(event.defaultPrevented || event.isComposing || event.keyCode===229 || event.altKey || !(event.ctrlKey || event.metaKey))return;
            const key=event.key.toLowerCase();
            if(key!=='z' && (key!=='y' || event.shiftKey))return;
            event.preventDefault();event.stopPropagation();
            if(key==='y' || event.shiftKey)history(redo,undo);else history(undo,redo);
        });
        function snapshotSource() {
            return (mode.value==='display' ? '\\[' : '\\(') + code.value + (mode.value==='display' ? '\\]' : '\\)');
        }
        function update() {
            code.value=FormulaModel.source(tree);
            schedulePreview();
        }
        function schedulePreview() {
            clearTimeout(timer);
            timer=setTimeout(()=>{
                if (!dialog.open) return;
                ScientificText.clear(preview);
                preview.textContent=snapshotSource();
                ScientificText.render(preview);
            },140);
        }
        function add() {
            const key=kind.value;
            const node=key==='matrix' || key==='cases' || key==='aligned'
                ? FormulaModel.matrix(2,2,key==='matrix'?'pmatrix':key) : FormulaModel.form(key);
            if(!equation.hidden) {
                const selection=math.getValue(math.selection,'latex');
                const values=node.args || node.cells.flat();values.forEach((part,index)=>{part.value=index===0 && selection && !selection.includes('\\placeholder')?selection:'\\placeholder{}';});
                math.focus(); math.insert(FormulaModel.source(node),{format:'latex',selectionMode:'placeholder'});return;
            }
            const dst=active ?? {node:tree,replace:n=>{tree=n;}};
            const old=FormulaModel.source(dst.node);
            const left=active?.input.selectionStart ?? 0, right=active?.input.selectionEnd ?? old.length;
            if (left!==right && node.args) node.args[0]=FormulaModel.parse(old.slice(left,right));
            const pieces=[];
            if (left) pieces.push(FormulaModel.raw(old.slice(0,left)));
            pieces.push(node);
            if (right<old.length) pieces.push(FormulaModel.raw(old.slice(right)));
            const replacement=pieces.length===1 ? node : {sequence:pieces};
            if (code.value.length+FormulaModel.source(replacement).length-old.length>4096) {
                status.textContent='Công thức vượt giới hạn 4096 ký tự.'; return;
            }
            remember(); dst.replace(replacement); nextSlot=node.cells ? node.cells[0][0] : node.args[0]; draw();
            const next=visual.querySelector('[data-new-slot]');
            (next || visual.querySelector('input'))?.focus();
        }
        function slot(parent,node,replace,name) {
            if (node.sequence) {
                node.sequence.forEach((n,i)=>slot(parent,n,v=>{node.sequence[i]=v;},name));
                return;
            }
            if (Object.hasOwn(node,'value')) {
                const lab=element('label',parent,name);
                const input=element('input',lab);
                input.type='text'; input.value=node.value; input.maxLength=4096;
                if (node===nextSlot) {input.dataset.newSlot='';nextSlot=null;}
                input.onfocus=()=>{active={input,node,replace};};
                input.oninput=()=>{
                    const old=node.value;
                    if (code.value.length-old.length+input.value.length>4096) {
                        input.value=old; status.textContent='Công thức vượt giới hạn 4096 ký tự.'; return;
                    }
                    remember(); node.value=input.value; update();
                };
                return;
            }
            const box=element('fieldset',parent);
            const legend=element('legend',box,node.cells ? (node.env==='cases'?'Hệ / từng đoạn':node.env==='aligned'?'Chuỗi biến đổi':'Ma trận') : FormulaModel.templates[node.key][0]);
            button(legend,'Bỏ cấu trúc',()=>{remember();replace(FormulaModel.raw(''));draw();});
            if (node.cells) table(box,node);
            else node.args.forEach((n,i)=>slot(box,n,v=>{node.args[i]=v;},FormulaModel.templates[node.key][2].split('|')[i]));
        }
        function table(box,node) {
            const controls=element('div',box);
            const dims=[node.cells.length,node.cells[0].length];
            controls.className='formula-tools';
            if (Object.hasOwn(FormulaModel.brackets,node.env)) {
                const style=select(controls,'Ngoặc',[['pmatrix','( )'],['bmatrix','[ ]'],['vmatrix','Định thức'],['Vmatrix','Chuẩn'],['matrix','Không ngoặc']]);
                style.value=node.env;
                style.onchange=()=>{remember();node.env=style.value;draw();};
                const separator=select(controls,'Vạch ngăn',[['0','Không'],...Array.from({length:dims[1]-1},(_,i)=>[String(i+1),'Sau cột '+(i+1)])]);
                separator.value=String(node.bar);
                separator.onchange=()=>{remember();node.bar=Number(separator.value);draw();};
            }
            function resize(rows,cols) {
                try {
                    const next=FormulaModel.matrix(rows,cols);
                    next.cells.forEach((row,r)=>row.forEach((_,c)=>{if(node.cells[r]?.[c]) row[c]=node.cells[r][c];}));
                    remember();node.cells=next.cells;
                    if(node.bar>=cols) node.bar=0;
                    draw();
                } catch (e) {status.textContent=e.message;}
            }
            button(controls,'+ Hàng',()=>resize(dims[0]+1,dims[1]));
            button(controls,'− Hàng',()=>resize(dims[0]-1,dims[1]));
            button(controls,'+ Cột',()=>resize(dims[0],dims[1]+1));
            button(controls,'− Cột',()=>resize(dims[0],dims[1]-1));
            const grid=element('table',box);
            node.cells.forEach((row,r)=>{
                const tr=element('tr',grid);
                row.forEach((n,c)=>{
                    const cell=element('td',tr);
                    if (c===node.bar && c>0) cell.className='formula-divider';
                    slot(cell,n,v=>{row[c]=v;},'Hàng '+(r+1)+', cột '+(c+1));
                    cell.addEventListener('paste',e=>{
                        const text=e.clipboardData?.getData('text/plain') || '';
                        if (!/[\t\r\n]/.test(text) || e.defaultPrevented) return;
                        e.preventDefault();
                        try {
                            if (text.length>4096) throw Error('Bảng vượt giới hạn 4096 ký tự.');
                            const lines=text.split(/\r\n|[\r\n]/);
                            if (lines.at(-1)==='') lines.pop();
                            const pasted=lines.map(line=>line.split('\t'));
                            const next=FormulaModel.matrix(Math.max(dims[0],r+pasted.length),Math.max(dims[1],c+Math.max(...pasted.map(l=>l.length))));
                            node.cells.forEach((l,i)=>l.forEach((v,j)=>{next.cells[i][j]=v;}));
                            pasted.forEach((l,i)=>l.forEach((v,j)=>{next.cells[r+i][c+j]=FormulaModel.parse(v);}));
                            if (FormulaModel.source(next).length>4096) throw Error('Bảng vượt giới hạn 4096 ký tự.');
                            remember(); node.cells=next.cells; draw();
                        } catch(error) {status.textContent=error.message;}
                    });
                });
            });
        }
        function draw() {
            active=null; visual.replaceChildren(); slot(visual,tree,n=>{tree=n;},'Biểu thức'); update();
        }
        function commit() {
            if(!equation.hidden && math.value!==initialMath) readDraft();
            if (/\\placeholder\b/.test(code.value) || (!equation.hidden && (math.errors?.length || invalidDraft))) {status.textContent='Hãy hoàn tất các ô trống và kiểm tra cú pháp trước khi chèn.';return;}
            if (!field.isConnected || field.disabled || field.readOnly || original!==field.value) {
                status.textContent='Ô đích đã thay đổi. Hãy mở lại công thức.';return;
            }
            if (!code.value.trim() || code.value.length>4096) {status.textContent='Nhập công thức dài từ 1 đến 4096 ký tự.';return;}
            closeEditor();
            field.focus({preventScroll:true}); field.setSelectionRange(start,end);
            insert(snapshotSource());
        }
        code.oninput=()=>{remember();tree=FormulaModel.parse(code.value);draw();};
        let invalidDraft=false;
        function readDraft(){
            if(equation.hidden) return;
            try {const value=decode(math.value);code.value=value;tree=FormulaModel.raw(value);invalidDraft=false;schedulePreview();}
            catch {invalidDraft=true;status.textContent='Biến chưa hợp lệ. Hãy hoàn tác hoặc hủy.';}
        }
        math.addEventListener('input',readDraft);
        mode.onchange=schedulePreview;
        visual.onkeydown=event=>{
            const field=event.target;
            if (field.tagName!=='INPUT' || event.defaultPrevented || event.isComposing || event.keyCode===229 ||
                event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || field.selectionStart!==field.selectionEnd) return;
            const backwards=event.key==='ArrowLeft';
            if ((backwards && field.selectionStart===0) || (event.key==='ArrowRight' && field.selectionEnd===field.value.length)) {
                const inputs=[...visual.querySelectorAll('input')];
                const target=inputs[inputs.indexOf(field)+(backwards?-1:1)];
                if (target) {
                    event.preventDefault();target.focus();
                    const position=backwards?target.value.length:0;
                    target.setSelectionRange(position,position);
                }
            }
        };
        function dispose(){
            if(!dialog.isConnected)return;
            leaveDirect();
            clearTimeout(timer);ScientificText.clear(preview);dialog.remove();
        }
        function closeEditor(){dialog.close();dispose();}
        dialog.oncancel=event=>{event.preventDefault();closeEditor();};
        dialog.onclose=dispose;
        document.body.append(dialog); dialog.showModal(); draw();
    }
    return {open};
})();

