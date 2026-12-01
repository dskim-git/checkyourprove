// 붙여넣기 막기 (2단계 "AI의 증명 옮겨 적기", 2026-12-01 실제 폰 점검)
// 폰에서는 붙여넣은 글이 paste 신호 없이 키보드 입력처럼 들어올 수 있어서, 신호뿐 아니라 칸에 실제로 들어온 글도 본다.
// - 붙여넣기·끌어다 놓기로 표시된 입력은 모두 막는다.
// - 한 번에 들어온 글에 AI 답과 같은 부분이 PASTE_RUN자(공백 제외) 이상 이어지면 막는다. 길이만으로는 막지 않는다(자동 완성, 음성 입력).
// - 미리 막을 수 없으면 방금 들어온 부분만 되돌린다. 한글 조합 중이면 조합이 끝난 뒤에 되돌리고, 그때까지 저장하지 않는다.
// 조금씩 나눠 넣거나 고쳐서 넣은 글은 막지 못한다. 화면의 막기는 안내이며 보안 경계가 아니다.

export const PASTE_RUN = 20;
const ONE_TRY_MS = 500; // 이 시간 안에 이어진 신호는 한 번의 시도로 센다
const PASTE_TYPES = new Set(['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromDrop', 'insertFromYank']);
const isUndo = (type) => type === 'historyUndo' || type === 'historyRedo';

const compact = (text) => String(text ?? '').normalize('NFC').replace(/[\s​-‍﻿]+/g, '');

/** inserted에 sources 중 하나와 같은 부분이 min자(공백 제외) 이상 이어지는가 */
export function hasCopiedRun(inserted, sources, min = PASTE_RUN) {
  const text = compact(inserted);
  if (text.length < min) return false;
  const list = sources.map(compact).filter((s) => s.length >= min);
  for (let i = 0; i + min <= text.length; i += 1) {
    const run = text.slice(i, i + min);
    if (list.some((s) => s.includes(run))) return true;
  }
  return false;
}

/** 한 번의 입력으로 바뀐 부분. caret(입력 뒤 커서)은 넣은 글의 끝이므로 같은 글자가 이어질 때 위치를 정하는 데 쓴다 */
export function insertedPart(before, after, caret = after.length) {
  const maxEnd = Math.min(before.length, after.length - caret);
  let end = 0;
  while (end < maxEnd && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  const maxStart = Math.min(before.length, after.length) - end;
  let start = 0;
  while (start < maxStart && before[start] === after[start]) start += 1;
  return { start, removed: before.slice(start, before.length - end), inserted: after.slice(start, after.length - end) };
}

/**
 * root 안의 selector 칸에 붙여넣지 못하게 한다. 막은 입력은 다른 input 처리(저장, 입력 횟수)로 넘기지 않으므로
 * root에 다른 input 처리를 달기 전에 부른다.
 * sources(): 비교할 글 목록, onBlocked(): 막은 시도마다 한 번(안내·기록)
 * @returns {() => void} 해제 함수
 */
export function guardPaste(root, { selector, sources, onBlocked }) {
  // 칸마다: value 마지막으로 받아들인 글, longest 받아들인 글 중 가장 긴 것, erased 지우기 시작할 때의 글,
  // pending 조합이 끝나면 되돌릴 글
  const states = new WeakMap();
  let lastBlockedAt = -Infinity;

  const target = (event) => event.target.closest?.(selector) ?? null;
  const stateOf = (el) => {
    if (!states.has(el)) states.set(el, { value: el.defaultValue, longest: el.defaultValue, erased: '', erasing: false, pending: null });
    return states.get(el);
  };
  const accept = (state, value) => {
    if (value === state.value) return;
    const shorter = value.length < state.value.length;
    if (shorter && !state.erasing) state.erased = state.value;
    state.erasing = shorter;
    state.value = value;
    // 길이가 같아도 새 글로: 한글 조합은 길이가 그대로인 채 글자가 바뀐다(ㅅ → 수)
    if (value.length >= state.longest.length) state.longest = value;
  };
  const report = () => {
    const now = Date.now();
    if (now - lastBlockedAt < ONE_TRY_MS) return;
    lastBlockedAt = now;
    onBlocked();
  };
  // 이 칸에 직접 썼던 글을 키보드의 되돌리기로 다시 넣는 것은 막지 않는다
  const isCopied = (state, text) => hasCopiedRun(text, sources())
    && ![state.longest, state.erased].some((own) => compact(own).includes(compact(text)));
  const isBad = (state, type, text) => PASTE_TYPES.has(type) || (!isUndo(type) && isCopied(state, text));

  const restore = (el, value, caret) => {
    el.value = value;
    if (document.activeElement === el) el.setSelectionRange(caret, caret);
  };

  /** 조합이 끝난 뒤: 들어왔던 글만 빼고, 그 뒤에 쓴 글은 남긴다 */
  function settle(el) {
    const state = states.get(el);
    if (!state?.pending) return;
    const { before, start, removed, inserted } = state.pending;
    state.pending = null;
    const at = el.value.startsWith(inserted, start) ? start : el.value.indexOf(inserted);
    let next = at < 0 ? el.value : el.value.slice(0, at) + removed + el.value.slice(at + inserted.length);
    // 키보드가 글을 조금 바꿔 확정했거나 같은 글이 더 들어왔으면 넣기 전으로 돌린다
    if (isCopied(state, insertedPart(before, next).inserted)) next = before;
    restore(el, next, at < 0 || next === before ? Math.min(start + removed.length, next.length) : next.length - (el.value.length - at - inserted.length));
    accept(state, next);
    if (next !== before) el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  const onPaste = (event) => {
    if (!target(event)) return;
    event.preventDefault();
    report();
  };

  const onBeforeInput = (event) => {
    const el = target(event);
    if (!el) return;
    const state = stateOf(el);
    if (!state.pending) accept(state, el.value);
    if (!event.cancelable || !isBad(state, event.inputType ?? '', event.data ?? event.dataTransfer?.getData('text/plain') ?? '')) return;
    event.preventDefault();
    report();
  };

  const onInput = (event) => {
    const el = target(event);
    if (!el) return;
    const state = stateOf(el);
    if (state.pending) {
      event.stopImmediatePropagation();
      if (!event.isComposing) settle(el);
      return;
    }
    // 앱이 넣은 글(기호 버튼 등)은 검사하지 않는다
    if (!event.isTrusted) {
      accept(state, el.value);
      return;
    }
    const change = insertedPart(state.value, el.value, el.selectionEnd);
    if (!isBad(state, event.inputType ?? '', change.inserted)) {
      accept(state, el.value);
      return;
    }
    event.stopImmediatePropagation();
    report();
    if (event.isComposing) state.pending = { before: state.value, ...change };
    else restore(el, state.value, change.start + change.removed.length);
  };

  // 조합이 끝나는 신호를 처리하는 중에는 칸을 바꾸지 않는다(글자가 깨질 수 있음)
  const onCompositionEnd = (event) => {
    const el = target(event);
    if (el && states.get(el)?.pending) window.setTimeout(() => settle(el));
  };
  // 칸을 벗어날 때: change가 focusout보다 먼저 오고 change에서도 저장하므로, 저장하기 전에 되돌린다
  const onLeave = (event) => {
    const el = target(event);
    if (el) settle(el);
  };

  const handlers = [
    ['paste', onPaste], ['drop', onPaste], ['beforeinput', onBeforeInput], ['input', onInput],
    ['compositionend', onCompositionEnd], ['change', onLeave], ['focusout', onLeave],
  ];
  handlers.forEach(([type, fn]) => root.addEventListener(type, fn, true));
  return () => handlers.forEach(([type, fn]) => root.removeEventListener(type, fn, true));
}
