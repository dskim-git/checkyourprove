// 수기 연구 화면 묶음(2026-12-01 사용자 결정): 관리자만 쓰므로 교사 화면(index.js)과 나눈다. router.js가 관리자에게만 불러온다.
// 새 수기 연구 화면은 여기에 더하고 router.js에서 paper('render…')로 연결한다.

export { renderPaperHome } from './paperHomeView.js';
export { renderPaperReview } from './paperReviewView.js';
export { renderPaperAnalysis } from './paperAnalysisView.js';
export { renderPaperBlind } from './paperBlindView.js';
export { renderPaperChats, renderPaperChat } from './paperChatView.js';
export { renderPaperDesign } from './paperDesignView.js';
export { renderPaperStudents, renderPaperStudent } from './paperStudentsView.js';
export { renderPaperInterviews, renderPaperInterview } from './paperInterviewView.js';
export { renderPaperRecordings } from './paperRecordingsView.js';
export { renderPaperTranscript } from './paperTranscriptView.js';
