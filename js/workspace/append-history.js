const QuizAppendHistory = (() => {
    const sessions = new Map();
    let generation = 0, sequence = 0, reason = '';

    function clearActions() {
        document.getElementById('append-notice')?.remove();
        const dialog = document.getElementById('append-history');
        if (dialog) { dialog.close(); dialog.remove(); }
    }

    function forget(id) {
        if (sessions.delete(id) && id === currentQuizId) {
            reason = 'Bộ đề đã đổi hoặc được khôi phục. Lần nhập cũ không còn dùng được.';
            clearActions();
        }
    }

    function opened(source) {
        generation++;
        reason = '';
        clearActions();
        const session = sessions.get(currentQuizId);
        if (!session) return;
        if (!source || source.epoch !== session.epoch || JSON.stringify(source.quiz) !== session.snapshot) {
            forget(currentQuizId);
            return;
        }
        const byId = new Map(blocks.map(block => [block.id,block]));
        for (const record of session.groups) {
            record.owners = new WeakSet(Array.from(record.originals.keys(),id => byId.get(id)).filter(Boolean));
        }
    }

    function register(group,baseline) {
        const record = createAppendRecord(group);
        const id = currentQuizId, epoch = ghostWriteEpoch(id);
        let session = sessions.get(id);
        if (!session || session.epoch !== epoch || session.snapshot !== baseline.snapshot) {
            session = {epoch, snapshot:baseline.snapshot, groups:[]};
            sessions.set(id,session);
        }
        const live = new Set(blocks.map(block => block.id));
        session.groups = session.groups.filter(previous => Array.from(previous.originals.keys()).some(key => live.has(key)));
        record.number = ++sequence;
        session.groups.push(record);
        reason = '';
        clearActions();
        return record;
    }

    function latest() { return sessions.get(currentQuizId)?.groups.at(-1); }

    function guard(id) {
        const session = sessions.get(id);
        if (!session) return null;
        return {snapshot:session.snapshot, saved(quiz) {
            if (sessions.get(id) === session) session.snapshot = JSON.stringify(quiz);
        }};
    }

    function quickSource(project) {
        const session = sessions.get(project.quizId);
        if (!session?.snapshot || session.epoch !== project.quizEpoch) return;
        const quiz = JSON.parse(session.snapshot);
        if (quiz && quiz.title === project.title && appendStable(quiz.blocks) === appendStable(project.blocks)) {
            return {quiz,epoch:session.epoch};
        }
    }

    function pop(record) {
        if (latest() !== record) return;
        const session = sessions.get(currentQuizId);
        session.groups.pop();
        if (!session.groups.length) sessions.delete(currentQuizId);
    }

    async function verify(record,version) {
        const id = currentQuizId, session = sessions.get(id);
        const rows = await ghostTransaction({quizzes:id,quizLifecycle:id},[],data => data);
        if (!session || version !== generation || id !== currentQuizId || latest() !== record) {
            throw Error('Đã đổi bộ hoặc lần nhập. Hãy chọn lại.');
        }
        ghostCheckEpoch(rows.quizLifecycle,session.epoch);
        if (session.snapshot !== JSON.stringify(rows.quizzes)) {
            throw Error('Bộ đề đã thay đổi ở tab khác. Hãy xuất bản đang soạn rồi mở lại từ thư viện.');
        }
        return {snapshot:session.snapshot};
    }

    return {register, opened, forget, latest, guard, pop, verify, quickSource,
        get generation() { return generation; }, get reason() { return reason; }};
})();
