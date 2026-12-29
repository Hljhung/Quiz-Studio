const ScientificScore = (() => {
    const modes={exact:'Văn bản phân biệt hoa thường',code:'Code (giữ khoảng trắng)',number:'Số hữu tỉ chính xác',chemistry:'Công thức hóa học',matrix:'Ma trận / vector',basis:'Cơ sở (mỗi vector một hàng)'};
    const supers='⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻';
    modes.codeTrim='Code (bỏ khoảng trắng hai đầu)';
    modes.reaction='Phương trình hóa học đã cân bằng';
    modes.quantity='Đại lượng có đơn vị SI';
    modes.affine='Tập nghiệm hệ tuyến tính';
    modes.finiteSet='Tập nghiệm hữu tỉ hữu hạn';
    modes.realInterval='Miền xác định: một khoảng trên ℝ';
    modes.approxNumber='Số hữu tỉ theo sai số của câu';
    modes.elementaryPrimitive='Nguyên hàm sơ cấp (bỏ hằng số, giữ miền)';
    modes.elementaryValue='Biểu thức sơ cấp (giữ hằng số và miền)';
    modes.polynomial='Đa thức một biến x';modes.primitive='Nguyên hàm đa thức (bỏ hằng số)';
    function polynomial(source,arbitrary=false){
        const raw=String(source).trim().replace(/−/g,'-').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,digits=>'^'+ascii(digits));
        if(raw.length>1024)throw Error('Đa thức quá dài.');
        if(/[()]/.test(raw)||(arbitrary&&raw.includes('C')))return groupedPolynomial(raw,arbitrary);
        const text=raw.replace(/\s*([+\-*/^])\s*/g,'$1');
        const term=/([+-]?)(?:(\d+(?:\/\d+|\.\d+)?)\*?)?(x(?:\^(\d+))?|C)?/y;
        const result=new Map();let pos=0;
        while(pos<text.length){
            term.lastIndex=pos;const match=term.exec(text);
            if(!match || (!match[2]&&!match[3]) || (pos&&!match[1]) || (match[0].includes('*')&&!match[3]) || (match[3]==='C'&&!arbitrary))throw Error('Chỉ hỗ trợ tổng đơn thức theo x.');
            const degree=match[3]?.startsWith('x')?Number(match[4]||1):0;
            if(degree>32)throw Error('Bậc tối đa là 32.');
            const coeff=QuizAlgebra.q((match[1]||'')+(match[2]||'1'));result.set(degree,(result.get(degree)||QuizAlgebra.zero).add(coeff));pos=term.lastIndex;
        }
        if(!pos)throw Error('Đa thức trống.');return result;
    }
    function groupedPolynomial(raw,arbitrary){
        const text=raw;
        const tokens=text.match(/\d+(?:\.\d+)?|[xC()+*/^\-]/g)||[];
        if(tokens.length>512||tokens.join('')!==text.replace(/\s/g,''))throw Error('Cú pháp đa thức không hợp lệ.');
        const {zero,one,q}=QuizAlgebra;
        const constant=value=>new Map([[0,value]]);
        const degreeStride=33;
        let cursor=0,products=0;
        function accumulate(terms,degree,value){
            const combined=(terms.get(degree)||zero).add(value);
            if(combined.n)terms.set(degree,combined);else terms.delete(degree);
        }
        function product(left,right){
            const result=new Map();
            for(const [degree,coeff] of left)for(const [other,factor] of right){
                if(++products>65536)throw Error('Đa thức quá phức tạp.');
                if(degree%degreeStride+other%degreeStride>32 || Math.floor(degree/degreeStride)+Math.floor(other/degreeStride)>32)throw Error('Bậc tối đa là 32.');
                accumulate(result,degree+other,coeff.mul(factor));
            }
            return result;
        }
        function signedPower(depth){
            if(depth>32)throw Error('Đa thức lồng quá sâu.');
            const token=tokens[cursor++];let base;
            if(token==='+'||token==='-'){
                const operand=signedPower(depth+1);return token==='-'?product(constant(one.neg()),operand):operand;
            }
            if(token==='('){base=sum(depth+1);if(tokens[cursor++]!==')')throw Error('Thiếu ngoặc đóng trong đa thức.');}
            else if(token==='x')base=new Map([[1,one]]);
            else if(arbitrary && token==='C')base=new Map([[degreeStride,one]]);
            else if(/^\d/.test(token))base=constant(q(token));
            else throw Error('Thiếu toán hạng trong đa thức.');
            if(tokens[cursor]==='^'){
                cursor++;const exponent=tokens[cursor++];
                if(!/^\d+$/.test(exponent)||Number(exponent)>32)throw Error('Số mũ đa thức phải nguyên từ 0 đến 32.');
                let result=constant(one);
                for(let index=0;index<Number(exponent);index++)result=product(result,base);
                base=result;
            }
            return base;
        }
        function factors(depth){
            let result=signedPower(depth);
            for(;;){
                const operator=tokens[cursor];
                if(operator==='/'){
                    cursor++;const sign=tokens[cursor]==='-'||tokens[cursor]==='+'?tokens[cursor++]:'';
                    const divisor=tokens[cursor++];
                    if(!/^\d+(?:\.\d+)?$/.test(divisor)||tokens[cursor]==='^')throw Error('Đa thức chỉ hỗ trợ chia cho hằng số.');
                    result=product(result,constant(one.div(q(sign+divisor))));continue;
                }
                if(operator==='*')cursor++;
                else if(operator!=='('&&operator!=='x'&&!(arbitrary&&operator==='C'))break;
                result=product(result,signedPower(depth));
            }
            return result;
        }
        function sum(depth){
            const result=factors(depth);
            while(tokens[cursor]==='+'||tokens[cursor]==='-'){
                const subtract=tokens[cursor++]==='-';
                for(const [degree,value] of factors(depth))accumulate(result,degree,subtract?value.neg():value);
            }
            return result;
        }
        const result=sum(0);
        if(cursor!==tokens.length)throw Error('Sai cú pháp đa thức.');
        for(const key of result.keys()){
            if(key<degreeStride)continue;
            if(key%degreeStride)throw Error('Hệ số của x còn phụ thuộc vào C.');
            result.delete(key);
        }
        return result.size?result:constant(zero);
    }
    function format(poly){
        return [...poly].sort(([first],[second])=>second-first).filter(([,coeff])=>coeff.n!==0n).map(([degree,coeff])=>String(coeff)+(degree===0?'':'*x'+(degree===1?'':'^'+degree))).join('+').replace(/\+-/g,'-')||'0';
    }
    function elementary(source,operation){
        const text=String(source).trim().replace(/−/g,'-');
        if(text.length>1024)throw Error('Biểu thức quá dài.');
        const match=/^([+-]?)(?:(\d+(?:\/\d+|\.\d+)?)\s*\*?\s*)?(sin|cos|exp|ln)\s*\(([^()]+)\)$/.exec(text);
        if(!match)throw Error('Cần hàm dạng k·sin(ax+b), cos, exp hoặc ln; dùng * để nhân.');
        const scale=QuizAlgebra.q(match[1]+(match[2]||'1')),parts=polynomial(match[4]);
        const slope=parts.get(1),offset=parts.get(0)||QuizAlgebra.zero;
        if(!slope?.n || [...parts].some(([degree,coeff])=>degree>1 && coeff.n))throw Error('Đối số phải là ax+b với a khác 0.');
        const argument=(slope.eq(QuizAlgebra.one)?'':slope.eq(QuizAlgebra.one.neg())?'-':String(slope)+'*')+'x'+(offset.n>0n?'+'+offset:offset.n?String(offset):'');
        const kind=match[3];
        if(operation==='domain')return kind==='ln'?'x '+(slope.n>0n?'> ':'< ')+offset.neg().div(slope):'ℝ';
        const multiply=(coeff,body)=>coeff.eq(QuizAlgebra.one)?body:coeff.eq(QuizAlgebra.one.neg())?'-'+body:String(coeff)+'*'+body;
        if(operation==='derivative'){
            const coeff=scale.mul(slope);
            if(kind==='ln')return String(coeff)+'/('+argument+')';
            return multiply(kind==='cos'?coeff.neg():coeff,(kind==='cos'?'sin':kind==='sin'?'cos':'exp')+'('+argument+')');
        }
        if(operation==='primitive'){
            const coeff=scale.div(slope);
            if(kind==='ln')return multiply(coeff,'(('+argument+')*ln('+argument+')-('+argument+'))');
            return multiply(kind==='sin'?coeff.neg():coeff,(kind==='cos'?'sin':kind==='sin'?'cos':'exp')+'('+argument+')');
        }
        throw Error('Phép tính hàm sơ cấp không hợp lệ.');
    }
    function elementarySignature(source,allowConstant){
        if(source.length>1024)throw Error('Biểu thức sơ cấp quá dài.');
        const text=source.replace(/−/g,'-').replace(/·/g,'*'),tokens=text.match(/\d+(?:\.\d+)?|sin|cos|exp|ln|[xC()+*/-]/g)||[];
        if(!tokens.length||tokens.length>256||tokens.join('')!==text.replace(/\s+/g,''))throw Error('Sai cú pháp nguyên hàm.');
        const {one,zero,q}=QuizAlgebra;
        const excluded=new Map();
        if(!allowConstant && tokens.includes('C'))throw Error('Biểu thức cần giá trị xác định, không nhận hằng số C.');
        let cursor=0,lower=null,upper=null;
        const term=(name,value=one)=>new Map(value.n?[[name,value]]:[]);
        function merge(result,name,value){
            value=(result.get(name)||zero).add(value);
            if(value.n)result.set(name,value);else result.delete(name);
        }
        function multiply(left,right){
            const result=new Map();
            for(const [first,coeff] of left)for(const [second,factor] of right){
                let key=first||second;
                if(first && second){
                    if(first==='x' && /^(sin|cos|exp|ln):/.test(second))key='x*'+second;
                    else if(second==='x' && /^(sin|cos|exp|ln):/.test(first))key='x*'+first;
                    else throw Error('Tích nằm ngoài miền nguyên hàm hỗ trợ.');
                }
                merge(result,key,coeff.mul(factor));
            }
            return result;
        }
        function atom(depth){
            if(depth>32)throw Error('Ngoặc lồng quá sâu.');
            const token=tokens[cursor++];
            if(token==='+'||token==='-')return multiply(term('',token==='-'?one.neg():one),atom(depth+1));
            if(token==='x'||token==='C')return term(token);
            if(/^\d/.test(token))return term('',q(token));
            const isFunction=['sin','cos','exp','ln'].includes(token);
            if((isFunction && tokens[cursor++]!=='(')||(!isFunction && token!=='('))throw Error('Thiếu toán hạng.');
            const inside=sum(depth+1);
            if(tokens[cursor++]!==')')throw Error('Thiếu ngoặc đóng.');
            if(!isFunction)return inside;
            let slope=inside.get('x'),offset=inside.get('')||zero,sign=one;
            if(!slope?.n||[...inside.keys()].some(key=>key!=='' && key!=='x'))throw Error('Đối số phải là ax+b.');
            if(token==='ln'){
                const edge=offset.neg().div(slope);
                if(slope.n>0n && (!lower||edge.sub(lower).n>0n))lower=edge;
                if(slope.n<0n && (!upper||edge.sub(upper).n<0n))upper=edge;
            }else if((token==='sin'||token==='cos') && slope.n<0n){
                slope=slope.neg();offset=offset.neg();if(token==='sin')sign=one.neg();
            }
            return term(token+':'+slope+':'+offset,sign);
        }
        function product(depth){
            let result=atom(depth);
            for(;;){
                const op=tokens[cursor];
                if(op==='*'||op==='/')cursor++;
                else if(!['x','sin','cos','exp','ln','('].includes(op))break;
                let next=atom(depth);
                if(op==='/'){
                    if(next.size===1 && next.has(''))next=term('',one.div(next.get('')));
                    else if(!allowConstant && next.has('x') && [...next.keys()].every(key=>key==='x'||key==='')){
                        const slope=next.get('x'),root=(next.get('')||zero).neg().div(slope);
                        excluded.set(String(root),root);next=term('inv:'+root,one.div(slope));
                    }else throw Error('Mẫu số không được hỗ trợ hoặc bằng 0.');
                }
                result=multiply(result,next);
            }
            return result;
        }
        function sum(depth){
            const result=product(depth);
            while(tokens[cursor]==='+'||tokens[cursor]==='-'){
                const subtract=tokens[cursor++]==='-';
                for(const [key,value] of product(depth))merge(result,key,subtract?value.neg():value);
            }
            return result;
        }
        const result=sum(0);
        if(cursor!==tokens.length || (lower && upper && lower.sub(upper).n>=0n))throw Error('Sai cú pháp hoặc miền rỗng.');
        if(allowConstant){
            result.delete('');result.delete('C');
            for(const [name,coefficient] of [...result]){
                if(!name.startsWith('ln:'))continue;
                const [,slope,offset]=name.split(':');
                const root=q(offset).neg().div(q(slope));
                result.delete(name);
                merge(result,'logRoot:'+root,coefficient);
            }
        }
        const holes=[...excluded.values()].filter(root=>(!lower||root.sub(lower).n>0n)&&(!upper||root.sub(upper).n<0n)).map(String).sort();
        return JSON.stringify([lower?.toString(),upper?.toString(),holes,[...result.keys()].sort().map(key=>[key,String(result.get(key))])]);
    }
    function generateElementary(kind,rng){
        if(!['sin','cos','exp','ln'].includes(kind))throw Error('Chọn họ sin, cos, exp hoặc ln.');
        const nonzero=()=>{const draw=Math.floor(rng()*10)-5;return draw>=0?draw+1:draw;};
        const scale=nonzero(),slope=nonzero(),offset=Math.floor(rng()*11)-5;
        return scale+'*'+kind+'('+slope+'*x'+(offset<0?'':'+')+offset+')';
    }
    function singularDenominator(center){
        return format(new Map([[1,QuizAlgebra.one],[0,QuizAlgebra.q(center).neg()]]));
    }
    function singularNumerator(center,value,removable,rng){
        const point=QuizAlgebra.q(center),target=QuizAlgebra.q(value);
        if(!removable && !target.n)throw Error('Tử tại cực đơn phải khác 0.');
        const index=Math.floor(rng()*10),slope=QuizAlgebra.q(index<5?index-5:index-4);
        const offset=target.sub(slope.mul(point));
        if(!removable)return format(new Map([[1,slope],[0,offset]]));
        return format(new Map([[2,slope],[1,offset.sub(slope.mul(point))],[0,offset.mul(point).neg()]]));
    }
    function generatePolynomial(degree,bound,rng){
        if(!Number.isInteger(degree)||degree<0||degree>32)throw Error('Bậc đa thức sinh phải là số nguyên từ 0 đến 32.');
        if(!Number.isInteger(bound)||bound<1||bound>1000)throw Error('Giới hạn hệ số phải là số nguyên từ 1 đến 1000.');
        const terms=new Map();
        for(let power=0;power<=degree;power++){
            let coefficient=Math.floor(rng()*(2*bound+(power===degree?0:1)))-bound;
            if(power===degree && coefficient>=0)coefficient++;
            terms.set(power,QuizAlgebra.q(coefficient));
        }
        return format(terms);
    }
    function derivative(source){return format(new Map([...polynomial(source,true)].filter(([degree])=>degree>0).map(([degree,coeff])=>[degree-1,coeff.mul(QuizAlgebra.q(degree))])));}
    function primitive(source){return format(new Map([...polynomial(source)].map(([degree,coeff])=>{if(degree>=32)throw Error('Kết quả vượt bậc 32.');return [degree+1,coeff.div(QuizAlgebra.q(degree+1))];})));}
    function value(source,point){const argument=QuizAlgebra.q(point);return [...polynomial(source)].reduce((total,[degree,coeff])=>total.add(coeff.mul(argument.pow(degree))),QuizAlgebra.zero);}
    const ascii=digits=>Array.from(digits,char=>'0123456789+-'[supers.indexOf(char)]).join('');
    function number(value) {
        const text=value.replace(/^\\\((.*)\\\)$/,'$1').replace(/^\\frac\{([+-]?\d+)\}\{([+-]?\d+)\}$/,'$1/$2');
        const power=/^([+-]?\d+(?:\.\d+)?)([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/.exec(text);
        return power ? QuizAlgebra.q(power[1]).pow(Number(ascii(power[2]))) : QuizAlgebra.q(text);
    }
    function finiteSet(source){
        if(source==='∅')return new Set();
        if(!source.startsWith('{') || !source.endsWith('}'))throw Error('Cần tập hợp trong ngoặc nhọn.');
        const body=source.slice(1,-1).trim();
        if(!body)return new Set();
        const items=body.split(',');
        if(items.length>256)throw Error('Tối đa 256 phần tử.');
        return new Set(items.map(item=>String(number(item.trim()))));
    }
    function chemical(value) {
        if((value.startsWith('\\(') && value.endsWith('\\)')) || (value.startsWith('\\[') && value.endsWith('\\]')))value=value.slice(2,-2).trim();
        value=value.replace(/^\{([A-Za-z0-9₀-₉()]+)\}(?=\^\{\d*[+-]\}$)/,'$1')
            .replace(/\^\{(\d*[+-])\}$/,'^$1').replace(/([A-Z][a-z]?|\))_\{(\d+)\}/g,'$1$2');
        let text=value.replace(/[₀-₉]/g,char=>String(char.charCodeAt(0)-8320)).replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]*[⁺⁻])$/,(_,charge)=>'^'+ascii(charge));
        const ion=/\^(\d*)([+-])$/.exec(text);
        let charge='';
        if(ion){if(ion[1].startsWith('0'))throw Error('Điện tích không hợp lệ.');charge='^'+(ion[1]||'1')+ion[2];text=text.slice(0,ion.index);}
        const tokens=text.match(/[A-Z][a-z]?|\d+|[()]/g) || [],elements=new Set(ScientificCatalog.elements.map(row=>row.symbol));
        if(!text || tokens.join('')!==text)throw Error('Cần công thức nguyên tố hoặc nhóm có ngoặc.');
        let depth=0,previous='',result='';
        for(const token of tokens){
            if(token==='('){if(++depth>24)throw Error('Nhóm lồng quá sâu.');}
            else if(token===')'){if(!depth-- || previous==='(')throw Error('Ngoặc sai.');}
            else if(/^\d/.test(token)){if(!previous || previous==='(' || token.startsWith('0'))throw Error('Sai chỉ số.');}
            else if(!elements.has(token))throw Error('Nguyên tố không tồn tại.');
            previous=token;result+=token==='1'?'':token;
        }
        if(depth)throw Error('Thiếu ngoặc đóng.');return result+charge;
    }
    function intervalSignature(source){
        const text=source.trim().replace(/−/g,'-').replace(/≤/g,'<=').replace(/≥/g,'>=');
        if(text==='ℝ'||text==='R')return '(-∞;+∞)';
        if(text==='∅')return '∅';
        function endpoint(token){
            if(!/^[+-]?(?:\d+(?:\.\d+)?|\d+\/\d+)$/.test(token))throw Error('Đầu mút cần là số hữu tỉ.');
            return QuizAlgebra.q(token);
        }
        function half(operator,bound){
            const value=String(endpoint(bound)),closed=operator.length===2;
            return operator[0]==='>'?(closed?'[':'(')+value+';+∞)':'(-∞;'+value+(closed?']':')');
        }
        const forward=/^x\s*(<=|>=|<|>)\s*(\S+)$/.exec(text);
        if(forward)return half(forward[1],forward[2]);
        const reversed=/^(\S+)\s*(<=|>=|<|>)\s*x$/.exec(text);
        if(reversed)return half({'<':'>','>':'<','<=':'>=','>=':'<='}[reversed[2]],reversed[1]);
        const range=/^(\[|\()\s*([^,;\s]+)\s*[,;]\s*([^,;\s]+)\s*(\]|\))$/.exec(text);
        if(!range)throw Error('Nhập một khoảng, ℝ, ∅ hoặc bất đẳng thức với x.');
        const [,opening,left,right,closing]=range;
        const lower=left==='-∞'?null:endpoint(left),upper=/^\+?∞$/.test(right)?null:endpoint(right);
        if((!lower&&opening==='[')||(!upper&&closing===']'))throw Error('Đầu mút vô cực phải mở.');
        if(lower&&upper){
            const difference=upper.sub(lower);
            if(difference.n<0n)throw Error('Đầu mút trái vượt đầu mút phải.');
            if(!difference.n && (opening==='('||closing===')'))return '∅';
        }
        return opening+(lower?String(lower):'-∞')+';'+(upper?String(upper):'+∞')+closing;
    }
    function compare(input,answer,mode,tolerance){
            let actual=String(input??'').normalize('NFC'),expected=String(answer??'').normalize('NFC');
            if(actual.length>4096 || expected.length>4096)return false;
            if(mode!=='code'){actual=actual.trim();expected=expected.trim();}
            if(!actual || !expected)return false;
            if(mode==='code' || mode==='codeTrim' || mode==='exact')return actual===expected;
            if(mode==='chemistry')return chemical(actual)===chemical(expected);
            if(mode==='realInterval')return intervalSignature(actual)===intervalSignature(expected);
            if(mode==='reaction')return QuizReactions.signature(actual)===QuizReactions.signature(expected);
            if(mode==='number')return number(actual).eq(number(expected));
            if(mode==='approxNumber')return ScientificUnits.matchesRational(number(actual),number(expected),tolerance);
            if(mode==='quantity')return ScientificUnits.matches(actual,expected,tolerance);
            if(mode==='affine')return QuizAlgebra.sameAffine(actual,expected);
            if(mode==='finiteSet'){
                const left=finiteSet(actual),right=finiteSet(expected);
                return left.size===right.size && [...left].every(element=>right.has(element));
            }
            if(mode==='polynomial')return format(polynomial(actual))===format(polynomial(expected));
            if(mode==='primitive')return derivative(actual)===derivative(expected);
            if(mode==='elementaryPrimitive'||mode==='elementaryValue')return elementarySignature(actual,mode==='elementaryPrimitive')===elementarySignature(expected,mode==='elementaryPrimitive');
            if(mode==='basis'){
                const readBasis=text=>/^\[[ \t\r\n]*\]$/.test(text)?[]:QuizAlgebra.matrix(text);
                return QuizAlgebra.sameBasis(readBasis(actual),readBasis(expected));
            }
            if(mode==='matrix'){
                const left=QuizAlgebra.matrix(actual),right=QuizAlgebra.matrix(expected);
                return left.length===right.length && left[0].length===right[0].length && left.every((row,i)=>row.every((cell,j)=>cell.eq(right[i][j])));
            }
        return false;
    }
    function matches(input,answer,mode,tolerance){
        try{return compare(input,answer,mode,tolerance);}catch{return false;}
    }
    function feedback(input,answers,mode,tolerance){
        const generic='Đáp án chưa đúng.';
        if(!Object.hasOwn(modes,mode)||!Array.isArray(answers)||!answers.length)return generic;
        if(!String(input??'').trim())return 'Chưa nhập đáp án.';
        if(String(input).length>4096)return 'Đáp án vượt giới hạn 4096 ký tự.';
        try{
            if(!compare(input,input,mode,tolerance))return generic;
        }catch{
            const messages={number:'Cần số hoặc phân số hợp lệ; mẫu phải khác 0.',quantity:'Không đọc được giá trị hoặc đơn vị. Kiểm tra ký hiệu và chữ hoa, chữ thường.',chemistry:'Không đọc được công thức hóa học. Kiểm tra nguyên tố, ngoặc, chỉ số và điện tích.',reaction:'Kiểm tra cú pháp và bảo toàn nguyên tử, điện tích ở hai vế.',matrix:'Cần ma trận chữ nhật với các phần tử là số hữu tỉ.',basis:'Cần danh sách các vector cùng kích thước.',affine:'Nhập ∅ hoặc tập nghiệm JSON có point và basis.',polynomial:'Chỉ hỗ trợ tổng các đơn thức theo x, bậc không quá 32.',primitive:'Cần nguyên hàm dạng đa thức theo x; có thể thêm hằng số C.'};
            if(mode==='finiteSet')return 'Nhập tập số hữu tỉ dạng {1, 2/3} hoặc ∅.';
            if(mode==='realInterval')return 'Nhập một khoảng như (2; +∞), bất đẳng thức như x > 2, ℝ hoặc ∅.';
            return messages[mode==='approxNumber'?'number':mode]||generic;
        }
        const reasons=new Set();
        for(const answer of answers){
            try{
                if(!compare(answer,answer,mode,tolerance))return generic;
                if(compare(input,answer,mode,tolerance))return '';
                let message=generic;
                if(mode==='chemistry'){
                    const [actual,actualCharge='']=chemical(input.trim()).split('^');
                    const [expected,expectedCharge='']=chemical(String(answer).trim()).split('^');
                    if(actual===expected && actualCharge!==expectedCharge)message='Điện tích của ion chưa đúng.';
                    else if(actualCharge===expectedCharge && actual.replace(/\d/g,'')===expected.replace(/\d/g,''))message='Chỉ số nguyên tử hoặc nhóm nguyên tử chưa đúng.';
                }else if(mode==='number'||mode==='approxNumber'||mode==='quantity')message='Giá trị chưa đúng.';
                else if(mode==='finiteSet')message='Các phần tử của tập nghiệm chưa đúng.';
                else if(mode==='realInterval')message='Miền xác định chưa đúng. Kiểm tra các đầu mút và dấu ngoặc.';
                else if(mode==='matrix'){
                    const actual=QuizAlgebra.matrix(input),expected=QuizAlgebra.matrix(answer);
                    message=actual.length!==expected.length||actual[0].length!==expected[0].length?'Kích thước ma trận chưa đúng.':'Giá trị phần tử ma trận chưa đúng.';
                }
                reasons.add(message);
            }catch{reasons.add(mode==='quantity'?'Hai đơn vị không quy đổi được cho nhau.':generic);}
        }
        return reasons.size===1?[...reasons][0]:generic;
    }
    function shiftedCoefficients(source,center){
        const terms=polynomial(source),point=QuizAlgebra.q(center);
        const coefficients=Array(Math.max(...terms.keys())+1).fill(QuizAlgebra.zero);
        for(const [degree,coefficient] of terms){
            let binomial=1n;
            for(let order=0;order<=degree;order++){
                coefficients[order]=coefficients[order].add(coefficient.mul(QuizAlgebra.q(binomial)).mul(point.pow(degree-order)));
                binomial=binomial*BigInt(degree-order)/BigInt(order+1);
            }
        }
        return coefficients;
    }
    function taylor(source,center,order){
        if(!Number.isInteger(order)||order<0||order>32)throw Error('Bậc Taylor phải từ 0 đến 32.');
        const coefficients=shiftedCoefficients(source,center).slice(0,order+1);
        const translated=format(new Map(coefficients.map((coefficient,index)=>[index,coefficient])));
        const originalCoordinates=shiftedCoefficients(translated,QuizAlgebra.q(center).neg());
        return format(new Map(originalCoordinates.map((coefficient,index)=>[index,coefficient])));
    }
    function improperPowerIntegral(source,power,endpoint,atInfinity){
        if(!Number.isInteger(power)||power<0||power>32)throw Error('Số mũ mẫu phải là số nguyên từ 0 đến 32.');
        const bound=QuizAlgebra.q(endpoint);
        if(bound.n<=0n)throw Error('Cận hữu hạn phải dương.');
        const terms=[...polynomial(source)].filter(([,coefficient])=>coefficient.n!==0n);
        const powers=terms.map(([degree,coefficient])=>[degree-power+1,coefficient]);
        if(powers.some(([exponent])=>atInfinity?exponent>=0:exponent<=0))return 'phân kỳ';
        const value=powers.reduce((total,[exponent,coefficient])=>total.add(coefficient.div(QuizAlgebra.q(exponent)).mul(bound.pow(exponent))),QuizAlgebra.zero);
        return String(atInfinity?value.neg():value);
    }
    function limitInfinity(numerator,denominator,direction){
        if(direction!==1 && direction!==-1)throw Error('Hướng vô cực phải là 1 hoặc −1.');
        const leading=source=>[...polynomial(source)].filter(([,coefficient])=>coefficient.n!==0n).sort(([left],[right])=>right-left)[0];
        const top=leading(numerator),bottom=leading(denominator);
        if(!bottom)throw Error('Mẫu là đa thức 0.');
        if(!top || top[0]<bottom[0])return '0';
        const ratio=top[1].div(bottom[1]),difference=top[0]-bottom[0];
        if(!difference)return String(ratio);
        return ((ratio.n<0n)!==(direction===-1 && difference%2===1))?'−∞':'+∞';
    }
    function rationalLimit(numerator,denominator,center,side){
        if(![-1,0,1].includes(side))throw Error('Hướng giới hạn: −1 trái, 0 hai phía, 1 phải.');
        const top=shiftedCoefficients(numerator,center),bottom=shiftedCoefficients(denominator,center);
        const topOrder=top.findIndex(coefficient=>coefficient.n!==0n),bottomOrder=bottom.findIndex(coefficient=>coefficient.n!==0n);
        if(bottomOrder<0)throw Error('Mẫu là đa thức 0.');
        if(topOrder<0||topOrder>bottomOrder)return '0';
        const ratio=top[topOrder].div(bottom[bottomOrder]);
        if(topOrder===bottomOrder)return String(ratio);
        const odd=(bottomOrder-topOrder)%2;
        if(odd && side===0)return 'không tồn tại';
        return ((ratio.n<0n)!==(odd===1 && side===-1))?'−∞':'+∞';
    }
    function solveInitial(rate,at,initial){
        const antiderivative=primitive(rate),solution=polynomial(antiderivative);
        solution.set(0,QuizAlgebra.q(initial).sub(value(antiderivative,at)));
        return format(solution);
    }
    function solveSecond(acceleration,at,initial,slope){
        return solveInitial(solveInitial(acceleration,at,slope),at,initial);
    }
    function geometricSum(first,ratio,count){
        const start=QuizAlgebra.q(first),factor=QuizAlgebra.q(ratio);
        if(count===undefined){
            if(!start.n)return '0';
            if(factor.n>=factor.d || factor.n<=-factor.d)return 'phân kỳ';
            return String(start.div(QuizAlgebra.one.sub(factor)));
        }
        if(!Number.isInteger(count)||count<0||count>64)throw Error('Số số hạng hỗ trợ từ 0 đến 64.');
        if(!count || !start.n)return '0';
        if(factor.eq(QuizAlgebra.one))return String(start.mul(QuizAlgebra.q(count)));
        return String(start.mul(QuizAlgebra.one.sub(factor.pow(count))).div(QuizAlgebra.one.sub(factor)));
    }
    return {modes,matches,feedback,generatePolynomial,singularDenominator,singularNumerator,elementary,generateElementary,derivative,primitive,value,taylor,rationalLimit,limitInfinity,improperPowerIntegral,solveInitial,solveSecond,geometricSum};
})();
