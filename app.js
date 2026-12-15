/* NEXUS application logic */
(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  };
  const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const escapeHTML = (value="") => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let currentPage = "home";
  let taskFilter = "all";
  let calendarDate = new Date();
  let selectedDate = todayISO();
  let currentFolder = null;
  let toastTimer;
  let timerInterval = null;
  let timerEndAt = null;
  let timerRemaining = 25 * 60;
  let timerMode = "focus";
  let timerRunning = false;
  let completedSessions = 0;

  function toast(message) {
    const el = $("#toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2300);
  }
  function showPage(page) {
    currentPage = page;
    $$(".page").forEach(el => el.classList.toggle("active", el.id === `page-${page}`));
    $$("[data-page]").forEach(el => el.classList.toggle("active", el.dataset.page === page));
    const names = {home:"Главная",tasks:"Задачи",calendar:"Календарь",focus:"Фокус",files:"Файлы",settings:"Настройки"};
    $("#page-name").textContent = names[page] || "Главная";
    if (page === "calendar") renderCalendar();
    if (page === "files") renderFiles();
    if (page === "tasks") renderTasks();
    window.scrollTo({top:0, behavior:"smooth"});
  }
  function openDialog(id) { const dialog = document.getElementById(id); if (dialog && !dialog.open) dialog.showModal(); }
  function closeDialog(id) { const dialog = document.getElementById(id); if (dialog?.open) dialog.close(); }
  function formatDate(dateString, options={day:"numeric",month:"short"}) {
    if (!dateString) return "";
    return new Date(`${dateString}T12:00:00`).toLocaleDateString("ru-RU", options);
  }
  function formatLongDate(dateString) {
    return new Date(`${dateString}T12:00:00`).toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"});
  }

  async function renderHome() {
    const [tasks, events, sessions] = await Promise.all([
      NexusDB.getAll("tasks"), NexusDB.getAll("events"), NexusDB.getAll("sessions")
    ]);
    const today = todayISO();
    const todayTasks = tasks.filter(t => t.date === today);
    $("#stat-tasks").textContent = todayTasks.length;
    $("#stat-done").textContent = todayTasks.filter(t => t.done).length;
    $("#stat-focus").textContent = sessions.filter(s => s.date === today).length;
    $("#welcome-date").textContent = new Date().toLocaleDateString("ru-RU",{weekday:"long",day:"numeric",month:"long"}).toUpperCase();
    $("#today-chip").textContent = formatDate(today,{day:"numeric",month:"long"});
    const taskList = $("#home-task-list");
    const sorted = todayTasks.filter(t=>!t.done).concat(todayTasks.filter(t=>t.done)).slice(0,5);
    taskList.innerHTML = sorted.length ? sorted.map(taskHTML).join("") : `<div class="empty-state">На сегодня пока нет задач.<br>Добавь первую задачу и начни день.</div>`;
    const upcoming = events.filter(e=>e.date>=today).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,4);
    $("#home-events").innerHTML = upcoming.length ? upcoming.map(e=>`<div class="event-row"><div class="event-time">${escapeHTML(e.time||"—")}</div><div class="event-details"><strong>${escapeHTML(e.title)}</strong><small>${formatDate(e.date,{day:"numeric",month:"short"})}${e.description ? " · "+escapeHTML(e.description) : ""}</small></div></div>`).join("") : `<div class="empty-state">Предстоящих событий нет.</div>`;
  }
  function taskHTML(t) {
    return `<div class="task-row ${t.done?"completed":""}" data-task-row="${escapeHTML(t.id)}">
      <button class="task-check" data-toggle-task="${escapeHTML(t.id)}" aria-label="Отметить выполнение">${t.done?"✓":""}</button>
      <div class="task-main"><div class="task-title">${escapeHTML(t.title)}</div><div class="task-meta">${formatDate(t.date)}${t.description?" · "+escapeHTML(t.description):""}</div></div>
      <span class="priority ${t.priority}">${t.priority==="high"?"Важно":t.priority==="low"?"Низкий":"Обычно"}</span>
      <div class="task-actions"><button class="tiny-action" data-edit-task="${escapeHTML(t.id)}" aria-label="Редактировать">✎</button><button class="tiny-action" data-delete-task="${escapeHTML(t.id)}" aria-label="Удалить">×</button></div>
    </div>`;
  }
  async function renderTasks() {
    const tasks = await NexusDB.getAll("tasks");
    const filtered = tasks.sort((a,b)=>(a.date||"").localeCompare(b.date||"")).filter(t => taskFilter==="all" || (taskFilter==="active"?!t.done:t.done));
    $("#all-task-list").innerHTML = filtered.length ? filtered.map(taskHTML).join("") : `<div class="empty-state">Здесь пока пусто. Создай задачу, чтобы начать.</div>`;
  }
  function newTask(task=null) {
    $("#task-dialog-title").textContent = task ? "Редактировать задачу" : "Новая задача";
    $("#task-id").value = task?.id || "";
    $("#task-title").value = task?.title || "";
    $("#task-description").value = task?.description || "";
    $("#task-date").value = task?.date || todayISO();
    $("#task-priority").value = task?.priority || "normal";
    openDialog("task-dialog");
    setTimeout(()=>$("#task-title").focus(),100);
  }
  async function saveTask(event) {
    event.preventDefault();
    const id = $("#task-id").value;
    const old = id ? await NexusDB.get("tasks",id) : null;
    const task = {id:id||makeId(),title:$("#task-title").value.trim(),description:$("#task-description").value.trim(),date:$("#task-date").value,priority:$("#task-priority").value,done:old?.done||false,completedAtDate:old?.completedAtDate||null,createdAt:old?.createdAt||Date.now()};
    if (!task.title) return;
    await NexusDB.put("tasks",task); closeDialog("task-dialog"); toast("Задача сохранена"); await refresh(); document.dispatchEvent(new Event("nexus-task-updated"));
  }
  async function toggleTask(id) {
    const task = await NexusDB.get("tasks",id); if (!task) return;
    task.done = !task.done; task.completedAtDate = task.done ? todayISO() : null; await NexusDB.put("tasks",task); await refresh(); document.dispatchEvent(new Event("nexus-task-updated"));
  }
  async function deleteTask(id) {
    if (!confirm("Удалить эту задачу?")) return;
    await NexusDB.delete("tasks",id); toast("Задача удалена"); await refresh();
  }

  async function renderCalendar() {
    const year = calendarDate.getFullYear(), month = calendarDate.getMonth();
    $("#month-label").textContent = calendarDate.toLocaleDateString("ru-RU",{month:"long",year:"numeric"});
    const first = new Date(year,month,1), startOffset = (first.getDay()+6)%7;
    const daysInMonth = new Date(year,month+1,0).getDate();
    const prevDays = new Date(year,month,0).getDate();
    const events = await NexusDB.getAll("events");
    const weekdays = ["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
    let html = weekdays.map(d=>`<div class="weekday">${d}</div>`).join("");
    for(let i=0;i<42;i++){
      let day, date, muted=false;
      if(i<startOffset){day=prevDays-startOffset+i+1;date=new Date(year,month-1,day);muted=true;}
      else if(i>=startOffset+daysInMonth){day=i-(startOffset+daysInMonth)+1;date=new Date(year,month+1,day);muted=true;}
      else {day=i-startOffset+1;date=new Date(year,month,day);}
      const iso=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
      const count=events.filter(e=>e.date===iso).length;
      html+=`<button class="day-cell ${muted?"muted-day":""} ${iso===todayISO()?"today":""} ${iso===selectedDate?"selected":""}" data-select-date="${iso}"><span class="day-number">${day}</span>${count?`<span class="day-dots">${Array(Math.min(count,3)).fill("<i></i>").join("")}</span>`:""}</button>`;
    }
    $("#calendar-grid").innerHTML=html;
    $("#selected-date-label").textContent=formatLongDate(selectedDate);
    const dayEvents=events.filter(e=>e.date===selectedDate).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
    $("#selected-day-events").innerHTML=dayEvents.length?dayEvents.map(e=>`<div class="event-row"><div class="event-time">${escapeHTML(e.time||"—")}</div><div class="event-details"><strong>${escapeHTML(e.title)}</strong><small>${escapeHTML(e.description||"Без описания")}</small></div><button class="tiny-action" data-delete-event="${escapeHTML(e.id)}">×</button></div>`).join(""):`<div class="empty-state">На эту дату событий нет.</div>`;
  }
  async function saveEvent(event) {
    event.preventDefault();
    const item={id:makeId(),title:$("#event-title").value.trim(),date:$("#event-date").value,time:$("#event-time").value,description:$("#event-description").value.trim()};
    if(!item.title)return;
    await NexusDB.put("events",item);closeDialog("event-dialog");toast("Событие добавлено");await renderCalendar();await renderHome();
  }

  function updateTimerDisplay() {
    const mins=Math.floor(timerRemaining/60),secs=timerRemaining%60;
    $("#timer-display").textContent=`${String(mins).padStart(2,"0")}:${String(secs).padStart(2,"0")}`;
    $("#timer-caption").textContent=timerMode==="focus"?"ВРЕМЯ ДЛЯ ФОКУСА":"ВРЕМЯ ОТДОХНУТЬ";
    $("#focus-mode").textContent=timerMode==="focus"?"FOCUS SESSION":"SHORT BREAK";
    const total=(timerMode==="focus"?Number($("#focus-minutes").value):Number($("#break-minutes").value))*60;
    const progress=total?Math.max(0,Math.min(1,1-timerRemaining/total)):0;
    $("#timer-ring").style.background=`conic-gradient(#9b8cff ${progress*360}deg,#292d3d ${progress*360}deg)`;
    $("#timer-start").textContent=timerRunning?"Пауза":"Продолжить";
  }
  function stopTimerInterval(){if(timerInterval){clearInterval(timerInterval);timerInterval=null;}}
  function tickTimer(){
    if(!timerRunning||!timerEndAt)return;
    timerRemaining=Math.max(0,Math.ceil((timerEndAt-Date.now())/1000));
    updateTimerDisplay();
    if(timerRemaining<=0)finishTimer();
  }
  async function finishTimer(){
    stopTimerInterval();timerRunning=false;timerEndAt=null;
    if(timerMode==="focus"){
      completedSessions++;
      await NexusDB.put("sessions",{id:makeId(),date:todayISO(),duration:Number($("#focus-minutes").value),createdAt:Date.now()});
      timerMode="break";timerRemaining=Number($("#break-minutes").value)*60;
      toast("Фокус-сессия завершена! Время отдохнуть.");
      if("Notification" in window && Notification.permission==="granted") new Notification("NEXUS",{body:"Фокус-сессия завершена. Время для перерыва."});
    }else{
      timerMode="focus";timerRemaining=Number($("#focus-minutes").value)*60;toast("Перерыв окончен. Готов к новой сессии?");
    }
    $("#timer-start").textContent="Начать";updateTimerDisplay();await renderFocusStats();await renderHome();
  }
  function startTimer(){
    if(timerRunning){timerRemaining=Math.max(0,Math.ceil((timerEndAt-Date.now())/1000));timerRunning=false;timerEndAt=null;stopTimerInterval();}
    else{timerRunning=true;timerEndAt=Date.now()+timerRemaining*1000;timerInterval=setInterval(tickTimer,250);}
    updateTimerDisplay();
  }
  function resetTimer(){
    timerRunning=false;timerEndAt=null;stopTimerInterval();
    timerMode="focus";timerRemaining=Number($("#focus-minutes").value)*60;updateTimerDisplay();
  }
  async function renderFocusStats(){
    const sessions=await NexusDB.getAll("sessions");completedSessions=sessions.length;
    $("#focus-total").textContent=sessions.length;
    const todayCount=sessions.filter(s=>s.date===todayISO()).length%4;
    $$("#session-dots i").forEach((dot,i)=>dot.classList.toggle("done",i<todayCount));
  }

  async function renderFiles(){
    const [folders,notes,storedFiles]=await Promise.all([NexusDB.getAll("folders"),NexusDB.getAll("notes"),NexusDB.getAll("files")]);
    const current=currentFolder?folders.find(f=>f.id===currentFolder):null;
    $("#folder-path").textContent=current?`▱ Все файлы / ${current.name}`:"▱ Все файлы";
    const visibleFolders=folders.filter(f=>(f.parentId||null)===(currentFolder||null));
    const search=(document.querySelector("#note-search")?.value||"").trim().toLowerCase();
    const visibleNotes=notes.filter(n=>(n.folderId||null)===(currentFolder||null) && (!search || (n.title+" "+n.content+" "+(n.tags||"")).toLowerCase().includes(search)));
    const visibleFiles=storedFiles.filter(f=>(f.folderId||null)===(currentFolder||null));
    let html="";
    html+=visibleFolders.map(f=>`<div class="file-card" data-open-folder="${escapeHTML(f.id)}"><div class="file-icon">📁</div><strong>${escapeHTML(f.name)}</strong><small>Папка · открыть</small></div>`).join("");
    html+=visibleNotes.map(n=>`<div class="file-card ${n.favorite?"note-favorite":""}" data-open-note="${escapeHTML(n.id)}"><div class="file-icon">${n.favorite?"✦":"📝"}</div><strong>${escapeHTML(n.title)}</strong><small>${escapeHTML(n.tags||"Заметка")} · ${formatDate(n.updatedAtDate||todayISO())}</small></div>`).join("");
    html+=visibleFiles.map(f=>`<div class="file-card" data-download-file="${escapeHTML(f.id)}"><div class="file-icon">📄</div><strong>${escapeHTML(f.name)}</strong><small>${formatBytes(f.size)} · скачать</small></div>`).join("");
    $("#file-grid").innerHTML=html||`<div class="empty-state">Папка пока пуста. Создай заметку, папку или загрузи файл.</div>`;
  }
  function formatBytes(bytes){if(!bytes)return "0 Б";const units=["Б","КБ","МБ","ГБ"];const i=Math.min(Math.floor(Math.log(bytes)/Math.log(1024)),3);return `${(bytes/Math.pow(1024,i)).toFixed(i?1:0)} ${units[i]}`;}
  function newNote(note=null){
    $("#note-dialog-title").textContent=note?"Редактировать заметку":"Новая заметка";
    $("#note-id").value=note?.id||"";$("#note-title").value=note?.title||"";$("#note-content").value=note?.content||"";if($("#note-tags"))$("#note-tags").value=note?.tags||"";if($("#note-favorite"))$("#note-favorite").checked=!!note?.favorite;
    openDialog("note-dialog");
  }
  async function saveNote(e){
    e.preventDefault();const id=$("#note-id").value;const old=id?await NexusDB.get("notes",id):null;
    const note={id:id||makeId(),title:$("#note-title").value.trim(),content:$("#note-content").value,tags:$("#note-tags")?.value.trim()||"",favorite:!!$("#note-favorite")?.checked,folderId:old?.folderId??currentFolder,updatedAtDate:todayISO()};
    await NexusDB.put("notes",note);closeDialog("note-dialog");toast("Заметка сохранена");await renderFiles();
  }
  async function uploadFiles(fileList){
    for(const file of fileList){
      await NexusDB.put("files",{id:makeId(),name:file.name,type:file.type,size:file.size,blob:file,folderId:currentFolder,createdAt:Date.now()});
    }
    toast("Файлы добавлены");await renderFiles();
  }
  async function downloadFile(id){
    const file=await NexusDB.get("files",id);if(!file)return;
    const url=URL.createObjectURL(file.blob);const a=document.createElement("a");a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function exportData(){
    const names=(await NexusDB.getStoreNames()).filter(name=>name!=="backupSnapshots");
    const data={format:"nexus-infinity-backup",version:2,appVersion:"NEXUS INFINITY",exportedAt:new Date().toISOString(),stores:{}};
    for(const name of names){
      const records=await NexusDB.getAll(name);
      if(name==="files") data.stores[name]=await Promise.all(records.map(async f=>({...f,blobData:f.blob?await blobToDataURL(f.blob):null,blob:undefined})));
      else data.stores[name]=records;
    }
    const blob=new Blob([JSON.stringify(data)],{type:"application/json"});
    const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`nexus-infinity-backup-${todayISO()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast("Полная резервная копия создана");
  }
  function blobToDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});}
  function dataURLToBlob(data){const [head,body]=data.split(",");const mime=(head.match(/:(.*?);/)||[])[1]||"application/octet-stream";const bytes=atob(body);const arr=new Uint8Array(bytes.length);for(let i=0;i<bytes.length;i++)arr[i]=bytes.charCodeAt(i);return new Blob([arr],{type:mime});}
  async function importData(file){
    if(file.size>100*1024*1024) throw new Error("Файл резервной копии больше 100 МБ");
    const parsed=JSON.parse(await file.text());
    if(!parsed.stores||typeof parsed.stores!=="object") throw new Error("Неверный файл резервной копии");
    const allowed=(await NexusDB.getStoreNames()).filter(name=>name!=="backupSnapshots");
    let imported=0;
    for(const name of allowed){
      const rows=parsed.stores[name]; if(!Array.isArray(rows)) continue;
      if(rows.length>100000) throw new Error("Слишком много записей в хранилище "+name);
      for(const source of rows){
        if(!source||typeof source!=="object"||typeof source.id!=="string") continue;
        const item={...source};
        if(name==="files"&&item.blobData){item.blob=dataURLToBlob(item.blobData);delete item.blobData;}
        await NexusDB.put(name,item); imported++;
      }
    }
    toast(`Импортировано записей: ${imported}`);await refresh();await renderFiles();
  }
  async function refresh(){await renderHome();if(currentPage==="tasks")await renderTasks();if(currentPage==="calendar")await renderCalendar();if(currentPage==="files")await renderFiles();}

  function bindEvents(){
    $$("[data-page]").forEach(btn=>btn.addEventListener("click",()=>showPage(btn.dataset.page)));
    $$("[data-go]").forEach(btn=>btn.addEventListener("click",()=>showPage(btn.dataset.go)));
    $("#quick-add").addEventListener("click",()=>newTask());
    $("#add-task").addEventListener("click",()=>newTask());
    $("#home-add-task").addEventListener("click",()=>newTask());
    $("#task-form").addEventListener("submit",saveTask);
    $("#all-task-list").addEventListener("click",taskActions);
    $("#home-task-list").addEventListener("click",taskActions);
    function taskActions(e){
      const toggle=e.target.closest("[data-toggle-task]");const edit=e.target.closest("[data-edit-task]");const del=e.target.closest("[data-delete-task]");
      if(toggle)toggleTask(toggle.dataset.toggleTask);
      if(edit)NexusDB.get("tasks",edit.dataset.editTask).then(newTask);
      if(del)deleteTask(del.dataset.deleteTask);
    }
    $$(".filter-chip").forEach(btn=>btn.addEventListener("click",()=>{taskFilter=btn.dataset.filter;$$(".filter-chip").forEach(b=>b.classList.toggle("selected",b===btn));renderTasks();}));
    $("#prev-month").addEventListener("click",()=>{calendarDate.setMonth(calendarDate.getMonth()-1);renderCalendar();});
    $("#next-month").addEventListener("click",()=>{calendarDate.setMonth(calendarDate.getMonth()+1);renderCalendar();});
    $("#go-today").addEventListener("click",()=>{calendarDate=new Date();selectedDate=todayISO();renderCalendar();});
    $("#calendar-grid").addEventListener("click",e=>{const cell=e.target.closest("[data-select-date]");if(cell){selectedDate=cell.dataset.selectDate;calendarDate=new Date(`${selectedDate}T12:00:00`);renderCalendar();}});
    $("#add-event").addEventListener("click",()=>{$("#event-date").value=selectedDate;openDialog("event-dialog");});
    $("#event-form").addEventListener("submit",saveEvent);
    $("#selected-day-events").addEventListener("click",async e=>{const b=e.target.closest("[data-delete-event]");if(b&&confirm("Удалить событие?")){await NexusDB.delete("events",b.dataset.deleteEvent);renderCalendar();renderHome();}});
    $("#timer-start").addEventListener("click",startTimer);$("#timer-reset").addEventListener("click",resetTimer);
    $("#focus-minutes").addEventListener("change",resetTimer);
    $("#break-minutes").addEventListener("change",()=>{if(timerMode==="break"&&!timerRunning){timerRemaining=Number($("#break-minutes").value)*60;updateTimerDisplay();}});
    $("#add-note").addEventListener("click",()=>newNote());$("#note-form").addEventListener("submit",saveNote);
    $("#add-folder").addEventListener("click",()=>openDialog("folder-dialog"));
    $("#note-search")?.addEventListener("input",()=>renderFiles());
    $("#folder-form").addEventListener("submit",async e=>{e.preventDefault();const name=$("#folder-name").value.trim();if(!name)return;await NexusDB.put("folders",{id:makeId(),name,parentId:currentFolder});closeDialog("folder-dialog");$("#folder-name").value="";toast("Папка создана");renderFiles();});
    $("#upload-file").addEventListener("click",()=>$("#file-input").click());
    $("#file-input").addEventListener("change",e=>{if(e.target.files.length)uploadFiles([...e.target.files]);e.target.value="";});
    $("#file-grid").addEventListener("click",async e=>{
      const folder=e.target.closest("[data-open-folder]");const note=e.target.closest("[data-open-note]");const file=e.target.closest("[data-download-file]");
      if(folder){currentFolder=folder.dataset.openFolder;renderFiles();}
      if(note){const item=await NexusDB.get("notes",note.dataset.openNote);newNote(item);}
      if(file)downloadFile(file.dataset.downloadFile);
    });
    $("#folder-path").addEventListener("click",()=>{currentFolder=null;renderFiles();});
    $$("[data-close]").forEach(btn=>btn.addEventListener("click",()=>closeDialog(btn.dataset.close)));
    $("#workspace-name").addEventListener("change",e=>{$(".mini-profile strong").textContent=e.target.value||"Моё пространство";localStorage.setItem("nexus-workspace",e.target.value);});
    const savedName=localStorage.getItem("nexus-workspace");if(savedName){$("#workspace-name").value=savedName;$(".mini-profile strong").textContent=savedName;}
    $("#theme-select").addEventListener("change",e=>{document.body.classList.toggle("light",e.target.value==="light");localStorage.setItem("nexus-theme",e.target.value);});
    const theme=localStorage.getItem("nexus-theme")||"dark";$("#theme-select").value=theme;document.body.classList.toggle("light",theme==="light");
    $("#export-data").addEventListener("click",exportData);
    $("#import-data").addEventListener("click",()=>$("#import-input").click());
    $("#import-input").addEventListener("change",async e=>{const f=e.target.files[0];if(f){try{await importData(f);}catch(err){console.error(err);toast("Не удалось импортировать файл");}}e.target.value="";});
  }

  async function init(){
    try{
      await NexusDB.getAll("tasks");
      bindEvents();await renderHome();await renderCalendar();await renderFocusStats();updateTimerDisplay();
      if("serviceWorker" in navigator && location.protocol!=="file:"){navigator.serviceWorker.register("./sw.js").catch(err=>console.warn("SW:",err));}
      if("Notification" in window && Notification.permission==="default"){
        // Запрос разрешения выполняется только по явному действию пользователя.
      }
    }catch(error){console.error(error);toast("Ошибка запуска базы данных. Перезагрузи страницу.");}
  }
  init();
})();