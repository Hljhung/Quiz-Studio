const ScientificIndices = (() => {
    const alphabet = '0123456789+-=()';
    const table = (forms, letters) => ({...Object.fromEntries(Array.from(alphabet, (letter, index) => [letter, forms[index]])), ...letters});
    const upper = table('⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾', {n:'ⁿ',i:'ⁱ'});
    const lower = table('₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎', {a:'ₐ',e:'ₑ',h:'ₕ',i:'ᵢ',j:'ⱼ',k:'ₖ',l:'ₗ',m:'ₘ',n:'ₙ',o:'ₒ',p:'ₚ',r:'ᵣ',s:'ₛ',t:'ₜ',u:'ᵤ',v:'ᵥ',x:'ₓ'});
    function build({base='',sup='',sub='',left=false,latex=false}) {
        if (!sup && !sub) throw Error('Hãy nhập ít nhất một chỉ số.');
        if ([base,sup,sub].some(value=>value.length>512)) throw Error('Mỗi phần tối đa 512 ký tự.');
        const convert = (value, map) => Array.from(value.replace(/−/g,'-'), letter => map[letter] ?? null);
        const top = convert(sup,upper), bottom = convert(sub,lower);
        const symbolic = /[a-z]/i.test(sup+sub) && (sup+sub).length>1;
        if (!latex && !left && !symbolic && !(sup && sub) && ![...top,...bottom].includes(null)) return base + bottom.join('') + top.join('');
        if (![base,sup,sub].every(value=>/^[\p{L}\p{M}\p{N}\s+−*/().=,-]*$/u.test(value))) throw Error('Hãy dùng trình dựng LaTeX cho ký tự đặc biệt.');
        const suffix = (sub ? '_{'+sub+'}' : '') + (sup ? '^{'+sup+'}' : '');
        return '\\(' + (left ? '{}' + suffix + '{'+base+'}' : '{'+base+'}' + suffix) + '\\)';
    }
    function charge(base, magnitude, sign, showOne, oxidation, latex) {
        if (!/^[1-9]\d*$/.test(magnitude) || !['+','-'].includes(sign)) throw Error('Độ lớn phải là số nguyên dương.');
        const number = !showOne && magnitude==='1' ? '' : magnitude;
        return build({base,sup: oxidation ? sign+number : number+sign,latex});
    }
    function mount(panel, target, insert, status) {
        const details = document.createElement('details');
        details.innerHTML = '<summary>Chỉ số, đồng vị và điện tích</summary><label>Cơ số (để trống để dùng vùng chọn) <input data-part="base"></label><label>Chỉ số trên <input data-part="sup"></label><label>Chỉ số dưới <input data-part="sub"></label><label><input type="checkbox" data-part="left"> Chỉ số bên trái</label><label><input type="checkbox" data-part="latex"> Dùng LaTeX</label><button type="button" data-action="index">Chèn chỉ số</button><label>Độ lớn <input inputmode="numeric" value="1" data-part="size"></label><label>Dấu <select data-part="sign"><option>+</option><option value="-">−</option></select></label><label><input type="checkbox" data-part="one"> Hiện số 1</label><label><input type="checkbox" data-part="oxidation"> Số oxi hóa (dấu trước số)</label><button type="button" data-action="charge">Chèn điện tích</button>';
        const part = name => details.querySelector('[data-part="'+name+'"]');
        details.onclick = event => {
            const action = event.target.dataset.action;
            if (!action) return;
            const field = target();
            if (!field) {status.textContent='Hãy chọn ô cần nhập.';return;}
            const base = part('base').value || field.value.slice(field.selectionStart,field.selectionEnd);
            try {
                let offset=0,inside=false;
                for(const token of ScientificText.tokenize(field.value)){
                    const end=offset+token.value.length;
                    if(token.type==='math' && field.selectionStart>=offset+2 && field.selectionEnd<=end-2){inside=true;break;}
                    if(token.type==='math' && field.selectionStart<end && field.selectionEnd>offset && !(field.selectionStart<=offset && field.selectionEnd>=end))throw Error('Hãy chọn bên trong công thức, không chọn một phần dấu phân cách.');
                    offset=end;
                }
                const latex=inside || part('latex').checked;
                const source=action==='index' ? build({base,sup:part('sup').value,sub:part('sub').value,left:part('left').checked,latex}) : charge(base,part('size').value,part('sign').value,part('one').checked,part('oxidation').checked,latex);
                insert(inside ? source.slice(2,-2) : source);
            }
            catch(error) {status.textContent=error.message;}
        };
        panel.append(details);
        return function prepareIsotope(element){
            part('base').value=element.symbol;
            part('sub').value=String(element.number);
            part('sup').value='';
            part('left').checked=true;
            details.open=true;
            status.textContent='Đã điền số hiệu nguyên tử. Nhập số khối rồi chọn Chèn chỉ số.';
            part('sup').focus();
        };
    }
    return {build,charge,mount};
})();
