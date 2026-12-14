/* NEXUS 2.0 — offline-first personal system extensions */
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const id = () => crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const dateLabel = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString("ru-RU",{day:"numeric",month:"short",year:"numeric"}) : "Без даты";
  const toast = msg => { const el=$("#toast"); if(!el)return; el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2200); };
  const stores = ["habits","habitLogs","goals","journal","schedule","countdowns"];
  let selectedMood = "Хорошо";

  function navigate(page) {
    document.querySelectorAll(".page").forEach(el=>el.classList.toggle("active",el.id===`page-${page}`));
    document.querySelectorAll("[data-page]").forEach(el=>el.classList.toggle("active",el.dataset.page===page));
    const names={schedule:"Расписание",habits:"Привычки",goals:"Цели",journal:"Дневник",analytics:"Аналитика"};
    if(names[page]) $("#page-name").textContent=names[page];
    if(page==="schedule") renderSchedule();
    if(page==="habits") renderHabits();
    if(page==="goals") renderGoals();
    if(page==="journal") renderJournal();
    if(page==="analytics") renderAnalytics();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  document.querySelectorAll("[data-page]").forEach(btn=>btn.addEventListener("click",()=>{if(["schedule","habits","goals","journal","analytics"].includes(btn.dataset.page))navigate(btn.dataset.page);}));
  document.querySelectorAll("[data-go]").forEach(btn=>btn.addEventListener("click",()=>{if(["schedule","habits","goals","journal","analytics"].includes(btn.dataset.go))navigate(btn.dataset.go);}));

  async function renderHabits(){
    const [habits,logs]=await Promise.all([NexusDB.getAll("habits"),NexusDB.getAll("habitLogs")]);
    const done=new Set(logs.filter(x=>x.date===today()).map(x=>x.habitId));
    const count=habits.filter(h=>done.has(h.id)).length;
    $("#habit-count").textContent=`${count}/${habits.length}`;
    $("#habit-progress").style.width=habits.length?`${count/habits.length*100}%`:"0%";
    $("#habit-list").innerHTML=habits.length?habits.map(h=>`<div class="habit-row"><button class="habit-check ${done.has(h.id)?"is-done":""}" data-habit-toggle="${esc(h.id)}">${done.has(h.id)?"✓":""}</button><div class="habit-copy"><strong>${esc(h.name)}</strong><small>${esc(h.note||"Ежедневная привычка")}</small></div><span class="habit-streak">${logs.filter(x=>x.habitId===h.id).length} отметок</span><button class="tiny-action" data-habit-delete="${esc(h.id)}">×</button></div>`).join(""):`<div class="empty-state">Добавь первую привычку — маленький шаг уже считается.</div>`;
    $("#home-habits").innerHTML=habits.length?habits.slice(0,4).map(h=>`<div class="mini-line"><span>${esc(h.name)}</span><b>${done.has(h.id)?"✓":"○"}</b></div>`).join(""):`<div class="empty-state">Здесь появятся твои привычки.</div>`;
  }
  async function addHabit(){const name=prompt("Название привычки:");if(!name?.trim())return;const note=prompt("Короткая подсказка (необязательно):")||"";await NexusDB.put("habits",{id:id(),name:name.trim(),note,createdAt:Date.now()});renderHabits();toast("Привычка добавлена");}
  async function toggleHabit(habitId){const logs=await NexusDB.getAll("habitLogs");const existing=logs.find(x=>x.habitId===habitId&&x.date===today());if(existing)await NexusDB.delete("habitLogs",existing.id);else await NexusDB.put("habitLogs",{id:id(),habitId,date:today(),createdAt:Date.now()});await renderHabits();renderHomeExtras();}
  async function renderGoals(){const goals=await NexusDB.getAll("goals");$("#goal-list").innerHTML=goals.length?goals.map(g=>`<article class="goal-card"><div class="goal-card-top"><span class="goal-symbol">◎</span><button class="tiny-action" data-goal-delete="${esc(g.id)}">×</button></div><h3>${esc(g.title)}</h3><p>${esc(g.description||"Следующий шаг — начать.")}</p><div class="goal-progress-label"><small>Прогресс</small><strong>${g.progress||0}%</strong></div><div class="progress-track"><i style="width:${Math.min(100,Math.max(0,Number(g.progress)||0))}%"></i></div><div class="goal-foot"><small>${g.due?`Срок: ${dateLabel(g.due)}`:"Без срока"}</small><button class="text-button" data-goal-progress="${esc(g.id)}">＋ Обновить</button></div></article>`).join(""):`<div class="empty-state panel">Создай цель и определи для неё первый небольшой шаг.</div>`;$("#home-goals").innerHTML=goals.slice(0,3).map(g=>`<div class="mini-line"><span>${esc(g.title)}</span><b>${g.progress||0}%</b></div>`).join("")||`<div class="empty-state">Твои цели появятся здесь.</div>`;}
  async function addGoal(){const title=prompt("Название цели:");if(!title?.trim())return;const description=prompt("Зачем это важно и какой следующий шаг?")||"";const due=prompt("Дата цели в формате ГГГГ-ММ-ДД (можно оставить пустой):")||"";await NexusDB.put("goals",{id:id(),title:title.trim(),description,due,progress:0,createdAt:Date.now()});renderGoals();toast("Цель создана");}
  async function updateGoal(goalId){const goal=await NexusDB.get("goals",goalId);if(!goal)return;const value=prompt("Прогресс от 0 до 100:",String(goal.progress||0));if(value===null)return;const n=Math.max(0,Math.min(100,Number(value)||0));goal.progress=n;await NexusDB.put("goals",goal);renderGoals();toast("Прогресс обновлён");}
  async function renderSchedule(){const items=(await NexusDB.getAll("schedule")).sort((a,b)=>(a.time||"").localeCompare(b.time||""));$("#schedule-list").innerHTML=items.length?items.map(x=>`<div class="timeline-row"><span class="timeline-time">${esc(x.time)}</span><span class="timeline-dot"></span><div class="timeline-content"><strong>${esc(x.title)}</strong><small>${esc(x.note||"")}</small></div><button class="tiny-action" data-schedule-delete="${esc(x.id)}">×</button></div>`).join(""):`<div class="empty-state">План дня пока пуст. Добавь временные блоки — например, учёбу, отдых или прогулку.</div>`;}
  async function addSchedule(){const time=prompt("Время начала (например, 09:30):");if(!time)return;const title=prompt("Что запланировано?");if(!title?.trim())return;const note=prompt("Короткая заметка (необязательно):")||"";await NexusDB.put("schedule",{id:id(),time,title:title.trim(),note,date:today()});renderSchedule();toast("Блок добавлен");}
  async function renderJournal(){const entries=(await NexusDB.getAll("journal")).sort((a,b)=>b.createdAt-a.createdAt);$("#journal-list").innerHTML=entries.length?entries.map(e=>`<article class="journal-entry"><div class="journal-entry-top"><span>${esc(e.mood||"Запись")}</span><small>${dateLabel(e.date)}</small></div><p>${esc(e.text)}</p><button class="tiny-action" data-journal-delete="${esc(e.id)}">Удалить запись</button></article>`).join(""):`<div class="empty-state">Здесь будут твои личные записи.</div>`;}
  async function saveJournal(){const text=$("#journal-quick").value.trim();if(!text){toast("Добавь пару строк перед сохранением");return;}await NexusDB.put("journal",{id:id(),date:today(),mood:selectedMood,text,createdAt:Date.now()});$("#journal-quick").value="";renderJournal();toast("Запись сохранена");}
  async function addJournal(){const text=prompt("Новая запись в дневник:");if(!text?.trim())return;await NexusDB.put("journal",{id:id(),date:today(),mood:selectedMood,text:text.trim(),createdAt:Date.now()});renderJournal();toast("Запись сохранена");}
  async function renderCountdowns(){const items=(await NexusDB.getAll("countdowns")).sort((a,b)=>a.date.localeCompare(b.date));$("#home-countdowns").innerHTML=items.length?items.map(c=>{const days=Math.ceil((new Date(`${c.date}T00:00:00`)-new Date(`${today()}T00:00:00`))/86400000);return `<div class="countdown-item"><div><strong>${esc(c.title)}</strong><small>${dateLabel(c.date)}</small></div><b>${days<0?"Прошло":days===0?"Сегодня":`${days} дн.`}</b><button class="tiny-action" data-countdown-delete="${esc(c.id)}">×</button></div>`;}).join(""):`<div class="empty-state">Добавь важную дату — событие, поездку или личную цель.</div>`;}
  async function addCountdown(){const title=prompt("Название события:");if(!title?.trim())return;const date=prompt("Дата в формате ГГГГ-ММ-ДД:");if(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date))return toast("Проверь формат даты");await NexusDB.put("countdowns",{id:id(),title:title.trim(),date});renderCountdowns();toast("Обратный отсчёт создан");}
  async function renderAnalytics(){const [tasks,sessions,habits,logs]=await Promise.all([NexusDB.getAll("tasks"),NexusDB.getAll("sessions"),NexusDB.getAll("habits"),NexusDB.getAll("habitLogs")]);const done=tasks.filter(t=>t.done).length;const todayDone=habits.filter(h=>logs.some(l=>l.habitId===h.id&&l.date===today())).length;$("#analytics-done").textContent=done;$("#analytics-focus").textContent=sessions.length;$("#analytics-habits").textContent=habits.length?`${Math.round(todayDone/habits.length*100)}%`:"—";const bars=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const iso=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;const n=tasks.filter(t=>t.done&&t.completedAtDate===iso).length;bars.push({label:d.toLocaleDateString("ru-RU",{weekday:"short"}),n});}const max=Math.max(1,...bars.map(x=>x.n));$("#analytics-chart").innerHTML=bars.map(x=>`<div class="bar-column"><div class="bar-value">${x.n}</div><div class="bar-track"><i style="height:${Math.max(5,x.n/max*100)}%"></i></div><small>${x.label}</small></div>`).join("");}
  async function renderHomeExtras(){await Promise.all([renderHabits(),renderGoals(),renderCountdowns()]);const [tasks]=await Promise.all([NexusDB.getAll("tasks")]);const todays=tasks.filter(t=>t.date===today());const done=todays.filter(t=>t.done).length;const pct=todays.length?Math.round(done/todays.length*100):0;if($("#day-progress"))$("#day-progress").textContent=`${pct}%`;if($("#day-progress-bar"))$("#day-progress-bar").style.width=`${pct}%`;}

  $("#add-habit")?.addEventListener("click",addHabit);$("#habit-list")?.addEventListener("click",e=>{const t=e.target.closest("[data-habit-toggle]");const d=e.target.closest("[data-habit-delete]");if(t)toggleHabit(t.dataset.habitToggle);if(d&&confirm("Удалить привычку?"))NexusDB.delete("habits",d.dataset.habitDelete).then(renderHabits);});
  $("#add-goal")?.addEventListener("click",addGoal);$("#goal-list")?.addEventListener("click",e=>{const p=e.target.closest("[data-goal-progress]");const d=e.target.closest("[data-goal-delete]");if(p)updateGoal(p.dataset.goalProgress);if(d&&confirm("Удалить цель?"))NexusDB.delete("goals",d.dataset.goalDelete).then(renderGoals);});
  $("#add-schedule")?.addEventListener("click",addSchedule);$("#schedule-list")?.addEventListener("click",e=>{const d=e.target.closest("[data-schedule-delete]");if(d&&confirm("Удалить блок расписания?"))NexusDB.delete("schedule",d.dataset.scheduleDelete).then(renderSchedule);});
  $("#mood-picker")?.addEventListener("click",e=>{const b=e.target.closest("[data-mood]");if(!b)return;selectedMood=b.dataset.mood;document.querySelectorAll("[data-mood]").forEach(x=>x.classList.toggle("selected",x===b));});
  $("#save-journal-quick")?.addEventListener("click",saveJournal);$("#add-journal")?.addEventListener("click",addJournal);$("#journal-list")?.addEventListener("click",e=>{const d=e.target.closest("[data-journal-delete]");if(d&&confirm("Удалить запись?"))NexusDB.delete("journal",d.dataset.journalDelete).then(renderJournal);});
  $("#add-countdown")?.addEventListener("click",addCountdown);$("#home-countdowns")?.addEventListener("click",e=>{const d=e.target.closest("[data-countdown-delete]");if(d&&confirm("Удалить событие?"))NexusDB.delete("countdowns",d.dataset.countdownDelete).then(renderCountdowns);});
  // Mark task completion date for useful weekly analytics.
  const originalPut=NexusDB.put.bind(NexusDB);
  // Refresh secondary widgets after the original app has initialized its database.
  async function boot(){try{await Promise.all(stores.map(s=>NexusDB.getAll(s)));await renderHomeExtras();await renderJournal();await renderSchedule();await renderAnalytics();}catch(e){console.warn("NEXUS 2.0 init",e);}}
  boot();
})();
