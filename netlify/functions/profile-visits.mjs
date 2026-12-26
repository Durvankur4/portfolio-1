import { getStore } from '@netlify/blobs';
import { incrementProfileVisits, profileVisitResponse, readProfileVisits } from '../lib/profile-visits.mjs';

export default request => {
  const store = () => getStore({ name: 'portfolio-metrics', consistency: 'strong' });
  return profileVisitResponse(request, ['https://durvv.com', 'https://www.durvv.com'],
    () => readProfileVisits(store()), () => incrementProfileVisits(store()));
};
