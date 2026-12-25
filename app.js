"use strict";

const { subjects, units } = TrainBank;
const questions = new Map(units.flatMap(unit => unit.questions.map(question => [question.id, { ...question, unit }])));
const grades = { 1: "一年級", 2: "二年級", 3: "三年級" };
const storeKey = "adventure-train-v1";
const main = document.getElementById("app");
const reviewCount = document.getElementById("review-count");
let storageNotice = "";
let state = load();
let view = "home";
let round = null;

function fresh() {
  return { grade: 1, stats: {}, passed: [], wrong: [] };
}

function load() {
  try {
    const value = JSON.parse(localStorage.getItem(storeKey));
    if (value && grades[value.grade] && value.stats && Array.isArray(value.passed) && Array.isArray(value.wrong)) {
      return value;
    }
  } catch {
    storageNotice = "此瀏覽器暫時無法讀取進度。";
  }
  return fresh();
}

function save() {
  try {
    localStorage.setItem(storeKey, JSON.stringify(state));
  } catch {
    storageNotice = "此瀏覽器無法儲存進度，關閉頁面後會遺失本次紀錄。";
  }
}

function shuffle(source) {
  const items = [...source];
  for (let index = items.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

function gradeUnits() {
  return units.filter(unit => unit.grade === state.grade);
}

function gradeTabs() {
  return `<div class="grade-tabs" role="group" aria-label="年級">${Object.entries(grades).map(([id, label]) =>
    `<button type="button" data-grade="${id}" aria-pressed="${Number(id) === state.grade}">${label}</button>`).join("")}</div>`;
}

function isOpen(unit) {
  const route = units.filter(item => item.grade === unit.grade && item.subject === unit.subject);
  return route[0] === unit || state.passed.includes(route[0].id);
}

function mixedReady() {
  return Object.keys(subjects).every(subject =>
    gradeUnits().some(unit => unit.subject === subject && state.passed.includes(unit.id)));
}

function home() {
  const sections = Object.entries(subjects).map(([id, subject]) => {
    const route = gradeUnits().filter(unit => unit.subject === id);
    const cleared = route.filter(unit => state.passed.includes(unit.id)).length;
    return `<article class="station ${subject.color}">
      <header><span class="station-icon" aria-hidden="true">${subject.icon}</span><h3>${subject.label}</h3><span class="station-count">${cleared} / ${route.length} 通關</span></header>
      <div class="track">${route.map((unit, index) => {
        const locked = !isOpen(unit);
        const passed = state.passed.includes(unit.id);
        return `<button type="button" class="stop" data-unit="${unit.id}" ${locked ? "disabled" : ""}>
          <span class="stop-number" aria-hidden="true">${passed ? "✓" : index + 1}</span>
          <span><strong>${unit.title}</strong><small>${locked ? "通過上一站解鎖" : passed ? "已通關，可再練" : "5 題練習"}</small></span>
          <span class="stop-arrow" aria-hidden="true">${locked ? "🔒" : "→"}</span>
        </button>`;
      }).join("")}</div></article>`;
  }).join("");
  const first = gradeUnits().find(unit => isOpen(unit) && !state.passed.includes(unit.id)) || gradeUnits()[0];
  return `<section class="hero">
      <div class="hero-copy"><span class="hero-tag">🚩 小一至小三學習冒險</span>
      <h1>探險列車</h1><p>穿越三座學習站，<br>用答對的題目開啟下一段旅程。</p>
      <button type="button" class="primary" data-unit="${first.id}">開始旅程 <span aria-hidden="true">→</span></button></div>
      <img class="hero-art" src="./train-hero.png" alt="一列彩色小火車穿過晴朗的草原" fetchpriority="high">
    </section>
    <section aria-labelledby="route-title">
      <div class="section-head"><div><h2 id="route-title">選擇你的路線</h2><p>每站答對 4 題即可通關</p></div>${gradeTabs()}</div>
      <div class="stations">${sections}</div>
    </section>
    <section class="mixed">
      <div><h2>三科聯合探險</h2><p>${mixedReady() ? "隨機挑戰三科各 2 題，答對 5 題即可取得探險章。" : "每科各通過一站，即可開始聯合探險。"}</p></div>
      <button class="secondary" type="button" data-mixed ${mixedReady() ? "" : "disabled"}>${state.passed.includes("mixed-" + state.grade) ? "再挑戰 →" : mixedReady() ? "出發 →" : "尚未解鎖"}</button>
    </section>`;
}

function render(focus = true) {
  const views = { home, review, parents, quiz, result };
  main.innerHTML = views[view]() + (storageNotice ? `<p class="system-note" role="status">${storageNotice}</p>` : "");
  const count = pending().length;
  reviewCount.hidden = count === 0;
  reviewCount.textContent = count;
  for (const link of document.querySelectorAll("nav [data-view]")) {
    if (link.dataset.view === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (focus) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function go(destination) {
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  view = destination;
  render();
}

function begin(title, id, items, threshold, practice = false) {
  round = {
    title, id, items: items.map(question => ({ ...question, options: shuffle(question.options) })),
    threshold, practice, index: 0, score: 0, reply: null, soundFallback: false
  };
  go("quiz");
}

function quiz() {
  const question = round.items[round.index];
  const { reply, index, items } = round;
  const listening = question.sound ? `<div class="sound">
    <button class="secondary" type="button" data-sound>🔊 播放音訊</button>
    <button class="text-button" type="button" data-transcript>改用文字提示</button>
    <span id="sound-message" role="status">${round.soundFallback ? `文字提示 ${question.sound}` : ""}</span></div>` : "";
  const options = question.options.length
    ? `<div class="answers">${question.options.map((option, position) => {
      const marked = reply && (option === question.answer ? " correct" : option === reply.value ? " incorrect" : "");
      return `<button type="button" class="answer${marked || ""}" data-option="${position}" ${reply ? "disabled" : ""}><span>${"ABC"[position]}</span>${option}</button>`;
    }).join("")}</div>`
    : reply
      ? `<p class="filled">你的答案 ${reply.value}</p>`
      : `<form id="numeric-form"><label for="number-answer">填入數字</label><div class="number-entry">
          <input id="number-answer" name="answer" inputmode="numeric" pattern="[0-9０-９]+" maxlength="5" required autocomplete="off">
          <button type="submit" class="primary">送出答案</button></div></form>`;
  return `<section class="game">
    <button type="button" class="text-button back" data-leave>← 離開本輪</button>
    <div class="section-head"><h1>${round.title}</h1><span class="pill">第 ${index + 1} / ${items.length} 題</span></div>
    <progress max="${items.length}" value="${index + (reply ? 1 : 0)}" aria-label="本輪進度"></progress>
    <article class="question"><span class="subject-tag ${subjects[question.unit.subject].color}">${subjects[question.unit.subject].label}</span>
    <h2>${question.prompt}</h2>${listening}${options}
    ${reply ? `<div class="feedback ${reply.correct ? "correct" : "incorrect"}" role="status">
      <strong>${reply.correct ? "答對了！" : "正確答案是 " + question.answer}</strong><p>${question.explanation}</p>
    </div><button type="button" class="primary next" data-next>${index + 1 === items.length ? "查看結果" : "下一題"} →</button>` : ""}</article>
    </section>`;
}

function record(value) {
  if (!round || round.reply) return;
  const question = round.items[round.index];
  const correct = value === question.answer;
  round.reply = { value, correct };
  if (correct) round.score++;
  const stats = state.stats[question.unit.id] ||= { total: 0, correct: 0 };
  stats.total++;
  if (correct) stats.correct++;
  if (!correct && !state.wrong.includes(question.id)) state.wrong.push(question.id);
  if (correct && round.practice) state.wrong = state.wrong.filter(id => id !== question.id);
  save();
  render(false);
  main.querySelector("[data-next]")?.focus();
}

function pending() {
  return state.wrong.map(id => questions.get(id)).filter(Boolean);
}

function review() {
  const list = pending().filter(question => question.unit.grade === state.grade);
  const counts = gradeUnits().map(unit => [unit, list.filter(question => question.unit === unit).length]).filter(([, count]) => count);
  return `<section class="subpage"><div class="section-head"><div><h1>錯題重練</h1>
      <p>答對一題，就把它移出待複習清單。</p></div>${gradeTabs()}</div>
      <div class="panel">${list.length ? `<h2>${list.length} 題待複習</h2><ul class="plain-list">${counts.map(([unit, count]) =>
        `<li><span>${subjects[unit.subject].label} · ${unit.title}</span><strong>${count} 題</strong></li>`).join("")}</ul>
        <button type="button" class="primary" data-review>開始重練 →</button>` :
        `<h2>這個年級目前沒有待複習題目</h2><p>練習時答錯的題目會出現在這裡。</p>
          <button type="button" class="secondary" data-view="home">回路線圖</button>`}</div></section>`;
}

function accuracy(correct, total) {
  return total ? Math.round(100 * correct / total) + "%" : "—";
}

function parents() {
  const route = gradeUnits();
  const entries = route.map(unit => [unit, state.stats[unit.id] || { total: 0, correct: 0 },
    pending().filter(question => question.unit === unit).length]);
  const total = entries.reduce((sum, [, stats]) => sum + stats.total, 0);
  const correct = entries.reduce((sum, [, stats]) => sum + stats.correct, 0);
  const cleared = route.filter(unit => state.passed.includes(unit.id)).length;
  return `<section class="subpage"><div class="section-head"><div><h1>家長進度</h1>
      <p>依年級查看每個單元的練習和複習情況。</p></div>${gradeTabs()}</div>
      <div class="metrics">
        <article><span>累計作答</span><strong>${total} 題</strong></article>
        <article><span>整體正確率</span><strong>${accuracy(correct, total)}</strong></article>
        <article><span>已通過站點</span><strong>${cleared} / ${route.length}</strong></article></div>
      <div class="panel"><h2>單元成績</h2><div class="table-wrap"><table><thead>
        <tr><th scope="col">科目與單元</th><th scope="col">作答</th><th scope="col">正確率</th><th scope="col">待複習</th><th scope="col">通關</th></tr></thead>
        <tbody>${entries.map(([unit, stats, wrong]) => `<tr><th scope="row">${subjects[unit.subject].label} · ${unit.title}</th>
          <td>${stats.total}</td><td>${accuracy(stats.correct, stats.total)}</td><td>${wrong}</td>
          <td>${state.passed.includes(unit.id) ? "已通關" : "—"}</td></tr>`).join("")}</tbody></table></div></div>
      <div class="panel parents-foot"><p>各科作答數包含重練與聯合探險。每台裝置與瀏覽器獨立保存進度。</p>
      <button class="secondary" type="button" data-export>匯出進度</button></div></section>`;
}

function result() {
  const passed = round.score >= round.threshold;
  return `<section class="game result"><div class="panel">
    <span class="result-icon" aria-hidden="true">${passed ? "🏅" : "🚂"}</span><h1>${
      round.practice ? "複習完成" : passed ? "通關成功！" : "再試一次就更熟練"}</h1>
    <p>答對 <strong>${round.score} / ${round.items.length}</strong> 題</p>
    <p>${round.practice ? "答對的題目已移出待複習清單。" :
      passed ? "進度已記在你的路線圖。" : `通關需要答對 ${round.threshold} 題，答錯的題目已收進錯題清單。`}</p>
    <div class="actions"><button class="primary" type="button" data-view="home">回路線圖</button>
    <button class="secondary" type="button" data-view="review">查看錯題</button></div></div></section>`;
}

function exportProgress() {
  const report = { version: 1, savedAt: new Date().toISOString(), ...state };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "探險列車_學習進度.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function play(question) {
  const message = document.getElementById("sound-message");
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    message.textContent = "此瀏覽器不支援語音，請改用文字提示。";
    return;
  }
  window.speechSynthesis.cancel();
  const voice = new SpeechSynthesisUtterance(question.sound);
  voice.lang = "en-US";
  voice.rate = 0.78;
  voice.onerror = event => {
    if (!["interrupted", "canceled"].includes(event.error)) message.textContent = "音訊未能播放，可改用文字提示。";
  };
  window.speechSynthesis.speak(voice);
}

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  const data = button.dataset;
  if (data.view) go(data.view);
  if (data.grade) {
    state.grade = Number(data.grade);
    save();
    render(false);
    main.querySelector(`[data-grade="${state.grade}"]`)?.focus();
  }
  if (data.unit) {
    const unit = gradeUnits().find(item => item.id === data.unit);
    if (unit && isOpen(unit)) begin(unit.title, unit.id, shuffle(unit.questions.map(item => questions.get(item.id))).slice(0, 5), 4);
  }
  if (data.mixed !== undefined && mixedReady()) {
    const items = Object.keys(subjects).flatMap(subject => shuffle(gradeUnits().filter(unit => unit.subject === subject)
      .flatMap(unit => unit.questions.map(item => questions.get(item.id)))).slice(0, 2));
    begin("三科聯合探險", "mixed-" + state.grade, shuffle(items), 5);
  }
  if (data.review !== undefined) {
    const items = shuffle(pending().filter(question => question.unit.grade === state.grade)).slice(0, 10);
    if (items.length) begin("錯題重練", "", items, items.length, true);
  }
  if (data.option !== undefined && view === "quiz") {
    const question = round.items[round.index];
    record(question.options[Number(data.option)]);
  }
  if (data.sound !== undefined) play(round.items[round.index]);
  if (data.transcript !== undefined) {
    round.soundFallback = true;
    document.getElementById("sound-message").textContent = "文字提示 " + round.items[round.index].sound;
  }
  if (data.next !== undefined && round?.reply) {
    if (round.index + 1 === round.items.length) {
      if (!round.practice && round.score >= round.threshold && !state.passed.includes(round.id)) {
        state.passed.push(round.id);
        save();
      }
      go("result");
    } else {
      round.index++;
      round.reply = null;
      round.soundFallback = false;
      go("quiz");
    }
  }
  if (data.leave !== undefined) go(round.practice ? "review" : "home");
  if (data.export !== undefined) exportProgress();
});

document.addEventListener("submit", event => {
  if (event.target.id !== "numeric-form" || view !== "quiz") return;
  event.preventDefault();
  const input = new FormData(event.target).get("answer").normalize("NFKC");
  if (/^\d+$/.test(input)) record(String(Number(input)));
});

render(false);
