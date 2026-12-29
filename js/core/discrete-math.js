const QuizDiscrete = (() => {
    const {q,zero,one}=QuizAlgebra;
    function bounded(value,maximum,label){
        const exact=q(value);
        if(exact.d!==1n || exact.n<0n || exact.n>BigInt(maximum))throw Error(label+' phải là số nguyên từ 0 đến '+maximum+'.');
        return Number(exact.n);
    }
    function count(total,selected,ordered=false){
        total=bounded(total,256,'Kích thước');selected=bounded(selected,total,'Số chọn');
        if(!ordered)selected=Math.min(selected,total-selected);
        let result=1n;
        for(let index=0;index<selected;index++){
            result*=BigInt(total-index);
            if(!ordered)result/=BigInt(index+1);
        }
        return String(result);
    }
    function array(source,limit=128){
        if(typeof source==='string'){
            if(source.length>8192)throw Error('Danh sách vượt giới hạn 8192 ký tự.');
            source=QuizAlgebra.readExactJson(source);
        }
        if(!Array.isArray(source)||source.length>limit)throw Error('Cần danh sách JSON tối đa '+limit+' phần tử.');
        return source;
    }
    function rationalList(source,limit){
        return array(source,limit).map(value=>{
            if(typeof value==='number' && Number.isInteger(value) && !Number.isSafeInteger(value))throw Error('Nhập số nguyên lớn dưới dạng văn bản để giữ đủ chữ số.');
            if(!(value instanceof QuizAlgebra.Rational) && !['number','string'].includes(typeof value))throw Error('Vector chỉ nhận số hoặc phân số.');
            return q(value);
        });
    }
    function integers(source){
        return array(source,256).map(item=>{
            if(typeof item!=='string' && !Number.isSafeInteger(item))throw Error('Cần số nguyên chính xác; nhập số lớn dưới dạng văn bản.');
            const value=q(item);if(value.d!==1n)throw Error('Tập hợp chỉ nhận số nguyên.');return value.toString();
        });
    }
    function setOperation(left,operation,right){
        const first=new Set(integers(left)),second=new Set(integers(right));let result;
        if(operation==='union')result=[...new Set([...first,...second])];
        else if(operation==='intersection')result=[...first].filter(value=>second.has(value));
        else if(operation==='difference')result=[...first].filter(value=>!second.has(value));
        else throw Error('Phép tập hợp: union, intersection hoặc difference.');
        if(result.length>256)throw Error('Kết quả tập hợp vượt 256 phần tử.');
        const packed=JSON.stringify(result.sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0));
        if(packed.length>8192)throw Error('Kết quả vượt giới hạn 8192 ký tự.');
        return packed;
    }
    function congruent(left,right,modulus){
        const values=[left,right,modulus].map(q);
        if(values.some(value=>value.d!==1n)||values[2].n<=0n)throw Error('Đồng dư cần số nguyên và môđun dương.');
        return (values[0].n-values[1].n)%values[2].n===0n;
    }
    function recurrence(weights,initial,position){
        const coeff=rationalList(weights,16),terms=rationalList(initial,16),index=bounded(position,256,'Chỉ số');
        if(!coeff.length||coeff.length!==terms.length)throw Error('Số hệ số và số giá trị đầu phải bằng nhau.');
        while(terms.length<=index)terms.push(coeff.reduce((sum,value,offset)=>sum.add(value.mul(terms[terms.length-1-offset])),zero));
        return String(terms[index]);
    }
    function graphEdges(size,edgeCount,rng){
        const draw=rng || Math.random;
        const vertices=bounded(size,16,'Số đỉnh');
        if(!vertices)throw Error('Cần ít nhất một đỉnh.');
        const count=bounded(edgeCount,vertices*(vertices-1)/2,'Số cạnh');
        const pairs=[];
        for(let from=0;from<vertices;from++)for(let to=from+1;to<vertices;to++)pairs.push([from,to]);
        for(let index=0;index<count;index++){
            const next=index+Math.floor(draw()*(pairs.length-index));
            [pairs[index],pairs[next]]=[pairs[next],pairs[index]];
        }
        return JSON.stringify(pairs.slice(0,count));
    }
    function adjacency(size,edges,directed=false){
        const dimension=bounded(size,16,'Số đỉnh');if(!dimension)throw Error('Cần ít nhất một đỉnh.');
        const rows=Array.from({length:dimension},()=>Array(dimension).fill(0));
        for(const edge of array(edges,240)){
            if(!Array.isArray(edge)||edge.length!==2)throw Error('Mỗi cạnh là cặp [đầu,cuối].');
            const [from,to]=edge.map(vertex=>bounded(vertex,dimension-1,'Đỉnh'));
            if(from===to||rows[from][to])throw Error('Đồ thị đơn không có khuyên hoặc cạnh trùng.');
            rows[from][to]=1;if(!directed)rows[to][from]=1;
        }
        return JSON.stringify(rows);
    }
    function truthTable(source){
        if(typeof source!=='string'||source.length>160)throw Error('Mệnh đề tối đa 160 ký tự.');
        const tokens=source.match(/<=>|=>|&&|\|\||[!¬∧∨⇒⇔()A-Za-z01]/g)||[];
        if(tokens.join('')!==source.replace(/\s/g,'')||!tokens.length)throw Error('Sai cú pháp mệnh đề.');
        const variables=[...new Set(tokens.filter(token=>/^[a-z]$/i.test(token)))].sort();
        if(variables.length>6)throw Error('Tối đa 6 biến logic.');
        const ranks={'<=>':1,'⇔':1,'=>':2,'⇒':2,'||':3,'∨':3,'&&':4,'∧':4};let cursor=0;
        function parse(minimum,depth){
            if(depth>24)throw Error('Mệnh đề lồng quá sâu.');
            const token=tokens[cursor++];let left;
            if(token==='!'||token==='¬'){const child=parse(5,depth+1);left=env=>!child(env);}
            else if(token==='('){left=parse(1,depth+1);if(tokens[cursor++]!==')')throw Error('Thiếu ngoặc đóng.');}
            else if(token==='0'||token==='1')left=()=>token==='1';
            else if(variables.includes(token))left=env=>env[token];else throw Error('Thiếu toán hạng logic.');
            while((ranks[tokens[cursor]]||0)>=minimum){
                const operator=tokens[cursor++],rank=ranks[operator],lhs=left,rhs=parse(rank+(rank===2?0:1),depth+1);
                left=env=>rank===1?lhs(env)===rhs(env):rank===2?!lhs(env)||rhs(env):rank===3?lhs(env)||rhs(env):lhs(env)&&rhs(env);
            }
            return left;
        }
        const evaluate=parse(1,0);if(cursor!==tokens.length)throw Error('Thừa toán hạng hoặc dấu ngoặc.');
        return JSON.stringify(Array.from({length:2**variables.length},(_,index)=>{
            const inputs=variables.map((name,position)=>Boolean(index&(1<<(variables.length-1-position))));
            return [...inputs.map(Number),Number(evaluate(Object.fromEntries(variables.map((name,position)=>[name,inputs[position]]))))];
        }));
    }
    function probability(value){const result=q(value);if(result.n<0n||result.n>result.d)throw Error('Xác suất phải thuộc [0,1].');return result;}
    function conditional(joint,given){const numerator=probability(joint),denominator=probability(given);if(!denominator.n||numerator.sub(denominator).n>0n)throw Error('Xác suất điều kiện không hợp lệ.');return String(numerator.div(denominator));}
    function binomial(total,success,chance){
        const trials=bounded(total,64,'Số phép thử'),hits=bounded(success,trials,'Số thành công'),prob=probability(chance);
        return String(q(count(trials,hits)).mul(prob.pow(hits)).mul(one.sub(prob).pow(trials-hits)));
    }
    function moment(values,weights,variance=false){
        const samples=rationalList(values),probs=rationalList(weights).map(probability);
        if(!samples.length||samples.length!==probs.length||!probs.reduce((sum,value)=>sum.add(value),zero).eq(one))throw Error('Phân phối cần tổng xác suất bằng 1.');
        const mean=samples.reduce((sum,value,index)=>sum.add(value.mul(probs[index])),zero);
        return String(variance?samples.reduce((sum,value,index)=>sum.add(value.sub(mean).pow(2).mul(probs[index])),zero):mean);
    }
    function integerRoot(value){
        if(value<2n)return value;
        let root=1n<<BigInt(Math.ceil(value.toString(2).length/2));
        for(;;){
            const next=(root+value/root)/2n;
            if(next>=root)return root;
            root=next;
        }
    }
    function deviation(values,places,corrected=false){
        const digits=bounded(places,12,'Số chữ số thập phân');
        const samples=rationalList(values,256);
        if(samples.length<(corrected?2:1))throw Error(corrected?'Độ lệch chuẩn mẫu cần ít nhất hai giá trị.':'Tổng thể không được rỗng.');
        const mean=samples.reduce((sum,value)=>sum.add(value),zero).div(q(samples.length));
        const variance=samples.reduce((sum,value)=>sum.add(value.sub(mean).pow(2)),zero).div(q(samples.length-(corrected?1:0)));
        const scaled=variance.n*10n**BigInt(2*digits);
        const root=integerRoot(scaled/variance.d),midpoint=2n*root+1n;
        const rounded=root+(4n*scaled>=variance.d*midpoint*midpoint?1n:0n);
        const text=String(rounded).padStart(digits+1,'0');
        return digits?text.slice(0,-digits)+'.'+text.slice(-digits):text;
    }
    function sampleIntegers(size,low,high,rng){
        const length=bounded(size,256,'Cỡ mẫu'),lower=q(low),upper=q(high);
        if(!length)throw Error('Cỡ mẫu phải lớn hơn 0.');
        if(lower.d!==1n || upper.d!==1n || lower.n < -1000000n || upper.n > 1000000n || lower.n>upper.n)throw Error('Cận mẫu phải là hai số nguyên tăng dần trong khoảng −1000000 đến 1000000.');
        const start=Number(lower.n),width=Number(upper.n-lower.n)+1;
        return JSON.stringify(Array.from({length},()=>start+Math.floor(rng()*width)));
    }
    return {count,setOperation,congruent,recurrence,adjacency,graphEdges,truthTable,conditional,binomial,moment,deviation,sampleIntegers};
})();
