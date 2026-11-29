// 활동 5: AI와 한 단계씩 증명하기 (AI 점검: 서버 모드는 실제 AI, 아니면 더미)
// 학생이 한 단계를 쓰면 AI가 점검한다. 통과하면 증명에 차곡차곡 쌓이고, 아니면 고칠 방향을 안내한다.
// 학생마다 단계를 나누는 방법이 다르므로(2026-11-29 사용자 요청) 한 번에 여러 예시 단계를 담아 쓰면 그만큼 넘어간다(점검 결과의 covers).
// 진행은 쌓인 글의 수가 아니라 담은 예시 단계 수(done[].covers의 합)로 센다.

import { practiceSettings } from '../../../state/practiceSettings.js';
import { stepText } from '../../../data/proofModel.js';
import { buildStepCheckRequest } from '../../../services/aiRequests.js';
import { requestStepCheck } from '../../../services/practiceAi.js';
import { saveAttempt } from '../../../state/attemptStore.js';
import { escapeHtml, nowIso } from '../../../ui/dom.js';
import { icons } from '../../../ui/icons.js';
import { mockAiNote } from '../../../ui/components.js';
import { bindFields, handleSymbolInsert, textArea, validateRequired } from '../../../ui/forms.js';
import { aiFeedback, setBusy, triesNote } from './kit.js';

export default {
  createData: () => ({ done: [], draft: '', tries: 0, feedback: null, revealed: false }),

  mount(el, ctx) {
    const { problem } = ctx;
    const attempt = ctx.attempt;
    const data = attempt.data;
    const total = problem.steps.length;
    const finished = attempt.status !== 'in-progress';
    let fields = null;
    let pending = false;
    /** 지금까지 담은 예시 단계 수 */
    const covered = () => data.done.reduce((sum, item) => sum + (item.covers ?? 1), 0);

    function stack() {
      if (!data.done.length) {
        return '<p class="empty-text">아직 쌓인 단계가 없습니다. 증명의 첫 단계부터 써 보세요.</p>';
      }
      let from = 0;
      const items = data.done.map((item) => {
        const start = from + 1;
        from += item.covers ?? 1;
        const label = from > start ? `${start}~${from}` : String(start);
        return `<li class="stack__item${item.assisted ? ' is-assisted' : ''}">
          <span class="stack__num${from > start ? ' is-range' : ''}" aria-hidden="true">${label}</span>
          <p class="stack__text">${escapeHtml(item.text)}</p>
          <span class="stack__mark">${item.assisted ? `${icons.info}<span>예시 참고</span>` : `${icons.check}<span>점검 통과${from > start ? ` · ${start}~${from}번째 단계` : ''}</span>`}</span>
        </li>`;
      }).join('');
      return `<ol class="stack" aria-label="쌓인 증명">${items}</ol>`;
    }

    function currentStep() {
      const current = covered();
      if (finished || current >= total) return '';
      return `<div class="current-step">
        ${textArea({
          id: 'current-step',
          field: 'data.draft',
          label: `${current + 1}번째 단계 쓰기`,
          help: current === 0
            ? '증명을 어떻게 시작할지 먼저 써 보세요. 한 단계씩 써도 되고, 여러 단계를 한꺼번에 써도 돼요.'
            : '앞 단계에 이어지는 다음 단계를 쓰세요. 남은 단계를 한꺼번에 써도 돼요.',
          value: data.draft,
          rows: 3,
          required: true,
          symbols: true,
        })}
        <div class="actions">
          <p class="save-status" data-save-status aria-live="polite"></p>
          ${triesNote(data.tries)}
          ${data.tries >= practiceSettings().revealAfterTries ? '<button type="button" class="button button--ghost" data-action="reveal">이 단계 예시 보기</button>' : ''}
          <button type="button" class="button button--primary" data-action="check">AI에게 점검받기</button>
        </div>
      </div>`;
    }

    function render() {
      fields?.dispose();
      el.innerHTML = `${finished ? '' : `<p class="step-desc">증명을 한 단계씩 쓰고 AI에게 점검받으세요. 통과한 단계는 아래에 차곡차곡 쌓입니다. 이 명제의 예시 증명은 ${total}단계이고, 여러 단계를 한꺼번에 쓰면 담은 만큼 넘어갑니다.</p>`}
        ${mockAiNote()}
        <section class="stack-section" aria-labelledby="stack-heading">
          <h2 id="stack-heading" class="section-title">쌓인 증명 <span class="meta">${covered()} / ${total}단계</span></h2>
          ${stack()}
        </section>
        <div aria-live="polite">${finished ? '' : aiFeedback(data.feedback)}</div>
        ${currentStep()}`;
      if (!finished) fields = bindFields(el, attempt, saveAttempt);
    }

    function afterStackChange() {
      if (covered() >= total) {
        data.revealed = data.done.some((item) => item.assisted);
        ctx.save();
        ctx.finish({ passed: !data.revealed });
        return;
      }
      ctx.save();
      render();
      el.querySelector('#current-step')?.focus();
    }

    async function check(button) {
      if (pending) return;
      fields.flush();
      if (!validateRequired(el, [{ field: 'data.draft', message: '이 단계에 들어갈 내용을 써 주세요.' }])) return;

      pending = true;
      setBusy(button, true, 'AI가 점검하고 있습니다…');
      const stepIndex = covered();
      const request = buildStepCheckRequest({
        problem,
        levelId: 'step-by-step',
        stepIndex,
        studentStep: data.draft,
        previousSteps: data.done.map((item) => item.text),
        tries: data.tries,
      });
      ctx.logRequest(request);
      const result = await requestStepCheck(request);
      pending = false;

      if (result.passed) {
        const covers = Math.max(1, Math.min(total - stepIndex, result.covers ?? 1));
        data.done.push({ text: data.draft, assisted: false, verdict: result.verdict, covers, at: nowIso() });
        data.draft = '';
        data.tries = 0;
        const more = covers === 1 && covered() < total ? ' 다음 단계를 이어서 써 보세요.' : '';
        data.feedback = { ...result, message: `${result.message}${more}` };
      } else {
        if (!result.error) data.tries += 1; // 서버가 답하지 못한 것은 시도로 세지 않는다
        data.feedback = result;
      }
      if (!el.isConnected) {
        ctx.save();
        return;
      }
      afterStackChange();
    }

    function reveal() {
      if (!window.confirm('예시 단계를 보면 이번 시도는 통과로 인정되지 않습니다. 예시 단계를 쌓을까요?')) return;
      fields?.flush();
      const step = problem.steps[covered()];
      data.done.push({ text: stepText(step), assisted: true, covers: 1, at: nowIso() });
      data.draft = '';
      data.tries = 0;
      data.feedback = { verdict: 'info', message: '예시 단계를 쌓았습니다. 이 단계가 왜 필요한지 읽어 보고 다음 단계를 써 보세요.' };
      afterStackChange();
    }

    const onClick = (event) => {
      if (handleSymbolInsert(event, el)) return;
      const button = event.target.closest('[data-action]');
      if (button?.dataset.action === 'check') check(button);
      if (button?.dataset.action === 'reveal') reveal();
    };

    render();
    el.addEventListener('click', onClick);
    return () => fields?.dispose();
  },
};
