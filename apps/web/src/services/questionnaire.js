import { getRequest, postRequest, patchRequest } from './api';
import { qs } from './admin';

// ── Admin: questionnaire instruments ───────────────────────────────────────

export async function listQuestionnaires(params) {
  return getRequest(`/admin/questionnaires${qs(params)}`); // { data, meta }
}

export async function createQuestionnaire(payload) {
  return postRequest('/admin/questionnaires', payload);
}

export async function getQuestionnaire(id) {
  return getRequest(`/admin/questionnaires/${id}`);
}

// ── Admin: versions ────────────────────────────────────────────────────────

export async function listVersions(questionnaireId, params) {
  return getRequest(`/admin/questionnaires/${questionnaireId}/versions${qs(params)}`);
}

export async function createDraftVersion(questionnaireId, payload = {}) {
  return postRequest(`/admin/questionnaires/${questionnaireId}/versions`, payload);
}

export async function getVersionTree(versionId) {
  return getRequest(`/admin/questionnaire-versions/${versionId}`);
}

export async function updateVersion(versionId, payload) {
  return patchRequest(`/admin/questionnaire-versions/${versionId}`, payload);
}

export async function publishVersion(versionId, payload = {}) {
  return postRequest(`/admin/questionnaire-versions/${versionId}/publish`, payload);
}

// ── Admin: elements ────────────────────────────────────────────────────────

export async function addElement(versionId, payload) {
  return postRequest(`/admin/questionnaire-versions/${versionId}/elements`, payload);
}

export async function updateElement(versionId, elementId, payload) {
  return patchRequest(`/admin/questionnaire-versions/${versionId}/elements/${elementId}`, payload);
}

// ── Admin: questions ───────────────────────────────────────────────────────

export async function addQuestion(versionId, elementId, payload) {
  return postRequest(
    `/admin/questionnaire-versions/${versionId}/elements/${elementId}/questions`,
    payload,
  );
}

export async function updateQuestion(questionId, payload) {
  return patchRequest(`/admin/questions/${questionId}`, payload);
}

export async function archiveQuestion(questionId, isArchived) {
  return postRequest(`/admin/questions/${questionId}/archive`, { isArchived });
}

// ── Admin: answer options ──────────────────────────────────────────────────

export async function addAnswerOption(questionId, payload) {
  return postRequest(`/admin/questions/${questionId}/options`, payload);
}

export async function updateAnswerOption(optionId, payload) {
  return patchRequest(`/admin/answer-options/${optionId}`, payload);
}
