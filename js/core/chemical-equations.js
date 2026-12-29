const QuizReactions = (() => {
    function integer(text){
        if(!/^[1-9]\d{0,5}$/.test(text))throw Error('Chỉ số và hệ số phải là số nguyên dương, tối đa 6 chữ số.');
        return BigInt(text);
    }
    function species(raw){
        let source=raw.trim();
        const marker=/(↑|↓|\s+[v^])$/.exec(source);
        const observed=marker ? (['↑','^'].includes(marker[1].trim())?'(g)':'(s)') : '';
        if(marker)source=source.slice(0,marker.index).trimEnd();
        const explicit=/\((s|l|g|aq)\)$/.exec(source);
        const phase=explicit?.[0] || observed;
        if(observed && observed!==phase)throw Error('Ký hiệu khí hoặc kết tủa không khớp với trạng thái chất.');
        if(explicit)source=source.slice(0,explicit.index).trimEnd();
        const match=/^(\d*)\s*(\S+)$/.exec(source);
        if(!match)throw Error('Chất không hợp lệ.');
        const coefficient=integer(match[1]||'1');
        let formula=match[2].replace(/[₀-₉]/g,char=>String(char.charCodeAt(0)-8320));
        formula=formula.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])$/,(_,suffix)=>'^'+Array.from(suffix,char=>'0123456789+-'['⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'.indexOf(char)]).join(''));
        const ion=/\^(\d*)([+-])$/.exec(formula);
        const charge=ion?integer(ion[1]||'1')*(ion[2]==='-'?-1n:1n):0n;
        if(ion)formula=formula.slice(0,ion.index);
        const frames=[new Map()],known=new Set(ScientificCatalog.elements.map(element=>element.symbol));
        const lex=/[A-Z][a-z]?|[()]|\d+/g,tokens=formula.match(lex)||[];
        if(formula!=='e' || charge!==-1n){
            if(!tokens.length||tokens.join('')!==formula)throw Error('Dùng ký hiệu nguyên tố và điện tích dạng ^2- hoặc ²⁻.');
            for(let index=0;index<tokens.length;index++){
                const token=tokens[index];let group;
                if(token==='('){if(frames.length>=12)throw Error('Quá nhiều nhóm lồng nhau.');frames.push(new Map());continue;}
                if(token===')'){if(frames.length===1 || !frames.at(-1).size)throw Error('Nhóm nguyên tử không hợp lệ.');group=frames.pop();}
                else if(known.has(token))group=new Map([[token,1n]]);
                else throw Error('Sai nguyên tố hoặc chỉ số.');
                const count=/^\d+$/.test(tokens[index+1])?integer(tokens[++index]):1n;
                const frame=frames.at(-1);for(const [element,total] of group)frame.set(element,(frame.get(element)||0n)+count*total);
            }
            if(frames.length!==1)throw Error('Thiếu ngoặc đóng.');
        }
        frames[0].set('charge',charge);
        const key=formula+(ion?'^'+(ion[1] && ion[1]!=='1'?ion[1]:'')+ion[2]:'')+phase;
        return {key,counts:frames[0],coefficient};
    }
    function parse(source){
        if(typeof source!=='string'||source.length>2048)throw Error('Phương trình tối đa 2048 ký tự.');
        const sides=source.split(/(⇌|<=>|→|->)/);
        if(sides.length!==3)throw Error('Cần một mũi tên phản ứng.');
        const split=side=>{
            const parts=side.trim().split(/(?<!\^\d{0,6})\+/);
            if(parts.length>12)throw Error('Tối đa 12 chất trên mỗi vế.');
            const items=parts.map(species);
            if(new Set(items.map(item=>item.key)).size!==items.length)throw Error('Hãy gộp chất trùng trên cùng một vế.');
            return items;
        };
        const left=split(sides[0]),right=split(sides[2]),all=left.concat(right);
        const elements=[...new Set(all.flatMap(item=>[...item.counts.keys()]))];
        if(elements.length>16||all.length>16)throw Error('Hệ cân bằng tối đa 16 hàng/cột.');
        const rows=elements.map(element=>all.map((item,index)=>(item.counts.get(element)||0n)*(index<left.length?1n:-1n)));
        return {left,right,all,rows,arrow:['⇌','<=>'].includes(sides[1])?'⇌':'→'};
    }
    function gcdPositive(first,second){while(second)[first,second]=[second,first%second];return first;}
    function balanced(reaction){return reaction.rows.every(row=>row.reduce((sum,value,index)=>sum+value*reaction.all[index].coefficient,0n)===0n);}
    function signature(source){
        const reaction=parse(source);if(!balanced(reaction))throw Error('Phương trình chưa bảo toàn nguyên tử hoặc điện tích.');
        const divisor=reaction.all.reduce((common,item)=>gcdPositive(common,item.coefficient),0n);
        const side=items=>items.map(item=>String(item.coefficient/divisor)+':'+item.key).sort();
        return JSON.stringify([side(reaction.left),reaction.arrow,side(reaction.right)]);
    }
    function balance(source){
        const reaction=parse(source),basis=QuizAlgebra.kernel(reaction.rows.map(row=>row.map(QuizAlgebra.q)));
        if(basis.length!==1)throw Error('Không có bộ hệ số duy nhất theo tỷ lệ.');
        const vector=basis[0],multiple=vector.reduce((common,value)=>common/gcdPositive(common,value.d)*value.d,1n);
        const integers=vector.map(value=>value.n*(multiple/value.d)*(vector[0].n<0n?-1n:1n));
        if(integers.some(value=>value<=0n))throw Error('Không có nghiệm với mọi hệ số dương.');
        const divisor=integers.reduce(gcdPositive);reaction.all.forEach((item,index)=>{item.coefficient=integer(String(integers[index]/divisor));});
        if(!balanced(reaction))throw Error('Không xác minh được hệ số.');
        const side=items=>items.map(item=>(item.coefficient===1n?'':String(item.coefficient))+item.key).join(' + ');
        return side(reaction.left)+' '+reaction.arrow+' '+side(reaction.right);
    }
    return {signature,balance};
})();
