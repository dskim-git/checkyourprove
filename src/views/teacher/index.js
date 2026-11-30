// 교사·관리자 화면 묶음(2026-11-30 사용자 결정): router.js가 교사·관리자에게만 따로 불러온다(학생은 받지 않음).
// 화면마다 나누지 않고 하나로 묶어, 한 번 받으면 교사 화면을 옮길 때 다시 받지 않는다. 새 교사 화면은 여기에 더한다.

export { renderTeacher } from '../teacherView.js';
export { renderResearchProgress } from './researchProgressView.js';
export { renderGradingHome } from './gradingHomeView.js';
export { renderGrade } from './gradeView.js';
export { renderRubric } from './rubricView.js';
export { renderChatTagHome } from './chatTagHomeView.js';
export { renderChatTag } from './chatTagView.js';
export { renderChatTagList } from './chatTagListView.js';
export { renderAnalysisHome } from './analysisHomeView.js';
export { renderAnalysisStudent } from './analysisStudentView.js';
export { renderSurveyList } from './surveyListView.js';
export { renderSurveyEdit } from './surveyEditView.js';
export { renderPrinciplePace } from './principlePaceView.js';
export { renderInterviewHome } from './interviewHomeView.js';
export { renderInterview } from './interviewView.js';
export { renderRecordings } from './recordingsView.js';
export { renderAdmin } from './adminView.js';
export { renderTeacherSettings } from './teacherSettingsView.js';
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
