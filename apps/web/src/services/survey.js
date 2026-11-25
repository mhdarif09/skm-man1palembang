import { getRequest, postRequest } from './api';

/** Active survey period + published questionnaire payload (no auth needed). */
export async function getActiveSurvey() {
  return getRequest('/public/surveys/active');
}

/** Submit a survey response — resolves { submissionRef, duplicate, message }. */
export async function submitSurveyResponse(payload) {
  return postRequest('/public/surveys/responses', payload);
}
