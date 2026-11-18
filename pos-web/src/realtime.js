import { io } from 'socket.io-client';
import { apiConfig } from './api.js';

export function connectPosSocket(token) {
  return io(apiConfig.baseUrl || undefined, {
    path: '/socket.io',
    auth: { token },
    withCredentials: true,
  });
}
