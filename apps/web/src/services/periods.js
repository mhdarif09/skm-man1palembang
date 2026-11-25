import { getRequest, postRequest } from './api';
import { qs } from './admin';

export async function listPeriods(params) {
  return getRequest(`/admin/periods${qs(params)}`);
}

export async function getPeriod(id) {
  return getRequest(`/admin/periods/${id}`);
}

export async function createPeriod(payload) {
  return postRequest('/admin/periods', payload);
}

export async function activatePeriod(id) {
  return postRequest(`/admin/periods/${id}/activate`);
}

export async function closePeriod(id) {
  return postRequest(`/admin/periods/${id}/close`);
}
