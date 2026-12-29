/* Số hữu tỉ và khử Gauss chính xác. Chỉ chuyển sang chuỗi ở ranh giới lưu trữ. */
const QuizAlgebra = (() => {
    class Rational {
        constructor(a,b=1n) {
            if (!b) throw Error('Mẫu số bằng 0.');
            if (a.toString(2).length>4096 || b.toString(2).length>4096) throw Error('Phân số vượt giới hạn tính toán.');
            let x=a<0n?-a:a, y=b<0n?-b:b;
            while (y) [x,y]=[y,x%y];
            const g=b<0n?-x:x;
            this.n=a/g;this.d=b/g;
        }
        static from(value) {
            if (value instanceof Rational) return value;
            const text=String(value).trim().replace(/−/g,'-');
            if(text.length>256) throw Error('Số quá dài.');
            const frac=/^([+-]?\d+)\/([+-]?\d+)$/.exec(text);
            if(frac) return new Rational(BigInt(frac[1]),BigInt(frac[2]));
            const m=/^([+-]?)(\d*)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(text);
            if(!m || (!m[2] && !m[3]) || Math.abs(Number(m[4]||0))>100) throw Error('Cần số hoặc phân số hợp lệ.');
            const digits=m[3]||'', scale=digits.length-Number(m[4]||0);
            const n=BigInt(m[1]+(m[2]+digits));
            return scale>=0 ? new Rational(n,10n**BigInt(scale)) : new Rational(n*10n**BigInt(-scale));
        }
        add(q){return new Rational(this.n*q.d+q.n*this.d,this.d*q.d);}
        sub(q){return new Rational(this.n*q.d-q.n*this.d,this.d*q.d);}
        mul(q){return new Rational(this.n*q.n,this.d*q.d);}
        div(q){return new Rational(this.n*q.d,this.d*q.n);}
        neg(){return new Rational(-this.n,this.d);}
        eq(q){return this.n===q.n && this.d===q.d;}
        approx(){return Number(this.n)/Number(this.d);}
        pow(n){
            if(!Number.isInteger(n)||Math.abs(n)>64) throw Error('Số mũ nguyên hỗ trợ từ −64 tới 64.');
            if(n<0) return new Rational(this.d,this.n).pow(-n);
            if ((this.n.toString(2).length+this.d.toString(2).length)*n>4096) throw Error('Lũy thừa quá lớn.');
            return new Rational(this.n**BigInt(n),this.d**BigInt(n));
        }
        toString(){return this.d===1n?String(this.n):this.n+'/'+this.d;}
    }
    const q=Rational.from, zero=q(0), one=q(1);
    const grid=(m,n,fn)=>Array.from({length:m},(_,i)=>Array.from({length:n},(_,j)=>fn(i,j)));
    const identity=n=>grid(n,n,(i,j)=>i===j?one:zero);
    function readExactJson(source){
        const tokens=/"(?:[^"\\\u0000-\u001f]|\\.)*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?(?=\s*[,\]}])/g;
        return JSON.parse(source.replace(tokens,token=>token.startsWith('"')?token:JSON.stringify(token)));
    }
    function matrix(value) {
        if(typeof value==='string') {
            const s=value.trim().replace(/^\\\(([\s\S]*)\\\)$/,'$1');
            if(s.length>8192) throw Error('Ma trận quá dài.');
            const m=/^\\begin\{(pmatrix|bmatrix|matrix|vmatrix)\}([\s\S]*)\\end\{\1\}$/.exec(s);
            if(m) value=m[2].split('\\\\').map(row=>row.split('&'));
            else if(s.startsWith('[') && s.endsWith(']')) {
                try {value=readExactJson(s);} catch {
                    if (!/^\[\s*\[[\d+\-./,\s\][eE]+\]\s*\]$/.test(s)) throw Error('Cú pháp ma trận không hợp lệ.');
                    value=s.slice(1,-1).trim().slice(1,-1).split(/\]\s*,\s*\[/).map(row=>row.split(','));
                }
            } else value=s.split(';').map(row=>row.trim().split(/\s*,\s*|\s+/));
        }
        if(!Array.isArray(value)||!value.length||value.length>16||!Array.isArray(value[0])||!value[0].length||value[0].length>16||
            !value.every(row=>Array.isArray(row)&&row.length===value[0].length)) throw Error('Cần ma trận chữ nhật 1–16 hàng và cột.');
        return value.map(row=>row.map(cell=>{
            if(!(cell instanceof Rational) && typeof cell!=='number' && typeof cell!=='string')throw Error('Ô ma trận phải là số hoặc phân số.');
            return q(cell);
        }));
    }
    const tr=A=>grid(A[0].length,A.length,(i,j)=>A[j][i]);
    const dot=(a,b)=>a.reduce((sum,v,i)=>sum.add(v.mul(b[i])),zero);
    function entry(values,row,column){
        const rowIndex=q(row),columnIndex=q(column);
        if(rowIndex.d!==1n || columnIndex.d!==1n || rowIndex.n<1n || columnIndex.n<1n || rowIndex.n>BigInt(values.length) || columnIndex.n>BigInt(values[0].length))throw Error('Hàng và cột phải là số nguyên trong kích thước ma trận, bắt đầu từ 1.');
        return values[Number(rowIndex.n)-1][Number(columnIndex.n)-1];
    }
    function mul(A,B) {
        if(A[0].length!==B.length) throw Error('Kích thước ma trận không tương thích.');
        const cols=tr(B);return grid(A.length,cols.length,(i,j)=>dot(A[i],cols[j]));
    }
    function add(A,B) {
        if(A.length!==B.length||A[0].length!==B[0].length) throw Error('Hai ma trận phải cùng kích thước.');
        return grid(A.length,A[0].length,(i,j)=>A[i][j].add(B[i][j]));
    }
    function square(A){if(A.length!==A[0].length) throw Error('Cần ma trận vuông.');}
    function reduce(A,limit=A[0].length) {
        const rows=A.map(r=>r.slice()), pivots=[];
        let product=one;
        for(let j=0;j<limit && pivots.length<rows.length;j++){
            const k=pivots.length;
            const i=rows.findIndex((row,i)=>i>=k && row[j].n!==0n);
            if(i<0) continue;
            if(i!==k){[rows[i],rows[k]]=[rows[k],rows[i]];product=product.neg();}
            const p=rows[k][j]; product=product.mul(p);rows[k]=rows[k].map(x=>x.div(p));
            rows.forEach((row,i)=>{
                if(i===k||!row[j].n)return;
                const v=row[j];rows[i]=row.map((x,c)=>x.sub(v.mul(rows[k][c])));
            });pivots.push(j);
        }
        return {rows,pivots,product};
    }
    function det(A){square(A);const r=reduce(A);return r.pivots.length===A.length?r.product:zero;}
    function inverse(A) {
        square(A);const I=identity(A.length);
        const r=reduce(A.map((row,i)=>row.concat(I[i])),A.length);
        if(r.pivots.length!==A.length) throw Error('Ma trận suy biến.');
        return r.rows.map(row=>row.slice(A.length));
    }
    function kernel(A) {
        const r=reduce(A), result=[];
        for(let j=0;j<A[0].length;j++) if(!r.pivots.includes(j)){
            const v=Array(A[0].length).fill(zero);v[j]=one;
            r.pivots.forEach((p,i)=>{v[p]=r.rows[i][j].neg();});result.push(v);
        }
        return result;
    }
    function image(A){const cols=tr(A);return reduce(A).pivots.map(j=>cols[j]);}
    function solve(A,B){
        if(B.length!==A.length||B[0].length!==1) throw Error('Vế phải phải là một cột tương thích.');
        const n=A[0].length, r=reduce(A.map((row,i)=>row.concat(B[i])),n);
        if(r.rows.some(row=>row.slice(0,n).every(x=>!x.n)&&row[n].n)) return {kind:'none'};
        const point=Array(n).fill(zero);
        r.pivots.forEach((p,i)=>{point[p]=r.rows[i][n];});
        return {kind:r.pivots.length===n?'unique':'infinite',point,basis:kernel(A)};
    }
    function sameBasis(A,B){
        if(!A.length || !B.length)return !A.length && !B.length;
        if(A[0].length!==B[0].length || A.length!==B.length)return false;
        const a=reduce(A),b=reduce(B);
        return a.pivots.length===A.length && b.pivots.length===B.length && a.rows.every((r,i)=>r.every((x,j)=>x.eq(b.rows[i][j])));
    }
    function gram(A){
        const B=[];
        for(const row of A){
            let v=row.slice();
            for(const w of B){const coeff=dot(row,w).div(dot(w,w));v=v.map((x,i)=>x.sub(w[i].mul(coeff)));}
            if(v.every(x=>!x.n)) throw Error('Các vector phụ thuộc tuyến tính.');
            B.push(v);
        }return B;
    }
    function eigenspace(A,l){
        square(A);return kernel(grid(A.length,A.length,(i,j)=>i===j?A[i][j].sub(l):A[i][j]));
    }
    function diagonalize(A){
        square(A);if(A.length>6) throw Error('Chéo hóa hỗ trợ cấp 1–6.');
        const columns=[],values=[];
        const candidates=new Set(A.map((r,i)=>String(r[i])));
        for(let i=-16;i<=16;i++) candidates.add(String(i));
        for(const text of candidates){
            const l=q(text);
            for(const v of eigenspace(A,l)){columns.push(v);values.push(l);}
            if(columns.length===A.length) break;
        }
        if(columns.length!==A.length) throw Error('Không tìm được đủ vector riêng trong miền trị riêng khảo sát.');
        return {P:tr(columns),D:grid(A.length,A.length,(i,j)=>i===j?values[i]:zero)};
    }
    function generate(m,n,rank,rng,firstPivot=one) {
        if(![m,n,rank].every(Number.isInteger)||m<1||n<1||m>12||n>12||rank<0||rank>Math.min(m,n)) throw Error('Kích thước hoặc hạng yêu cầu không hợp lệ.');
        const A=grid(m,n,(i,j)=>i===j&&i<rank?one:zero);
        if(rank)A[0][0]=firstPivot;
        function mix(rows) {
            if(rows.length<2)return;
            for(let t=0;t<rows.length*2;t++){
                const i=Math.floor(rng()*rows.length),j=(i+1+Math.floor(rng()*(rows.length-1)))%rows.length;
                const c=q(rng()<0.5?-1:1);
                rows[i]=rows[i].map((v,k)=>v.add(c.mul(rows[j][k])));
            }
        }
        mix(A);const B=tr(A);mix(B);return tr(B);
    }
    function withDeterminant(size,target,rng){
        const pivot=q(target);
        if(!pivot.n || pivot.d!==1n || pivot.n < -1000n || pivot.n > 1000n)throw Error('Định thức cần là số nguyên khác 0 trong khoảng −1000 đến 1000.');
        return generate(size,size,size,rng,pivot);
    }
    function generateRightHandSide(coefficients,kind,rng){
        if(!['unique','infinite','none'].includes(kind))throw Error('Loại nghiệm phải là unique, infinite hoặc none.');
        const rank=reduce(coefficients).pivots.length, columns=coefficients[0].length;
        if(kind==='unique' && rank!==columns)throw Error('Muốn nghiệm duy nhất, hạng phải bằng số ẩn.');
        if(kind==='infinite' && rank===columns)throw Error('Muốn vô số nghiệm, hạng phải nhỏ hơn số ẩn.');
        if(kind==='none' && rank===coefficients.length)throw Error('Muốn vô nghiệm, hạng phải nhỏ hơn số phương trình.');
        const witness=grid(columns,1,()=>q(Math.floor(rng()*11)-5));
        const rhs=mul(coefficients,witness);
        if(kind==='none'){
            const relation=kernel(tr(coefficients))[0];
            const index=relation.findIndex(value=>value.n!==0n);
            rhs[index][0]=rhs[index][0].add(one);
        }
        return rhs;
    }
    function solutionText(coefficients,rightHandSide){
        const answer=solve(coefficients,rightHandSide);
        if(answer.kind==='none')return '∅';
        return JSON.stringify({point:answer.point.map(String),basis:answer.basis.map(row=>row.map(String))});
    }
    function fromEigenvalues(values,rng){
        if(typeof values==='string' && values.length<=1024)values=JSON.parse(values);
        if(!Array.isArray(values)||!values.length||values.length>6)throw Error('Cần danh sách 1–6 trị riêng nguyên từ −16 đến 16.');
        const spectrum=values.map(value=>{
            if(!['string','number'].includes(typeof value))throw Error('Trị riêng phải là số.');
            const entry=q(value);if(entry.d!==1n || entry.n< -16n || entry.n>16n)throw Error('Trị riêng sinh đề phải nguyên từ −16 đến 16.');return entry;
        });
        const change=generate(values.length,values.length,values.length,rng);
        const diagonal=grid(values.length,values.length,(row,col)=>row===col?spectrum[row]:zero);
        return mul(mul(change,diagonal),inverse(change));
    }
    function changeBasis(source,target,coordinates){
        square(source);square(target);
        if(!det(source).n)throw Error('Cơ sở nguồn phụ thuộc tuyến tính.');
        return mul(inverse(target),mul(source,coordinates));
    }
    function matrixText(rows){return JSON.stringify(rows.map(row=>row.map(String)));}
    function parseAffine(source){
        if(source==='∅')return null;
        if(typeof source!=='string'||source.length>4096)throw Error('Tập nghiệm quá dài.');
        const data=readExactJson(source);
        if(!data||typeof data!=='object'||!Array.isArray(data.point)||!data.point.length||data.point.length>16||!Array.isArray(data.basis)||data.basis.length>16)throw Error('Cần điểm gốc và danh sách vector hướng.');
        function vector(row){
            if(!Array.isArray(row)||row.length!==data.point.length||row.some(entry=>!['string','number'].includes(typeof entry)))throw Error('Vector không đúng kích thước.');
            return row.map(q);
        }
        return {point:vector(data.point),basis:data.basis.map(vector)};
    }
    function sameAffine(first,second){
        const left=parseAffine(first),right=parseAffine(second);
        if(!left||!right)return left===right;
        if(left.point.length!==right.point.length)return false;
        const rank=rows=>rows.length?reduce(rows).pivots.length:0;
        const dimension=rank(left.basis);
        if(rank(right.basis)!==dimension)return false;
        const offset=left.point.map((coordinate,index)=>coordinate.sub(right.point[index]));
        return rank([...left.basis,...right.basis,offset])===dimension;
    }
    return {Rational,q,zero,one,readExactJson,matrix,grid,identity,tr,add,mul,entry,det,inverse,reduce,kernel,image,solve,solutionText,sameAffine,sameBasis,gram,eigenspace,diagonalize,generate,withDeterminant,generateRightHandSide,fromEigenvalues,changeBasis,matrixText};
})();

