import { getRequest } from './api';
import { qs } from './admin';

export async function listResponses(params) {
  return getRequest(`/admin/responses${qs(params)}`); // { data, meta }
}

export async function getResponseDetail(id) {
  return getRequest(`/admin/responses/${id}`);
}

export async function exportResponses(params) {
  return getRequest(`/admin/responses/export${qs(params)}`);
}
