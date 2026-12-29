/* ============================================================================
 *  MODULE: js/player/bots.js — GHOST ARENA TRONG TRẬN ĐẤU (1–20 GHOST)
 *  ---------------------------------------------------------------------------
 *  Kết nối Player (js/player/player.js) với bộ điều phối Ghost Arena
 *  (js/ghost/ghost-profiles.js, ghost-storage.js, ghost-arena.js).
 *
 *  Điểm nối với js/player/player.js:
 *      botsResetMatch(shell)               — startQuiz()
 *      botsStartQuestion(block, index)     — showQuestion()
 *      botsAllFinished()                   — kiểm tra toàn bộ Ghost đã xong câu chưa
 *      botsResolveQuestion(block, result)  — resolveQuestionRound()
 *      botsStopTimers()                    — stopQuiz() / showResultScreen()
 *      botsBuildRankingHtml()              — showResultScreen()
 * ========================================================================== */

/** Tên hiển thị của người chơi thật */
var BOT_ME_NAME = 'Bạn';

/** Danh sách Ghost của ván hiện tại (1..20) */
var botPlayers = [];

/** Bộ hẹn giờ "Ghost đã hoàn thành câu" của câu hiện tại */
var botTimers = [];

/** Kế hoạch đã cố định trước cho câu hiện tại: { botId: plan } */
var botPlans = {};

/** Bảng xếp hạng trực tiếp đang hiển thị */
var botBoardEl = null;

/** Điểm người chơi thật vừa nhận ở câu gần nhất */
var botsMeLastDelta = 0;

/** Thay đổi thứ hạng của người chơi thật */
var botsMeRankDelta = 0;

/** Dữ liệu kịch bản trận đấu hiện tại (từ GhostArena.prepareMatch) */
var currentGhostMatch = null;

/** Seed ngẫu nhiên cố định của trận hiện tại */
var currentGhostMatchSeed = '';

/** Callback khi một Ghost hoàn thành câu trong lúc đang thi đấu đồng bộ */
var ghostProgressCallback = null;

/** Bản đồ thứ hạng trước câu vừa chấm (để tính hiệu ứng tăng/giảm hạng) */
var ghostPrevRanks = {};

/** Ghost Arena có đang bật không */
function botsEnabled() {
    return typeof settings !== 'undefined' && settings.bots !== false && botsCount() > 0;
}

/** Số Ghost theo cài đặt (1–20) */
function botsCount() {
    var n = typeof settings !== 'undefined' ? parseInt(settings.botCount, 10) : 4;
    if (!isFinite(n)) n = 4;
    return Math.max(1, Math.min(20, n));
}

/** Kiểm tra tất cả Ghost đã hoàn thành (nộp hoặc hết giờ) câu hiện tại chưa */
function botsAllFinished() {
    if (!botPlayers.length) return true;
    return botPlayers.every(function (g) { return g.answered === true; });
}

/**
 * Xây dựng kế hoạch dự phòng đồng bộ ngay lập tức (trước khi IndexedDB trả lời xong).
 */
function buildSyncFallbackMatch(seed, questions) {
    var count = botsCount();
    var roster = typeof getGhostRosterSlice === 'function' ? getGhostRosterSlice(count) : [];
    var qList = Array.isArray(questions) ? questions : [];

    var ghosts = roster.map(function (profile) {

        var plans = qList.map(function (qBlock, qIdx) {
            var timeLimit = settings.useTimer === false ? 0 : Number(qBlock.data.timeLimit) || 0;
            var timing = GhostTimeGenerator.planContent(qBlock, profile, seed, qIdx, qList.length, timeLimit);
            var isTimeout = timeLimit > 0 && timing.isTimeout;
            var outcome = GhostTimeGenerator.drawOutcome(seed, profile.id, qBlock, qIdx, profile.simAccuracy);
            var isCorrect = !isTimeout && outcome.correct;
            return {
                questionId: qBlock ? qBlock.id : ('q_' + qIdx),
                questionVersion: (qBlock && qBlock.data && qBlock.data.version) || 1,
                source: 'simulated',
                contentOutcome: outcome,
                correct: isCorrect,
                partialRatio: isTimeout ? 0 : outcome.partialRatio,
                isTimeout: isTimeout,
                status: isTimeout ? 'timeout' : (isCorrect ? 'correct' : outcome.partialRatio > 0 ? 'partial' : 'wrong'),
                finishTimeMs: timing.finishTimeMs,
                usedRatio: timing.usedRatio,
                timeLeft: timeLimit > 0 ? Math.max(0, timeLimit - (timing.finishTimeMs / 1000)) : 0
            };
        });

        return {
            id: profile.id,
            rankOrder: profile.rankOrder,
            name: profile.name,
            avatar: profile.avatar,
            color: profile.color,
            personality: profile.personality,
            group: profile.group,
            timeProfile: profile.timeProfile,
            simAccuracy: profile.simAccuracy,
            dialogues: profile.dialogues,
            sourceType: 'simulated',
            originSessionId: null,
            originRank: null,
            score: 0,
            correct: 0,
            totalTimeMs: 0,
            speedSum: 0,
            lastDelta: 0,
            lastStatus: 'doing',
            lastDialogue: '',
            rankDelta: 0,
            answered: false,
            isMe: false,
            plans: plans
        };
    });

    return {
        randomSeed: seed,
        ghostCount: count,
        realGhostsCount: 0,
        simulatedCount: count,
        ghosts: ghosts
    };
}

/** Mục đại diện người chơi thật trong bảng xếp hạng */
function botsMeEntry() {
    var list = typeof playerResults !== 'undefined' ? playerResults : [];
    var correctResults = list.filter(function (r) { return r && r.correct; });
    var totalTimeMs = list.reduce(function (s, r) { return s + (Number(r && r.usedTimeMs) || 0); }, 0);
    return {
        id: 'me',
        name: BOT_ME_NAME,
        avatar: '⭐',
        color: '#4c97ff',
        score: typeof playerScore !== 'undefined' ? playerScore : 0,
        correct: correctResults.length,
        totalTimeMs: totalTimeMs,
        speedSum: correctResults.reduce(function (s, r) { return s + (Number(r.timeLeft) || 0); }, 0),
        lastDelta: botsMeLastDelta,
        rankDelta: botsMeRankDelta,
        answered: typeof questionSubmitted !== 'undefined' && questionSubmitted,
        lastStatus: (typeof questionSubmitted !== 'undefined' && questionSubmitted) ? 'finished' : 'doing',
        lastDialogue: '',
        isMe: true
    };
}

/**
 * Xếp hạng: điểm giảm dần; bằng điểm thì nhiều câu đúng hơn đứng trên;
 * tiếp theo là tổng thời gian còn lại ở câu đúng. Thứ tự dòng không phá hòa.
 * @returns {Array<Object>}
 */
function botsStandings() {
    return rankArenaRows([botsMeEntry()].concat(botPlayers));
}

function rankArenaRows(rows) {
    function compare(left, right) {
        return right.score - left.score || right.correct - left.correct ||
            Math.round(right.speedSum * 1000) - Math.round(left.speedSum * 1000);
    }
    var ordered = rows.slice().sort(compare);
    var rank = 0;
    return ordered.map(function (entry, index) {
        var followsEqual = index > 0 && compare(entry, ordered[index - 1]) === 0;
        if (!followsEqual) rank = index + 1;
        var tied = followsEqual || (index + 1 < ordered.length && compare(entry, ordered[index + 1]) === 0);
        return Object.assign({}, entry, {rank:rank, tied:tied});
    });
}

/* ============================================================================
 *  VÒNG ĐỜI VÁN CHƠI
 * ========================================================================== */

/**
 * Bắt đầu ván mới: khởi tạo đội hình 1–20 Ghost, nạp kịch bản từ lịch sử thật + mô phỏng,
 * và chèn bảng xếp hạng trực tiếp vào giao diện chơi.
 * @param {HTMLElement} shell
 * @param {Array<Object>} [questions]
 */
function botsResetMatch(shell, questions) {
    botsStopTimers();
    botPlans = {};
    botsMeLastDelta = 0;
    botsMeRankDelta = 0;
    ghostPrevRanks = {};
    ghostProgressCallback = null;
    currentGhostMatch = null;

    if (!botsEnabled()) {
        botPlayers = [];
        botBoardEl = null;
        return;
    }

    var qList = Array.isArray(questions)
        ? questions
        : (typeof playSources !== 'undefined' && playSources.length ? playSources : (typeof blocks !== 'undefined' ? blocks : []));

    currentGhostMatchSeed = String(settings.ghostSeed || quizSessionSeed || QuizRandom.newSeed());

    // Khởi tạo đồng bộ tức thì để UI có sẵn chip ngay khi startQuiz() chạy
    var fallback = buildSyncFallbackMatch(currentGhostMatchSeed, qList);
    currentGhostMatch = fallback;
    botPlayers = fallback.ghosts;

    // Nạp lịch sử Top N từ IndexedDB bất đồng bộ và áp dụng kịch bản chuẩn
    if (typeof GhostArena !== 'undefined' && typeof QuizGhostDB !== 'undefined') {
        var qid = ensureCurrentQuizId();
        var rev = computeQuizRevisionInfo(qid, qList, typeof settings !== 'undefined' ? settings : {});
        var mode = (typeof settings !== 'undefined' && settings.ghostMode === 'replay') ? 'replay' : 'mix';

        GhostArena.prepareMatch({
            quizId: qid,
            revisionInfo: rev,
            playSources: qList,
            playSettings: { useTimer: settings.useTimer },
            ghostCount: botsCount(),
            mode: mode,
            randomSeed: currentGhostMatchSeed
        }).then(function (prepared) {
            // Chỉ cập nhật nếu vẫn đang ở cùng ván đấu (seed khớp)
            if (currentGhostMatch !== fallback || currentGhostMatchSeed !== prepared.randomSeed || !botPlayers.length) return;
            currentGhostMatch = prepared;
            var curIdx = typeof currentIndex === 'number' ? currentIndex : 0;
            var canRescheduleActive = (typeof questionSubmitted === 'undefined' || !questionSubmitted)
                && (typeof playOrder === 'undefined' || !playOrder.length || curIdx < playOrder.length);

            var elapsedMs = (canRescheduleActive && typeof questionStartTs === 'number' && questionStartTs > 0)
                ? Math.max(0, performance.now() - questionStartTs)
                : 0;

            prepared.ghosts.forEach(function (pg, idx) {
                var target = botPlayers[idx];
                if (!target || target.id !== pg.id) return;
                target.sourceType = pg.sourceType;
                target.originSessionId = pg.originSessionId;
                target.originRank = pg.originRank;
                var previous = target.plans;
                if (!Array.isArray(pg.plans)) return;
                target.plans = previous.map(function (old, index) {
                    var candidate = pg.plans[index];
                    return index >= curIdx && candidate && Number.isFinite(candidate.finishTimeMs) && candidate.finishTimeMs >= 0 ? candidate : old;
                });
                var active = botPlans[target.id];
                if (active || !canRescheduleActive) target.plans[curIdx] = active || previous[curIdx];
                if (active && canRescheduleActive && !target.answered && (active.firstSubmissionMs ?? active.finishTimeMs) > elapsedMs && pg.plans[curIdx]) {
                    var runtime = playOrder[curIdx];
                    var newPlan = runtime ? botsResolveContentPlan(pg.plans[curIdx], target, runtime, curIdx) : pg.plans[curIdx];
                    if (!Number.isFinite(newPlan.finishTimeMs) || (newPlan.firstSubmissionMs ?? newPlan.finishTimeMs) <= elapsedMs) return;
                    target.plans[curIdx] = newPlan;
                    botPlans[target.id] = newPlan;
                    target.lastStatus = 'doing';
                    target.lastDialogue = (target.dialogues && target.dialogues.doing) || '';
                    botsScheduleGhostTimer(target, newPlan, elapsedMs);
                }
            });

            botsRenderBoard(false);
        }, function () { /* Lịch dự phòng vẫn đang chạy. */ });
    }

    botBoardEl = null;
    if (!shell || !botPlayers.length) return;

    botBoardEl = htmlToElement(
        '<section class="quiz-race" aria-label="Bảng xếp hạng Ghost Arena">'
        + '<div class="race-meta-bar">'
        +   '<span class="race-arena-badge">👻 Ghost Arena (' + botPlayers.length + ')</span>'
        +   '<span class="race-arena-status" id="race-arena-status">Đang thi đấu đồng bộ...</span>'
        + '</div>'
        + '<ol class="race-list"></ol>'
        + '</section>'
    );
    botBoardEl.classList.toggle('is-scores-hidden', typeof settings !== 'undefined' && !settings.instantScore);
    var progress = shell.querySelector('.quiz-progress');
    if (progress && progress.nextSibling) shell.insertBefore(botBoardEl, progress.nextSibling);
    else shell.appendChild(botBoardEl);
    botsRenderBoard(false);
}

/**
 * Bắt đầu một câu hỏi: kích hoạt bộ hẹn giờ theo finishTime đã tính trước cho từng Ghost.
 * @param {Object} block - runtime block
 * @param {number} index - vị trí câu hỏi (0-based)
 * @param {function(): void} [onGhostDone] - gọi mỗi khi một Ghost hoàn thành
 */
var ghostQuestionPresentation = new WeakMap();

function botsReadPresentation(block) {
    var card = document.querySelector('#quiz-card-host .question-card');
    var animations = card ? card.getAnimations({subtree:true}) : [];
    var optionStarts = [];
    var textStarts = new Map();
    var remaining = animations.reduce(function (latest, animation) {
        var effect = animation.effect;
        if (!effect || !effect.target || !effect.target.matches('.qch, .opt-pop, .cloze-ch, .cloze-blank-wrap, .dd-ch, .dd-chip-wrap, .anim-pop')) return latest;
        var end = effect.getComputedTiming().endTime;
        if (effect.target.matches('.cloze-ch, .dd-ch')) {
            textStarts.set(effect.target,Math.max(0,(effect.getTiming().delay - (Number(animation.currentTime) || 0)) / 1000));
        }
        if (effect.target.matches('.option-btn[data-index]')) {
            var delay = effect.getTiming().delay - (Number(animation.currentTime) || 0);
            optionStarts[Number(effect.target.dataset.index)] = Math.max(0,delay / 1000);
        }
        return Number.isFinite(end) ? Math.max(latest, end - (Number(animation.currentTime) || 0)) : latest;
    }, 0);
    var paragraphParts = null;
    if (card && (block.type === 'cloze' || block.type === 'dropdown')) {
        var spans = card.querySelectorAll('.cloze-ch, .dd-ch');
        var textParts = splitByBlanks(String(block.data.paragraph || '')).filter(function (piece) {return piece.type === 'text';});
        if (spans.length === textParts.length && spans.length) paragraphParts = textParts.map(function (piece,index) {
            return {text:piece.value, start:textStarts.get(spans[index]) || 0};
        });
    }
    return {multiple: !!(card && card.querySelector('.option-list.is-multi')), animationSeconds: remaining / 1000, optionStarts:optionStarts.length ? optionStarts : null, paragraphParts:paragraphParts};
}

function botsResolveContentPlan(plan, bot, block, index) {
    if (plan && plan.recordedTimeMs != null) {
        return Object.assign({}, plan, {replayLabel: botsCompareReplay(plan.recordedSnapshot, block.snapshot)});
    }
    if (!plan || !plan.contentOutcome || !ghostQuestionPresentation.has(block)) return plan;
    var limit = settings.useTimer ? Number(block.data.timeLimit) || 0 : 0;
    var timing = GhostTimeGenerator.planContent(block, bot, currentGhostMatchSeed, index, playSources.length || 1, limit,
        ghostQuestionPresentation.get(block), plan.timingHistory);
    if (limit > 0 && plan.contentOutcome.recordedTimeout) {
        timing.isTimeout = true; timing.finishTimeMs = limit * 1000; timing.usedRatio = 1;
    }
    var correct = !timing.isTimeout && plan.contentOutcome.correct;
    var partial = timing.isTimeout ? 0 : plan.contentOutcome.partialRatio;
    var resolved = Object.assign({}, plan, {correct:correct, partialRatio:partial, isTimeout:timing.isTimeout,
        status:timing.isTimeout?'timeout':correct?'correct':partial>0?'partial':'wrong',
        finishTimeMs:timing.finishTimeMs, usedRatio:timing.usedRatio, timeLeft:Math.max(0,limit-timing.finishTimeMs/1000)});
    return botsPlanRetry(resolved, block, bot.id, currentGhostMatchSeed, index, limit);
}

function botsPlanRetry(plan, block, botId, seed, index, limit) {
    if (plan.isTimeout) return Object.assign(plan,{attempts:0});
    var first = plan.finishTimeMs;
    Object.assign(plan,{firstSubmissionMs:first, submittedTimeMs:first, attempts:1});
    if (!(Number(block.data.maxAttempts) >= 2)) return plan;
    var style = createGhostRng(JSON.stringify(['revision',seed,botId,block.id,index]));
    if (plan.correct && style() >= 0.5) return plan;
    var cost = GHOST_TIME_CONFIG.retry;
    var revision = first + 1000 * (cost.feedback + cost.reconsider + cost.edit);
    var late = limit > 0 && revision >= limit * 1000;
    plan.finishTimeMs = late ? limit * 1000 : revision;
    plan.usedRatio = limit > 0 ? plan.finishTimeMs / (limit * 1000) : 0;
    if (late) {
        if (plan.correct) plan.partialRatio = 0;
        plan.correct = false;
        plan.status = plan.partialRatio > 0 ? 'partial' : 'wrong';
    } else {
        plan.attempts = 2;
        plan.submittedTimeMs = revision;
        plan.timeLeft = Math.max(0,limit - revision / 1000);
    }
    return plan;
}

function botsCompareReplay(recorded, current) {
    var fields = ['seed','algorithmVersion','templateVersion','type','randomValues','answerOrder','data'];
    function complete(snapshot) {
        return snapshot && fields.every(function (key) { return snapshot[key] != null; }) &&
            snapshot.seed !== '' && Array.isArray(snapshot.answerOrder) &&
            typeof snapshot.randomValues === 'object' && !Array.isArray(snapshot.randomValues) &&
            typeof snapshot.data === 'object' && Object.keys(snapshot.data).length > 0;
    }
    function canonical(value) {
        if (!value || typeof value !== 'object') return value;
        if (Array.isArray(value)) return value.map(canonical);
        return Object.fromEntries(Object.keys(value).sort().map(function (key) { return [key,canonical(value[key])]; }));
    }
    if (!complete(recorded) || !complete(current)) return 'Chưa xác minh lượt sinh';
    if (fields.some(function (key) { return JSON.stringify(canonical(recorded[key])) !== JSON.stringify(canonical(current[key])); })) {
        return 'Khác lượt sinh';
    }
    return 'Cùng lượt sinh đã xác minh';
}

function botsStartQuestion(block, index, onGhostDone) {
    botsStopTimers();
    botPlans = {};
    if (typeof onGhostDone === 'function') {
        ghostProgressCallback = onGhostDone;
    }
    if (!block) return;
    var presentation = botsReadPresentation(block);
    ghostQuestionPresentation.set(block, presentation);
    if (!botPlayers.length) return;
    block.ghostRuntime = QuizCoding.copyRuntimeContext(block);

    // Ghi lại thứ hạng trước câu hỏi để tính tăng/giảm hạng
    ghostPrevRanks = {};
    botsStandings().forEach(function (p, idx) {
        ghostPrevRanks[p.id] = p.rank;
    });

    var limit = toSafeNumber(block.data && block.data.timeLimit);
    var timed = typeof settings !== 'undefined' && settings.useTimer && limit > 0;
    botPlayers.forEach(function (bot) {
        bot.answered = false;
        bot.lastDelta = 0;
        bot.rankDelta = 0;
        bot.lastStatus = 'doing';
        bot.lastDialogue = (bot.dialogues && bot.dialogues.doing) || '';

        var plan = (bot.plans && bot.plans[index]) || null;
        if (!plan) {
            var outcome = GhostTimeGenerator.drawOutcome(currentGhostMatchSeed, bot.id, block, index, bot.simAccuracy);
            var timing = GhostTimeGenerator.planContent(block, bot, currentGhostMatchSeed, index,
                playSources.length || 1, timed ? limit : 0, presentation);
            var isTo = timed && timing.isTimeout;
            var isOk = !isTo && outcome.correct;
            plan = {
                contentOutcome: outcome,
                correct: isOk,
                partialRatio: isTo ? 0 : outcome.partialRatio,
                isTimeout: isTo,
                status: isTo ? 'timeout' : (isOk ? 'correct' : outcome.partialRatio > 0 ? 'partial' : 'wrong'),
                finishTimeMs: timing.finishTimeMs,
                usedRatio: timing.usedRatio,
                timeLeft: timed ? Math.max(0, limit - (timing.finishTimeMs / 1000)) : 0
            };
        }

        plan = botsResolveContentPlan(plan, bot, block, index);
        if (bot.plans) bot.plans[index] = plan;
        botPlans[bot.id] = plan;

        // Nếu câu không bật đồng hồ vẫn dùng finishTimeMs để mô phỏng nhịp nộp
        botsScheduleGhostTimer(bot, plan, 0);
    });

    botsMeLastDelta = 0;
    botsMeRankDelta = 0;
    botsUpdateArenaStatus('Đang làm câu ' + (index + 1) + '...');
    botsRenderBoard(false);
}

/**
 * Đánh dấu một Ghost đã hoàn thành trả lời câu hiện tại và thông báo tiến độ.
 * @param {Object} bot
 * @param {Object} plan
 */
function botsCompleteGhostTimer(bot, plan) {
    if (bot.answered || botPlans[bot.id] !== plan) return;
    bot.answered = true;
    bot.lastStatus = plan.isTimeout ? 'timeout' : 'finished';
    bot.lastDialogue = bot.dialogues
        ? (plan.isTimeout ? bot.dialogues.timeout : bot.dialogues.finished)
        : '';
    botsMarkAnswered(bot.id, bot.lastStatus, bot.lastDialogue);
    if (typeof ghostProgressCallback === 'function') {
        ghostProgressCallback(bot);
    }
}

/**
 * Lên lịch timer nộp bài cho một Ghost theo thời gian đã trôi qua của câu hiện tại (QA-09).
 * @param {Object} bot
 * @param {Object} plan
 * @param {number} [elapsedMs]
 */
function botsSettleDeadline(limitMs) {
    if (!(limitMs > 0)) return;
    botPlayers.filter(function (bot) { return !bot.answered && botPlans[bot.id]; }).sort(function (left, right) {
        return botPlans[left.id].finishTimeMs - botPlans[right.id].finishTimeMs;
    }).forEach(function (bot) {
        var plan = botPlans[bot.id];
        if ((plan.submittedTimeMs ?? plan.finishTimeMs) >= limitMs || plan.isTimeout) {
            Object.assign(plan, {finishTimeMs:limitMs, usedRatio:1, timeLeft:0, correct:false,
                isTimeout:true, partialRatio:0, status:'timeout'});
        }
        botsCompleteGhostTimer(bot, plan);
    });
}

function botsAttachSkipWait(banner, submission) {
    function remaining() {
        if (!banner.isConnected || pendingSubmission !== submission || !questionSubmitted) return 0;
        var last = botPlayers.reduce(function (end, bot) {
            var plan = botPlans[bot.id];
            return !bot.answered && plan ? Math.max(end, plan.finishTimeMs) : end;
        }, 0);
        return last - (performance.now() - questionStartTs);
    }
    var waitMs = remaining();
    if (!(waitMs > 3000)) return;
    var button = htmlToElement('<button type="button" class="btn btn-secondary ghost-skip-wait">Bỏ qua thời gian chờ</button>');
    banner.appendChild(button);
    botTimers.push(setTimeout(function () { button.remove(); }, Math.ceil(waitMs - 3000)));
    button.addEventListener('click', function () {
        button.remove();
        if (!(remaining() > 3000)) return;
        botPlayers.filter(function (bot) { return !bot.answered && botPlans[bot.id]; }).sort(function (left, right) {
            return botPlans[left.id].finishTimeMs - botPlans[right.id].finishTimeMs;
        }).forEach(function (bot) { botsCompleteGhostTimer(bot, botPlans[bot.id]); });
    });
}

function botsScheduleGhostTimer(bot, plan, elapsedMs) {
    var limitMs = typeof questionLimit === 'number' ? questionLimit * 1000 : 0;
    if (limitMs > 0 && ((plan.submittedTimeMs ?? plan.finishTimeMs) >= limitMs || plan.isTimeout)) {
        Object.assign(plan, {finishTimeMs:limitMs, usedRatio:1, timeLeft:0, correct:false,
            isTimeout:true, partialRatio:0, status:'timeout'});
    }
    var rawFinish = Number.isFinite(plan && plan.finishTimeMs) ? plan.finishTimeMs : 1500;
    var elapsed = Math.max(0, Number(elapsedMs) || 0);
    if (elapsed > 0) {
        var remaining = rawFinish - elapsed;
        if (remaining <= 0) {
            botsCompleteGhostTimer(bot, plan);
            return;
        }
        botTimers.push(setTimeout(function () {
            botsCompleteGhostTimer(bot, plan);
        }, Math.max(10, remaining)));
        return;
    }

    var delayMs = Math.max(150, rawFinish);
    botTimers.push(setTimeout(function () {
        botsCompleteGhostTimer(bot, plan);
    }, delayMs));
}

/**
 * Cập nhật dòng trạng thái tổng trên thanh Ghost Arena.
 */
function botsUpdateArenaStatus(text) {
    if (!botBoardEl) return;
    var el = botBoardEl.querySelector('#race-arena-status');
    if (el) el.textContent = text || '';
}

/**
 * Kết thúc câu hỏi đồng bộ: chấm điểm tất cả Ghost theo đúng logic chấm điểm hiện tại,
 * cập nhật bảng xếp hạng, hiệu ứng đổi hạng và lời thoại theo tính cách.
 * @param {Object} block - runtime block
 * @param {{isCorrect:boolean, earned:number}} result - kết quả người chơi thật
 */
function botsResolveQuestion(block, result) {
    botsStopTimers();
    botsMeLastDelta = result && (Number(result.earned) || 0) > 0 ? (Number(result.earned) || 0) : 0;
    if (!botPlayers.length || !block) return;

    var limit = toSafeNumber(block.data && block.data.timeLimit);
    var timed = typeof settings !== 'undefined' && settings.useTimer && limit > 0;

    botPlayers.forEach(function (bot) {
        var plan = botPlans[bot.id] || { correct: false, partialRatio: 0, isTimeout: true, timeLeft: 0, finishTimeMs: limit * 1000 };
        var isTimeout = !!plan.isTimeout;
        var earned = 0;

        if (!isTimeout && (plan.correct || (plan.partialRatio || 0) > 0)) {
            if (typeof GhostArena !== 'undefined') {
                earned = GhostArena.scoreParticipant({
                    block: block.ghostRuntime || block,
                    isCorrect: !!plan.correct,
                    partialRatio: plan.partialRatio,
                    isTimeout: isTimeout,
                    timeLeft: timed ? plan.timeLeft : 0,
                    timeLimit: timed ? limit : 0,
                    totalScore: bot.score
                });
            } else if (plan.correct) {
                earned = toSafeNumber(block.data && block.data.score);
            }
        }

        if (!isTimeout && !plan.correct && block.data.program?.stacks?.wrong?.length) {
            const probe = QuizCoding.copyRuntimeContext(block.ghostRuntime || block);
            QuizCoding.penalize(probe, { timeLeft: timed ? plan.timeLeft : 0, totalScore: bot.score });
            if (probe.ctx.scoreTouched) earned = Math.max(-bot.score, earned + probe.ctx.awarded);
        }
        if (plan.correct) {
            bot.correct += 1;
            bot.speedSum += (Number(plan.timeLeft) || 0);
        }
        bot.lastFinishTimeMs = Number(plan.submittedTimeMs ?? plan.finishTimeMs) || 0;
        bot.totalTimeMs += bot.lastFinishTimeMs;
        bot.lastTimeLeft = Number(plan.timeLeft) || 0;
        bot.lastIsTimeout = isTimeout;
        bot.score = Math.round((bot.score + earned) * 100) / 100;
        bot.lastDelta = earned;
        bot.answered = true;
        bot.lastStatus = isTimeout ? 'timeout' : (plan.correct ? 'correct' : (earned > 0 ? 'partial' : 'wrong'));
    });

    // Tính hiệu ứng tăng / giảm thứ hạng và chọn lời thoại theo tính cách
    var newStandings = botsStandings();
    newStandings.forEach(function (entry, idx) {
        var newRank = entry.rank;
        var oldRank = ghostPrevRanks[entry.id] || newRank;
        var delta = oldRank - newRank; // > 0 là tăng hạng, < 0 là tụt hạng
        if (entry.isMe) {
            botsMeRankDelta = delta;
        } else {
            entry = botPlayers.find(function (bot) { return bot.id === entry.id; });
            entry.rankDelta = delta;
            if (entry.dialogues) {
                if (delta > 0 && entry.dialogues.rankUp) entry.lastDialogue = entry.dialogues.rankUp;
                else if (delta < 0 && entry.dialogues.rankDown) entry.lastDialogue = entry.dialogues.rankDown;
                else if (entry.lastStatus === 'timeout') entry.lastDialogue = entry.dialogues.timeout;
                else if (entry.lastStatus === 'correct') entry.lastDialogue = entry.dialogues.correct;
                else entry.lastDialogue = entry.dialogues.wrong;
            }
        }
    });

    botPlans = {};
    botsUpdateArenaStatus('Đã chốt kết quả câu!');
    botsRenderBoard(true);
}

/** Huỷ mọi bộ hẹn giờ của Ghost (thoát ván / sang câu mới / hết ván). */
function botsStopTimers() {
    botTimers.forEach(function (t) { clearTimeout(t); });
    botTimers = [];
}

/* ============================================================================
 *  HIỂN THỊ BẢNG XẾP HẠNG TRỰC TIẾP & CHUNG CUỘC
 * ========================================================================== */

/** Đánh dấu ✓ hoặc ⏰ cho Ghost vừa xong câu (tuyệt đối KHÔNG lộ đúng/sai). */
function botsMarkAnswered(botId, status, dialogue) {
    if (!botBoardEl) return;
    var chip = botBoardEl.querySelector('.race-chip[data-id="' + botId + '"]');
    if (!chip) return;
    chip.classList.add('has-answered');
    if (status === 'timeout') chip.classList.add('is-timeout');
    var tick = chip.querySelector('.race-tick');
    if (tick) tick.textContent = status === 'timeout' ? '⏰' : '✓';
    if (dialogue) chip.title = dialogue;
    var doneCount = botPlayers.filter(function (g) { return g.answered; }).length;
    botsUpdateArenaStatus(doneCount + '/' + botPlayers.length + ' Ghost đã hoàn thành');
}

/**
 * Vẽ lại bảng xếp hạng trực tiếp.
 * @param {boolean} reveal - true ⇒ hiện "+điểm", tăng/giảm hạng, biểu cảm & FLIP
 */
function botsRenderBoard(reveal) {
    if (!botBoardEl || !botBoardEl.isConnected) return;
    var list = botBoardEl.querySelector('.race-list');
    if (!list) return;

    var before = {};
    list.querySelectorAll('.race-chip').forEach(function (chip) {
        before[chip.dataset.id] = chip.getBoundingClientRect();
    });

    var hideScores = typeof settings !== 'undefined' && !settings.instantScore;
    var standings = botsStandings();
    list.innerHTML = '';

    standings.forEach(function (p, i) {
        var delta = reveal && p.lastDelta > 0
            ? '<span class="race-delta">+' + escapeHtml(formatPoints(p.lastDelta)) + '</span>' : '';
        var rankShift = '';
        if (reveal && !hideScores && p.rankDelta) {
            rankShift = p.rankDelta > 0
                ? '<span class="race-rank-shift is-up" title="Tăng ' + p.rankDelta + ' hạng">▲' + p.rankDelta + '</span>'
                : '<span class="race-rank-shift is-down" title="Giảm ' + Math.abs(p.rankDelta) + ' hạng">▼' + Math.abs(p.rankDelta) + '</span>';
        }
        var statusClass = p.answered && !reveal
            ? (p.lastStatus === 'timeout' ? ' has-answered is-timeout' : ' has-answered')
            : '';
        var tickIcon = p.lastStatus === 'timeout' ? '⏰' : '✓';
        var speechHtml = (reveal && !p.isMe && p.lastDialogue && p.rank <= 3)
            ? '<span class="race-speech">' + escapeHtml(p.lastDialogue) + '</span>'
            : '';

        var chip = htmlToElement(
            '<li class="race-chip' + (p.isMe ? ' is-me' : '') + statusClass + '"'
            + ' data-id="' + p.id + '"'
            + ' title="' + escapeHtml((p.personality ? p.personality + (p.lastDialogue ? ' — "' + p.lastDialogue + '"' : '') : '')) + '"'
            + ' style="--race-color:' + p.color + '">'
            + '<span class="race-rank">' + arenaRankLabel(p) + '</span>'
            + rankShift
            + '<span class="race-avatar" aria-hidden="true">' + p.avatar + '</span>'
            + '<span class="race-name">' + escapeHtml(p.name) + '</span>'
            + (!p.isMe && currentGhostMatch && currentGhostMatch.mode === 'replay' && botPlans[p.id]
                ? '<small class="race-source">' + escapeHtml(botPlans[p.id].replayLabel || 'Mô phỏng') + '</small>' : '')
            + '<span class="race-score">' + (hideScores ? '?' : escapeHtml(formatPoints(p.score))) + '</span>'
            + (hideScores ? '' : delta)
            + '<span class="race-tick" aria-hidden="true">' + tickIcon + '</span>'
            + speechHtml
            + '</li>'
        );
        if (reveal && !hideScores && p.lastDelta > 0) chip.classList.add('is-gaining');
        list.appendChild(chip);
    });

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reveal || reduce) return;
    list.querySelectorAll('.race-chip').forEach(function (chip) {
        var old = before[chip.dataset.id];
        if (!old) return;
        var now = chip.getBoundingClientRect();
        var dx = old.left - now.left;
        var dy = old.top - now.top;
        if (!dx && !dy) return;
        chip.style.transition = 'none';
        chip.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                chip.style.transition = 'transform .6s cubic-bezier(.2,.8,.2,1)';
                chip.style.transform = '';
            });
        });
    });
}

/**
 * Hạng của người chơi thật trong bảng hiện tại.
 * @returns {{rank:number, total:number}|null}
 */
function arenaRankLabel(entry) {
    return entry.tied ? 'Đồng hạng ' + entry.rank : String(entry.rank);
}

function arenaHistoryRows(rows) {
    if (!Array.isArray(rows) || rows.length < 2 || !rows.every(function (row) {
        return row && Number.isFinite(row.score) && Number.isInteger(row.correct) && row.correct >= 0 &&
            Number.isFinite(row.speedSum) && row.speedSum >= 0;
    })) return null;
    return rankArenaRows(rows);
}

function arenaMedal(rank) {
    return ['🥇','🥈','🥉'][rank - 1] || '';
}

function botsMyRank(standings) {
    if (!botPlayers.length) return null;
    standings = standings || botsStandings();
    for (var i = 0; i < standings.length; i++) {
        if (standings[i].isMe) return { rank: standings[i].rank, tied:standings[i].tied, total: standings.length };
    }
    return null;
}

/**
 * HTML bảng xếp hạng chung cuộc cho màn hình kết quả.
 * @returns {string}
 */
function botsBuildRankingHtml() {
    if (!botPlayers.length) return '';
    var standings = botsStandings();
    var mine = botsMyRank(standings);
    var beatenGhosts = mine ? standings.filter(function (row) { return row.rank > mine.rank; }).length : 0;

    var matchMeta = currentGhostMatch
        ? '<p class="ranking-meta">Chế độ: <b>'
            + (currentGhostMatch.mode === 'replay' ? 'Tái hiện lịch sử' : 'Trộn theo tính cách (70/30)')
            + '</b> · ' + (currentGhostMatch.realGhostsCount || 0) + ' Ghost lịch sử thật, '
            + (currentGhostMatch.simulatedCount || 0) + ' Ghost mô phỏng</p>'
        : '';

    var html = '<section class="result-ranking" aria-label="Bảng xếp hạng chung cuộc Ghost Arena">'
        + '<h3 class="ranking-title">👻 Bảng xếp hạng Ghost Arena</h3>'
        + (mine ? '<p class="ranking-summary">Bạn: <b>' + (mine.tied ? arenaRankLabel(mine) : 'Hạng ' + mine.rank) + '</b> trên ' + mine.total
            + ' người chơi (vượt qua <b>' + beatenGhosts + '/' + botPlayers.length + '</b> Ghost).</p>' : '')
        + matchMeta
        + '<ol class="ranking-list">';

    standings.forEach(function (p, i) {
        var timeSec = ((Number(p.totalTimeMs) || 0) / 1000).toFixed(1) + 's';
        var tag = p.isMe
            ? '<span class="ranking-tag is-me">Bạn</span>'
            : '<span class="ranking-tag ' + (p.sourceType === 'history' ? 'is-real' : 'is-sim') + '">'
                + (p.sourceType === 'history' ? 'Lịch sử' : 'Mô phỏng') + '</span>';
        var winLine = (!p.isMe && p.rank === 1 && !p.tied && p.dialogues && p.dialogues.win)
            ? '<span class="ranking-quote">“' + escapeHtml(p.dialogues.win) + '”</span>'
            : '';

        html += '<li value="' + p.rank + '" class="ranking-row' + (p.isMe ? ' is-me' : '') + (p.rank <= 3 ? ' is-top' : '') + '"'
            + ' style="--race-color:' + p.color + '">'
            + '<span class="ranking-pos">' + (arenaMedal(p.rank) || p.rank) + '</span>'
            + '<span class="race-avatar" aria-hidden="true">' + p.avatar + '</span>'
            + '<span class="ranking-name">' + escapeHtml(p.name) + ' ' + tag + (p.tied ? ' · ' + arenaRankLabel(p) : '') + winLine + '</span>'
            + '<span class="ranking-correct">' + p.correct + ' đúng · ' + timeSec + '</span>'
            + '<span class="ranking-score">' + escapeHtml(formatPoints(p.score)) + '</span>'
            + '</li>';
    });
    html += '</ol></section>';
    return html;
}

/**
 * Tạo HTML bảng tổng kết ngay sau khi chốt xong một câu hỏi đồng bộ:
 * hiển thị thứ hạng tốc độ (ai trả lời nhanh nhất), mốc thời gian hoàn thành,
 * trạng thái đúng/sai/hết giờ và điểm nhận được ở mốc đó.
 * @param {Object} block
 * @param {number} index
 * @param {Object} playerSub - { usedTimeMs, isCorrect, isTimeout, partialRatio }
 * @param {number} playerEarned
 * @returns {string}
 */
function botsBuildRoundSummaryHtml(block, index, playerSub, playerEarned) {
    if (!botPlayers.length) return '';

    var limit = toSafeNumber(block && block.data && block.data.timeLimit);
    var timed = typeof settings !== 'undefined' && settings.useTimer && limit > 0;
    var hideScores = typeof settings !== 'undefined' && !settings.instantScore;

    var meUsedMs = playerSub && typeof playerSub.usedTimeMs === 'number' ? playerSub.usedTimeMs : 0;
    var meTimeout = !!(playerSub && playerSub.isTimeout);
    var meCorrect = !!(playerSub && playerSub.isCorrect);
    var mePartial = !meTimeout && !meCorrect && (Number(playerEarned) || 0) > 0;
    var meStatus = meTimeout ? 'timeout' : (meCorrect ? 'correct' : (mePartial ? 'partial' : 'wrong'));

    var rows = [{
        id: 'me',
        name: BOT_ME_NAME,
        avatar: '⭐',
        color: '#4c97ff',
        isMe: true,
        usedTimeMs: meTimeout ? (limit * 1000) : meUsedMs,
        isTimeout: meTimeout,
        status: meStatus,
        earned: Number(playerEarned) || 0,
        totalScore: typeof playerScore !== 'undefined' ? playerScore : 0
    }];

    botPlayers.forEach(function (bot) {
        rows.push({
            id: bot.id,
            name: bot.name,
            avatar: bot.avatar,
            color: bot.color,
            isMe: false,
            usedTimeMs: Number(bot.lastFinishTimeMs) || 0,
            isTimeout: !!bot.lastIsTimeout || bot.lastStatus === 'timeout',
            status: bot.lastStatus || 'wrong',
            earned: Number(bot.lastDelta) || 0,
            totalScore: Number(bot.score) || 0
        });
    });

    // Sắp xếp theo tốc độ: chưa hết giờ đứng trên, sau đó thời gian trả lời tăng dần (nhanh nhất trước),
    // bằng thời gian thì người trả lời đúng/điểm cao hơn đứng trên
    rows.sort(function (a, b) {
        if (a.isTimeout !== b.isTimeout) return a.isTimeout ? 1 : -1;
        if (Math.abs(a.usedTimeMs - b.usedTimeMs) > 10) return a.usedTimeMs - b.usedTimeMs;
        if (Math.abs(b.earned - a.earned) > 0.01) return b.earned - a.earned;
        return (b.isMe ? 1 : 0) - (a.isMe ? 1 : 0);
    });

    // Tìm người trả lời đúng nhanh nhất (hoặc nhanh nhất không hết giờ nếu không ai đúng)
    var fastestCorrect = null;
    for (var f = 0; f < rows.length; f++) {
        if (!rows[f].isTimeout && rows[f].status === 'correct') { fastestCorrect = rows[f].id; break; }
    }
    var fastestAny = (!rows[0].isTimeout) ? rows[0].id : null;
    var fastestId = fastestCorrect || fastestAny;

    var statusLabel = {
        correct: '✅ Đúng',
        partial: '🟡 Một phần',
        wrong: '❌ Sai',
        timeout: '⏰ Hết giờ'
    };

    var rowsHtml = rows.map(function (r, idx) {
        var timeText = r.isTimeout ? '⏰ Hết giờ' : ((r.usedTimeMs / 1000).toFixed(1) + 's');
        var fastBadge = (r.id === fastestId)
            ? '<span class="grs-fastest-badge">⚡ Nhanh nhất</span>'
            : '';
        var earnedText = hideScores ? '?' : ('+' + escapeHtml(formatPoints(r.earned)));
        var totalText = hideScores ? '?' : escapeHtml(formatPoints(r.totalScore));
        return '<tr class="grs-row' + (r.isMe ? ' is-me' : '') + (r.id === fastestId ? ' is-fastest' : '') + '">'
            + '<td class="grs-pos">' + (idx + 1) + '</td>'
            + '<td class="grs-player">'
            +   '<span class="grs-avatar" aria-hidden="true">' + r.avatar + '</span>'
            +   '<span class="grs-name">' + escapeHtml(r.name) + '</span>'
            +   fastBadge
            + '</td>'
            + '<td class="grs-time">' + timeText + '</td>'
            + '<td class="grs-status is-' + r.status + '">' + (statusLabel[r.status] || r.status) + '</td>'
            + '<td class="grs-earned">' + earnedText + '</td>'
            + '<td class="grs-total">' + totalText + '</td>'
            + '</tr>';
    }).join('');

    return '<section class="ghost-round-summary" id="ghost-round-summary" aria-label="Kết quả câu hỏi">'
        + '<div class="grs-header">'
        +   '<span class="grs-title">📊 Bảng xếp hạng câu ' + (index + 1) + ' (tốc độ &amp; điểm mốc)</span>'
        +   '<span class="grs-limit">' + (timed ? ('Giới hạn ' + limit + 's') : 'Không giới hạn giờ') + '</span>'
        + '</div>'
        + '<div class="grs-table-wrap">'
        +   '<table class="grs-table">'
        +     '<thead><tr>'
        +       '<th>#</th><th>Người chơi</th><th>Mốc thời gian</th><th>Kết quả</th><th>Điểm mốc</th><th>Tổng điểm</th>'
        +     '</tr></thead>'
        +     '<tbody>' + rowsHtml + '</tbody>'
        +   '</table>'
        + '</div>'
        + '<div class="grs-actions" id="ghost-round-actions"></div>'
        + '</section>';
}
