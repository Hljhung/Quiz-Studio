const QuizMultivariate = (() => {
    const axes = ['x','y','z'];
    function parse(source) {
        const text=String(source).trim().replace(/−/g,'-');
        if (!text || text.length>2048) throw Error('Đa thức phải dài từ 1 đến 2048 ký tự.');
        const result=[], factor=/(?:\d+(?:\/\d+|\.\d+)?|[xyz](?:\s*\^\s*\d+)?)/y;
        let cursor=0;
        function spaces(){while(cursor<text.length && /\s/.test(text[cursor]))cursor++;}
        while(cursor<text.length){
            const negative=text[cursor]==='-';
            if(negative || text[cursor]==='+')cursor++;
            else if(result.length)throw Error('Thiếu dấu giữa hai đơn thức.');
            let coefficient=negative ? QuizAlgebra.one.neg() : QuizAlgebra.one;
            const powers=[0,0,0];
            for(;;){
                spaces();factor.lastIndex=cursor;const token=factor.exec(text);
                if(!token)throw Error('Chỉ hỗ trợ tổng các đơn thức theo x, y, z.');
                const value=token[0],axis=axes.indexOf(value[0]);
                if(axis<0)coefficient=coefficient.mul(QuizAlgebra.q(value));
                else powers[axis]+=Number(value.split('^')[1] || 1);
                if(powers.reduce((sum,power)=>sum+power,0)>32)throw Error('Tổng bậc vượt 32.');
                cursor=factor.lastIndex;spaces();
                if(text[cursor]==='*'){cursor++;continue;}
                if(axes.includes(text[cursor]))continue;
                break;
            }
            result.push({coefficient,powers});
            if(result.length>128)throw Error('Tối đa 128 đơn thức.');
        }
        return result;
    }
    function differentiate(terms,axis){
        if(!axes.includes(axis))throw Error('Biến đạo hàm phải là x, y hoặc z.');
        const index=axes.indexOf(axis);
        return terms.filter(term=>term.powers[index]>0).map(({coefficient,powers})=>{
            const next=powers.slice();next[index]--;return {coefficient:coefficient.mul(QuizAlgebra.q(powers[index])),powers:next};
        });
    }
    function coordinates(source){
        if(typeof source==='string' && source.length<=1024)source=JSON.parse(source);
        if(!Array.isArray(source)||source.length<2||source.length>3)throw Error('Cần điểm [x,y] hoặc [x,y,z].');
        return source.map(value=>{if(!['number','string'].includes(typeof value))throw Error('Tọa độ phải là số hữu tỉ.');return QuizAlgebra.q(value);});
    }
    function dimension(terms,size){if(terms.some(term=>term.powers.slice(size).some(Boolean)))throw Error('Thiếu tọa độ z cho đa thức.');}
    function evaluate(terms,point){return terms.reduce((sum,{coefficient,powers})=>sum.add(point.reduce((product,value,index)=>product.mul(value.pow(powers[index])),coefficient)),QuizAlgebra.zero);}
    function derivatives(source,location){
        const point=coordinates(location),terms=parse(source);dimension(terms,point.length);
        return {point,first:axes.slice(0,point.length).map(axis=>differentiate(terms,axis))};
    }
    function gradient(source,location){const {point,first}=derivatives(source,location);return first.map(terms=>String(evaluate(terms,point)));}
    function hessian(source,location){const {point,first}=derivatives(source,location);return first.map(terms=>axes.slice(0,point.length).map(axis=>String(evaluate(differentiate(terms,axis),point))));}
    function jacobian(sources,location){
        if(typeof sources==='string' && sources.length<=8192)sources=JSON.parse(sources);
        if(!Array.isArray(sources)||!sources.length||sources.length>8||sources.some(item=>typeof item!=='string'))throw Error('Cần danh sách 1–8 đa thức.');
        return sources.map(source=>gradient(source,location));
    }
    function partial(source,axis,location){
        const point=coordinates(location),terms=parse(source);dimension(terms,point.length);
        if(!axes.slice(0,point.length).includes(axis))throw Error('Biến không thuộc không gian của điểm.');
        return String(evaluate(differentiate(terms,axis),point));
    }
    function classify(source,location){
        if(coordinates(location).length!==2)throw Error('Phân loại điểm dừng hỗ trợ hai biến.');
        if(gradient(source,location).some(value=>value!=='0'))return 'không phải điểm dừng';
        const matrix=QuizAlgebra.matrix(hessian(source,location)),determinant=QuizAlgebra.det(matrix);
        if(!determinant.n)return 'Hessian chưa đủ kết luận';
        if(determinant.n<0n)return 'điểm yên ngựa';
        return matrix[0][0].n>0n?'cực tiểu địa phương':'cực đại địa phương';
    }
    function integral(source,lower,upper){
        const low=coordinates(lower),high=coordinates(upper),terms=parse(source);
        if(low.length!==high.length)throw Error('Hai bộ cận phải cùng số chiều.');
        dimension(terms,low.length);
        return String(terms.reduce((total,{coefficient,powers})=>total.add(low.reduce((product,bound,index)=>{
            const exponent=powers[index]+1;
            return product.mul(high[index].pow(exponent).sub(bound.pow(exponent)).div(QuizAlgebra.q(exponent)));
        },coefficient)),QuizAlgebra.zero));
    }
    function triangleIntegral(source,first,second,third){
        const vertices=[first,second,third].map(coordinates);
        if(vertices.some(point=>point.length!==2))throw Error('Tam giác cần ba đỉnh trong mặt phẳng.');
        const edges=vertices.map((point,index)=>vertices[(index+1)%3].map((value,axis)=>value.sub(point[axis])));
        const orientation=edges[0][0].mul(edges[1][1]).sub(edges[0][1].mul(edges[1][0]));
        if(!orientation.n)throw Error('Ba đỉnh không tạo thành tam giác.');
        const terms=parse(source);dimension(terms,2);
        const {zero,one,q}=QuizAlgebra;
        function boundaryMoment(origin,delta,horizontal,vertical){
            let coefficients=[one];
            for(const [axis,count] of [[0,horizontal+1],[1,vertical]]){
                for(let factor=0;factor<count;factor++){
                    coefficients.push(zero);
                    for(let degree=coefficients.length-1;degree>=0;degree--){
                        coefficients[degree]=coefficients[degree].mul(origin[axis]).add(degree?coefficients[degree-1].mul(delta[axis]):zero);
                    }
                }
            }
            return coefficients.reduce((sum,value,degree)=>sum.add(value.div(q(degree+1))),zero).mul(delta[1]).div(q(horizontal+1));
        }
        const moments=new Map();let total=zero;
        for(const {powers,coefficient} of terms){
            const [horizontal,vertical]=powers,key=horizontal+','+vertical;
            if(!coefficient.n)continue;
            if(!moments.has(key))moments.set(key,vertices.reduce((sum,point,index)=>edges[index][1].n?sum.add(boundaryMoment(point,edges[index],horizontal,vertical)):sum,zero));
            total=total.add(coefficient.mul(moments.get(key)));
        }
        return String(orientation.n<0n?total.neg():total);
    }
    function generateCritical(kind,center,rng){
        const point=coordinates(center);
        if(point.length!==2 || !['min','max','saddle'].includes(kind))throw Error('Chọn min, max hoặc saddle và một tâm hai chiều.');
        const draw=()=>1+Math.floor(rng()*4);
        const curvature=QuizAlgebra.q((kind==='max'?-1:1)*draw());
        const shear=QuizAlgebra.q(draw());
        const cross=QuizAlgebra.q(2).mul(curvature).mul(shear);
        const other=curvature.mul(shear.pow(2)).add(QuizAlgebra.q((kind==='min'?1:-1)*draw()));
        const [horizontal,vertical]=point;
        const linearX=curvature.mul(horizontal).mul(QuizAlgebra.q(-2)).sub(cross.mul(vertical));
        const linearY=other.mul(vertical).mul(QuizAlgebra.q(-2)).sub(cross.mul(horizontal));
        return [curvature+'x^2',cross+'xy',other+'y^2',linearX+'x',linearY+'y',String(draw())].join('+').replace(/\+-/g,'-');
    }
    return {partial,gradient,hessian,jacobian,classify,integral,triangleIntegral,generateCritical};
})();
