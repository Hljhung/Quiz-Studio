/* Mỗi # biểu diễn một nhóm tham số có ngoặc nhọn. Bộ đọc giữ nguyên đoạn lạ. */
const FormulaModel = (() => {
    function localExtremum(label,comparison){
        return [label,'#\\in#,\\quad\\exists#>0:\\;\\forall#\\in#\\cap B\\left(#,#\\right),\\quad#\\left(#\\right)'+comparison+'#\\left(#\\right)',
            'Điểm xét|Miền xác định|Bán kính lân cận|Điểm so sánh|Hàm số','a|D|r|x|f',[0,1,2,3,1,0,2,4,3,4,0]];
    }
    const templates = {
        frac: ['Phân số', '\\frac##', 'Tử|Mẫu', 'a|b'],
        power: ['Lũy thừa', '#^#', 'Cơ số|Số mũ', 'x|2'],
        sub: ['Chỉ số dưới', '#_#', 'Cơ số|Chỉ số', 'a|i'],
        both: ['Hai chỉ số', '#_#^#', 'Cơ số|Dưới|Trên', 'x|i|2'],
        root: ['Căn', '\\sqrt#', 'Biểu thức', 'x'],
        nth: ['Căn bậc n', '\\sqrt[#]#', 'Bậc|Biểu thức', 'n|x'],
        sum: ['Tổng Sigma', '\\sum_#^##', 'Chỉ số đầu|Cận cuối|Số hạng', 'i=1|n|a_i'],
        prod: ['Tích Pi', '\\prod_#^##', 'Chỉ số đầu|Cận cuối|Thừa số', 'i=1|n|a_i'],
        limit: ['Giới hạn', '\\lim_{#\\to#}#', 'Biến|Tiến tới|Hàm', 'x|0^+|f(x)'],
        int: ['Tích phân xác định', '\\int_#^##\\,d#', 'Cận dưới|Cận trên|Hàm|Biến', '0|1|x|x'],
        primitive: ['Nguyên hàm', '\\int#\\,d#', 'Hàm|Biến', 'x|x'],
        double: ['Tích phân kép', '\\iint_##\\,d#\\,d#', 'Miền|Hàm|Biến thứ nhất|Biến thứ hai','D|f(x,y)|x|y'],
        triple: ['Tích phân ba', '\\iiint_##\\,d#', 'Miền|Hàm|Vi phân','V|f|V'],
        derivative: ['Đạo hàm cấp n','\\frac{d^##}{d#^#}', 'Cấp đạo hàm|Hàm|Biến','n|y|x',[0,1,2,0]],
        partial: ['Đạo hàm riêng hỗn hợp','\\frac{\\partial^##}{\\partial#\\partial#}', 'Cấp|Hàm|Biến thứ nhất|Biến thứ hai','2|f|x|y'],
        log: ['Logarit', '\\log_##','Cơ số|Đối số','a|x'],
        polynomial: ['Đa thức theo hệ số','#\\left(#\\right)=\\sum_{#=0}^{#}#_{#}#^{#}','Tên đa thức|Biến|Chỉ số|Bậc|Dãy hệ số','P|x|k|n|a',[0,1,2,3,4,2,1,2]],
        inequality: ['Bất phương trình','#\\;#\\;#','Vế trái|Dấu (<, ≤, >, ≥)|Vế phải','2x+1|≤|7'],
        vec: ['Vector','\\vec#','Tên','v'],
        binom: ['Tổ hợp','\\binom##','Số phần tử|Số chọn','n|k'],
        arrangements: ['Chỉnh hợp không lặp','A_{#}^{#}=\\frac{#!}{\\left(#-#\\right)!}','Số phần tử|Số chọn','n|k',[0,1,0,0,1]],
        permutations: ['Hoán vị không lặp','P_{#}=#!','Số phần tử','n',[0,0]],
        recurrence: ['Truy hồi tuyến tính cấp hai','#_{#}=##_{#-1}+# #_{#-2}','Dãy|Chỉ số|Hệ số đầu|Hệ số sau','a|n|p|q',[0,1,2,0,1,3,0,1]],
        relation: ['Quan hệ hai ngôi','#\\subseteq#\\times#','Quan hệ|Tập nguồn|Tập đích','R|A|B'],
        quantified: ['Lượng từ với điều kiện','\\forall#\\in#,\\quad#\\implies#','Biến|Tập hợp|Giả thiết|Kết luận','x|S|P(x)|Q(x)'],
        graph: ['Đồ thị: tập đỉnh và tập cạnh','#=\\left(#,#\\right)','Đồ thị|Tập đỉnh|Tập cạnh','G|V|E'],
        adjacencyEntry: ['Phần tử ma trận kề (đồ thị đơn)','#_{#,#}=\\begin{cases}1 & \\left(#,#\\right)\\in#\\\\0 & \\left(#,#\\right)\\notin#\\end{cases}','Ma trận|Chỉ số hàng|Chỉ số cột|Đỉnh hàng|Đỉnh cột|Tập cạnh có hướng','A|i|j|v_i|v_j|E',[0,1,2,3,4,5,3,4,5]],
        bar: ['Gạch ngang','\\overline#','Biểu thức','x'],
        hat: ['Dấu mũ','\\widehat#','Biểu thức','p'],
        dot: ['Đạo hàm thời gian','\\dot#','Đại lượng','x'],
        isotope: ['Đồng vị','{}_#^##','Số hiệu nguyên tử|Số khối|Nguyên tố','6|14|C'],
        reaction: ['Phản ứng hóa học','\\ce#','Phương trình','2H2 + O2 -> 2H2O'],
        unit: ['Đơn vị ghép','\\frac{\\mathrm#}{\\mathrm#}','Tử|Mẫu','kg\\cdot m|s^2'],
        row: ['Biến đổi hàng','\\xrightarrow#','Phép biến đổi','R_2\\gets R_2-2R_1'],
        columnSwap: ['Đổi chỗ hai cột','\\xrightarrow{C_#\\leftrightarrow C_#}','Cột thứ nhất|Cột thứ hai','1|2'],
        columnScale: ['Nhân cột với hệ số','\\xrightarrow{C_#\\gets #C_#}','Cột|Hệ số','2|3',[0,1,0]],
        columnAdd: ['Cộng bội của một cột vào cột khác','\\xrightarrow{C_#\\gets C_#+\\left(#\\right)C_#}','Cột đích|Hệ số|Cột nguồn','2|-2|1',[0,0,1,2]],
        kernel: ['Hạt nhân','\\ker#','Ánh xạ','T'],
        image: ['Ảnh của ánh xạ','\\operatorname{Im}#','Ánh xạ','T'],
        rank: ['Hạng','\\operatorname{rank}#','Ma trận','A'],
        span: ['Không gian sinh','\\operatorname{span}\\left(#\\right)','Các vector','v_1,v_2'],
        basisCriterion: ['Cơ sở: tiêu chuẩn hạng','\\operatorname{rank}\\left(#\\right)=#=\\dim#','Ma trận có các cột là tọa độ các vector|Số vector|Không gian đang xét','A|n|V'],
        independentColumns: ['Các vector độc lập tuyến tính','\\operatorname{rank}\\left(#\\right)=#','Ma trận có các cột là tọa độ các vector|Số vector','A|n'],
        dependentColumns: ['Các vector phụ thuộc tuyến tính','\\operatorname{rank}\\left(#\\right)<#','Ma trận có các cột là tọa độ các vector|Số vector','A|n'],
        mapMatrix: ['Ma trận biểu diễn ánh xạ tuyến tính','\\left[#\\left(#\\right)\\right]_{#}=\\left[#\\right]_{#\\leftarrow#}\\left[#\\right]_{#}','Ánh xạ|Vector đầu vào|Cơ sở đích|Cơ sở nguồn','T|v|C|B',[0,1,2,0,2,3,1,3]],
        dim: ['Số chiều','\\dim#','Không gian','V'],
        hom: ['Ánh xạ tuyến tính','\\operatorname{Hom}\\left(#,#\\right)','Nguồn|Đích','V|W'],
        compose: ['Hợp thành ánh xạ','\\left(#\\circ#\\right)\\left(#\\right)','Ánh xạ ngoài|Ánh xạ trong|Đối số','S|T|v'],
        innerProduct: ['Tích vô hướng','\\left\\langle#,#\\right\\rangle','Vector đầu|Vector sau','u|v'],
        eigenspace: ['Không gian riêng','E_{#}\\left(#\\right)=\\ker\\left(#-##\\right)','Trị riêng|Ma trận|Ma trận đơn vị','\\lambda|A|I',[0,1,1,0,2]],
        coordinates: ['Tọa độ theo cơ sở','\\left[#\\right]_{#}','Vector|Cơ sở','v|B'],
        transpose: ['Chuyển vị ma trận','#^{\\mathsf{T}}','Ma trận','A'],
        inverseIdentity: ['Ma trận nghịch đảo và đơn vị','#^{-1}#=#','Ma trận khả nghịch|Ma trận đơn vị','A|I',[0,0,1]],
        diagonalization: ['Chéo hóa ma trận','#=###^{-1}','Ma trận|Ma trận vector riêng|Ma trận chéo','A|P|D',[0,1,2,1]],
        gramStep: ['Gram–Schmidt: bước trực giao hóa','#=#-\\sum_{#=1}^{#-1}\\frac{\\left\\langle#,#\\right\\rangle}{\\left\\langle#,#\\right\\rangle}#','Vector trực giao mới|Vector đầu vào|Chỉ số tổng|Bước hiện tại|Vector trực giao trước','u_k|v_k|j|k|u_j',[0,1,2,3,1,4,4,4,4]],
        linearCombination: ['Tổ hợp tuyến tính','#=\\sum_{#=1}^{#}#_{#}#_{#}','Vector kết quả|Chỉ số|Số vector|Hệ số|Vector thành phần','w|i|n|a|v',[0,1,2,3,1,4,1]],
        det: ['Định thức','\\det\\left(#\\right)','Ma trận','A'],
        characteristic: ['Phương trình đặc trưng','\\det\\left(#-##\\right)=0','Ma trận|Trị riêng|Đơn vị','A|\\lambda|I'],
        taylor: ['Chuỗi Taylor','\\sum_{#=0}^{\\infty}\\frac{#^{(#)}(#)}{#!}(#-#)^#','Chỉ số|Hàm|Tâm khai triển|Biến','n|f|a|x',[0,1,0,2,0,3,2,0]],
        grad: ['Gradient','\\nabla#','Hàm','f'],
        continuity: ['Liên tục tại một điểm','\\lim_{#\\to#}#=#','Biến|Điểm|Biểu thức|Giá trị tại điểm','x|a|f(x)|f(a)'],
        equivalent: ['Tương đương tiệm cận','#\\sim#\\quad(#\\to#)','Vế trái|Vế phải|Biến|Tiến tới','\\sin x|x|x|0'],
        differential: ['Vi phân bậc nhất','d#=#\\,d#','Hàm|Đạo hàm|Biến','y|f\'(x)|x'],
        improper: ['Tích phân suy rộng tại vô cực','\\int_#^{\\infty}#\\,d#=\\lim_{#\\to\\infty}\\int_#^##\\,d#','Cận dưới|Hàm|Biến|Biến giới hạn|Cận dưới bên phải|Cận trên hữu hạn|Hàm bên phải|Biến tích phân','1|1/x^2|x|R|1|R|1/x^2|x'],
        substitution: ['Đổi biến tích phân kép','\\iint_##\\,d#\\,d#=\\iint_##\\left|#\\right|\\,d#\\,d#','Miền gốc|Hàm|Biến đầu|Biến sau|Miền mới|Hàm sau đổi biến|Định thức Jacobi|Biến mới đầu|Biến mới sau','D|f(x,y)|x|y|U|f(x(u,v),y(u,v))|J(u,v)|u|v'],
        jacobian: ['Ma trận Jacobi','J_{#}(#)=\\left(\\frac{\\partial #}{\\partial #}\\right)_{#}','Ánh xạ|Điểm|Thành phần|Biến|Chỉ số','F|x|F_i|x_j|ij'],
        hessian: ['Ma trận Hessian','H_{#}(#)=\\left(\\frac{\\partial^2 #}{\\partial #\\partial #}\\right)_{#}','Hàm|Điểm|Hàm trong đạo hàm|Biến đầu|Biến sau|Chỉ số','f|x|f|x_i|x_j|ij'],
        basisChange: ['Đổi cơ sở','[#]_{#}=#^{-1}# [#]_{#}','Vector|Cơ sở đích|Ma trận cơ sở đích|Ma trận cơ sở nguồn|Vector|Cơ sở nguồn','v|C|C|B|v|B'],
        lagrange: ['Nhân tử Lagrange','\\nabla #=#\\nabla #','Hàm mục tiêu|Nhân tử|Ràng buộc','f|\\lambda|g'],
        localMinimum: localExtremum('Cực tiểu địa phương trên miền','\\ge'),
        localMaximum: localExtremum('Cực đại địa phương trên miền','\\le'),
        eigenvector: ['Vector riêng','##=# #','Ma trận|Vector|Trị riêng|Vector','A|v|\\lambda|v'],
        covariance: ['Hiệp phương sai','\\operatorname{Cov}\\left(#,#\\right)','Biến thứ nhất|Biến thứ hai','X|Y'],
        confidenceInterval: ['Khoảng tin cậy','\\operatorname{CI}_{#}\\left(#\\right)=\\left[#,\\,#\\right]','Mức tin cậy|Tham số|Cận dưới|Cận trên','1-\\alpha|\\theta|L|U'],
        ode: ['Phương trình vi phân',"#''+#\\,#'+#\\,#=#",'Hàm|Hệ số đạo hàm|Hàm|Hệ số|Hàm|Vế phải','y|p(x)|y|q(x)|y|g(x)'],
        modular: ['Đồng dư','#\\equiv#\\pmod#','Vế trái|Vế phải|Môđun','a|b|m'],
        polar: ['Số phức lượng giác','#(\\cos#+i\\sin#)','Môđun|Góc cos|Góc sin','r|\\theta|\\theta'],
        cartesian: ['Số phức đại số','#=#+#i','Số phức|Phần thực|Hệ số phần ảo','z|a|b'],
        modulus: ['Môđun số phức','\\left\\lvert#\\right\\rvert','Số phức','z'],
        conjugate: ['Liên hợp số phức','\\overline#=#-#i','Số phức|Phần thực|Hệ số phần ảo','z|a|b'],
        argument: ['Argument của số phức','\\arg\\left(#\\right)','Số phức khác 0','z'],
        exponential: ['Số phức dạng mũ','#\\,e^{i#}','Môđun|Góc','r|\\theta'],
        moivre: ['Công thức Moivre','\\left(\\cos#+i\\sin#\\right)^#=\\cos\\left(##\\right)+i\\sin\\left(##\\right)','Góc|Số mũ nguyên','\\theta|n',[0,0,1,1,0,1,0]],
        conditional: ['Xác suất có điều kiện','P\\left(#\\mid#\\right)','Biến cố|Điều kiện','A|B']
    };
    const brackets = {pmatrix:['(',')'], bmatrix:['[',']'], vmatrix:['|','|'], Vmatrix:['\\Vert','\\Vert'], matrix:['.','.']};
    const raw = value => ({value});
    const patterns=Object.entries(templates).map(([key,item])=>({key,parts:item[1].split('#')}))
        .sort((a,b)=>b.parts.join('').length-a.parts.join('').length || b.parts.length-a.parts.length);
    const patternStarts = new Set(patterns.map(pattern=>pattern.parts[0][0] || '{'));
    function form(key) {
        if (!Object.hasOwn(templates,key)) throw Error('Mẫu không tồn tại.');
        return {key, args:templates[key][3].split('|').map(raw)};
    }
    function matrix(rows=2, cols=2, env='pmatrix') {
        if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows<1 || cols<1 || rows>16 || cols>16) throw Error('Ma trận hỗ trợ từ 1 đến 16 hàng và cột.');
        return {env, bar:0, cells:Array.from({length:rows},()=>Array.from({length:cols},()=>raw('')))};
    }
    function source(node) {
        if (Object.hasOwn(node,'value')) return node.value;
        if (node.cells) {
            const body = node.cells.map(row=>row.map(source).join('&')).join('\\\\');
            if (!node.bar) return '\\begin{'+node.env+'}'+body+'\\end{'+node.env+'}';
            const [l,r] = brackets[node.env];
            const cols = node.cells[0].length;
            const spec = 'c'.repeat(node.bar)+'|'+'c'.repeat(cols-node.bar);
            return '\\left'+l+'\\begin{array}{'+spec+'}'+body+'\\end{array}\\right'+r;
        }
        if (node.sequence) return node.sequence.map(source).join('');
        let i=0;
        const template=templates[node.key],order=template[4];
        return template[1].replace(/#/g,()=>{const index=i++;return '{'+source(node.args[order ? order[index] : index])+'}';});
    }
    function groupAt(s,pos) {
        if (s[pos]!=='{') return null;
        let depth=1;
        for (let i=pos+1;i<s.length;i++) {
            if (s[i]==='\\') { i++; continue; }
            if (s[i]==='{') depth++;
            if (s[i]==='}' && --depth===0) return {value:s.slice(pos+1,i),end:i+1};
        }
        return null;
    }
    function splitTable(body) {
        const rows=[[]];
        let depth=0, env=0, start=0;
        for (let i=0;i<body.length;i++) {
            if (body.startsWith('\\begin{',i)) env++;
            if (body.startsWith('\\end{',i)) env--;
            if (!env && !depth && (body[i]==='&'||body.startsWith('\\\\',i))) {
                rows.at(-1).push(body.slice(start,i));
                if (body[i]==='\\') { rows.push([]); i++; }
                start=i+1;
            } else if (body[i]==='\\') i++;
            else if (body[i]==='{') depth++;
            else if (body[i]==='}') depth--;
        }
        rows.at(-1).push(body.slice(start));
        return rows;
    }
    function tableAt(text, start, depth) {
        const head=/\\begin\{(pmatrix|bmatrix|vmatrix|Vmatrix|matrix|cases|aligned)\}|\\left(\\Vert|[([|.])\\begin\{array\}\{(c+)\|(c+)\}/y;
        head.lastIndex=start;
        const match=head.exec(text);
        if (!match) return null;
        const env=match[1] || Object.keys(brackets).find(key=>brackets[key][0]===match[2]);
        const bar=match[3]?.length || 0, stack=[match[1] || 'array'];
        const tokens=/\\(?:(begin|end)\{([\w*]+)\}|[\s\S])/g;
        tokens.lastIndex=head.lastIndex;
        let token;
        while ((token=tokens.exec(text))) {
            if (!token[1]) continue;
            if (token[1]==='begin') {stack.push(token[2]);continue;}
            if (stack.pop()!==token[2]) return null;
            if (stack.length) continue;
            const closing=bar?'\\right'+brackets[env][1]:'';
            if (!text.startsWith(closing,tokens.lastIndex)) return null;
            const rows=splitTable(text.slice(head.lastIndex,token.index));
            if (rows.length>16 || rows[0].length>16 || rows.some(row=>row.length!==rows[0].length)
                || (bar && rows[0].length!==bar+match[4].length)) return null;
            return {end:tokens.lastIndex+closing.length,node:{env,bar,cells:rows.map(row=>row.map(cell=>parse(cell,depth+1)))}};
        }
        return null;
    }
    function parse(text, depth=0) {
        if (depth>24 || text.length>4096) return raw(text);
        const sequence=[];
        let last=0;
        for (let i=0;i<text.length;i++) {
            if (text.startsWith('\\\\',i)) {i++;continue;}
            if (text.startsWith('\\begin{',i) || text.startsWith('\\left',i)) {
                const table=tableAt(text,i,depth);
                if (table) {
                    if(last<i) sequence.push(raw(text.slice(last,i)));
                    sequence.push(table.node);last=table.end;i=last-1;continue;
                }
            }
            if (!patternStarts.has(text[i])) continue;
            for (const {key,parts} of patterns) {
                if (!text.startsWith(parts[0],i)) continue;
                let pos=i+parts[0].length;
                const args=[];
                for (const literal of parts.slice(1)) {
                    const g=groupAt(text,pos);
                    if (!g || !text.startsWith(literal,g.end)) break;
                    args.push(g.value);
                    pos=g.end+literal.length;
                }
                if (args.length!==parts.length-1) continue;
                const order=templates[key][4],fields=[];
                if(order && !order.every((slot,index)=>{
                    if(fields[slot]!==undefined)return fields[slot]===args[index];
                    fields[slot]=args[index];return true;
                }))continue;
                if(last<i) sequence.push(raw(text.slice(last,i)));
                sequence.push({key,args:(order?fields:args).map(s=>parse(s,depth+1))});
                last=pos;i=pos-1;break;
            }
        }
        if (!sequence.length) return raw(text);
        if (last<text.length) sequence.push(raw(text.slice(last)));
        return sequence.length===1 ? sequence[0] : {sequence};
    }
    return { templates, brackets, form, matrix, source, parse, raw, splitTable };
})();

