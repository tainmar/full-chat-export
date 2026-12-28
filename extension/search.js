"use strict";
// Finds groups by name. Ignores case and accents, and forgives typing mistakes, missing letters and missing spaces.
window.chatRecapFind = (() => {
    const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    const split = (s) => fold(s).match(/[\p{L}\p{N}]+/gu) || [];
    // Typing mistakes between what was typed and the start of a word: wrong, missing, extra or swapped letters.
    function slips(typed, word) {
        const at = (list, i) => list[i] ?? Infinity;
        let before = [], row = [...Array(word.length + 1).keys()];
        for (let i = 1; i <= typed.length; i++) {
            const next = [i];
            for (let j = 1; j <= word.length; j++) {
                let least = Math.min(at(row, j) + 1, at(next, j - 1) + 1, at(row, j - 1) + (typed[i - 1] === word[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1])
                    least = Math.min(least, at(before, j - 2) + 1);
                next[j] = least;
            }
            [before, row] = [row, next];
        }
        return Math.min(...row);
    }
    const inOrder = (typed, word) => { let i = 0; for (const c of word)
        if (c === typed[i])
            i++; return i === typed.length; };
    // How well one typed word fits a name. 0 means not at all.
    function fit(typed, words) {
        if (words.some(w => w.startsWith(typed)))
            return 6;
        if (words.join('').includes(typed))
            return 5;
        if (typed.length > 1 && words.map(w => w[0]).join('').includes(typed))
            return 4; // initials
        const wrong = Math.min(...words.map(w => slips(typed, w)));
        if (wrong <= (typed.length < 4 ? 0 : typed.length < 7 ? 1 : 2))
            return 4 - wrong;
        return typed.length > 2 && words.some(w => w[0] === typed[0] && inOrder(typed, w)) ? 1 : 0;
    }
    // The best matches first. Equal matches keep the order they came in.
    return (query, items, name) => {
        const whole = fold(query).trim(), typed = split(query);
        if (!whole)
            return [...items];
        const score = (title) => {
            if (fold(title).includes(whole))
                return 100;
            const words = split(title), fits = words.length ? typed.map(t => fit(t, words)) : [];
            return fits.length && fits.every(Boolean) ? fits.reduce((a, b) => a + b, 0) : 0;
        };
        return items.map(item => ({ item, s: score(name(item)) })).filter(x => x.s).sort((a, b) => b.s - a.s).map(x => x.item);
    };
})();
