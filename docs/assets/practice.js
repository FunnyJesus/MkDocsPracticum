// Берём карточки из той же разметки, которую читает Telegram-бот.
(() => {
  const root = document.getElementById("practice");
  if (!root) return;
  const levels = [
    ["Фундамент", ["Linux", "Сети", "Bash и текст", "SSH"]],
    ["Инструменты", ["Git", "Docker", "Nginx", "Makefile", "CI/CD и GitOps", "Kubernetes",
      "Ingress, Gateway API, Helm, Kustomize", "IaC: Terraform и Ansible", "Мониторинг", "Логи и трейсы"]],
    ["Расширенные темы", ["DevOps и процессы", "SRE и надёжность", "Безопасность и секреты",
      "Базы данных и очереди", "Облака"]],
    ["Рассказ о себе", ["Про себя (подготовь свои ответы)"]]
  ];
  const cards = [];
  const headings = [];
  let topic;
  for (let el = root.nextElementSibling; el; el = el.nextElementSibling) {
    if (el.matches("h2")) {
      topic = el.textContent.split("→")[0].trim();
      headings.push(el);
    }
    if (el.matches("details.question")) {
      const title = el.querySelector("summary").textContent.trim();
      cards.push({el, topic, title, level: levels.find(([name, topics]) => topics.includes(topic))?.[0]});
    }
  }
  if (!cards.length) return;
  const key = "mkdocs.interview.v1";
  let marks = {};
  let saved = true;
  try { marks = JSON.parse(localStorage.getItem(key)) || {}; }
  catch { saved = false; }

  root.closest("article")?.classList.add("practice-page");
  root.innerHTML = `
    <div class="pickers">
      <label>Раздел<select id="level"><option value="">Все разделы</option></select></label>
      <label>Тема<select id="topic"></select></label>
      <label>Отметка<select id="mark"><option value="">Все вопросы</option>
        <option value="again">Повторить</option><option value="new">Без отметки</option>
        <option value="known">Знаю</option></select></label>
    </div>
    <div class="actions" id="sizes">
      <button data-size="3">3 вопроса</button><button data-size="5">5 вопросов</button>
      <button data-size="10">10 вопросов</button><button data-size="0">Список</button>
    </div>
    <div id="counts"></div>
    <div id="round" aria-live="polite"></div>
    <div id="rows"></div>
    <small id="local-note"></small>`;
  const get = id => root.querySelector("#" + id);
  const level = get("level"), theme = get("topic"), mark = get("mark");
  const round = get("round"), rows = get("rows");
  for (const [name] of levels) level.add(new Option(name, name));
  level.value = levels[0][0];

  function topics() {
    theme.replaceChildren(new Option("Все темы", ""));
    const names = new Set(cards.filter(c => !level.value || c.level === level.value).map(c => c.topic));
    for (const name of names) theme.add(new Option(name, name));
  }
  function pool() {
    return cards.filter(c => (!level.value || c.level === level.value) &&
      (!theme.value || c.topic === theme.value) &&
      (!mark.value || (marks[c.title] || "new") === mark.value));
  }
  function counts() {
    const total = value => cards.filter(c => marks[c.title] === value).length;
    get("counts").textContent = `В выборке ${pool().length} из ${cards.length} · Знаю ${total("known")} · Повторить ${total("again")}`;
    get("local-note").textContent = saved
      ? "Отметки хранятся в этом браузере отдельно от Telegram."
      : "Браузер не сохранил отметки. Они доступны до перезагрузки страницы.";
  }
  function rate(card, value) {
    marks[card.title] = value;
    try { localStorage.setItem(key, JSON.stringify(marks)); }
    catch { saved = false; }
    counts();
  }
  function button(label, click, style = "") {
    const b = document.createElement("button");
    b.textContent = label;
    b.className = style;
    b.onclick = click;
    return b;
  }
  function controls(...buttons) {
    const div = document.createElement("div");
    div.className = "actions";
    div.append(...buttons);
    return div;
  }
  function text(tag, content) {
    const el = document.createElement(tag);
    el.textContent = content;
    return el;
  }
  function answer(card) {
    const el = document.createElement("div");
    el.className = "solution";
    for (const node of card.el.children) {
      if (node.tagName !== "SUMMARY") el.append(node.cloneNode(true));
    }
    return el;
  }
  let size = 3, series, pos, known, again;
  function show() {
    const card = series[pos];
    if (!card) {
      round.replaceChildren(text("h3", "Серия завершена"),
        text("p", `Знаю — ${known}. Повторить — ${again}. Пропущено — ${pos - known - again}.`),
        controls(button("Ещё серия", () => start(size), "primary"), button("К списку", () => start(0))));
      return;
    }
    const next = value => {
      if (value) {
        rate(card, value);
        if (value === "known") known++; else again++;
      }
      pos++;
      show();
      if (round.getBoundingClientRect().top < 60) round.scrollIntoView({block:"start"});
    };
    const title = text("h3", card.title);
    const solution = answer(card);
    solution.hidden = true;
    const actions = controls(button("Показать ответ", () => {
      solution.hidden = false;
      actions.replaceChildren(button("Знаю", () => next("known"), "primary"),
        button("Повторить", () => next("again")), button("Дальше", () => next()));
    }, "primary"), button("Пропустить", () => next()));
    const badge = text("strong", `${card.topic} · ${pos + 1} из ${series.length}`);
    const progress = document.createElement("progress");
    progress.max = series.length;
    progress.value = pos + 1;
    round.replaceChildren(badge, progress, title, solution, actions);
  }
  function list(matches) {
    const items = [];
    const toggle = open => items.forEach(item => { item.open = open; });
    rows.append(controls(button("Открыть ответы", () => toggle(true)),
      button("Скрыть ответы", () => toggle(false))));
    let last;
    for (const card of matches) {
      if (last !== card.topic) {
        last = card.topic;
        const h = text("h3", last);
        const heading = headings.find(el => el.textContent.split("→")[0].trim() === last);
        for (const link of heading.querySelectorAll("a[href]:not(.headerlink)")) h.append(" ", link.cloneNode(true));
        rows.append(h);
      }
      const item = document.createElement("details");
      const title = text("summary", card.title);
      const tag = text("small", "");
      const refresh = () => { tag.textContent = ({known:" · Знаю", again:" · Повторить"})[marks[card.title]] || ""; };
      refresh();
      title.append(tag);
      const grade = value => {
        rate(card, value);
        if (mark.value && mark.value !== value) {
          item.remove();
          const heading = rows.querySelectorAll("h3");
          for (const h of heading) if (h.nextElementSibling?.tagName !== "DETAILS") h.remove();
          if (!pool().length) start(0);
        } else refresh();
      };
      item.append(title, answer(card), controls(button("Знаю", () => grade("known")),
        button("Повторить", () => grade("again"))));
      items.push(item);
      rows.append(item);
    }
  }
  function start(n) {
    size = n;
    for (const b of get("sizes").children) b.setAttribute("aria-pressed", Number(b.dataset.size) === size);
    counts();
    rows.replaceChildren();
    round.replaceChildren();
    const matches = pool();
    round.hidden = !n && !!matches.length;
    if (!matches.length) {
      round.append(text("p", "По этим фильтрам вопросов нет."), button("Сбросить фильтры", () => {
        level.value = mark.value = "";
        topics();
        start(size);
      }));
    } else if (!n) list(matches);
    else {
      for (let i = matches.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [matches[i], matches[j]] = [matches[j], matches[i]];
      }
      series = matches.slice(0, n);
      pos = known = again = 0;
      show();
    }
  }
  level.onchange = () => { topics(); start(size); };
  theme.onchange = mark.onchange = () => start(size);
  for (const b of get("sizes").children) b.onclick = () => start(Number(b.dataset.size));
  topics();
  start(3);
  // Без JS исходные раскрывающиеся вопросы остаются доступны.
  for (const h of headings) h.hidden = true;
  for (const card of cards) card.el.hidden = true;
})();
