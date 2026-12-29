/* Chỉ tải bộ kết xuất khi gặp công thức đầu tiên. Mỗi công thức giữ nguồn riêng. */
const ScientificText = (() => {
    const base = new URL('../../vendor/mathjax-4.0.0/', document.currentScript.src).href;
    const owned = '.scientific-formula';
    const skip = 'input,textarea,select,script,style,code,pre,math-field,.symbol-panel,mjx-container,' + owned;
    let loading;
    let queue = Promise.resolve();
    const jobs = new WeakMap();
    const layouts = new WeakMap();
    function trackWidth(marker) {
        const math=marker.querySelector('mjx-math');
        if (!math) return;
        const measure=()=>{
            if (!marker.isConnected) {observer.disconnect();layouts.delete(marker);return;}
            marker.toggleAttribute('data-wide',math.getBoundingClientRect().width>marker.getBoundingClientRect().width+1);
        };
        const observer=new ResizeObserver(measure);
        observer.observe(marker);observer.observe(math);layouts.set(marker,observer);measure();
    }
    function tokenize(source) {
        const pieces = [];
        let start = 0;
        for (let i = 0; i < source.length - 1; i++) {
            if (source[i] !== '\\') continue;
            const open = source[++i];
            if (open !== '(' && open !== '[') continue;
            let end = i + 1;
            const close = open === '(' ? ')' : ']';
            while (end < source.length - 1) {
                if (source[end++] !== '\\') continue;
                if (source[end] === close) break;
                end++;
            }
            if (source[end] !== close || source[end - 1] !== '\\') break;
            if (i - 1 > start) pieces.push({ type: 'text', value: source.slice(start, i - 1) });
            pieces.push({ type: 'math', value: source.slice(i - 1, end + 1) });
            start = end + 1;
            i = end;
        }
        if (start < source.length) pieces.push({ type: 'text', value: source.slice(start) });
        return pieces;
    }
    const commands = new Set(('frac dfrac tfrac sqrt left right middle begin end ce text mathrm mathbf mathbb mathcal mathit operatorname '
        + 'overline bar hat widehat tilde dot ddot vec overrightarrow binom dbinom sum prod int iint iiint oint lim limsup liminf infty partial nabla '
        + 'sin cos tan cot sinh cosh tanh arcsin arccos arctan exp log ln det dim ker arg min max sup inf gcd '
        + 'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega '
        + 'Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega cdot cdots ldots ddots vdots times div pm mp le leq ge geq neq ne approx equiv cong sim propto '
        + 'to gets mapsto xrightarrow xleftarrow rightarrow leftarrow leftrightarrow Rightarrow Leftarrow Leftrightarrow implies iff '
        + 'in notin subset subseteq supset supseteq cup cap emptyset setminus forall exists neg land lor perp parallel '
        + 'langle rangle lvert rvert vert Vert lVert rVert lfloor rfloor lceil rceil quad qquad hbar circ ell prime ast Re Im '
        + 'll gg uparrow downarrow updownarrow nearrow searrow rightleftharpoons longleftrightarrow nexists oplus otimes '
        + 'vdash models therefore because top bot ni subsetneq supsetneq angle measuredangle triangle square odot omicron '
        + 'mid pmod longrightarrow longleftarrow mathsf textstyle displaystyle limits nolimits').split(/\s+/));
    const environments = new Set('matrix pmatrix bmatrix Bmatrix vmatrix Vmatrix array cases aligned gathered smallmatrix'.split(' '));
    function supported(source) {
        if (source.length > 4096 || source.includes('^^')) return false;
        let depth = 0, cells = 0, escaped = false;
        for (const c of source) {
            if (escaped) { escaped = false; continue; }
            if (c === '\\') { escaped = true; continue; }
            if (c === '%') return false;
            if (c === '{' && ++depth > 40) return false;
            if (c === '}' && --depth < 0) return false;
            if (c === '&' && ++cells > 256) return false;
        }
        if (depth) return false;
        for (const token of source.matchAll(/\\(?:([A-Za-z]+)|[\s\S])/g)) {
            const command = token[1];
            if (!command) continue;
            if (!commands.has(command)) return false;
            if (command === 'begin' || command === 'end') {
                const argument = /^\s*\{([^{}]*)\}/.exec(source.slice(token.index + token[0].length));
                if (!argument || !environments.has(argument[1])) return false;
            }
        }
        return true;
    }
    function isReady() { return typeof window.MathJax?.typesetPromise === 'function'; }
    function load() {
        if (isReady()) return window.MathJax.startup.promise;
        if (loading) return withTimeout(loading,5000);
        const script = document.createElement('script');
        window.MathJax = {
            loader: {
                paths: { mathjax: base.slice(0,-1), 'mathjax-newcm': base + 'newcm', 'mathjax-mhchem-extension': base + 'mhchem' },
                dependencies: { '[tex]/mhchem':['input/tex-base','[tex]/ams','[tex]/newcommand','output/chtml'] },
                load: ['input/tex-base','[tex]/ams','output/chtml','[tex]/mhchem','ui/safe']
            },
            startup: { typeset: false }, tex: { packages: ['base','ams','mhchem'], maxBuffer: 4096 },
            chtml: { font: '[mathjax-newcm]', fontURL: base + 'newcm/chtml/woff2', dynamicPrefix: base + 'newcm/chtml/dynamic' },
            options: {
                safeOptions: { allow: { URLs: 'none', classes: 'none', cssIDs: 'none', styles: 'none' } } }
        };
        loading = new Promise((resolve,reject) => {
            script.onload = () => window.MathJax.startup?.promise?.then(resolve, reject);
            script.onerror = () => reject(Error('Không tải được MathJax.'));
            script.src = base + 'startup.js';
            document.head.append(script);
        });
        return withTimeout(loading,5000);
    }
    function withTimeout(promise, ms) {
        let timer;
        return Promise.race([promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('Hết thời gian kết xuất.')), ms);
        })]).finally(() => clearTimeout(timer));
    }
    function marker(source) {
        const span = document.createElement('span');
        span.className = 'scientific-formula';
        span.dataset.source = source;
        span.textContent = source;
        return span;
    }
    function collect(container) {
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        const nodes = [];
        for (let n; (n = walker.nextNode());) {
            if (n.data.includes('\\') && !n.parentElement?.closest(skip)) nodes.push(n);
        }
        for (const n of nodes) {
            const pieces = tokenize(n.data);
            if (pieces.some(p => p.type === 'math')) n.replaceWith(...pieces.map(p => p.type === 'math' ? marker(p.value) : document.createTextNode(p.value)));
        }
        return [...container.querySelectorAll(owned)].filter(el => !el.closest('details:not([open]),[hidden]') && !el.dataset.rendered);
    }
    function render(container) {
        if (!container) return null;
        const items = collect(container);
        if (!items.length) return null;
        let expired = false;
        function visible(el) {
            return !expired && el.isConnected && container.contains(el) && !el.closest('details:not([open]),[hidden]');
        }
        function schedule(el) {
            if (jobs.has(el)) return jobs.get(el);
            if (el.dataset.rendered || !visible(el)) return;
            const source = el.dataset.source;
            const work = queue.then(async () => {
                if (!visible(el)) return;
                if (!supported(source)) throw Error('Cú pháp ngoài phạm vi hỗ trợ.');
                await load();
                if (!visible(el)) return;
                // MathJax làm việc trên bản tạm. Dọn MathItem trước khi gỡ DOM.
                const stage = document.createElement('span');
                stage.textContent = source;
                try {
                    const rendering = window.MathJax.typesetPromise([stage]);
                    // Giải phóng MathItem cả khi phông về sau lúc giao diện đã hết hạn chờ.
                    rendering.finally(() => window.MathJax.typesetClear([stage])).catch(() => {});
                    await withTimeout(rendering, 5000);
                    if (!stage.querySelector('mjx-container') || stage.querySelector('mjx-merror')) throw Error('Công thức chưa hợp lệ.');
                    if (!visible(el)) return;
                    el.replaceChildren(...Array.from(stage.childNodes, node => node.cloneNode(true)));
                    el.setAttribute('aria-label', source.slice(2, -2));
                    el.dataset.rendered = 'ok';
                    trackWidth(el);
                } finally { window.MathJax.typesetClear([stage]); }
            }).catch(error => {
                el.title = error.message;
                el.dataset.rendered = 'source';
            }).finally(() => jobs.delete(el));
            jobs.set(el, work);
            queue = work;
            return work;
        }
        const pending = (async () => {
            for (let start = 0; start < items.length && !expired && container.isConnected; start += 32) {
                await Promise.all(items.slice(start, start + 32).map(schedule));
                if (start + 32 < items.length) await new Promise(resolve => setTimeout(resolve, 0));
            }
        })();
        return withTimeout(pending.then(async () => {
            if (container.isConnected && document.fonts) {
                container.getBoundingClientRect();
                await document.fonts.ready;
            }
        }), 7000).catch(() => {
            expired = true;
            for (const el of items) if (!el.dataset.rendered && container.contains(el)) {
                el.replaceWith(document.createTextNode(el.dataset.source));
            }
        });
    }
    function clear(container) {
        if (!container) return;
        for (const el of container.querySelectorAll(owned)) {
            layouts.get(el)?.disconnect();layouts.delete(el);el.replaceWith(document.createTextNode(el.dataset.source));
        }
    }
    function refresh(container) { clear(container); return render(container); }
    return { tokenize, marker, supported, render, clear, refresh, isReady };
})();

