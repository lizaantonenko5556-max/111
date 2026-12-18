// Службові токени (їхні номери фіксовані у файлі model.json)
const START = 0;
const END = 1;
const UNK = 2;

let tokens = [];            // список слів: номер -> слово
const ids = new Map();      // слово -> номер
let tables = [];            // tables[n-1]: контекст -> { total, items: [[токен, кількість], ...] }

const $ = (id) => document.getElementById(id);
const statusEl = $('status');
const textInput = $('textInput');
const orderSelect = $('orderSelect');
const suggestBtn = $('suggestBtn');
const generateBtn = $('generateBtn');
const suggestionsEl = $('suggestions');
const infoEl = $('info');

// Завантаження моделі, експортованої з ноутбука (model.json)
fetch('model.json')
    .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    })
    .then((data) => {
        tokens = data.tokens;
        tokens.forEach((word, i) => ids.set(word, i));

        // Кожен рядок масиву: (n-1) токенів контексту, наступний токен, кількість
        tables = data.orders.map((flat, index) => {
            const stride = index + 2;
            const table = new Map();
            for (let i = 0; i < flat.length; i += stride) {
                const key = flat.slice(i, i + stride - 2).join(',');
                if (!table.has(key)) table.set(key, { total: 0, items: [] });
                const entry = table.get(key);
                entry.items.push([flat[i + stride - 2], flat[i + stride - 1]]);
                entry.total += flat[i + stride - 1];
            }
            return table;
        });

        for (let n = 1; n <= tables.length; n++) orderSelect.add(new Option(n, n));
        orderSelect.value = Math.min(3, tables.length);
        orderSelect.disabled = false;
        suggestBtn.disabled = false;
        generateBtn.disabled = false;
        statusEl.textContent = `Модель завантажено (${tokens.length} слів, N-грами від 1 до ${tables.length}).`;
    })
    .catch((err) => {
        statusEl.textContent = `Не вдалося завантажити model.json (${err.message}).`;
    });

// Останні (n-1) слів останнього рядка тексту у вигляді номерів токенів
function getContext(text, n) {
    const line = text.split('\n').pop().toLowerCase();
    const words = line.match(/[\p{L}\p{N}_'’]+|[^\s]/gu) || [];
    const history = [...Array(n - 1).fill(START), ...words.map((w) => ids.get(w) ?? UNK)];
    return history.slice(history.length - (n - 1));
}

// П'ять найімовірніших слів; якщо для контексту їх немає, беремо модель меншого порядку
function suggest(text, prefix, order, k) {
    for (let n = order; n >= 1; n--) {
        const entry = tables[n - 1].get(getContext(text, n).join(','));
        if (!entry) continue;

        const best = entry.items
            .filter(([id]) => id > UNK && tokens[id].startsWith(prefix))
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5);

        if (best.length) {
            // Ймовірність із k-згладжуванням
            const denominator = entry.total + k * (tokens.length - 1);
            return { n, list: best.map(([id, c]) => ({ word: tokens[id], p: (c + k) / denominator })) };
        }
    }
    return { n: 0, list: [] };
}

// Додає слово до тексту й оновлює підказки
function addWord(word) {
    const sep = textInput.value && !/\s$/.test(textInput.value) ? ' ' : '';
    textInput.value += sep + word + ' ';
    $('prefixInput').value = '';
    showSuggestions();
}

function showSuggestions() {
    const k = Math.max(0, parseFloat($('kInput').value) || 0);
    const prefix = $('prefixInput').value.trim().toLowerCase();
    const result = suggest(textInput.value, prefix, Number(orderSelect.value), k);

    suggestionsEl.replaceChildren();
    infoEl.textContent = result.list.length
        ? `Використано модель порядку ${result.n}.`
        : 'Немає підказок.';

    for (const { word, p } of result.list) {
        const btn = document.createElement('button');
        btn.className = 'btn btn-outline-secondary btn-sm';
        btn.textContent = `${word} (${(p * 100).toFixed(2)}%)`;
        btn.addEventListener('click', () => addWord(word));
        suggestionsEl.append(btn);
    }
}

// Випадкове слово з урахуванням частот (з переходом до меншого порядку)
function pickNext(text, order) {
    for (let n = order; n >= 1; n--) {
        const entry = tables[n - 1].get(getContext(text, n).join(','));
        const items = entry ? entry.items.filter(([id]) => id !== UNK) : [];
        const total = items.reduce((sum, [, c]) => sum + c, 0);
        if (!total) continue;

        let r = Math.random() * total;
        for (const [id, c] of items) {
            r -= c;
            if (r < 0) return id;
        }
    }
    return END;
}

// Генерує вказану кількість слів; кінець речення дає новий рядок
function generate() {
    let text = textInput.value;  // генерація продовжує введений текст
    const length = Number($('lengthInput').value);
    const order = Number(orderSelect.value);

    for (let emitted = 0; emitted < length;) {
        const id = pickNext(text, order);
        if (id === END) {
            text += '\n';
            continue;
        }
        text += (text && !/\s$/.test(text) ? ' ' : '') + tokens[id];
        emitted++;
    }
    $('generated').textContent = text;
}

suggestBtn.addEventListener('click', showSuggestions);
generateBtn.addEventListener('click', generate);