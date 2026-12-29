/* Thư viện cá nhân trên máy, độc lập với JSON và bản sao lưu quiz. */
const PersonalSymbols = (() => {
    const key='quiz.scientific.library.v1';
    const types=['Unicode','Văn bản','LaTeX','Mẫu tham số'];
    const fresh=()=>({version:1,items:[],favorites:[],recent:[]});
    function validate(data) {
        if (data?.version!==1 || !['items','favorites','recent'].every(k=>Array.isArray(data[k]) && data[k].length<=500)) throw Error('Định dạng thư viện không hợp lệ.');
        if (!data.items.every(item=>item && ['id','name','group','value','type'].every(k=>typeof item[k]==='string')
            && item.id.length<=100 && item.name.trim() && item.name.length<=100 && item.group.length<=100 && types.includes(item.type)
            && item.value.length>0 && item.value.length<=4096) || new Set(data.items.map(x=>x.id)).size!==data.items.length
            || ![...data.favorites,...data.recent].every(x=>typeof x==='string' && x.length<=4096)) throw Error('Mục thư viện không hợp lệ hoặc vượt giới hạn.');
        return data;
    }
    function read() {
        const s=localStorage.getItem(key);
        return s ? validate(JSON.parse(s)) : fresh();
    }
    function change(fn) {
        const d=read();fn(d);localStorage.setItem(key,JSON.stringify(validate(d)));return d;
    }
    function recent(value) {
        change(d=>{d.recent=[value,...d.recent.filter(s=>s!==value)].slice(0,48);});
    }
    function favorite(value) {
        change(d=>{d.favorites=d.favorites.includes(value)?d.favorites.filter(s=>s!==value):[...d.favorites,value];});
    }
    function merge(incoming) {
        validate(incoming);
        const reserved=new Set(incoming.items.map(item=>item.id));
        const same=(left,right)=>['name','group','type','value'].every(field=>left[field]===right[field]);
        return change(data=>{
            const known=new Map(data.items.map(item=>[item.id,item]));
            for(const item of incoming.items){
                let id=item.id,sequence=0;
                while(known.has(id) || (sequence && reserved.has(id))){
                    if(known.has(id) && (!sequence || !reserved.has(id)) && same(known.get(id),item))break;
                    const suffix='~'+(++sequence);
                    id=item.id.slice(0,100-suffix.length)+suffix;
                }
                if(!known.has(id)){
                    const added={...item,id};known.set(id,added);data.items.push(added);
                }
            }
            data.favorites=[...new Set([...data.favorites,...incoming.favorites])];
            data.recent=[...new Set([...data.recent,...incoming.recent])].slice(0,48);
        });
    }
    function mount(host,insert,status) {
        const wrap=document.createElement('div'); host.append(wrap);
        const inputs={};
        function field(label,name,el) {
            const l=document.createElement('label');l.textContent=label;l.append(el);wrap.append(l);inputs[name]=el;
        }
        const list=document.createElement('select');
        field('Mục cá nhân','selected',list);
        for (const [label,name] of [['Nhóm','group'],['Tên','name']]) {
            const input=document.createElement('input');input.maxLength=100; field(label,name,input);
        }
        const kind=document.createElement('select');
        types.forEach(t=>kind.add(new Option(t,t)));field('Kiểu','type',kind);
        const content=document.createElement('textarea'); content.maxLength=4096;
        field('Nội dung (mẫu dùng {{tên}})','value',content);
        const params=document.createElement('div');wrap.append(params);
        const parameterPattern=/\{\{([\p{L}_][\p{L}\p{N}\p{M}_]{0,63})\}\}/gu;
        function valuesByName(){return new Map(Array.from(params.querySelectorAll('input'),input=>[input.dataset.parameter,input.value]));}
        function fields(preserve=false) {
            const previous=preserve?valuesByName():new Map();
            params.replaceChildren();
            if(kind.value!=='Mẫu tham số') return;
            for (const name of new Set(Array.from(content.value.matchAll(parameterPattern),match=>match[1].normalize('NFC')))) {
                const l=document.createElement('label');l.textContent=name;
                const input=document.createElement('input');input.dataset.parameter=name;
                input.value=previous.get(name)??'';input.maxLength=4096;
                l.append(input);params.append(l);
            }
        }
        kind.onchange=()=>fields();content.oninput=()=>fields(true);
        function redraw(id='') {
            const data=read();list.replaceChildren(new Option('Thêm mục mới',''));
            data.items.forEach(it=>list.add(new Option((it.group||'Cá nhân')+' · '+it.name,it.id)));
            list.value=id;loadItem();
        }
        function loadItem() {
            const item=read().items.find(it=>it.id===list.value);
            for (const k of ['group','name','type','value']) inputs[k].value=item?.[k] ?? (k==='type'?types[0]:'');
            fields();
        }
        function button(label,fn) {
            const b=document.createElement('button');b.type='button';b.textContent=label;
            b.onclick=async()=>{try{await fn();}catch(e){status.textContent='Thư viện cá nhân: '+e.message;}};
            wrap.append(b);
        }
        list.onchange=loadItem;
        button('Lưu mục',()=>{
            const id=list.value || crypto.randomUUID();
            const item={id};
            for(const k of ['group','name','value','type']) item[k]=inputs[k].value;
            change(data=>{
                const i=data.items.findIndex(it=>it.id===id);
                if(i<0) data.items.push(item);else data.items[i]=item;
            });redraw(id);
        });
        button('Chèn mục',()=>{
            let value=content.value;
            if(kind.value==='Mẫu tham số') {
                const values=valuesByName();let expandedLength=value.length;
                value=value.replace(parameterPattern,(token,rawName)=>{
                    const name=rawName.normalize('NFC'),argument=values.get(name);
                    if (!argument) throw Error('Thiếu tham số '+name);
                    expandedLength+=argument.length-token.length;
                    return argument;
                });
                if(expandedLength>4096)throw Error('Nội dung sau khi điền tham số vượt 4096 ký tự.');
            }
            if(kind.value==='LaTeX') value='\\('+value+'\\)';
            if(value) insert(value);
        });
        button('Xóa mục',()=>{const id=list.value;change(d=>{d.items=d.items.filter(it=>it.id!==id);});redraw();});
        for (const [name,step] of [['Lên',-1],['Xuống',1]]) button(name,()=>{
            const id=list.value;change(d=>{
                const i=d.items.findIndex(it=>it.id===id), j=i+step;
                if(i>=0 && j>=0 && j<d.items.length) [d.items[i],d.items[j]]=[d.items[j],d.items[i]];
            });redraw(id);
        });
        button('Xuất thư viện',()=>{
            const url=URL.createObjectURL(new Blob([JSON.stringify(read(),null,2)],{type:'application/json'}));
            const a=document.createElement('a');a.href=url;a.download='thu-vien-ky-hieu.json';a.click();
            setTimeout(()=>URL.revokeObjectURL(url),1000);
        });
        const file=document.createElement('input');file.type='file';file.accept='.json';file.hidden=true;wrap.append(file);
        button('Nhập và gộp thư viện',()=>file.click());
        file.onchange=async()=>{
            try {
                const f=file.files[0];if (!f) return;
                if(f.size>3*1024*1024) throw Error('Tệp vượt giới hạn 3 MB.');
                merge(JSON.parse(await f.text()));redraw();
                status.textContent='Đã gộp thư viện cá nhân.';
            } catch(e) {status.textContent='Không nhập được thư viện: '+e.message;}
            finally {file.value='';}
        };
        redraw();
    }
    return {read,recent,favorite,mount,validate,merge};
})();

