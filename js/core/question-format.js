const QuizQuestionFormat = (() => {
    function parse(text) {
        try { return JSON.parse(text); }
        catch { return undefined; }
    }

    const retry = 'Không xác định được khối JSON an toàn. Hãy dán lại một khối JSON riêng.';
    const incomplete = 'Nội dung JSON có thể chưa được tạo hoàn chỉnh. Hãy yêu cầu AI chia bộ câu hỏi thành nhiều phần JSON độc lập rồi nhập lần lượt.';

    function startsContainer(text) {
        return text.startsWith('{') || text.startsWith('[');
    }

    function detect(raw) {
        const text = raw.trim();
        if (parse(text) !== undefined) return {text};
        const choices = [];
        const fences = /^[ \t]*(`{3,}|~{3,})([^\r\n]*)$/gm;
        let opening = null;
        for (const match of text.matchAll(fences)) {
            const [,marker,info] = match;
            if (!opening) {
                opening = {marker, label:info.trim().toLowerCase(), start:match.index, body:match.index + match[0].length};
                continue;
            }
            if (marker[0] !== opening.marker[0] || marker.length < opening.marker.length) continue;
            if (info.trim()) return {error:retry};
            const content = text.slice(opening.body,match.index).trim();
            const json = opening.label === 'json';
            const valid = parse(content) !== undefined;
            const unnamed = !opening.label && startsContainer(content);
            if (unnamed && !valid) {
                const report = inspect(content);
                if (!report.issues.length) return {error:report.error || retry};
            }
            if (json || unnamed) {
                if (!opening.start && match.index + match[0].length === text.length) return {text:content, wrapped:true};
                choices.push({text:content, invalid:!valid});
            }
            opening = null;
        }
        if (opening) return {error:incomplete+' '+retry};
        if (choices.length) return {choices};
        return startsContainer(text) ? {text} : {error:retry};
    }

    const commands = new Set('frac dfrac tfrac sqrt beta begin end right left times text neq ne alpha gamma delta pi theta phi sin cos tan cdot le ge leq geq pm div sum int infty log ln vec overline bar binom boxed big bigg boldsymbol nabla nu rho tau tanh to triangle forall in notin'.split(' '));
    function escapeKind(text, offset, path) {
        const escape = text.slice(offset,offset+2);
        if (escape === '\\u' && /^[\da-fA-F]{4}$/.test(text.slice(offset+2,offset+6))) return;
        const decoded = parse('"'+escape+'"');
        if (decoded !== undefined && decoded.charCodeAt(0) >= 32) return;
        const word = /^[a-zA-Z]+/.exec(text.slice(offset+1))?.[0] || '';
        if (path && (commands.has(word) || decoded === undefined)) return 'review';
        if (commands.has(word)) {
            if (['text','begin','frac','tfrac','binom'].includes(word) && !/^\s*\{/.test(text.slice(offset+1+word.length))) return 'review';
            return 'math';
        }
        if (decoded === undefined) return 'slash';
    }

    function inspect(text) {
        const issues = [];
        const stack = [];
        let quoted = false, line = 1, start = 0, path = false, previous = '';
        for (let offset = 0; offset < text.length; offset++) {
            const char = text[offset];
            if (char === '\n') { line++; start = offset + 1; }
            if (char === '"') {
                quoted = !quoted;
                if (!quoted) previous = '"';
                if (quoted) path = /^[a-z]:\\/i.test(text.slice(offset+1,offset+4));
                continue;
            }
            const column = offset-start+1;
            if (quoted) {
                if (char !== '\\') continue;
                const kind = escapeKind(text,offset,path);
                if (kind) issues.push({offset,line,column,kind});
                if (text[offset+1] !== '\n') offset++;
            } else if (char === '[' || char === '{') {
                stack.push(char === '[' ? ']' : '}');
            } else if (char === ']' || char === '}') {
                if (stack.pop() !== char) return {text,issues:[],error:'Lỗi cú pháp JSON. '+retry};
            } else if (char === ',' && stack.length) {
                const next = /^[ \t\n\r]*([}\]])/.exec(text.slice(offset+1));
                if (next?.[1] === stack.at(-1) && !'[{,:'.includes(previous)) issues.push({offset,line,column,kind:'comma'});
            }
            if (!quoted && !/\s/.test(char)) previous = char;
        }
        if (quoted || stack.length) {
            return {text,issues:[],error:'Lỗi cú pháp JSON cuối dòng '+line+', cột '+(text.length-start+1)+'. '+incomplete};
        }
        const report = {text,issues};
        if (issues.length && parse(apply(text,report,issues)) === undefined) {
            return {text,issues:[],error:'Lỗi cú pháp JSON. '+retry};
        }
        return report;
    }

    function apply(current, report, selected) {
        if (report.text !== current) throw Error('Nội dung đã đổi. Hãy kiểm tra lại.');
        const changes = new Set(selected);
        const parts = [];
        let start = 0;
        for (const issue of report.issues) {
            if (!changes.has(issue) || issue.kind === 'review') continue;
            parts.push(current.slice(start,issue.offset),issue.kind === 'comma' ? '' : '\\\\');
            start = issue.offset + 1;
        }
        return parts.join('') + current.slice(start);
    }

    return {detect,inspect,apply};
})();

if (typeof module !== 'undefined') module.exports = QuizQuestionFormat;
