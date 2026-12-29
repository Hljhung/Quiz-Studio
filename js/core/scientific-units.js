const ScientificUnits = (() => {
    const bases=['m','kg','s','A','K','mol','cd'];
    const definitions=new Map();
    const prefixes=new Map(Object.entries({Q:30,R:27,Y:24,Z:21,E:18,P:15,T:12,G:9,M:6,k:3,h:2,da:1,d:-1,c:-2,m:-3,μ:-6,µ:-6,n:-9,p:-12,f:-15,a:-18,z:-21,y:-24,r:-27,q:-30}));
    const {q,one}=QuizAlgebra;
    function define(name,powers,scale='1',prefix=true){definitions.set(name,{powers,scale:q(scale),prefix});}
    bases.forEach((name,index)=>define(name,bases.map((_,position)=>Number(position===index)),'1',name!=='kg'));
    define('g',[0,1,0,0,0,0,0],'1/1000');
    for(const [name,powers] of Object.entries({Hz:[0,0,-1],N:[1,1,-2],Pa:[-1,1,-2],J:[2,1,-2],W:[2,1,-3],C:[0,0,1,1],V:[2,1,-3,-1],Ω:[2,1,-3,-2],F:[-2,-1,4,2],H:[2,1,-2,-2],T:[0,1,-2,-1],Wb:[2,1,-2,-1],S:[-2,-1,3,2]}))define(name,bases.map((_,index)=>powers[index]||0));
    define('min',[0,0,1,0,0,0,0],'60',false);define('h',[0,0,1,0,0,0,0],'3600',false);
    const dimensionless={scale:one,powers:bases.map(()=>0)};
    function atom(symbol){
        if(symbol==='1')return dimensionless;
        if(definitions.has(symbol))return definitions.get(symbol);
        for(const [prefix,exponent] of prefixes){
            if(!symbol.startsWith(prefix))continue;
            const base=definitions.get(symbol.slice(prefix.length));
            if(base?.prefix)return {...base,scale:base.scale.mul(q(10).pow(exponent))};
        }
        throw Error('Đơn vị chưa hỗ trợ: '+symbol);
    }
    function combine(left,right,sign){
        return {scale:sign===1?left.scale.mul(right.scale):left.scale.div(right.scale),powers:left.powers.map((power,index)=>power+sign*right.powers[index])};
    }
    function unit(source){
        if(typeof source!=='string'||!source.trim()||source.length>160)throw Error('Cần đơn vị dài từ 1 đến 160 ký tự.');
        const text=source.trim().replace(/[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,digits=>'^'+Array.from(digits,char=>'-+0123456789'['⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(char)]).join(''));
        const tokens=text.match(/[A-Za-zΩμµ]+|[+-]?\d+|[·⋅*/^()]/g)||[];
        if(tokens.join('')!==text.replace(/\s/g,''))throw Error('Ký tự đơn vị không hợp lệ.');
        let cursor=0;
        function factor(depth){
            if(depth>8)throw Error('Đơn vị lồng quá sâu.');
            let result;
            if(tokens[cursor]==='('){cursor++;result=product(depth+1);if(tokens[cursor++]!==')')throw Error('Thiếu ngoặc đóng.');}
            else result=atom(tokens[cursor++]||'');
            if(tokens[cursor]==='^'){
                cursor++;const exponent=tokens[cursor++];if(!/^[+-]?\d+$/.test(exponent)||Math.abs(Number(exponent))>16)throw Error('Số mũ đơn vị phải từ −16 đến 16.');
                result={scale:result.scale.pow(Number(exponent)),powers:result.powers.map(power=>power*Number(exponent))};
            }
            return result;
        }
        function product(depth){
            let result=factor(depth);
            while(cursor<tokens.length && tokens[cursor]!==')'){
                const token=tokens[cursor],sign=token==='/'?-1:1;
                if(['·','⋅','*','/'].includes(token))cursor++;
                result=combine(result,factor(depth),sign);
            }
            return result;
        }
        const parsed=product(0);if(cursor!==tokens.length)throw Error('Thừa dấu ngoặc.');return parsed;
    }
    function same(left,right){return left.powers.every((power,index)=>power===right.powers[index]);}
    function convert(value,from,to){
        if(['°C','°F'].includes(from)||['°C','°F'].includes(to)){
            if(![from,to].every(name=>['°C','°F','K'].includes(name)))throw Error('Nhiệt độ tuyệt đối chỉ đổi giữa K, °C và °F.');
            const kelvin=from==='K'?q(value):from==='°C'?q(value).add(q('273.15')):q(value).sub(q(32)).mul(q('5/9')).add(q('273.15'));
            if(kelvin.n<0n)throw Error('Nhiệt độ tuyệt đối phải không âm.');
            return to==='K'?kelvin:to==='°C'?kelvin.sub(q('273.15')):kelvin.sub(q('273.15')).mul(q('9/5')).add(q(32));
        }
        const source=unit(from),target=unit(to);
        if(!same(source,target))throw Error('Hai đơn vị khác thứ nguyên.');
        return q(value).mul(source.scale).div(target.scale);
    }
    function quantity(text){
        const normalized=text.trim().replace(/−/g,'-').replace(/^10([⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/,(_,digits)=>'1e'+Array.from(digits,char=>'-+0123456789'['⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(char)]).join(''));
        const match=/^[+-]?(?:\d+\/\d+|(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)/i.exec(normalized);
        const name=match && normalized.slice(match[0].length).trim();
        if(!name || !/^[A-Za-zΩμµ°(]/.test(name))throw Error('Nhập cả giá trị và đơn vị.');
        return {value:q(match[0]),name};
    }
    function matches(input,answer,tolerance){
        const actual=quantity(input),expected=quantity(answer);
        return matchesRational(convert(actual.value,actual.name,expected.name),expected.value,tolerance);
    }
    function matchesRational(actual,expected,tolerance){
        const difference=actual.sub(expected);
        if(!tolerance)return difference.n===0n;
        if(tolerance.mode==='round'){
            const places=Number(tolerance.value);
            if(!Number.isInteger(places)||places<0||places>10)throw Error('Số chữ số làm tròn phải từ 0 đến 10.');
            const scale=10n**BigInt(places);
            function rounded(value){
                const numerator=2n*value.n*scale+value.d,denominator=2n*value.d;
                return numerator/denominator-(numerator<0n && numerator%denominator!==0n?1n:0n);
            }
            return rounded(actual)===rounded(expected);
        }
        let limit=q(tolerance.value);if(limit.n<0n)throw Error('Sai số phải không âm.');
        if(tolerance.mode==='relative')limit=limit.mul(expected.n<0n?expected.neg():expected).div(q(100));
        else if(tolerance.mode!=='absolute')throw Error('Đại lượng hỗ trợ sai số tuyệt đối hoặc phần trăm.');
        return (difference.n<0n?difference.neg():difference).sub(limit).n<=0n;
    }
    function calculate(leftText,operator,rightText,target){
        if([leftText,rightText,target].some(text=>/°[CF]/.test(text)))throw Error('Hãy đổi nhiệt độ sang K trước khi tính.');
        const left=quantity(leftText),right=quantity(rightText),resultUnit=unit(target);
        if(operator==='+'||operator==='-'){
            const first=convert(left.value,left.name,target),second=convert(right.value,right.name,target);
            return String(operator==='+'?first.add(second):first.sub(second));
        }
        if(operator!=='*'&&operator!=='/')throw Error('Chọn phép +, -, * hoặc /.');
        const calculated=combine(unit(left.name),unit(right.name),operator==='*'?1:-1);
        if(!same(calculated,resultUnit))throw Error('Sai thứ nguyên kết quả.');
        const value=operator==='*'?left.value.mul(right.value):left.value.div(right.value);
        return String(value.mul(calculated.scale).div(resultUnit.scale));
    }
    function sample(lowerText,upperText,stepText,rng){
        const lower=quantity(lowerText),upper=quantity(upperText),step=quantity(stepText);
        for(const entry of [lower,upper,step])unit(entry.name);
        const width=convert(upper.value,upper.name,lower.name).sub(lower.value);
        const spacing=convert(step.value,step.name,lower.name);
        if(width.n<0n || spacing.n<=0n)throw Error('Cận trên phải không nhỏ hơn cận dưới và bước phải dương.');
        const span=width.div(spacing),count=span.n/span.d+1n;
        if(count>1000000n)throw Error('Dãy đại lượng có quá một triệu giá trị.');
        const index=Math.floor(rng()*Number(count));
        return lower.value.add(spacing.mul(q(index)))+' '+lower.name;
    }
    function physics(law,firstText,secondText,target){
        const first=quantity(firstText),second=quantity(secondText);
        function as(input,name){return convert(input.value,input.name,name);}
        let result,base;
        if(law==='ohm'){
            const resistance=as(first,'Ω'),current=as(second,'A');
            if(resistance.n<0n)throw Error('Điện trở thụ động phải không âm.');
            result=resistance.mul(current);base='V';
        }else if(law==='kinetic'){
            const mass=as(first,'kg'),velocity=as(second,'m/s');
            if(mass.n<0n)throw Error('Khối lượng phải không âm.');
            result=mass.mul(velocity.pow(2)).div(q(2));base='J';
        }else throw Error('Công thức vật lý chưa được hỗ trợ.');
        return convert(result,base,target)+' '+target;
    }
    function compose(top,bottom,coefficient='',joiner='·'){
        if(!['·','*',' '].includes(joiner)||!top.length||top.length+bottom.length>12)throw Error('Cần tử số và tối đa 12 thừa số.');
        const render=parts=>parts.map(({symbol,exponent})=>{
            atom(symbol);
            if(!Number.isInteger(exponent)||exponent< -16||exponent>16||!exponent)throw Error('Số mũ phải khác 0 và từ −16 đến 16.');
            return symbol+(exponent===1?'':Array.from(String(exponent),char=>'⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(char)]).join(''));
        }).join(joiner);
        const numerator=render(top),denominator=render(bottom);
        const suffix=numerator+(denominator?'/'+(bottom.length>1?'('+denominator+')':denominator):'');unit(suffix);
        coefficient=coefficient.trim();if(!coefficient)return suffix;
        const parsed=quantity(coefficient+' '+suffix);if(parsed.name!==suffix)throw Error('Hệ số phải là số, không kèm đơn vị.');
        return coefficient+' '+suffix;
    }
    return {unit,convert,matches,matchesRational,calculate,sample,physics,compose,symbols:[...definitions.keys()]};
})();
