/**
 * SPUTNIK LIFE OS v10.0
 * Core Logic & State Management
 */

// --- CONFIG ---
const themes = {
    goals: { bg: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?q=80&w=2560&auto=format&fit=crop", overlay: "bg-slate-900/40" },
    schedule: { bg: "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?q=80&w=2560&auto=format&fit=crop", overlay: "bg-indigo-900/30" },
    habits: { bg: "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?q=80&w=2560&auto=format&fit=crop", overlay: "bg-orange-900/30" },
    path: { bg: "https://images.unsplash.com/photo-1454496522488-7a8e488e8606?q=80&w=2560&auto=format&fit=crop", overlay: "bg-blue-900/30" },
    dreams: { bg: "https://images.unsplash.com/photo-1481627834876-b7833e8f5570?q=80&w=2560&auto=format&fit=crop", overlay: "bg-pink-900/30" },
    cortana: { bg: "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?q=80&w=2560&auto=format&fit=crop", overlay: "bg-purple-900/40" }
};
const monthNames = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

// --- INITIAL DATA ---
const defaultGoals = [
    { id: 'g1', category: 'WORK', icon: 'briefcase', color: 'text-blue-600', bg: 'bg-blue-600', title: 'Работа', yearTarget: 'Свое консалтинговое бюро.', history: { y2024: "Освоение Revit.", y2025: "Курс Бим менеджер.", val2024: 60, val2025: 80 } },
    { id: 'g2', category: 'FINANCE', icon: 'dollar-sign', color: 'text-pink-500', bg: 'bg-pink-500', title: 'Финансы', yearTarget: 'Пассивный доход 15к$.', history: { y2024: "Доход 100к+.", y2025: "Стабилизация 160к.", val2024: 40, val2025: 70 } },
    { id: 'g3', category: 'HEALTH', icon: 'activity', color: 'text-green-500', bg: 'bg-green-500', title: 'Здоровье', yearTarget: 'Тело атлета.', history: { y2024: "Бассейн.", y2025: "Абонемент.", val2024: 30, val2025: 50 } },
    { id: 'g4', category: 'SOFT', icon: 'users', color: 'text-cyan-400', bg: 'bg-cyan-400', title: 'Софт', yearTarget: 'Нетворк 100 чел.', history: { y2024: "Страх.", y2025: "Курсы.", val2024: 20, val2025: 60 } },
    { id: 'g5', category: 'BRIGHTNESS', icon: 'sun', color: 'text-yellow-400', bg: 'bg-yellow-400', title: 'Яркость', yearTarget: 'Языки, Танцы.', history: { y2024: "Суздаль.", y2025: "Танцы.", val2024: 40, val2025: 65 } },
    { id: 'g6', category: 'FAMILY', icon: 'heart', color: 'text-purple-500', bg: 'bg-purple-500', title: 'Семья', yearTarget: 'Гармония.', history: { y2024: "Мало.", y2025: "Норм.", val2024: 50, val2025: 80 } },
    { id: 'g7', category: 'ENV', icon: 'home', color: 'text-orange-500', bg: 'bg-orange-500', title: 'Окружение', yearTarget: 'Чистота.', history: { y2024: "Хаос.", y2025: "Система.", val2024: 30, val2025: 75 } },
    { id: 'g8', category: 'PERSONAL', icon: 'user', color: 'text-red-500', bg: 'bg-red-500', title: 'Личное', yearTarget: 'Осознанность.', history: { y2024: "Курение.", y2025: "Бросил.", val2024: 20, val2025: 70 } }
];

// --- HELPER FUNCTIONS ---
function initMonths(goals) {
    goals.forEach(g => {
        if (!g.monthsData) {
            g.monthsData = Array.from({ length: 12 }, () => ({ tasks: [], notes: '' }));
            if (g.monthTasks) g.monthsData[0].tasks = g.monthTasks;
            if (g.notes) g.monthsData[0].notes = g.notes;
        }
    });
    return goals;
}

function initHabits(habits) {
    return habits.map(h => {
        if (!h.history) h.history = Array(30).fill(null);
        if (!h.streak) h.streak = 0;
        if (!h.bestStreak) h.bestStreak = 0;
        return h;
    });
}

// --- STATE INITIALIZATION ---
let goalsData = initMonths(JSON.parse(localStorage.getItem('sputnik_goals_v20')) || defaultGoals);
let habitsData = initHabits(JSON.parse(localStorage.getItem('sputnik_habits_v20')) || [
    { id: 'h1', title: 'Знакомства', totalDays: 12, bestStreak: 3, today: false },
    { id: 'h2', title: 'Холодный душ', totalDays: 45, bestStreak: 12, today: true },
    { id: 'h3', title: 'Медитация', totalDays: 150, bestStreak: 40, today: true },
    { id: 'h9', title: 'Без курения', totalDays: 90, bestStreak: 90, today: true }
]);
let dreamsData = JSON.parse(localStorage.getItem('sputnik_dreams_v20')) || [
    { id: 'd1', title: 'Свадьба на Санторини', desc: 'Белое платье, закат.', img: 'https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?q=80&w=800' }
];
let pathData = JSON.parse(localStorage.getItem('sputnik_path_v20')) || {
    30: "Фундамент.", 50: "Империя. Владелец экосистемы. Девелопмент отелей. Свой банк."
};
let chatData = JSON.parse(localStorage.getItem('sputnik_chat_v20')) || [{ role: 'ai', text: 'Привет! Я Кортана.' }];

// AI Settings
let geminiKey = localStorage.getItem('gemini_api_key') || '';
let openaiKey = localStorage.getItem('openai_api_key') || '';
let customUrl = localStorage.getItem('custom_ai_url') || '';
let customKey = localStorage.getItem('custom_ai_key') || '';
let currentProvider = localStorage.getItem('ai_provider') || 'gemini';

// --- DATA PERSISTENCE ---
function saveData() {
    localStorage.setItem('sputnik_goals_v20', JSON.stringify(goalsData));
    localStorage.setItem('sputnik_habits_v20', JSON.stringify(habitsData));
    localStorage.setItem('sputnik_dreams_v20', JSON.stringify(dreamsData));
    localStorage.setItem('sputnik_path_v20', JSON.stringify(pathData));
    localStorage.setItem('sputnik_chat_v20', JSON.stringify(chatData));
}

// --- APP STATE ---
let currentMonthIndex = new Date().getMonth();
let displayMonthIndex = currentMonthIndex;
let currentGoalId = null;
let isGoalEditMode = false;
let editHabitIdx = null;
let currentPathAge = null;
let currentDreamId = null;

// --- NAVIGATION & TABS ---
function switchTab(tabId) {
    const theme = themes[tabId];
    if (!theme) return;

    document.getElementById('bg-image').style.backgroundImage = `url(${theme.bg})`;
    document.getElementById('bg-overlay').className = `fixed inset-0 transition-colors duration-1000 -z-10 backdrop-blur-[2px] ${theme.overlay}`;

    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('bg-white', 'shadow-xl', 'scale-110', 'text-slate-900');
        btn.classList.add('text-white/80');
    });

    const activeBtn = document.getElementById(`btn-${tabId}`);
    if (activeBtn) activeBtn.classList.add('bg-white', 'shadow-xl', 'scale-110', 'text-slate-900');

    const container = document.getElementById('content-area');
    container.innerHTML = '';

    document.getElementById('page-title').innerText = {
        goals: 'Цели 2026',
        schedule: 'Расписание',
        habits: 'Привычки',
        path: 'Таков Путь',
        dreams: 'Dream Board',
        cortana: 'Cortana AI'
    }[tabId];

    switch (tabId) {
        case 'goals': renderGoalsList(container); break;
        case 'schedule': renderSchedule(container); break;
        case 'habits': renderHabits(container); break;
        case 'path': renderPath(container); break;
        case 'dreams': renderDreams(container); break;
        case 'cortana': renderCortana(container); break;
    }

    if (window.lucide) lucide.createIcons();
}

// --- RENDERERS ---

function calculateProgress(tasks) {
    if (!tasks || tasks.length === 0) return 0;
    return Math.round((tasks.filter(t => t.completed).length / tasks.length) * 100);
}

function getYearProgress(goal) {
    let total = 0;
    const currentMonth = new Date().getMonth() + 1;
    for (let i = 0; i < currentMonth; i++) {
        total += calculateProgress(goal.monthsData[i].tasks);
    }
    return Math.round(total / currentMonth);
}

// 1. Goals & Analytics
function renderGoalsList(container) {
    const quote = dailyQuotes[Math.floor(Math.random() * dailyQuotes.length)];
    let html = `
        <div class="h-full flex flex-col overflow-y-auto pr-2 pb-40 animate-fade-in custom-scroll">
            <div class="mb-6 p-6 glass-panel rounded-3xl border border-white/40 bg-white/20 backdrop-blur-md">
                <p class="text-white/60 text-xs font-bold uppercase tracking-widest mb-1">Цитата дня</p>
                <p class="text-white text-xl font-medium italic">"${quote}"</p>
            </div>
            <div class="space-y-4">`;
    goalsData.forEach(g => {
        const prog = calculateProgress(g.monthsData[currentMonthIndex].tasks);
        html += `
            <div onclick="openGoalModal('${g.id}')" class="cyber-card-vertical p-5 cursor-pointer group flex flex-col justify-between min-h-[140px]">
                <div class="progress-fill ${g.bg}" style="width:${prog}%"></div>
                <div class="flex justify-between items-start">
                    <div class="flex items-center gap-4">
                        <h3 class="text-2xl font-black text-slate-800 uppercase">${g.title}</h3>
                        <span class="text-xs font-bold px-2 py-1 rounded bg-white/50 text-slate-600 backdrop-blur-sm border border-white/50">${prog}%</span>
                    </div>
                    <div class="p-2 rounded-full bg-white/50 backdrop-blur-md shadow-sm ${g.color}">
                        <i data-lucide="${g.icon}" class="w-6 h-6"></i>
                    </div>
                </div>
                <div class="mt-4 flex items-end justify-between">
                    <div class="text-sm text-slate-600 font-medium line-clamp-1 max-w-[80%]">
                        <span class="text-xs uppercase text-slate-400 mr-2 font-bold">2026:</span> ${g.yearTarget}
                    </div>
                    <i data-lucide="arrow-right" class="w-5 h-5 text-slate-400 group-hover:text-indigo-600 transition-colors"></i>
                </div>
            </div>`;
    });

    html += `
        <div class="mt-48 mb-40 p-6 glass-panel rounded-3xl border border-white/50 bg-white/40">
            <h3 class="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
                <i data-lucide="pie-chart" class="w-5 h-5 text-indigo-500"></i> Аналитика
            </h3>
            <div class="charts-scene">
                <div class="chart-wrapper year-2024"><canvas id="chart2024"></canvas></div>
                <div class="chart-wrapper year-2026"><canvas id="chart2026"></canvas></div>
                <div class="chart-wrapper year-2025"><canvas id="chart2025"></canvas></div>
            </div>
        </div>
    </div>`;

    container.innerHTML = html;

    setTimeout(() => {
        ['2024', '2025', '2026'].forEach(y => {
            const canvas = document.getElementById('chart' + y);
            if (canvas && window.Chart) {
                let data = [], color = '';
                if (y === '2024') { data = goalsData.map(g => g.history.val2024); color = 'rgba(148,163,184,0.6)'; }
                if (y === '2025') { data = goalsData.map(g => g.history.val2025); color = 'rgba(99,102,241,0.6)'; }
                if (y === '2026') { data = goalsData.map(g => getYearProgress(g)); color = 'rgba(16,185,129,0.7)'; }

                new Chart(canvas, {
                    type: 'radar',
                    data: {
                        labels: goalsData.map(g => g.title),
                        datasets: [{
                            label: y,
                            data,
                            backgroundColor: color,
                            borderColor: color.replace('0.6', '1').replace('0.7', '1'),
                            borderWidth: 2,
                            pointRadius: 3
                        }]
                    },
                    options: {
                        scales: {
                            r: {
                                min: 0, max: 100,
                                ticks: { display: false },
                                grid: { color: 'rgba(0,0,0,0.05)' },
                                pointLabels: { display: false }
                            }
                        },
                        plugins: { legend: { display: false } },
                        maintainAspectRatio: false
                    }
                });
            }
        });
    }, 100);
}

// 2. Schedule
function renderSchedule(container) {
    container.innerHTML = `
        <div class="w-full h-full animate-fade-in p-0 flex flex-col -mt-4 pb-20">
            <div class="w-full h-full relative">
                <iframe src="https://calendar.google.com/calendar/embed?src=primary&ctz=Europe%2FMoscow&mode=WEEK" style="border:0" width="100%" height="100%" frameborder="0" scrolling="no"></iframe>
                <div class="absolute bottom-6 right-6">
                    <a href="https://calendar.google.com/calendar/r" target="_blank" class="bg-indigo-600 text-white px-6 py-3 rounded-xl font-bold shadow-lg hover:bg-indigo-700 flex items-center gap-2">
                        <i data-lucide="external-link" class="w-4 h-4"></i> Полный календарь
                    </a>
                </div>
            </div>
        </div>`;
}

// 3. Habits
function renderHabits(container) {
    let html = `<div class="h-full overflow-y-auto pr-2 pb-20 animate-fade-in custom-scroll"><div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">`;
    habitsData.forEach((h, idx) => {
        let gridHtml = '';
        if (!h.history) h.history = Array(30).fill(null);
        h.history.forEach((status, dayIdx) => {
            const colorClass = status === true ? 'done' : (status === false ? 'missed' : 'empty');
            gridHtml += `<div onclick="event.stopPropagation(); toggleHistoryDayAtIndex(${idx}, ${dayIdx})" class="habit-cell ${colorClass} clickable" title="Day ${dayIdx + 1}"></div>`;
        });
        html += `
            <div class="glass-panel p-5 rounded-2xl hover:bg-white/90 transition-colors relative group">
                <div class="flex justify-between items-start mb-2">
                    <h4 class="font-bold text-slate-800 text-lg leading-tight w-2/3">${h.title}</h4>
                    <button onclick="openHabitModal(${idx})" class="text-slate-400 hover:text-indigo-600">
                        <i data-lucide="settings-2" class="w-5 h-5"></i>
                    </button>
                </div>
                <div class="habit-grid mb-4">${gridHtml}</div>
                <div class="flex items-center gap-3 justify-between">
                    <div class="text-xs font-bold text-slate-500">Streak: ${h.streak} / Best: ${h.bestStreak}</div>
                    <div onclick="toggleHabitToday(${idx})" class="check-btn ${h.today ? 'checked' : ''}"><i data-lucide="check" class="w-6 h-6"></i></div>
                </div>
            </div>`;
    });
    html += `
        <button onclick="addHabit()" class="glass-panel p-5 rounded-2xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 hover:text-indigo-600 hover:border-indigo-400 transition-all cursor-pointer min-h-[180px]">
            <i data-lucide="plus" class="w-10 h-10 mb-2"></i>
            <span class="font-bold">Добавить привычку</span>
        </button>
    </div></div>`;
    container.innerHTML = html;
}

// 4. Path
function renderPath(container) {
    let html = `<div class="h-full overflow-y-auto pr-2 pb-20 animate-fade-in custom-scroll flex flex-col items-center"><div class="relative w-full max-w-4xl"><div class="absolute left-8 top-0 bottom-0 w-1 bg-gradient-to-b from-blue-500 to-purple-600 opacity-30"></div>`;
    [30, 35, 40, 45, 50].forEach(age => {
        const data = pathData[age] || "Напиши свой путь...";
        html += `
            <div class="relative pl-24 py-6 group">
                <div class="absolute left-2 top-6 w-14 h-14 bg-white rounded-2xl shadow-lg border-2 border-blue-100 flex items-center justify-center font-black text-2xl text-blue-600 z-10 hover:scale-110 cursor-pointer" onclick="openPathModal(${age})">${age}</div>
                <div class="glass-panel p-6 rounded-3xl border border-white/60 hover:bg-white/80 transition-colors cursor-pointer" onclick="openPathModal(${age})">
                    <div class="line-clamp-3 text-slate-700 overflow-hidden" style="max-height:80px">${data}</div>
                </div>
            </div>`;
    });
    html += `</div></div>`;
    container.innerHTML = html;
}

// 5. Dreams
function renderDreams(container) {
    let html = `<div class="h-full overflow-y-auto pr-2 pb-20 animate-fade-in custom-scroll"><div class="dream-grid">`;
    dreamsData.forEach(d => {
        html += `
            <div onclick="openDreamModal('${d.id}')" class="dream-item group cursor-pointer bg-slate-200">
                <img src="${d.img}" class="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110">
                <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-6">
                    <span class="text-white font-bold text-xl drop-shadow-md">${d.title}</span>
                    <span class="text-white/80 text-xs mt-1 opacity-0 group-hover:opacity-100 transition-opacity line-clamp-2">${d.desc}</span>
                </div>
            </div>`;
    });
    html += `
        <div onclick="addDream()" class="dream-item border-2 border-dashed border-slate-400 flex flex-col items-center justify-center text-slate-500 hover:bg-white/40 cursor-pointer hover:text-indigo-600 hover:border-indigo-400 transition-all">
            <i data-lucide="plus" class="w-10 h-10 mb-2"></i>
            <span class="font-bold">Добавить</span>
        </div>
    </div></div>`;
    container.innerHTML = html;
}

// 6. Cortana AI
function renderCortana(container) {
    let html = `
        <div class="h-full flex flex-col glass-panel rounded-3xl overflow-hidden pb-4 relative">
            <button onclick="document.getElementById('ai-settings-modal').classList.remove('hidden')" class="absolute top-4 right-4 p-2 text-slate-400 hover:text-indigo-600 z-10">
                <i data-lucide="settings" class="w-5 h-5"></i>
            </button>
            <div class="flex-1 p-6 overflow-y-auto custom-scroll" id="chat-box">`;

    chatData.forEach(msg => {
        html += `
            <div class="flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} mb-4">
                <div class="${msg.role === 'user' ? 'user-message' : 'ai-message'}">
                    ${window.marked ? marked.parse(msg.text) : msg.text}
                </div>
            </div>`;
    });

    html += `
            </div>
            <div class="p-4 bg-white/60 border-t border-white/50 flex gap-2">
                <button onclick="startVoice()" class="p-3 rounded-xl bg-purple-100 text-purple-600 hover:bg-purple-200">
                    <i data-lucide="mic" class="w-6 h-6"></i>
                </button>
                <input id="chat-input" class="flex-1 bg-white border border-purple-100 rounded-xl px-4 focus:outline-none" placeholder="Сообщение..." onkeydown="if(event.key==='Enter') sendChat()">
                <button onclick="sendChat()" class="p-3 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700">
                    <i data-lucide="send" class="w-6 h-6"></i>
                </button>
            </div>
        </div>`;

    container.innerHTML = html;

    setTimeout(() => {
        const box = document.getElementById('chat-box');
        if (box) box.scrollTop = box.scrollHeight;
    }, 100);
}

// --- INTERACTIVE ACTIONS ---

async function sendChat() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;

    chatData.push({ role: 'user', text });
    input.value = '';
    renderCortana(document.getElementById('content-area'));
    saveData();

    const chatBox = document.getElementById('chat-box');
    chatBox.innerHTML += `<div class="flex justify-start mb-4"><div class="ai-message typing-indicator"><span></span><span></span><span></span></div></div>`;
    chatBox.scrollTop = chatBox.scrollHeight;

    try {
        let reply = "";
        const context = `Ты Cortana, лайф-коуч.`;

        if (currentProvider === 'gemini') {
            if (!geminiKey) throw new Error("Нет ключа Gemini");
            const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: context + "\n\n" + text }] }] })
            });
            const d = await r.json();
            reply = d.candidates?.[0]?.content?.parts?.[0]?.text || "Ошибка API";
        } else if (currentProvider === 'openai' || currentProvider === 'custom') {
            const url = currentProvider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : customUrl;
            const key = currentProvider === 'openai' ? openaiKey : customKey;
            if (!url || !key) throw new Error("Нет URL/Ключа");
            const r = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${key}`
                },
                body: JSON.stringify({
                    model: currentProvider === 'openai' ? "gpt-3.5-turbo" : "local",
                    messages: [{ role: "system", content: context }, { role: "user", content: text }]
                })
            });
            const d = await r.json();
            reply = d.choices?.[0]?.message?.content || "Ошибка API";
        }

        chatBox.lastElementChild.remove();
        chatData.push({ role: 'ai', text: reply });
        saveData();
        renderCortana(document.getElementById('content-area'));
    } catch (e) {
        chatBox.lastElementChild.remove();
        chatData.push({ role: 'ai', text: 'Ошибка: ' + e.message });
        saveData();
        renderCortana(document.getElementById('content-area'));
    }
}

function startVoice() {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (R) {
        const r = new R();
        r.lang = 'ru-RU';
        r.start();
        r.onresult = e => {
            document.getElementById('chat-input').value = e.results[0][0].transcript;
            sendChat();
        };
    } else {
        alert("Голосовой ввод не поддерживается вашим браузером.");
    }
}

// --- MODAL ACTIONS ---

// Habit Modals
function toggleHabitToday(idx) {
    habitsData[idx].today = !habitsData[idx].today;
    if (!habitsData[idx].history) habitsData[idx].history = Array(30).fill(null);
    habitsData[idx].history[29] = habitsData[idx].today;

    if (habitsData[idx].today) {
        habitsData[idx].totalDays = (habitsData[idx].totalDays || 0) + 1;
        habitsData[idx].streak = (habitsData[idx].streak || 0) + 1;
        if (habitsData[idx].streak > (habitsData[idx].bestStreak || 0)) {
            habitsData[idx].bestStreak = habitsData[idx].streak;
        }
    } else {
        habitsData[idx].streak = Math.max(0, (habitsData[idx].streak || 0) - 1);
    }
    saveData();
    switchTab('habits');
}

function openHabitModal(idx) {
    editHabitIdx = idx;
    const h = habitsData[idx];
    document.getElementById('habit-title').value = h.title;
    const g = document.getElementById('habit-history-editor');
    g.innerHTML = '';
    if (h.history) {
        h.history.forEach((s, i) => {
            const c = s === true ? 'bg-green-500' : (s === false ? 'bg-red-500' : 'bg-slate-200');
            g.innerHTML += `<div onclick="toggleHistoryDay(${i})" class="w-6 h-6 rounded ${c} cursor-pointer hover:opacity-80"></div>`;
        });
    }
    document.getElementById('habit-modal').classList.remove('hidden');
    document.getElementById('habit-modal').classList.add('flex');
    if (window.lucide) lucide.createIcons();
}

function toggleHistoryDayAtIndex(idx, dayIdx) {
    const current = habitsData[idx].history[dayIdx];
    habitsData[idx].history[dayIdx] = current === null ? true : (current === true ? false : null);

    // Recalculate streak/total if it's the today cell (last cell)
    if (dayIdx === 29) {
        habitsData[idx].today = habitsData[idx].history[29] === true;
        // Basic streak logic is complex if we change history, so we just update the 'today' status and re-render
    }

    saveData();
    switchTab('habits');
}

function toggleHistoryDay(i) {
    let c = habitsData[editHabitIdx].history[i];
    habitsData[editHabitIdx].history[i] = c === null ? true : (c === true ? false : null);
    openHabitModal(editHabitIdx);
}

function saveHabitEdit() {
    const titleInput = document.getElementById('habit-title');
    if (editHabitIdx !== null) {
        habitsData[editHabitIdx].title = titleInput.value;
    } else {
        habitsData.push({
            id: 'h' + Date.now(),
            title: titleInput.value || 'Новая привычка',
            totalDays: 0,
            bestStreak: 0,
            streak: 0,
            today: false,
            history: Array(30).fill(null)
        });
    }
    saveData();
    closeHabitModal();
    switchTab('habits');
}

function addHabit() {
    editHabitIdx = null;
    document.getElementById('habit-title').value = '';
    document.getElementById('habit-history-editor').innerHTML = '';
    document.getElementById('habit-modal').classList.remove('hidden');
    document.getElementById('habit-modal').classList.add('flex');
}

function deleteHabit() {
    if (editHabitIdx !== null) {
        habitsData.splice(editHabitIdx, 1);
        saveData();
        closeHabitModal();
        switchTab('habits');
    }
}

function closeHabitModal() {
    document.getElementById('habit-modal').classList.add('hidden');
    document.getElementById('habit-modal').classList.remove('flex');
}

// Path Modals
function openPathModal(age) {
    currentPathAge = age;
    document.getElementById('path-modal-title').innerText = `Путь: ${age} лет`;
    document.getElementById('path-editor').innerHTML = pathData[age] || '';
    document.getElementById('path-modal').classList.remove('hidden');
    document.getElementById('path-modal').classList.add('flex');
    if (window.lucide) lucide.createIcons();
}

function savePathData() {
    pathData[currentPathAge] = document.getElementById('path-editor').innerHTML;
    saveData();
    closePathModal();
    switchTab('path');
}

function insertPathImage() {
    const u = prompt("Введите URL изображения:");
    if (u) document.execCommand('insertImage', false, u);
}

function closePathModal() {
    document.getElementById('path-modal').classList.add('hidden');
    document.getElementById('path-modal').classList.remove('flex');
}

// Dream Modals
function openDreamModal(id) {
    currentDreamId = id;
    const d = dreamsData.find(x => x.id === id);
    if (!d) return;
    document.getElementById('dream-title').value = d.title;
    document.getElementById('dream-desc').value = d.desc;
    document.getElementById('dream-img').value = d.img;
    document.getElementById('dream-modal').classList.remove('hidden');
    document.getElementById('dream-modal').classList.add('flex');
    if (window.lucide) lucide.createIcons();
}

function saveDream() {
    const idx = dreamsData.findIndex(x => x.id === currentDreamId);
    if (idx !== -1) {
        dreamsData[idx].title = document.getElementById('dream-title').value;
        dreamsData[idx].desc = document.getElementById('dream-desc').value;
        dreamsData[idx].img = document.getElementById('dream-img').value;
        saveData();
        switchTab('dreams');
        closeDreamModal();
    }
}

function addDream() {
    const id = 'd' + Date.now();
    dreamsData.push({ id, title: 'Новая мечта', desc: '', img: 'https://images.unsplash.com/photo-1500622345646-2f3bf1b3a74e?q=80&w=800' });
    saveData();
    openDreamModal(id);
}

function deleteDream() {
    dreamsData = dreamsData.filter(x => x.id !== currentDreamId);
    saveData();
    switchTab('dreams');
    closeDreamModal();
}

function closeDreamModal() {
    document.getElementById('dream-modal').classList.add('hidden');
    document.getElementById('dream-modal').classList.remove('flex');
}

// Goal Modals
function openGoalModal(id) {
    currentGoalId = id;
    isGoalEditMode = false;
    displayMonthIndex = currentMonthIndex;
    renderGoalModalBody();
    document.getElementById('goal-modal').classList.remove('hidden');
    document.getElementById('goal-modal').classList.add('flex');
    if (window.lucide) lucide.createIcons();
}

function changeMonth(delta) {
    if (isGoalEditMode) saveGoalChanges();
    displayMonthIndex += delta;
    if (displayMonthIndex > 11) displayMonthIndex = 0;
    if (displayMonthIndex < 0) displayMonthIndex = 11;
    renderGoalModalBody();
}

function toggleGoalEdit() {
    isGoalEditMode = !isGoalEditMode;
    renderGoalModalBody();
    if (!isGoalEditMode) saveGoalChanges();
}

function saveGoalChanges() {
    const gIndex = goalsData.findIndex(x => x.id === currentGoalId);
    if (gIndex === -1) return;

    if (document.getElementById('inp-year')) goalsData[gIndex].yearTarget = document.getElementById('inp-year').value;
    if (document.getElementById('inp-notes')) goalsData[gIndex].monthsData[displayMonthIndex].notes = document.getElementById('inp-notes').value;
    if (document.getElementById('inp-tasks')) {
        const lines = document.getElementById('inp-tasks').value.split('\n').filter(l => l.trim());
        goalsData[gIndex].monthsData[displayMonthIndex].tasks = lines.map(t => {
            const existing = goalsData[gIndex].monthsData[displayMonthIndex].tasks.find(old => old.title === t);
            return { title: t, completed: existing ? existing.completed : false };
        });
    }
    saveData();
    renderGoalsList(document.getElementById('content-area'));
}

function renderGoalModalBody() {
    const g = goalsData.find(x => x.id === currentGoalId);
    const m = g.monthsData[displayMonthIndex];
    const btn = document.getElementById('modal-edit-btn');

    document.getElementById('modal-title-input').value = g.title;
    document.getElementById('modal-month-display').innerText = monthNames[displayMonthIndex];
    document.getElementById('modal-icon-container').innerHTML = `<i data-lucide="${g.icon}" class="w-8 h-8 ${g.color}"></i>`;
    document.getElementById('modal-icon-container').className = `p-4 rounded-2xl bg-white border border-slate-200 shadow-md transition-all ${g.color.replace('text-', 'border-').replace('700', '100')}`;

    btn.innerHTML = isGoalEditMode ? `<i data-lucide="save" class="w-5 h-5"></i>` : `<i data-lucide="edit-2" class="w-5 h-5"></i>`;

    const body = document.getElementById('modal-body');
    if (isGoalEditMode) {
        body.innerHTML = `
            <div class="space-y-6 animate-fade-in">
                <div><label class="text-xs font-bold text-indigo-900">Глобальная цель</label><textarea id="inp-year" class="edit-input h-20">${g.yearTarget}</textarea></div>
                <div><label class="text-xs font-bold text-slate-500">Задачи (${monthNames[displayMonthIndex]})</label><textarea id="inp-tasks" class="edit-input h-40 font-mono text-sm">${m.tasks.map(t => t.title).join('\n')}</textarea></div>
                <div><label class="text-xs font-bold text-yellow-800">Заметки</label><textarea id="inp-notes" class="edit-input h-32">${m.notes || ''}</textarea></div>
            </div>`;
    } else {
        const tasksHtml = m.tasks.length
            ? m.tasks.map((t, i) => `
                <div class="flex items-start gap-4 p-4 rounded-xl bg-slate-50 hover:bg-white border border-slate-100 cursor-pointer" onclick="toggleTaskModal(${i})">
                    <input type="checkbox" class="custom-checkbox mt-0.5" ${t.completed ? 'checked' : ''} readonly>
                    <span class="text-sm ${t.completed ? 'text-slate-400 line-through' : 'text-slate-700'}">${t.title}</span>
                </div>`).join('')
            : '<p class="text-slate-400 italic">Нет задач</p>';

        body.innerHTML = `
            <div class="mb-6 p-6 rounded-2xl bg-indigo-50 border border-indigo-100"><h4 class="font-bold text-indigo-900 text-xs uppercase mb-1">Глобальная цель</h4><p class="text-indigo-900 font-semibold text-xl">${g.yearTarget}</p></div>
            <div class="p-6 rounded-3xl bg-white border border-slate-200 shadow-sm mb-6 relative overflow-hidden">
                <div class="absolute top-0 left-0 h-1.5 bg-indigo-500 transition-all duration-700" style="width:${calculateProgress(m.tasks)}%"></div>
                <div class="space-y-3 pt-4">${tasksHtml}</div>
            </div>
            <div class="p-6 rounded-2xl bg-yellow-50 border border-yellow-100">
                <p class="text-sm text-slate-700 font-medium whitespace-pre-wrap">${m.notes || 'Нет заметок'}</p>
            </div>`;
    }
    if (window.lucide) lucide.createIcons();
}

function toggleTaskModal(idx) {
    if (isGoalEditMode) return;
    const g = goalsData.find(x => x.id === currentGoalId);
    g.monthsData[displayMonthIndex].tasks[idx].completed = !g.monthsData[displayMonthIndex].tasks[idx].completed;
    saveData();
    renderGoalModalBody();
    renderGoalsList(document.getElementById('content-area'));
}

function closeGoalModal() {
    if (isGoalEditMode) saveGoalChanges();
    document.getElementById('goal-modal').classList.add('hidden');
    document.getElementById('goal-modal').classList.remove('flex');
}

// AI Settings logic
function toggleAIInputs() {
    const p = document.getElementById('ai-provider').value;
    document.querySelectorAll('.provider-settings').forEach(el => el.classList.add('hidden'));
    document.getElementById(`settings-${p}`).classList.remove('hidden');
}

function saveAiSettings() {
    currentProvider = document.getElementById('ai-provider').value;
    geminiKey = document.getElementById('gemini-api-key').value;
    openaiKey = document.getElementById('openai-api-key').value;
    customUrl = document.getElementById('custom-url').value;
    customKey = document.getElementById('custom-key').value;

    localStorage.setItem('ai_provider', currentProvider);
    localStorage.setItem('gemini_api_key', geminiKey);
    localStorage.setItem('openai_api_key', openaiKey);
    localStorage.setItem('custom_ai_url', customUrl);
    localStorage.setItem('custom_ai_key', customKey);

    document.getElementById('ai-settings-modal').classList.add('hidden');
}

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    switchTab('goals');
    // Ensure Lucide icons are initialized on first load
    if (window.lucide) lucide.createIcons();
});
