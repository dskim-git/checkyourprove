// 수기 연구 면담: 학번·이름 보기(2026-12-06 사용자 결정)
// 관리자가 자기 컴퓨터의 대응표 CSV(학번, 이름, 연구번호)를 골라 열면 이 창의 메모리에만 둔다.
// 서버에 올리거나 브라우저 저장소에 남기지 않고, 새로 고치거나 창을 닫으면 사라진다. CSV 내려받기에는 넣지 않는다.

import { PAPER_CODE } from '../data/paperStudy.js';

let roster = null; // Map 연구 번호 → { sid, name }
let fileName = '';
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

/** CSV 한 줄을 칸으로 나눈다(따옴표 안의 쉼표와 "" 처리) */
function cells(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/**
 * 대응표 글을 읽는다. 머리글에 "연구번호"(또는 "연구 번호")와 "학번"이 있어야 하고 "이름"은 있으면 쓴다.
 * 돌려줌: { map, n, names } 또는 { error }
 */
export function parseRoster(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { error: '파일에 학생 줄이 없습니다.' };
  const head = cells(lines[0]).map((h) => h.replace(/\s/g, ''));
  const at = { code: head.indexOf('연구번호'), sid: head.indexOf('학번'), name: head.indexOf('이름') };
  if (at.code < 0 || at.sid < 0) return { error: '첫 줄에 "학번"과 "연구번호" 열이 있어야 합니다.' };
  const map = new Map();
  lines.slice(1).forEach((line) => {
    const c = cells(line);
    const code = c[at.code]?.toUpperCase();
    if (PAPER_CODE.test(code ?? '')) map.set(code, { sid: c[at.sid] ?? '', name: at.name >= 0 ? c[at.name] ?? '' : '' });
  });
  if (!map.size) return { error: '연구 번호(P01 같은 형식)가 있는 줄을 찾지 못했습니다.' };
  return { map, n: map.size, names: at.name >= 0 && [...map.values()].some((x) => x.name) };
}

/** 고른 파일을 읽어 메모리에 둔다. 돌려줌: parseRoster의 결과 */
export async function openRosterFile(file) {
  if (!file) return { error: '파일을 고르지 않았습니다.' };
  if (file.size > 512 * 1024) return { error: '대응표로 보기에는 파일이 너무 큽니다(512KB까지).' };
  const result = parseRoster(await file.text());
  if (!result.error) {
    roster = result.map;
    fileName = file.name;
    emit();
  }
  return result;
}

export function closeRoster() {
  roster = null;
  fileName = '';
  emit();
}

export const rosterOpen = () => Boolean(roster);
export const rosterInfo = () => (roster ? { n: roster.size, fileName, names: [...roster.values()].some((x) => x.name) } : null);
/** 연구 번호의 학번·이름. 대응표를 열지 않았거나 없는 번호면 null */
export const rosterOf = (code) => roster?.get(code) ?? null;
export function onRosterChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
