const QuizBackup = (() => {
    const stores = GHOST_STORE_NAMES.filter(name => name !== 'ghostSettings');
    const owner = (name, row) => name === 'statistics' ? row.key : row.quizId;
    const normalize = value => JSON.parse(JSON.stringify(value));
    const equal = (left, right) => ghostStableStringify(left) === ghostStableStringify(right);
    const keyOrder = (name, left, right) => {
        const a = ghostStoreKeyOf(name, left), b = ghostStoreKeyOf(name, right);
        return a < b ? -1 : a > b ? 1 : 0;
    };
    function sessionKeys(data) {
        const stat = data.statistics[0];
        return new Set([...data.sessions, ...data.answerEvents, ...(data.leaderboards || []).flatMap(board=>board.entries)].map(row => row.sessionId)
            .concat(stat?.countedSessionIds || [], Object.keys(stat?.sessionDeltas || {}),
                Object.values(stat?.contributions || {}).flatMap(part => part.sessionIds || [])));
    }
    function snapshot(rows, quizId) {
        if (!isQuizId(quizId) || quizId === '__global__') throw new Error('Mã bộ không hợp lệ.');
        const data = Object.fromEntries(GHOST_STORE_NAMES.map(name => [name, name === 'ghostSettings' ? []
            : rows[name].filter(row => owner(name, row) === quizId).sort((left,right) => keyOrder(name,left,right))]));
        if (!stores.some(name => data[name].length)) return null;
        const ids = sessionKeys(data);
        const global = rows.statistics.find(row => row.key === '__global__');
        const globalDeltas = Object.fromEntries(Object.entries(global?.sessionDeltas || {}).filter(([id]) => ids.has(id)));
        return normalize({format: 'quiz-studio-backup', schemaVersion: 1, quizId, data, globalDeltas});
    }
    function validate(bundle) {
        if (classifyQuizImport(bundle).kind !== 'privateBackup' || bundle.quizId === '__global__') throw new Error('Không đúng bản sao lưu riêng hoặc phiên bản không được hỗ trợ.');
        const {data, quizId, globalDeltas} = bundle;
        if (!isQuizObject(globalDeltas) || !GHOST_STORE_NAMES.every(name => Array.isArray(data[name]))) throw new Error('Bản sao riêng thiếu nhóm dữ liệu để khôi phục.');
        if (!stores.some(name => data[name].length) || data.ghostSettings.length || stores.some(name => data[name].some(row => !row || owner(name,row) !== quizId))) throw new Error('Bản sao riêng chứa dữ liệu sai bộ.');
        const checked = validateGhostBundle({schemaVersion: 1, data});
        const ids = sessionKeys(checked);
        if (Object.keys(globalDeltas).some(id => !ids.has(id))) throw new Error('Thống kê chung không thuộc bộ đã chọn.');
        if (Object.keys(globalDeltas).length) validateGhostBundle({schemaVersion: 1, data: {...data, statistics: [{key:'__global__', totalSessions:0,totalCorrect:0,totalAnswers:0,byType:{},sessionDeltas:globalDeltas}]}});
        const quizzes = checked.quizzes.length ? checked.quizzes : [{quizId}];
        const metadataOnly = !ghostRestoreProject(quizzes[0],checked.quizRevisions);
        if (!metadataOnly) checkGhostBundleReferences({...checked,quizzes});
        else {
            const revisions = new Map(checked.quizRevisions.map(row=>[row.revisionId,row]));
            const sessions = new Map(checked.sessions.map(row=>[row.sessionId,row]));
            const wrongRevision = row => revisions.has(row.revisionId) && revisions.get(row.revisionId).scoringSignature !== row.scoringSignature;
            if (checked.sessions.some(wrongRevision) || (revisions.has(quizzes[0].currentRevisionId) && quizzes[0].scoringSignature && quizzes[0].scoringSignature !== revisions.get(quizzes[0].currentRevisionId).scoringSignature)) throw new Error('Liên kết phiên bản lịch sử không khớp.');
            for (const event of checked.answerEvents) {
                const revision = revisions.get(sessions.get(event.sessionId)?.revisionId);
                if (revision && !revision.questionSignatures.some(question=>question.questionId===event.questionId && question.version===event.questionVersion && question.type===event.questionType)) throw new Error('Sự kiện không khớp phiên bản còn lưu.');
            }
        }
        const sessions = new Map(data.sessions.map(row => [row.sessionId,row]));
        if (data.leaderboards.some(board => board.entries.some(entry => (entry.quizId != null && entry.quizId !== quizId) || (sessions.has(entry.sessionId) && (board.scoringSignature !== sessions.get(entry.sessionId).scoringSignature || (entry.revisionId != null && entry.revisionId !== sessions.get(entry.sessionId).revisionId)))))) throw new Error('Liên kết bảng xếp hạng không khớp.');
    }
    async function digest(payload) {
        const bytes = new TextEncoder().encode(ghostStableStringify(payload));
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte => byte.toString(16).padStart(2,'0')).join('');
    }
    async function exportQuiz(id) {
        const bundle = await ghostTransaction(GHOST_READ_ALL, [], rows => snapshot(rows,id));
        if (!bundle) throw new Error('Bộ được chọn không còn trong kho.');
        validate(bundle);
        return {...bundle, checksum:await digest(bundle)};
    }
    async function verify(id, fileData) {
        validate(fileData);
        if (fileData.quizId !== id || !equal(await exportQuiz(id),fileData)) throw new Error('Tệp không khớp dữ liệu đang lưu của bộ này.');
        return true;
    }
    const previews = new WeakMap();
    async function preview(input) {
        const bundle = structuredClone(input);
        validate(bundle);
        const {checksum, ...payload} = bundle;
        if (typeof checksum !== 'string' || checksum !== await digest(payload)) throw new Error('Tệp thiếu dữ liệu hoặc không khớp dấu kiểm toàn vẹn.');
        const before = await ghostTransaction(GHOST_READ_ALL, [], rows => snapshot(rows,bundle.quizId));
        const project = ghostRestoreProject(bundle.data.quizzes[0] || {quizId:bundle.quizId},bundle.data.quizRevisions);
        const result = Object.freeze({quizId:bundle.quizId, title:bundle.data.quizzes[0]?.title || bundle.quizId,
            exists:!!before, questions:project?.blocks.length ?? null, revisions:bundle.data.quizRevisions.length,
            sessions:bundle.data.sessions.length, events:bundle.data.answerEvents.length});
        previews.set(result,{bundle,before});
        return result;
    }
    function makeCopy(bundle) {
        const id = ghostGenId('quiz'), data = structuredClone(bundle.data);
        const sessions = new Map(Array.from(sessionKeys(data), key => [key,ghostGenId('ses')]));
        const revisions = new Map(data.quizRevisions.map(row => [row.revisionId,
            row.revisionId === bundle.quizId+'_rev_'+row.scoringSignature ? id+'_rev_'+row.scoringSignature : ghostGenId('rev')]));
        for (const row of [...data.quizzes,...data.sessions,...data.answerEvents,...data.leaderboards.flatMap(board=>board.entries)]) {
            for (const key of [row.currentRevisionId,row.revisionId]) if (key && !revisions.has(key)) revisions.set(key,ghostGenId('rev'));
        }
        function rekey(row) {
            if (row.quizId) row.quizId = id;
            if (row.revisionId) row.revisionId = revisions.get(row.revisionId);
            if (row.currentRevisionId) row.currentRevisionId = revisions.get(row.currentRevisionId);
            if (row.sessionId) row.sessionId = sessions.get(row.sessionId);
        }
        for (const name of ['quizzes','quizRevisions','sessions','answerEvents','leaderboards']) data[name].forEach(rekey);
        for (const session of data.sessions) if (session.contentHash) session.contentHash = ghostHashString(ghostStableStringify(ghostSessionSummary(session)));
        for (const event of data.answerEvents) event.eventId = ghostGenId('ev');
        for (const board of data.leaderboards) {
            board.key = id+'::'+board.scoringSignature;
            board.entries.forEach(rekey);
        }
        for (const stat of data.statistics) {
            stat.key = id;
            if (stat.countedSessionIds) stat.countedSessionIds = stat.countedSessionIds.map(key => sessions.get(key));
            if (stat.sessionDeltas) stat.sessionDeltas = Object.fromEntries(Object.entries(stat.sessionDeltas).map(([key,delta]) => [sessions.get(key),delta]));
            for (const part of Object.values(stat.contributions || {})) if (part.sessionIds) part.sessionIds = part.sessionIds.map(key => sessions.get(key));
        }
        return {...bundle, quizId:id, data, globalDeltas:{}};
    }
    function updateGlobal(current, before, incoming) {
        const deltas = incoming.globalDeltas;
        if (equal(before?.globalDeltas || {},deltas)) return null;
        const parts = ghostStatParts(current);
        const legacy = (current?.countedSessionIds || []).filter(id => !Object.hasOwn(parts.deltas,id));
        for (const id of Object.keys(before?.globalDeltas || {})) delete parts.deltas[id];
        for (const [id,delta] of Object.entries(deltas)) {
            if (Object.hasOwn(parts.deltas,id) && !equal(parts.deltas[id],delta)) throw new Error('Trùng mã ván trong thống kê chung.');
            parts.deltas[id] = delta;
        }
        return summarizeGhostStatistics('__global__',parts,legacy);
    }
    async function restore(previewResult, mode, stillSelected = () => true) {
        const request = previews.get(previewResult);
        if (!request || !(request.before ? ['copy','overwrite'] : ['restore']).includes(mode)) throw new Error('Hãy xem trước và chọn cách khôi phục hợp lệ.');
        const {before,bundle} = request;
        const incoming = mode === 'copy' ? makeCopy(bundle) : bundle;
        validate(incoming);
        return ghostTransaction({...GHOST_READ_ALL,quizLifecycle:incoming.quizId},[...stores,'quizLifecycle'],(rows,store) => {
            if (!stillSelected() || !equal(before,snapshot(rows,bundle.quizId))) throw new Error('Tệp hoặc bộ đích đã thay đổi. Hãy chọn lại tệp.');
            if (mode === 'copy' && snapshot(rows,incoming.quizId)) throw new Error('Mã bản sao đã tồn tại. Hãy thử lại.');
            const target = incoming.quizId, ids = sessionKeys(incoming.data);
            const revisions = new Set([...incoming.data.sessions,...incoming.data.quizzes,...incoming.data.answerEvents,...incoming.data.leaderboards.flatMap(board=>board.entries)].flatMap(row=>[row.revisionId,row.currentRevisionId]).filter(Boolean));
            if (rows.quizRevisions.some(row=>row.quizId !== target && revisions.has(row.revisionId))) throw new Error('Phiên bản lịch sử thuộc bộ khác.');
            for (const row of [...rows.sessions,...rows.answerEvents]) if (row.quizId !== target && ids.has(row.sessionId)) throw new Error('Mã ván đã thuộc bộ khác.');
            for (const stat of rows.statistics) if (stat.key !== target && stat.key !== '__global__' && [...sessionKeys({sessions:[],answerEvents:[],statistics:[stat]})].some(id => ids.has(id))) throw new Error('Mã ván đã thuộc thống kê bộ khác.');
            const global = updateGlobal(rows.statistics.find(row => row.key === '__global__'),mode === 'overwrite' ? before : null,incoming);
            for (const name of stores) {
                const keys = new Set(incoming.data[name].map(row => ghostStoreKeyOf(name,row)));
                for (const row of rows[name]) {
                    const key = ghostStoreKeyOf(name,row);
                    if (owner(name,row) !== target && keys.has(key)) throw new Error('Khóa dữ liệu đã thuộc bộ khác: '+name+'.');
                    if (owner(name,row) === target && !keys.has(key)) store(name).delete(key);
                }
                for (const row of incoming.data[name]) store(name).put(row);
            }
            if (global) store('statistics').put(global);
            if (rows.quizLifecycle?.deleted) store('quizLifecycle').put({...rows.quizLifecycle,deleted:false});
            return target;
        }).then(target => {
            if (typeof QuizAppendHistory !== 'undefined') QuizAppendHistory.forget(target);
            return target;
        });
    }
    const deleteRequests = new WeakMap();
    const labels = {quizzes:'nội dung bộ',quizRevisions:'phiên bản',sessions:'ván chơi',answerEvents:'sự kiện trả lời',leaderboards:'bảng xếp hạng',statistics:'thống kê',globalDeltas:'đóng góp chung'};
    async function inspectDelete(id) {
        return ghostTransaction({...GHOST_READ_ALL,quizLifecycle:id},[],rows=>{
            const before = snapshot(rows,id);
            if (!before) throw new Error('Bộ này không còn trong thư viện.');
            const data = before.data, quiz = data.quizzes[0] || {quizId:id};
            const project = ghostRestoreProject(quiz,data.quizRevisions);
            const info = Object.freeze({id,title:quiz.title || 'Dữ liệu còn lưu',questions:project?.blocks.length ?? null,
                plays:data.statistics[0]?.totalSessions ?? sessionKeys(data).size, updated:quiz.updatedAt || 0});
            deleteRequests.set(info,{before,epoch:rows.quizLifecycle?.epoch || 0});
            return info;
        });
    }
    function savedEditorProject(info) {
        const data = deleteRequests.get(info).before.data;
        return ghostRestoreProject(data.quizzes[0] || {quizId:info.id},data.quizRevisions);
    }
    function checkDeleteState(info,rows) {
        const request = deleteRequests.get(info);
        if (!request) throw new Error('Hãy mở lại xác nhận xóa.');
        ghostCheckEpoch(rows.quizLifecycle,request.epoch);
        const now = snapshot(rows,info.id), before = request.before;
        if (!equal(now,before)) {
            const diff = Object.keys(labels).filter(name=>!equal(before.data[name] ?? before[name],now?.data[name] ?? now?.[name] ?? null));
            throw new Error('Bộ đã thay đổi: '+diff.map(name=>labels[name]).join(', ')+'. Hãy xác nhận lại và tải bản sao mới nếu cần.');
        }
        return before;
    }
    async function deleteQuiz(info,stillConfirmed,verifiedFile) {
        return ghostTransaction({...GHOST_READ_ALL,quizLifecycle:info.id},[...stores,'quizLifecycle'],(rows,store)=>{
            const before = checkDeleteState(info,rows);
            if (verifiedFile) {
                const {checksum,...payload} = verifiedFile;
                if (!equal(before,payload)) throw new Error('Bản sao không khớp với bộ đã xác nhận.');
            }
            if (!stillConfirmed()) throw new Error('Vùng soạn đã thay đổi. Hãy xác nhận lại.');
            const sharedIds = new Set();
            for (const row of [...rows.sessions,...rows.answerEvents,...rows.leaderboards.flatMap(board=>board.entries.map(entry=>({...entry,quizId:board.quizId})))]) if (row.quizId !== info.id) sharedIds.add(row.sessionId);
            for (const stat of rows.statistics) if (stat.key !== info.id && stat.key !== '__global__') for (const key of sessionKeys({sessions:[],answerEvents:[],statistics:[stat]})) sharedIds.add(key);
            const revisionIds = new Set(before.data.quizRevisions.map(row=>row.revisionId));
            const sessionIds = new Set(before.data.sessions.map(row=>row.sessionId));
            if ([...rows.quizzes,...rows.sessions,...rows.answerEvents,...rows.leaderboards.flatMap(board=>board.entries.map(entry=>({...entry,quizId:board.quizId})))].some(row=>row.quizId !== info.id && (revisionIds.has(row.revisionId) || revisionIds.has(row.currentRevisionId) || sessionIds.has(row.sessionId)))) throw new Error('Liên kết lịch sử đang được bộ khác sử dụng. Không xóa để tránh mất dữ liệu.');
            const keep = Object.fromEntries(Object.entries(before.globalDeltas).filter(([id])=>sharedIds.has(id)));
            const global = updateGlobal(rows.statistics.find(row=>row.key==='__global__'),before,{globalDeltas:keep});
            for (const name of stores) for (const row of before.data[name]) store(name).delete(ghostStoreKeyOf(name,row));
            if (global) store('statistics').put(global);
            const epoch = deleteRequests.get(info).epoch + 1;
            store('quizLifecycle').put({quizId:info.id,epoch,deleted:true});
            return epoch;
        }).then(epoch => {
            if (typeof QuizAppendHistory !== 'undefined') QuizAppendHistory.forget(info.id);
            return epoch;
        });
    }
    return {exportQuiz, verify, preview, restore, inspectDelete, savedEditorProject, checkDeleteState, deleteQuiz};
})();
