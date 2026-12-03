import axiosClient from '../api/axiosClient';

const authService = {
  login: (user_username, user_password) => {
    return axiosClient.post('/authenticate', { user_username, user_password });
  },

  sendOtp2FA: ({ method, temp_token }) => {
    return axiosClient.post('/authenticate/2fa/send-otp', { method, temp_token });
  },

  verifyOtp2FA: ({ method, temp_token, verification_code }) => {
    return axiosClient.post('/authenticate/2fa/verify', { method, temp_token, verification_code });
  },
  
  logout: () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  },

  simulateExpiration: () => {
    return axiosClient.post('/simulate-expiration');
  }
};

export default authService;
