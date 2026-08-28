/* Design: 午夜档案室｜对话优先、暗底暖光、档案化信息。答案输入进入结算，汤面与汤底始终绑定当前案件。 */
import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { ChevronRight, Lightbulb, LockKeyhole, MessageCircle, RotateCcw, Send, Sparkles, Target, X } from "lucide-react";

const keeperAvatar = "/manus-storage/keeper-avatar_d96d51aa.png";
const brandMark = "/manus-storage/turtle-soup-mark_c2dedf31.png";
const visualTarget = "/manus-storage/turtle-soup-visual-target_71e047ca.png";

type JudgeAnswer = "是" | "不是" | "无关";
type Message = { speaker: "keeper" | "player"; text: string; tag?: string; answer?: JudgeAnswer; pending?: boolean };
type SoupCase = { title: string; surface: string[]; truth: string; answerHint: string; questions: string[]; keywords: string[] };
type Settlement = { verdict: "正确" | "部分正确" | "未命中"; truth: string; roast: string; performance: string; style: string };

const FIXED_CASE: SoupCase = {
  title: "270万消防整改预算的异议书",
  surface: ["2026年8月，星城映象小区业主对一项270万元的消防整改项目提出异议，并提交了书面异议书。", "奇怪的是，他们并不是反对消防整改，也不是认为项目完全没有必要。"],
  truth: "业主发现，这项270万元消防整改预算中，地下车库部分按15%计入，地面部分按85%计入。业主认为地下车库与地面部分的实际整改内容、工程量或费用分配依据存在问题，因此对“地下车库15%、地面部分85%”这一比例提出异议，并提交了书面异议书。",
  answerHint: "关键词：地下车库、地面部分、15%、85%、预算比例、异议书",
  questions: ["业主反对消防整改吗？", "异议和预算比例有关吗？", "地下车库的比例是15%吗？"],
  keywords: ["星城映象", "消防整改", "270万", "地下车库", "地面", "15%", "85%", "异议书", "预算"],
};

function starterMessages(soup: SoupCase): Message[] {
  return [
    { speaker: "keeper", text: "晚上好。别看汤面只有几句话，真正的故事通常藏在一句没被问到的话里。", tag: "老王 · 出题人" },
    { speaker: "keeper", text: `本局是「${soup.title}」。你可以问我任何问题，我只会回答：是、不是，或者——无关。` },
  ];
}

export default function Home() {

  const [caseIndex, setCaseIndex] = useState(0);
  const [generatedCases, setGeneratedCases] = useState<SoupCase[]>([]);
  const currentCase = caseIndex === 0 ? FIXED_CASE : generatedCases[caseIndex - 1];
  const [messages, setMessages] = useState<Message[]>(() => starterMessages(FIXED_CASE));
  const [question, setQuestion] = useState("");
  const [clues, setClues] = useState<string[]>([]);
  const [score, setScore] = useState(18);
  const [turn, setTurn] = useState(2);
  const [finished, setFinished] = useState(false);
  const [answerCorrect, setAnswerCorrect] = useState<boolean | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showRoast, setShowRoast] = useState(false);
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [settlementError, setSettlementError] = useState("");
  const [questionError, setQuestionError] = useState("");
  const [lastQuestionForRetry, setLastQuestionForRetry] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [highlightedClue, setHighlightedClue] = useState("");
  const messageListRef = useRef<HTMLDivElement>(null);
  const gameSessionRef = useRef(0);
  const settlementSessionRef = useRef<number | null>(null);
  const settleMutation = trpc.turtleSoup.settle.useMutation();
  const questionMutation = trpc.turtleSoup.judgeQuestion.useMutation();
  const generateCaseMutation = trpc.turtleSoup.generateCase.useMutation();
  const [caseError, setCaseError] = useState("");
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [profileCollapsed, setProfileCollapsed] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const updateKeyboardInset = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setKeyboardInset(inset > 80 ? inset : 0);
    };
    updateKeyboardInset();
    viewport.addEventListener("resize", updateKeyboardInset);
    viewport.addEventListener("scroll", updateKeyboardInset);
    return () => {
      viewport.removeEventListener("resize", updateKeyboardInset);
      viewport.removeEventListener("scroll", updateKeyboardInset);
    };
  }, []);

  useEffect(() => {
    if (keyboardInset <= 0) {
      setProfileCollapsed(false);
      return;
    }
    const input = document.querySelector<HTMLInputElement>(".composer input");
    input?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [keyboardInset]);

  const listedClues = useMemo(() => {
    const merged = [...clues];
    for (const message of messages) {
      if (message.speaker === "keeper" && message.answer === "是") {
        const derived = `已确认：${message.text}`.slice(0, 120);
        if (!merged.includes(derived)) merged.push(derived);
      }
    }
    return merged;
  }, [clues, messages]);
  const progress = Math.min(92, 24 + listedClues.length * 18);
  const hintText = useMemo(() => (listedClues.length === 0 ? "还没有被盖章的线索" : `${listedClues.length} 条线索已归档`), [listedClues.length]);
  const visibleMessages = historyOpen ? messages : messages.slice(-4);

  useEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    if (keyboardInset > 0) {
      const lastMessage = list.querySelector<HTMLElement>(".message-row:last-of-type");
      lastMessage?.scrollIntoView({ block: "center", behavior: "smooth" });
    } else {
      list.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
    }
  }, [messages, questionMutation.isPending, keyboardInset]);

  function describeAgnesError(error: { message?: string }, fallback: string) {
    const message = error.message ?? "";
    if (message.includes("AGNES_TIMEOUT")) return "Agnes 思考时间较长，已超时。请点击重试，游戏不会丢失本局记录。";
    if (message.includes("AGNES_RATE_LIMIT")) return "Agnes 当前请求较多，请稍等片刻后重试。";
    if (message.includes("AGNES_UPSTREAM_")) return "Agnes 暂时没有稳定返回，请点击重试。";
    return fallback;
  }

  function requestSettlement(playerAnswer: string | undefined, transcript: Message[], openImmediately = false) {
    const sessionId = gameSessionRef.current;
    if (settlementSessionRef.current === sessionId) return;
    settlementSessionRef.current = sessionId;
    setFinished(true);
    setSettlement(null);
    setSettlementError("");
    setShowRoast(openImmediately);
    settleMutation.mutate({
      title: currentCase.title,
      surface: currentCase.surface,
      truth: currentCase.truth,
      playerAnswer,
      transcript: transcript.map(({ speaker, text }) => ({ speaker, text })),
    }, {
      onSuccess: (data) => {
        if (sessionId !== gameSessionRef.current) return;
        setSettlement(data);
        if (data.verdict === "正确") {
          // A correct final answer starts the roast automatically; no second click is required.
          setFinished(true);
          setShowRoast(true);
        }
      },
      onError: (error) => { if (sessionId === gameSessionRef.current) setSettlementError(describeAgnesError(error, "Agnes 暂时没有返回结算结果，请稍后重试本局结算。")); },
    });
  }

  function askQuestion(text: string) {
    const clean = text.trim();
    if (!clean || finished || questionMutation.isPending) return;
    setQuestionError("");
    const isAnswerIntent = /答案|给出答案|我猜|我认为|真相|汤底|揭晓|应该是/.test(clean);
    if (isAnswerIntent) {
      const nextMessages: Message[] = [...messages, { speaker: "player", text: clean }, { speaker: "keeper", text: "收到。你提交的是答案，正在请求 Agnes 进行答案判定和本局结算。" }];
      setMessages(nextMessages);
      setQuestion("");
      requestSettlement(clean, nextMessages);
      return;
    }

    const sessionId = gameSessionRef.current;
    const nextMessages: Message[] = [...messages, { speaker: "player", text: clean }, { speaker: "keeper", text: "Agnes 正在分析你的问题…", tag: "AGNES · 分析中", pending: true }];
    setMessages(nextMessages);
    setLastQuestionForRetry(clean);
    setQuestion("");
    questionMutation.mutate({
      title: currentCase.title,
      surface: currentCase.surface,
      truth: currentCase.truth,
      question: clean,
      transcript: messages.map(({ speaker, text }) => ({ speaker, text })),
    }, {
      onSuccess: (data) => {
        if (sessionId !== gameSessionRef.current) return;
        setMessages((current) => current.map((message, index) => index === current.length - 1 && message.pending ? { speaker: "keeper", answer: data.answer, text: data.explanation, tag: "老王 · 出题人", pending: false } : message));
        const clue = data.clue || (data.answer === "是" ? `已确认：${data.explanation}`.slice(0, 120) : "");
        if (clue) { setClues((current) => current.includes(clue) ? current : [...current, clue]); setHighlightedClue(clue); }
        setTurn((value) => value + 1);
        setScore((value) => Math.max(0, value + (data.answer === "是" ? 9 : data.answer === "无关" ? 2 : 5)));
      },
      onError: (error) => { if (sessionId !== gameSessionRef.current) return; setMessages((current) => current.map((message, index) => index === current.length - 1 && message.pending ? { ...message, text: "Agnes 暂时没有完成判断，请点击下方重试。", tag: "AGNES · 暂停" } : message)); setQuestionError(describeAgnesError(error, "老王暂时无法回答。你可以再次提交这个问题，或者稍后重试。")); },
    });
  }

  function retryLastQuestion() {
    const clean = lastQuestionForRetry.trim();
    if (!clean || questionMutation.isPending) return;
    const sessionId = gameSessionRef.current;
    setQuestionError("");
    setMessages((current) => [...current, { speaker: "keeper", text: "Agnes 正在重新核对这个问题…", tag: "AGNES · 分析中", pending: true }]);
    questionMutation.mutate({
      title: currentCase.title,
      surface: currentCase.surface,
      truth: currentCase.truth,
      question: clean,
      transcript: messages.slice(0, -1).map(({ speaker, text }) => ({ speaker, text })),
    }, {
      onSuccess: (data) => {
        if (sessionId !== gameSessionRef.current) return;
        setMessages((current) => current.map((message, index) => index === current.length - 1 && message.pending ? { speaker: "keeper", answer: data.answer, text: data.explanation, tag: "老王 · 出题人", pending: false } : message));
        const clue = data.clue || (data.answer === "是" ? `已确认：${data.explanation}`.slice(0, 120) : "");
        if (clue) { setClues((current) => current.includes(clue) ? current : [...current, clue]); setHighlightedClue(clue); }
        setTurn((value) => value + 1);
        setScore((value) => Math.max(0, value + (data.answer === "是" ? 9 : data.answer === "无关" ? 2 : 5)));
      },
      onError: (error) => { if (sessionId !== gameSessionRef.current) return; setMessages((current) => current.map((message, index) => index === current.length - 1 && message.pending ? { ...message, text: "Agnes 还是没有完成判断，请再试一次。", tag: "AGNES · 暂停" } : message)); setQuestionError(describeAgnesError(error, "老王还是没有回应，请再试一次。")); },
    });
  }

  function finishGame() {
    if (finished) { setShowRoast(true); return; }
    const nextMessages: Message[] = [...messages, { speaker: "keeper", text: "好，先到这里。正在请求 Agnes 生成本局结算。" }];
    setMessages(nextMessages);
    requestSettlement(undefined, nextMessages, true);
  }

  function resetGame(nextIndex: number, nextCase: SoupCase) {
    gameSessionRef.current += 1;
    settlementSessionRef.current = null;
    setCaseIndex(nextIndex);
    setMessages(starterMessages(nextCase));
    setQuestion("");
    setLastQuestionForRetry("");
    setHistoryOpen(false);
    setHighlightedClue("");
    setClues([]);
    setScore(18);
    setTurn(2);
    setFinished(false);
    setAnswerCorrect(null);
    setSettlement(null);
    setSettlementError("");
    setShowRoast(false);
  }

  function restart() {
    if (currentCase) resetGame(caseIndex, currentCase);
  }

  function changeCase() {
    if (generateCaseMutation.isPending) return;
    setCaseError("");
    const nextIndex = caseIndex + 1;
    const cachedCase = generatedCases[nextIndex - 1];
    if (cachedCase) {
      resetGame(nextIndex, cachedCase);
      return;
    }
    generateCaseMutation.mutate({ excludedTitles: [FIXED_CASE.title, ...generatedCases.map((item) => item.title)] }, {
      onSuccess: (nextCase) => {
        setGeneratedCases((current) => [...current, nextCase]);
        resetGame(nextIndex, nextCase);
      },
      onError: (error) => setCaseError(describeAgnesError(error, "Agnes 暂时没有生成新汤面，请点击重试。")),
    });
  }

  if (!currentCase) return null;

  return (
    <main className={`game-shell ${keyboardInset > 0 ? "keyboard-open" : ""}`} style={{ backgroundImage: `linear-gradient(90deg, rgba(8, 19, 34, .98) 0%, rgba(8, 19, 34, .91) 30%, rgba(8, 19, 34, .68) 68%, rgba(8, 19, 34, .88) 100%), url(${visualTarget})` }}>
      <div className="game-grid">
        <aside className={`profile-rail ${profileCollapsed ? "profile-collapsed" : ""}`}><div className="brand-lockup profile-brand"><div className="brand-mark"><img src={brandMark} alt="海龟汤标记" /></div><div><span className="eyebrow">NIGHT SHIFT / 07</span><strong>海龟汤 · 锐评局</strong></div></div><div className="rail-kicker">本局出题人</div><div className="portrait-wrap"><span className="portrait-fallback">老王</span><img src={keeperAvatar} alt="老王头像" style={{ display: "none" }} /><span className="online-dot" /></div><div className="profile-clues"><div className="profile-section-title"><span>已得到线索</span><b>{listedClues.length}</b></div>{listedClues.length ? listedClues.map((clue) => <div className={`profile-clue ${highlightedClue === clue ? "clue-highlight" : ""}`} key={clue}>{clue}</div>) : <p className="profile-empty">还没有被盖章的线索</p>}</div><div className="profile-hint"><Lightbulb size={14} /><span>建议用“是 / 不是”提问<br />输入“给出答案”可直接结算</span></div><button className="finish-button profile-finish" onClick={() => finished ? setShowRoast(true) : finishGame()}>本局结束</button><div className="profile-actions"><button className="reset-button profile-reset" onClick={restart}><RotateCcw size={14} /> 重新开局</button><button className="reset-button profile-change" onClick={changeCase} disabled={generateCaseMutation.isPending}><ChevronRight size={14} /> {generateCaseMutation.isPending ? "Agnes 出题中…" : "更换面汤"}</button></div></aside>

        <section className="conversation-stage"><div className="stage-heading"><div><span className="eyebrow accent">CASE FILE / 日常异闻</span><h2>{currentCase.title}</h2></div><div className="mystery-seal"><LockKeyhole size={16} /><span>汤底锁定</span></div></div>          {caseError && <div className="case-error" role="alert">{caseError}<button onClick={changeCase}>重试获取汤面</button></div>}<div className="soup-card"><div className="soup-label">汤面 / SURFACE</div>{currentCase.surface.map((line) => <p key={line}>{line}</p>)}<div className="soup-caption"><span /> 故事还没有结束，问出那句关键的话</div></div>
          <div className="history-toolbar"><div className="toolbar-actions"><button className="toolbar-action toolbar-finish" onClick={() => finished ? setShowRoast(true) : finishGame()}>本局结束</button><button className="toolbar-action" onClick={restart}><RotateCcw size={14} /> 重新开局</button><button className="toolbar-action" onClick={changeCase} disabled={generateCaseMutation.isPending}><ChevronRight size={14} /> {generateCaseMutation.isPending ? "Agnes 出题中…" : "更换面汤"}</button></div><span><MessageCircle size={14} /> 对话记录 <small>{messages.filter((message) => message.speaker === "player").length} 个问题</small></span><button onClick={() => setHistoryOpen((value) => !value)}>{historyOpen ? "收起历史" : messages.length > 4 ? `展开历史（${messages.length - 4}）` : "全部记录"}</button></div><div className="conversation-log"><div ref={messageListRef} className="message-list" aria-live="polite" aria-label="与老王的对话记录">{visibleMessages.map((message, index) => message.speaker === "keeper" ? <div className={`message-row keeper-row ${message.pending ? "pending-row" : ""}`} key={`${message.text}-${index}`}><span className="tiny-avatar tiny-avatar-fallback">王</span><div className="message-bundle"><span className="speaker-name">老王 <small>{message.tag ?? "出题人"}</small>{message.pending && <span className="thinking-dots"><i /> <i /> <i /></span>}{message.answer && <b className={`answer-badge badge-${message.answer}`}>{message.answer}</b>}</span><div className="bubble keeper-bubble">{message.text}</div></div></div> : <div className="message-row player-row" key={`${message.text}-${index}`}><div className="message-bundle"><span className="speaker-name">你 <small>调查员</small></span><div className="bubble player-bubble">{message.text}</div></div><div className="player-chip">YOU</div></div>)}{!historyOpen && messages.length > visibleMessages.length && <div className="history-collapsed">上方已折叠 {messages.length - visibleMessages.length} 条早期记录</div>}{finished && <div className="roast-preview"><Sparkles size={16} /><span>结算室已准备好你的本局结算</span><ChevronRight size={16} /></div>}</div></div>
          {!finished ? <div className="composer"><div className="composer-label"><MessageCircle size={14} /> 写下你的问题 <span>{questionMutation.isPending ? "Agnes 正在分析你的问题…" : "建议用“是 / 不是”提问；输入“给出答案”可直接结算"}</span></div><div className="input-row"><input disabled={questionMutation.isPending} value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => event.key === "Enter" && askQuestion(question)} placeholder="比如：这件事和邻居有关吗？" /><button className="send-button" disabled={questionMutation.isPending} onClick={() => askQuestion(question)} aria-label="发送问题">{questionMutation.isPending ? "…" : <Send size={17} />}</button></div>{questionError && <div className="question-error">{questionError} <button className="question-retry" onClick={retryLastQuestion}>重试本题</button></div>}</div> : null}
        </section>

        
      </div>


      {showRoast && <div className="modal-backdrop" onClick={() => !settleMutation.isPending && setShowRoast(false)}><div className="roast-modal" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => !settleMutation.isPending && setShowRoast(false)}><X size={18} /></button><div className="roast-tag"><Sparkles size={14} /> AI ROAST REPORT / 本局结算</div>{settleMutation.isPending ? <div className="settlement-loading"><div className="settlement-sigil"><div className="loading-orbit" /><span>结算中</span></div><h2>Agnes 正在分析你的提问记录…</h2><p>正在整理问题路径、线索命中率和答案表达，马上揭晓本局结果。</p></div> : settlementError ? <div className="settlement-error"><h2>结算暂时卡住了</h2><p>{settlementError}</p><button className="retry-button" onClick={() => requestSettlement(undefined, messages)}>重试请求</button></div> : settlement ? <><div className={`verdict-pill verdict-${settlement.verdict}`}>{settlement.verdict}</div><h2>老王的本局结算</h2><p className="roast-lead">本局你递出了 <strong>{messages.filter((message) => message.speaker === "player").length}</strong> 个问题，收集了 <strong>{listedClues.length}</strong> 条线索。Agnes 已完成本局分析。</p><div className="roast-score-grid"><div><span>推理表现</span><strong>{settlement.performance}</strong></div><div><span>提问风格</span><strong>{settlement.style}</strong></div></div><div className="roast-quote">“{settlement.roast}”</div><div className="truth-box"><div className="eyebrow accent">ANSWER / 汤底</div><p>{settlement.truth}</p><p className="answer-hint">{currentCase.answerHint}</p></div><button className="restart-large" onClick={changeCase} disabled={generateCaseMutation.isPending}><RotateCcw size={15} /> {generateCaseMutation.isPending ? "Agnes 出题中…" : "更换面汤"}</button></> : null}</div></div>}

      {showRules && <div className="modal-backdrop" onClick={() => setShowRules(false)}><div className="rules-modal" onClick={(event) => event.stopPropagation()}><button className="modal-close" onClick={() => setShowRules(false)}><X size={18} /></button><span className="eyebrow accent">THE FINE PRINT</span><h2>锐评，不是判决。</h2><p>结算会根据你在本局中的真实提问和答案意图生成，只吐槽本局玩法，不对现实中的你下结论。</p><div className="rule-row"><span>01</span><p>输入“给出答案”“我猜”等表达，会直接进入结算。</p></div><div className="rule-row"><span>02</span><p>汤底只在结算弹窗中展示，且始终对应当前汤面。</p></div></div></div>}
    </main>
  );
}
